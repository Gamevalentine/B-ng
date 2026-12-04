import { describe, expect, it } from 'vitest'
import { buildAgentPlan, agentProgress, verifyAgentWindowResult } from './bong-agent-plan'
const base = { goal: 'Kiểm tra máy', template: 'check' as const, app: 'notepad' as const, query: 'Notepad' }
describe('Agent Center fixed plans', () => {
  it('creates read-only checks',()=>expect(buildAgentPlan(base).steps.map(s=>s.action.argv[1])).toEqual(['app.probePermissions','display.list']))
  it('requires approval for launch and checks window afterward',()=>{
    const p=buildAgentPlan({...base,template:'launch'})
    expect(p.steps.map(s=>s.requiresApproval)).toEqual([false,true,false])
    expect(p.steps[2].action.argv).toEqual(['invoke','window.findText','Notepad'])
    expect(p.metadata.bongAgentCenterFixed).toBe(true)
  })
  it('rejects unsupported apps and empty goal/query',()=>{
    expect(()=>buildAgentPlan({...base,goal:''})).toThrow()
    expect(()=>buildAgentPlan({...base,template:'launch',app:'cmd' as never})).toThrow()
    expect(()=>buildAgentPlan({...base,template:'find',query:' '})).toThrow()
  })
  it('does not count skipped steps as completed',()=>{
    expect(agentProgress({steps:[{status:'completed'},{status:'skipped'}] as never})).toEqual({done:1,total:2,percent:50})
  })
  it('fails closed when window lookup found nothing',()=>{
    expect(verifyAgentWindowResult({result:[]})).toBe(false)
    expect(verifyAgentWindowResult({result:[{title:'Notepad'}]})).toBe(true)
    expect(verifyAgentWindowResult(null)).toBe(false)
  })
})
