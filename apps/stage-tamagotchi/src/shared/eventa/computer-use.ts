import { defineInvokeEventa } from '@moeru/eventa'

/** AUV invocation result. A zero exit code does not verify the requested UI effect. */
export interface ComputerUseResult {
  argv: string[]
  exitCode: number
  output: unknown
  stderr: string
}

export const computerUseRun = defineInvokeEventa<ComputerUseResult, { argv: string[] }>('eventa:invoke:computer-use:run')
export const computerUseReadImage = defineInvokeEventa<string, { path: string }>('eventa:invoke:computer-use:read-image')
export const computerUseDeleteArtifact = defineInvokeEventa<void, { path: string }>('eventa:invoke:computer-use:delete-artifact')

export const agentReadSelectedFile = defineInvokeEventa<{ cancelled: true } | { cancelled: false, name: string, bytes: number, text: string }, Record<string, never>>('eventa:invoke:bong-agent:read-selected-file')

export const agentSearchFolder = defineInvokeEventa<{cancelled:true}|{cancelled:false,folder:string,truncated:boolean,files:{id:string,relativePath:string,bytes:number}[]},{query:string}>('eventa:invoke:bong-agent:search-folder')
export const agentReadFolderFile = defineInvokeEventa<{cancelled:true}|{cancelled:false,name:string,bytes:number,text:string},{id:string}>('eventa:invoke:bong-agent:read-folder-file')
export const agentRevokeFolder = defineInvokeEventa<void,Record<string,never>>('eventa:invoke:bong-agent:revoke-folder')
