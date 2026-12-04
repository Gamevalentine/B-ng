import {describe,it,expect} from 'vitest'
import {join,resolve} from 'node:path'
import {insideAgentRoot} from './agent-folder'
describe('folder boundary',()=>{
 const root=resolve('E:/BONG_TEST/project')
 it('permits normal source files',()=>expect(insideAgentRoot(root,join(root,'src','main.ts'))).toBe(true))
 it('rejects root and traversal',()=>{expect(insideAgentRoot(root,root)).toBe(false);expect(insideAgentRoot(root,join(root,'..','outside.txt'))).toBe(false)})
 it.each(['.git','node_modules','secrets','build','AppData'])('rejects %s',dir=>expect(insideAgentRoot(root,join(root,dir,'main.ts'))).toBe(false))
})
