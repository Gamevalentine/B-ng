import { describe, expect, it } from 'vitest'
import { agentFileAllowed, decodeAgentFile } from './agent-file'
describe('BONG selected file guard', () => {
  it.each(['main.ts','notes.md','data.csv','component.vue','script.py'])('permits %s',name=>expect(agentFileAllowed(name)).toBe(true))
  it.each(['.env','.env.txt','credentials.json','api-token.txt','passwords.md','config.json','run.exe','file.pdf','key.pem','archive.zip'])('rejects %s',name=>expect(agentFileAllowed(name)).toBe(false))
  it('keeps Vietnamese text',()=>expect(decodeAgentFile(Buffer.from('Tiếng Việt rõ ràng'))).toBe('Tiếng Việt rõ ràng'))
  it('rejects binary and oversize',()=>{
    expect(()=>decodeAgentFile(Buffer.from([0]))).toThrow()
    expect(()=>decodeAgentFile(new Uint8Array(128*1024+1))).toThrow()
    expect(()=>decodeAgentFile(Uint8Array.from([255,254]))).toThrow()
  })
  it('rejects likely credential literals',()=>expect(()=>decodeAgentFile(Buffer.from('password = "example-secret-value"'))).toThrow('credentials'))
})
