import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RealtimeCoordinator} from './realtime-coordinator.mjs';
function harness(){
 const sent=[],queue=[],cancels=[],states=[],failures=[],timers=new Map();let now=0,id=0,reconnects=0,closed=0;
 const c=new RealtimeCoordinator({enqueue:x=>queue.push(x),cancel:x=>cancels.push(x),onState:x=>states.push(x),onFailure:x=>failures.push(x),onReconnect:()=>reconnects++,now:()=>now,setTimer:fn=>{timers.set(++id,fn);return id},clearTimer:n=>timers.delete(n)});
 const attach=()=>c.attach({send:m=>sent.push(m.realtimeInput.text),close:()=>closed++});
 const advance=n=>{now+=n};
 const expire=()=>{const f=[...timers.values()][0];timers.clear();f?.()};
 return{c,sent,queue,cancels,states,failures,attach,advance,expire,get reconnects(){return reconnects},get closed(){return closed}};
}
const ready={setupComplete:{}};
const msg=(text,extra={})=>({serverContent:{outputTranscription:{text},...extra}});
test('wait for setup and keep only newest unsent final text',()=>{const h=harness(),a=h.attach();h.c.submit('cũ');h.c.submit('mới');assert.deepEqual(h.sent,[]);a.event(ready);assert.deepEqual(h.sent,['mới']);h.c.dispose()});
test('persistent transport sends multiple sequential turns',()=>{const h=harness(),a=h.attach();a.event(ready);h.c.submit('một');a.event(msg('Dạ.',{turnComplete:true}));h.c.submit('hai');a.event(msg('Em nghe.',{turnComplete:true}));assert.deepEqual(h.sent,['một','hai']);assert.equal(h.closed,0);h.c.dispose()});
test('barge-in cancels immediately and waits for old terminal event',()=>{const h=harness(),a=h.attach();a.event(ready);h.c.submit('một');a.event(msg('Dạ.'));const old=h.queue[0].generation;h.c.submit('hai');assert.ok(h.cancels.includes(old));a.event(msg('cũ.',{interrupted:true}));assert.deepEqual(h.sent,['một']);a.event(msg('vẫn cũ.',{turnComplete:true}));assert.deepEqual(h.sent,['một','hai']);a.event(msg('mới.',{turnComplete:true}));assert.deepEqual(h.queue.map(x=>x.text),['Dạ.','mới.']);h.c.dispose()});
test('interrupt after server complete still cancels local audio',()=>{const h=harness(),a=h.attach();a.event(ready);h.c.submit('một');a.event(msg('Dạ.',{turnComplete:true}));const old=h.queue[0].generation;h.c.interrupt();assert.ok(h.cancels.includes(old));h.c.dispose()});
test('drain timeout reconnects, never replays sent turn, rejects old socket',()=>{const h=harness(),a=h.attach();a.event(ready);h.c.submit('một');h.c.submit('hai');h.expire();assert.equal(h.reconnects,1);const b=h.attach();b.event(ready);a.event(msg('cũ.',{turnComplete:true}));b.event(msg('mới.',{turnComplete:true}));assert.deepEqual(h.sent,['một','hai']);assert.deepEqual(h.queue.map(x=>x.text),['mới.']);h.c.dispose()});
test('disconnection of sent turn does not replay it',()=>{const h=harness(),a=h.attach();a.event(ready);h.c.submit('một');a.disconnect();const b=h.attach();b.event(ready);assert.deepEqual(h.sent,['một']);assert.equal(h.failures[0].hadSent,true);h.c.dispose()});
test('dispose drops pending data and stale callbacks',()=>{const h=harness(),a=h.attach();h.c.submit('một');h.c.dispose();a.event(ready);assert.deepEqual(h.sent,[]);assert.equal(h.c.state,'offline')});
test('time separate first transcription and first complete clause',()=>{const h=harness(),a=h.attach();a.event(ready);h.c.submit('một');h.advance(500);a.event(msg('Em'));h.advance(300);a.event(msg(' nghe.'));h.advance(400);a.event(msg('',{turnComplete:true}));assert.deepEqual(h.c.lastMetrics,{firstTranscriptMs:500,firstClauseMs:800,turnMs:1200,clauses:1});h.c.dispose()});
test('generation timeout does not automatically retry',()=>{const h=harness(),a=h.attach();a.event(ready);h.c.submit('một');h.expire();assert.equal(h.c.state,'offline');assert.equal(h.failures[0].reason,'turn timeout');h.c.dispose()});
