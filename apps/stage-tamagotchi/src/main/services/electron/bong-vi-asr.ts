import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { createInterface } from 'node:readline'
import process from 'node:process'
const MAX_BYTES = 1920000
const IDLE_MS = 45000
function resources() {
  const base = resolve(process.cwd(), '..', '..')
  const cache = join(base, '.cache', 'bong-asr-vi')
  return {
    python: join(base, 'tools', 'bong-tts', 'zerotts', 'venv', 'Scripts', 'python.exe'),
    worker: join(base, 'tools', 'bong-asr', 'worker.py'),
    runtime: join(cache, 'python'),
    model: join(cache, 'sherpa-onnx-zipformer-vi-30M-int8-2026-02-09'),
    temp: join(cache, 'tmp'),
  }
}
export function bongViAsrAvailable() {
  const r = resources()
  return [r.python,r.worker,r.runtime,...['encoder.int8.onnx','decoder.onnx','joiner.int8.onnx','tokens.txt'].map(f=>join(r.model,f))].every(existsSync)
}
type Result = {id?:number,type?:string,text?:string,error?:string}
let worker: ChildProcessWithoutNullStreams | undefined
let ready: Promise<void> | undefined
let idle: ReturnType<typeof setTimeout> | undefined
let current: {id:number,finish:(error?:Error,text?:string)=>void} | undefined
let sequence = 0
let busy = false
export function shutdownBongViAsr() {
  if(idle) clearTimeout(idle)
  idle=undefined
  const previous=worker
  worker=undefined; ready=undefined
  current?.finish(new Error('ASR worker stopped'))
  previous?.kill()
}
function ensureWorker() {
  if(ready) return ready
  const r=resources()
  const child=spawn(r.python,[r.worker,r.model],{windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,PYTHONPATH:r.runtime,PYTHONUTF8:'1',PYTHONPYCACHEPREFIX:join(r.temp,'pycache'),TEMP:r.temp,TMP:r.temp}})
  worker=child
  ready=new Promise<void>((ok,fail)=>{
    let initialized=false
    const timeout=setTimeout(()=>{fail(new Error('ASR startup timed out'));if(worker===child)shutdownBongViAsr()},30000)
    const failWorker=(error:Error)=>{
      clearTimeout(timeout)
      if(!initialized)fail(error)
      if(worker===child){current?.finish(error);shutdownBongViAsr()}
    }
    child.on('error',failWorker)
    child.on('close',()=>failWorker(new Error('ASR worker exited')))
    child.stdin.on('error',failWorker)
    child.stderr.on('data',()=>{})
    createInterface({input:child.stdout}).on('line',line=>{
      if(worker!==child)return
      let result:Result
      try{result=JSON.parse(line)}catch{return}
      if(result.type==='ready'&&!initialized){initialized=true;clearTimeout(timeout);ok();return}
      if(current&&result.id===current.id)current.finish(result.error||typeof result.text!=='string'?new Error('ASR recognition failed'):undefined,result.text)
    })
  })
  return ready
}
export async function recognizeBongVi(pcm:ArrayBuffer,signal?:AbortSignal):Promise<string> {
  if(!bongViAsrAvailable())throw new Error('Vietnamese ASR runtime unavailable')
  if(!pcm.byteLength||pcm.byteLength%2||pcm.byteLength>MAX_BYTES)throw new Error('Invalid PCM16')
  if(busy)throw new Error('Vietnamese ASR already busy')
  signal?.throwIfAborted()
  busy=true
  if(idle)clearTimeout(idle)
  idle=undefined
  const abort=()=>shutdownBongViAsr()
  signal?.addEventListener('abort',abort,{once:true})
  try{
    await ensureWorker()
    signal?.throwIfAborted()
    const child=worker
    if(!child)throw new Error('ASR worker unavailable')
    const id=++sequence
    return await new Promise<string>((ok,fail)=>{
      const timer=setTimeout(()=>{current?.finish(new Error('ASR recognition timed out'));shutdownBongViAsr()},30000)
      current={id,finish(error,text){if(current?.id!==id)return;current=undefined;clearTimeout(timer);if(error)fail(error);else ok(text??'')}}
      child.stdin.write(JSON.stringify({id,pcm:Buffer.from(pcm).toString('base64')})+'\n')
    })
  }finally{
    signal?.removeEventListener('abort',abort)
    busy=false
    if(worker)idle=setTimeout(shutdownBongViAsr,IDLE_MS)
  }
}
