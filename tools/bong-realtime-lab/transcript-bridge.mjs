// Standalone experiment. No microphone, credentials or audio playback is started here.
// Adapt Gemini output transcription to a local TTS queue. Audio from Gemini is ignored.
export class TranscriptBridge {
  constructor({enqueue, cancel, minWords=5, maxChars=240}) {
    this.enqueue=enqueue; this.cancel=cancel; this.minWords=minWords; this.maxChars=maxChars;
    this.generation=0; this.buffer=''; this.accepting=false;
  }
  beginTurn() {
    this.cancel(this.generation);
    this.buffer=''; this.accepting=true;
    return ++this.generation;
  }
  interrupt() {
    this.accepting=false; this.buffer=''; this.cancel(this.generation); ++this.generation;
  }
  event(message, generation=this.generation) {
    if(generation!==this.generation||!this.accepting)return;
    const c=message?.serverContent;
    if(!c)return;
    if(c.interrupted){this.interrupt();return;}
    if(typeof c.outputTranscription?.text==='string') {
      this.buffer+=c.outputTranscription.text;
      if(this.buffer.length>8192){this.interrupt();throw Error('Transcript overflow')}
      this.flush(false);
    }
    if(c.turnComplete){this.flush(true);this.accepting=false}
  }
  flush(final) {
    while(this.buffer.trim()){
      let end=-1;
      for(const m of this.buffer.matchAll(/[.!?…;](?:\s|$)/gu)){
        end=m.index+1;break;
      }
      if(end<0){
        for(const m of this.buffer.matchAll(/[,;:]\s/gu)){
          if(this.buffer.slice(0,m.index+1).trim().split(/\s+/).length>=this.minWords){end=m.index+1;break;}
        }
      }
      if(end<0&&this.buffer.length>this.maxChars){end=this.buffer.lastIndexOf(' ',this.maxChars);if(end<=0)end=this.maxChars}
      if(end<0){if(!final)return;end=this.buffer.length}
      const text=this.buffer.slice(0,end).trim();this.buffer=this.buffer.slice(end).trimStart();
      if(text)this.enqueue({text,generation:this.generation});
    }
  }
}
