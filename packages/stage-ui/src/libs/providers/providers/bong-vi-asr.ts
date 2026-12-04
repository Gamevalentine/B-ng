import { z } from 'zod'
import { defineProvider } from './registry'
import { isStageTamagotchi } from '@proj-airi/stage-shared'
export const BONG_VI_ASR_ID = 'bong-zipformer-vi-local'
export const BONG_VI_ASR_MODEL = 'zipformer-vi-30m-int8'
export async function isBongViAsrAvailable() {
  if (!isStageTamagotchi() || !/Windows/i.test(navigator.userAgent)) return false
  try { return (await fetch('airi-bong-tts://local/v1/asr/status')).ok } catch { return false }
}
export function startSherpaw(options: {inputAudioStream?: ReadableStream<ArrayBuffer|ArrayBufferView>,abortSignal?: AbortSignal}) {
  if (!options.inputAudioStream) throw new TypeError('PCM16 stream required')
  type Snapshot = {type:'transcript.text.snapshot',text:string,isFinal:boolean,locale:string,startMilliseconds:number,durationMilliseconds:number}
  let final!: ReadableStreamDefaultController<Snapshot>
  const fullStream = new ReadableStream<Snapshot>({start(c){final=c}})
  const text = (async()=>{
    const chunks: Uint8Array[] = []
    let bytes=0
    await options.inputAudioStream!.pipeTo(new WritableStream({
      write(chunk){
        const data=ArrayBuffer.isView(chunk)?new Uint8Array(chunk.buffer,chunk.byteOffset,chunk.byteLength):new Uint8Array(chunk)
        bytes+=data.byteLength
        if(bytes>1920000)throw new Error('Maximum utterance duration is 60 seconds')
        chunks.push(data.slice())
      }
    }),{signal:options.abortSignal})
    if(!bytes)return ''
    const pcm=new Uint8Array(bytes)
    let offset=0
    for(const chunk of chunks){pcm.set(chunk,offset);offset+=chunk.byteLength}
    const res=await fetch('airi-bong-tts://local/v1/asr/recognize',{method:'POST',body:pcm,headers:{'Content-Type':'application/octet-stream'},signal:options.abortSignal})
    if(!res.ok)throw new Error('Vietnamese ASR unavailable; select Sherpaw B2')
    const r=await res.json()
    if(typeof r.text!=='string')throw new Error('Invalid result')
    return r.text as string
  })().then(value=>{try{final.enqueue({type:'transcript.text.snapshot',text:value,isFinal:true,locale:'vi',startMilliseconds:0,durationMilliseconds:0});final.close()}catch{};return value}).catch(e=>{try{final.error(e)}catch{};throw e})
  return {fullStream,text,textStream:new ReadableStream<string>({start(c){c.close()}})}
}
export const providerBongViAsr=defineProvider({
  id:BONG_VI_ASR_ID,
  name:'BÔNG Zipformer Việt 30M (offline)',
  description:'Nhận diện tiếng Việt trên CPU, trả kết quả sau mỗi câu. Chỉ dùng phi thương mại.',
  nameLocalize: () => 'BÔNG Zipformer Việt 30M (offline)',
  descriptionLocalize: () => 'Nhận diện tiếng Việt trên CPU, sử dụng phi thương mại.',
  tasks:['speech-to-text','automatic-speech-recognition','asr','stt','streaming-transcription'],
  requiresCredentials:false,
  isAvailableBy:isBongViAsrAvailable,
  capabilities:{transcription:{protocol:'native',generateOutput:false,streamInput:true,streamOutput:true}},
  createProviderConfig:()=>z.object({}),
  createProvider:()=>({transcription(model:string,options:{abortSignal?:AbortSignal}={}){return {baseURL:'sherpaw://transcription',model,...options,startSherpaw}},dispose(){}}),
  validationRequiredWhen:()=>false,
  extraMethods:{listModels:async()=>[{id:BONG_VI_ASR_MODEL,name:'Zipformer Vietnamese 30M INT8',provider:BONG_VI_ASR_ID,description:'Vietnamese offline, non-commercial'}]}
})
