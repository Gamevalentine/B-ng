import { lstat, opendir, realpath } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { agentFileAllowed, readSelectedAgentFile } from './agent-file'
const blocked = /^(?:node_modules|vendor|dist|build|coverage|target|venv|__pycache__|appdata|windows|program files(?: \(x86\))?|programdata|system volume information|.*(?:credentials|secrets|private[-_]?keys).*)$/i
const safePart=(name:string)=>!name.startsWith('.')&&!blocked.test(name)
export function insideAgentRoot(root:string,path:string){
  const r=relative(root,path)
  return !!r&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)&&r.split(sep).every(safePart)
}
export async function searchAgentFolder(selected:string,query:string){
  const root=await realpath(selected)
  if(root===dirname(root)||root.startsWith('\\\\')||!(await lstat(root)).isDirectory()||!safePart(basename(root)))throw Error('Choose a specific project folder.')
  const needle=query.trim().toLocaleLowerCase()
  if(needle.length>100)throw Error('Search too long.')
  const files=new Map<string,{path:string,relativePath:string,bytes:number}>()
  const stack=[{path:root,depth:0}]
  let visited=0,truncated=false
  while(stack.length){
    const dir=stack.pop()!
    if(dir.depth>8){truncated=true;continue}
    let handle
    try{if(await realpath(dir.path)!==dir.path)continue;handle=await opendir(dir.path)}catch{continue}
    for await(const entry of handle){
      if(++visited>5000||files.size>=100){truncated=true;break}
      if(!safePart(entry.name)||entry.isSymbolicLink())continue
      const path=join(dir.path,entry.name)
      if(!insideAgentRoot(root,path))continue
      if(entry.isDirectory()){stack.push({path,depth:dir.depth+1});continue}
      if(!entry.isFile()||!agentFileAllowed(path))continue
      const rel=relative(root,path)
      if(needle&&!rel.toLocaleLowerCase().includes(needle))continue
      try{
        const st=await lstat(path)
        if(st.isFile()&&!st.isSymbolicLink()&&st.size<=128*1024&&await realpath(path)===path)files.set(randomUUID(),{path,relativePath:rel,bytes:st.size})
      }catch{}
    }
    if(truncated&&visited>5000||files.size>=100)break
  }
  return {root,files,truncated}
}
export async function readAgentFolderResult(root:string,path:string){
  const abs=resolve(path)
  if(!insideAgentRoot(root,abs)||await realpath(abs)!==abs||await realpath(root)!==root)throw Error('File outside approved scope or changed.')
  return readSelectedAgentFile(abs)
}
