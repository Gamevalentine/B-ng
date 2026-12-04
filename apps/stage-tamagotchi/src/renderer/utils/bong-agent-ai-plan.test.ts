import {describe,it,expect} from 'vitest'
import {parseAiAgentPlan} from './bong-agent-ai-plan'
const step=(...argv:string[])=>({title:'Kiểm tra',argv:['invoke',...argv]})
const plan=(...steps:unknown[])=>JSON.stringify({steps})
describe('AI plan gate',()=>{
 it('validates known operations',()=>expect(parseAiAgentPlan('test',plan(step('display.list'))).steps[0].requiresApproval).toBe(false))
 it('requires verification and approval for launches',()=>{
   expect(()=>parseAiAgentPlan('test',plan(step('app.launchKnown','notepad')))).toThrow()
   expect(parseAiAgentPlan('test',plan(step('app.launchKnown','notepad'),step('window.findText','Notepad'))).steps[0].requiresApproval).toBe(true)
 })
 it.each([step('input.key','ctrl+s'),step('app.launchKnown','cmd'),step('display.list','--json'),step('window.findText','--help'),step('display.capture'),step('shell','cmd')])('rejects out of scope',s=>expect(()=>parseAiAgentPlan('test',plan(s))).toThrow())
 it('rejects unsupported response and malformed JSON',()=>{expect(()=>parseAiAgentPlan('test','{"unsupported":"not possible"}')).toThrow();expect(()=>parseAiAgentPlan('test','not json')).toThrow()})
})
