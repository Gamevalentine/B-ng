import type { createContext } from '@moeru/eventa/adapters/electron/main'

import process from 'node:process'

import { basename, join, sep } from 'node:path'

import { binaryPath } from '@auv-js/cli/binary'
import { defineInvokeHandler } from '@moeru/eventa'
import { app, dialog } from 'electron'

import { agentSearchFolder, agentReadFolderFile, agentRevokeFolder, agentReadSelectedFile, computerUseDeleteArtifact, computerUseReadImage, computerUseRun } from '../../../../shared/eventa/computer-use'
import { onAppBeforeQuit } from '../../../libs/bootkit/lifecycle'
import { createComputerUseRuntime } from './runtime'
import { agentFileExtensions, readSelectedAgentFile } from './agent-file'
import { searchAgentFolder, readAgentFolderResult } from './agent-folder'

/** Registers host-owned computer use. The executable is resolved only on the first call. */
export function setupComputerUse(context: ReturnType<typeof createContext>['context']) {
  let runtime: ReturnType<typeof createComputerUseRuntime> | undefined
  let stopped = false
  function getRuntime() {
    if (stopped)
      throw new Error('Computer use has stopped.')
    if (!runtime) {
      const executable = binaryPath()
      runtime = createComputerUseRuntime({
        // Native executables cannot run inside Electron's archive.
        binaryPath: app.isPackaged ? executable.replace(`${sep}app.asar${sep}`, `${sep}app.asar.unpacked${sep}`) : executable,
        // Keep captures/artifacts off C: on this Windows installation.
        storeRoot: process.platform === 'win32' ? 'E:\\BONG_DATA\\computer-use' : join(app.getPath('userData'), 'computer-use'),
      })
    }
    return runtime
  }
  let choosingFile = false
  defineInvokeHandler(context, agentReadSelectedFile, async () => {
    if (choosingFile || stopped) throw new Error('File selection already active or service stopped.')
    choosingFile = true
    try {
      const chosen = await dialog.showOpenDialog({
        title: 'BÔNG – Chọn một tệp để gửi nội dung cho AI',
        properties: ['openFile'],
        filters: [{ name: 'Văn bản và mã nguồn UTF-8', extensions: [...agentFileExtensions] }],
      })
      if (chosen.canceled || chosen.filePaths.length !== 1 || stopped) return { cancelled: true as const }
      const file = await readSelectedAgentFile(chosen.filePaths[0]!)
      const approval = await dialog.showMessageBox({
        type: 'warning', title: 'BÔNG – Xác nhận chia sẻ tệp',
        message: 'Gửi nội dung tệp đã chọn cho mô hình AI đang kết nối?',
        detail: file.name + ' (' + file.bytes + ' bytes). Nội dung có thể chứa dữ liệu riêng tư. Chỉ chọn nếu anh đồng ý gửi toàn bộ nội dung; không tự lưu làm trí nhớ.',
        buttons: ['Cho phép một lần', 'Từ chối'], defaultId: 1, cancelId: 1, noLink: true,
      })
      if (approval.response !== 0 || stopped) return { cancelled: true as const }
      return { cancelled: false as const, ...file }
    } finally { choosingFile = false }
  })
  // Scope stays in main memory. A new search replaces every previous file grant.
  let folderGrant: Awaited<ReturnType<typeof searchAgentFolder>> | undefined
  let folderGrantUntil = 0
  defineInvokeHandler(context, agentSearchFolder, async ({ query }) => {
    if (choosingFile || stopped || typeof query !== 'string' || query.length > 100) throw new Error('Folder selection unavailable.')
    choosingFile = true
    folderGrant = undefined
    try {
      const chosen = await dialog.showOpenDialog({title:'BÔNG – Chọn thư mục dự án để tìm tệp (chỉ đọc)',properties:['openDirectory']})
      if (chosen.canceled || chosen.filePaths.length !== 1 || stopped) return {cancelled:true as const}
      const grant = await searchAgentFolder(chosen.filePaths[0]!,query)
      if (stopped) return {cancelled:true as const}
      folderGrant = grant
      folderGrantUntil = Date.now()+10*60_000
      return {cancelled:false as const, folder:basename(grant.root), truncated:grant.truncated, files:[...grant.files].map(([id,{relativePath,bytes}])=>({id,relativePath,bytes}))}
    } finally { choosingFile=false }
  })
  defineInvokeHandler(context, agentReadFolderFile, async ({id}) => {
    const grant=folderGrant
    const item=grant?.files.get(id)
    if (choosingFile || stopped || !grant || !item || Date.now()>folderGrantUntil) throw Error('File permission expired. Choose the folder again.')
    choosingFile=true
    try {
      const file=await readAgentFolderResult(grant.root,item.path)
      const approval=await dialog.showMessageBox({type:'warning',title:'BÔNG – Chia sẻ mã nguồn/tài liệu',message:'Gửi nội dung tệp này cho AI đang kết nối?',detail:item.relativePath+' ('+file.bytes+' bytes). Có thể chứa thông tin riêng tư. Không lưu vào trí nhớ BÔNG.',buttons:['Cho phép một lần','Từ chối'],defaultId:1,cancelId:1,noLink:true})
      if(approval.response!==0||stopped||folderGrant!==grant||Date.now()>folderGrantUntil)return {cancelled:true as const}
      return {cancelled:false as const,...file}
    }finally{choosingFile=false}
  })
  defineInvokeHandler(context, agentRevokeFolder, () => {folderGrant=undefined;folderGrantUntil=0})
  defineInvokeHandler(context, computerUseRun, input => getRuntime().run(input))
  defineInvokeHandler(context, computerUseReadImage, input => getRuntime().readImage(input))
  defineInvokeHandler(context, computerUseDeleteArtifact, input => getRuntime().deleteArtifact(input))
  onAppBeforeQuit(async () => {
    stopped = true
    await runtime?.dispose()
  })
}
