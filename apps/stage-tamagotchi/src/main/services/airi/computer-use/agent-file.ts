import { open, lstat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { TextDecoder } from 'node:util'

export const agentFileExtensions = ['txt','md','csv','ts','tsx','js','jsx','mjs','cjs','vue','py','html','css','json','yaml','yml','toml','sql','java','cs','cpp','h','go','rs'] as const
const allowed = new Set<string>(agentFileExtensions)
const MAX_BYTES = 128 * 1024
export function agentFileAllowed(path: string) {
  const name = basename(path).toLowerCase()
  return !name.startsWith('.') && !/(?:secret|credential|password|token|keychain|private[-_]?key|(?:^|[._-])env(?:[._-]|$)|^config[._-]|^settings[._-]|^auth[._-])/i.test(name)
    && allowed.has(extname(name).slice(1))
}
export function decodeAgentFile(bytes: Uint8Array) {
  if (bytes.length > MAX_BYTES) throw new Error('File exceeds 128 KiB.')
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (text.includes('\0')) throw new Error('Binary text is not supported.')
  // Best-effort detection, not a guarantee that a document is free of private data.
  if (/(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[0-9A-Za-z]{30,}|sk-[0-9A-Za-z_-]{25,}|(?:api[_-]?key|password|access[_-]?token|client[_-]?secret)\s*["']?\s*[:=]\s*["'][^"'\r\n]{8,}["'])/i.test(text))
    throw new Error('Possible credentials detected; choose a sanitized copy.')
  return text
}
export async function readSelectedAgentFile(path: string) {
  if (!agentFileAllowed(path)) throw new Error('Only supported non-sensitive text/code files can be read.')
  const before = await lstat(path)
  if (!before.isFile() || before.isSymbolicLink() || before.size > MAX_BYTES) throw new Error('Choose a regular file under 128 KiB.')
  const file = await open(path, 'r')
  try {
    const info = await file.stat()
    if (!info.isFile() || info.size > MAX_BYTES || info.dev !== before.dev || info.ino !== before.ino)
      throw new Error('File changed during selection.')
    const buf = Buffer.alloc(MAX_BYTES + 1)
    let total = 0
    while (total < buf.length) {
      const { bytesRead } = await file.read(buf, total, buf.length - total, total)
      if (!bytesRead) break
      total += bytesRead
    }
    const text = decodeAgentFile(buf.subarray(0,total))
    return { name: basename(path), bytes: total, text }
  } finally { await file.close() }
}
