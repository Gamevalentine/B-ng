import { TranscriptBridge } from './transcript-bridge.mjs'

// Transport-agnostic coordinator for a single persistent conversation.
// All incoming events must be passed through the closure returned by attach().
// No microphone, credentials, persistent logs, network or real playback here.
export class RealtimeCoordinator {
  constructor({enqueue, cancel, onState=()=>{}, onReconnect=()=>{}, onFailure=()=>{},
    now=()=>performance.now(), setTimer=setTimeout, clearTimer=clearTimeout,
    drainMs=1200, turnTimeoutMs=15000, maxClauses=24}) {
    Object.assign(this,{onState,onReconnect,onFailure,now,setTimer,clearTimer,drainMs,turnTimeoutMs,maxClauses});
    this.epoch=0;this.state='offline';this.pending=null;this.active=null;this.timer=null;
    this.bridge=new TranscriptBridge({
      enqueue: item=>{
        if(!this.active || this.active.clauses>=this.maxClauses) throw Error('clause limit');
        this.active.clauses++;
        if(this.active.firstClauseMs===null)this.active.firstClauseMs=this.now()-this.active.at;
        enqueue(item);
      },
      cancel
    });
  }
  transition(state){this.state=state;this.onState(state)}
  clearDeadline(){if(this.timer!==null)this.clearTimer(this.timer);this.timer=null}
  deadline(ms,reason){this.clearDeadline();this.timer=this.setTimer(()=>{this.timer=null;this.fail(reason)},ms)}
  attach({send,close=()=>{}}){
    if(this.state!=='offline')throw Error('detach first');
    const epoch=++this.epoch;this.transport={send,close};
    this.transition('connecting');this.deadline(this.turnTimeoutMs,'setup timeout');
    return {
      event: message=>{if(this.epoch===epoch)this.event(message)},
      disconnect:()=>{if(this.epoch===epoch)this.fail('disconnected')}
    };
  }
  submit(text){
    if(typeof text!=='string'||!text.trim()||text.length>900)return false;
    // Keep only the most recent unsent finalized utterance. Never replay sent turns.
    this.pending=text.trim();
    if(this.state==='generating')this.interrupt();
    else if(this.state==='idle')this.dispatch();
    return true;
  }
  dispatch(){
    if(this.state!=='idle'||!this.pending)return;
    const text=this.pending;this.pending=null;
    const generation=this.bridge.beginTurn();
    this.active={generation,at:this.now(),clauses:0,firstTranscriptMs:null,firstClauseMs:null};
    this.transition('generating');this.deadline(this.turnTimeoutMs,'turn timeout');
    try{this.transport.send({realtimeInput:{text}})}
    catch{this.fail('send failed')}
  }
  interrupt(){
    // Cancel scheduled / queued PCM immediately, without waiting for the server.
    this.bridge.interrupt();
    if(this.state==='generating'){
      this.transition('draining');
      this.deadline(this.drainMs,'old turn did not terminate');
    }
  }
  event(message){
    if(this.state==='connecting'&&message?.setupComplete!==undefined){
      this.clearDeadline();this.transition('idle');this.dispatch();return;
    }
    if(message?.error){this.fail('server error');return}
    if(message?.goAway&&this.state==='idle'){this.fail('server reconnect requested');return}
    const c=message?.serverContent;
    if(!c)return;
    if(this.state==='draining'){
      // Interrupted alone is not a turn boundary; only terminal turnComplete is.
      if(c.turnComplete){this.clearDeadline();this.active=null;this.transition('idle');this.dispatch()}
      return;
    }
    if(this.state!=='generating'||!this.active)return;
    if(c.interrupted){
      this.interrupt();
      if(c.turnComplete){this.clearDeadline();this.active=null;this.transition('idle');this.dispatch()}
      return;
    }
    if(c.outputTranscription?.text&&this.active.firstTranscriptMs===null)
      this.active.firstTranscriptMs=this.now()-this.active.at;
    try{this.bridge.event(message,this.active.generation)}
    catch{this.fail('transcript limit');return}
    if(c.turnComplete){
      this.lastMetrics={firstTranscriptMs:this.active.firstTranscriptMs,firstClauseMs:this.active.firstClauseMs,turnMs:this.now()-this.active.at,clauses:this.active.clauses};
      this.clearDeadline();this.active=null;this.transition('idle');this.dispatch();
    }
  }
  fail(reason){
    if(this.state==='offline')return;
    const transport=this.transport;this.transport=null;++this.epoch;
    this.clearDeadline();this.bridge.interrupt();const hadSent=!!this.active;
    this.active=null;this.transition('offline');
    try{transport?.close()}catch{}
    this.onFailure({reason,hadSent}); // Never auto-replay a sent turn; may already have been heard.
    this.onReconnect();
  }
  dispose(){
    const transport=this.transport;this.transport=null;++this.epoch;
    this.clearDeadline();this.pending=null;this.active=null;this.bridge.interrupt();
    this.transition('offline');try{transport?.close()}catch{}
  }
}
