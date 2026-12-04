import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import process from 'node:process'
import { createInterface } from 'node:readline'

type JobResult = { id: number, ok: boolean, elapsedMs?: number, audioBase64?: string, error?: string }
type Pending = { resolve: (result: JobResult) => void, reject: (error: Error) => void, chunk?: (audioBase64: string) => void }

let processHandle: ChildProcessWithoutNullStreams | undefined
let bootPromise: Promise<void> | undefined
let sequence = 0
let workerReady = false
let maiChiProfile: 'classic' | 'int8-experiment' | 'native-q8' = nativeAssetsAvailable() ? 'native-q8' : 'classic'
const jobs = new Map<number, Pending>()
// Small, short-lived cache: exact matches only, no disk writes.
const recentAudio = new Map<string, { wav: Uint8Array, expires: number }>()
const CACHE_LIMIT = 2 * 1024 * 1024
let cacheTimer: ReturnType<typeof setTimeout> | undefined
function clearRecentAudio() {
  recentAudio.clear()
  if (cacheTimer) clearTimeout(cacheTimer)
  cacheTimer = undefined
}
function rememberAudio(text: string, wav: Uint8Array) {
  if (text.length > 160 || wav.byteLength > CACHE_LIMIT) return
  recentAudio.delete(text)
  recentAudio.set(text, { wav: wav.slice(), expires: Date.now() + 120_000 })
  while (recentAudio.size > 8 || [...recentAudio.values()].reduce((n, item) => n + item.wav.byteLength, 0) > CACHE_LIMIT)
    recentAudio.delete(recentAudio.keys().next().value!)
  if (cacheTimer) clearTimeout(cacheTimer)
  cacheTimer = setTimeout(clearRecentAudio, 120_000)
}

function baseDirectory(): string {
  return process.env.BONG_ZEROTTS_DIR?.trim()
    ? resolve(process.env.BONG_ZEROTTS_DIR.trim())
    : resolve(process.cwd(), '..', '..', 'tools', 'bong-tts', 'zerotts')
}

function rejectJobs(error: Error) {
  for (const job of jobs.values())
    job.reject(error)
  jobs.clear()
}

function stopWorker(reason: string) {
  const child = processHandle
  processHandle = undefined
  bootPromise = undefined
  workerReady = false
  if (child)
    child.kill()
  rejectJobs(new Error(reason))
}

function nativeAssetsAvailable() {
  const base = baseDirectory()
  return ['bong-stream-probe.exe', 'zerotts-q8_0.gguf', 'maichi.bin', 'libc++.dll', 'libunwind.dll'].every(file => existsSync(join(base, 'native-q8', file))) && existsSync(join(base, 'maichi_native.py')) && existsSync(join(base, 'model-int8-candidate', 'config.json'))
}

export function getMaiChiProfile() {
  const base = baseDirectory()
  const nativeAvailable = nativeAssetsAvailable()
  const int8Available = ['bong-int8-validated.json', 'config.json', 'onnx/text_encoder.onnx', 'onnx/prefix_step.onnx', 'onnx/local_frame_decode.onnx'].every(file => existsSync(join(base, 'model-int8-candidate', file))) && existsSync(join(base, 'maichi_cpu.py'))
  return { profile: maiChiProfile, nativeAvailable, int8Available, ready: workerReady }
}

export function setMaiChiProfile(profile: unknown): boolean {
  if (profile !== 'classic' && profile !== 'native-q8' && profile !== 'int8-experiment') return false
  if (profile === maiChiProfile) return true
  if (profile === 'native-q8' && !getMaiChiProfile().nativeAvailable) return false
  if (profile === 'int8-experiment' && !getMaiChiProfile().int8Available) return false
  if (!releaseIdleMaiChiWorker()) return false
  maiChiProfile = profile
  return true
}

export function releaseIdleMaiChiWorker(): boolean {
  if (jobs.size || (processHandle && !workerReady)) return false
  clearRecentAudio()
  if (processHandle) stopWorker('Mai Chi released while resting')
  return true
}

export function shutdownMaiChiWorker() {
  clearRecentAudio()
  stopWorker('BÔNG đang đóng, đã dừng giọng Mai Chi.')
}

function ensureMaiChiWorker(): Promise<void> {
  if (bootPromise)
    return bootPromise

  const base = baseDirectory()
  const python = join(base, 'venv', 'Scripts', 'python.exe')
  const worker = join(base, 'worker-maichi.py')
  if (!existsSync(python) || !existsSync(worker))
    return Promise.reject(new Error('ZeroTTS Mai Chi chưa được cài đặt trên ổ E.'))

  bootPromise = new Promise<void>((resolveReady, rejectReady) => {
    const temp = resolve(base, '..', 'tmp')
    const env = {
      ...process.env,
      HF_HOME: join(base, 'hf-cache'),
      HUGGINGFACE_HUB_CACHE: join(base, 'hf-cache', 'hub'),
      HF_HUB_OFFLINE: '1',
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
      BONG_MAICHI_PROFILE: maiChiProfile,
      TEMP: temp,
      TMP: temp,
      PYTHONPYCACHEPREFIX: join(temp, 'pycache'),
      OMP_NUM_THREADS: maiChiProfile === 'classic' ? '4' : '1',
      OPENBLAS_NUM_THREADS: maiChiProfile === 'classic' ? '4' : '1',
    }
    const child = spawn(python, ['-u', worker], {
      env, cwd: base, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    })
    processHandle = child
    let isReady = false
    const timer = setTimeout(() => {
      if (!isReady) {
        rejectReady(new Error('ZeroTTS quá thời gian nạp mô hình (180 giây).'))
        if (processHandle === child) stopWorker('Mai Chi khởi tạo quá lâu.')
      }
    }, 180_000)
    child.stderr.on('data', () => {}) // Drain logs but never record private spoken text.
    createInterface({ input: child.stdout }).on('line', (line) => {
      let data: { type?: string, id?: number, ok?: boolean, elapsedMs?: number, audioBase64?: string, error?: string, profile?: string }
      try { data = JSON.parse(line) }
      catch { return }
      if (processHandle !== child) return
      if (data.type === 'ready' && !isReady) {
        isReady = true
        workerReady = true
        if (maiChiProfile === 'native-q8' && data.profile === 'fp32-original-cfg15') {
          maiChiProfile = 'classic'
          clearRecentAudio()
        }
        clearTimeout(timer)
        console.info('[BÔNG Mai Chi] Local Vietnamese model ready.', typeof data.profile === 'string' ? data.profile : '')
        resolveReady()
      }
      if (data.type === 'chunk' && typeof data.id === 'number' && typeof data.audioBase64 === 'string') {
        jobs.get(data.id)?.chunk?.(data.audioBase64)
        return
      }
      if (data.type === 'result' && typeof data.id === 'number') {
        const job = jobs.get(data.id)
        if (!job)
          return
        jobs.delete(data.id)
        if (data.ok)
          job.resolve({ id: data.id, ok: true, elapsedMs: data.elapsedMs, audioBase64: data.audioBase64 })
        else
          job.reject(new Error(`ZeroTTS worker result: ${data.error || 'unknown'}`))
      }
    })
    const failed = (error: Error) => {
      clearTimeout(timer)
      if (!isReady)
        rejectReady(error)
      if (processHandle === child) {
        processHandle = undefined
        bootPromise = undefined
        workerReady = false
      }
      if (!processHandle || processHandle === child) rejectJobs(error)
    }
    child.once('error', failed)
    child.once('exit', code => failed(new Error(`ZeroTTS worker exited: ${code}`)))
  })
  return bootPromise
}

export async function warmMaiChiWorker(): Promise<void> {
  await ensureMaiChiWorker()
}

export function parseMaiChiRequest(value: unknown): string {
  if (!value || typeof value !== 'object')
    throw new Error('Yêu cầu giọng Mai Chi không hợp lệ.')
  const req = value as { model?: unknown, voice?: unknown, input?: unknown }
  if (req.model !== 'zerotts-maichi' || req.voice !== 'vi-VN-maichi')
    throw new Error('Tên mô hình Mai Chi không khớp.')
  if (typeof req.input !== 'string' || req.input.trim().length === 0 || req.input.length > 900)
    throw new Error('Câu cần đọc phải có từ 1 đến 900 ký tự.')
  return req.input.replace(/[\r\n\t]+/g, ' ').trim()
}

export async function synthesizeMaiChi(text: string, signal?: AbortSignal): Promise<Uint8Array> {
  signal?.throwIfAborted()
  const cached = recentAudio.get(text)
  if (cached && cached.expires > Date.now()) return cached.wav.slice()
  recentAudio.delete(text)
  await ensureMaiChiWorker()
  signal?.throwIfAborted()

  const child = processHandle
  if (!child)
    throw new Error('Mai Chi không còn hoạt động.')
  const id = ++sequence

  const response = await new Promise<JobResult>((resolveResult, rejectResult) => {
      let settled = false
      const finish = (error?: Error, result?: JobResult) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        jobs.delete(id)
        if (error) rejectResult(error)
        else resolveResult(result!)
      }
      const abort = () => {
        stopWorker('Mai Chi đã dừng theo yêu cầu.')
        finish(new Error('Đã hủy lượt đọc.'))
      }
      const timer = setTimeout(() => {
        stopWorker('ZeroTTS xử lý một câu quá 45 giây.')
        finish(new Error('ZeroTTS xử lý quá lâu.'))
      }, 45_000)
      signal?.addEventListener('abort', abort, { once: true })
      jobs.set(id, {
        resolve: result => finish(undefined, result),
        reject: error => finish(error),
      })
      child.stdin.write(JSON.stringify({ id, text }) + '\n', 'utf8', err => {
        if (err)
          finish(err)
      })
  })
  console.info('[BÔNG Mai Chi] Generated WAV directly from worker', { durationMs: response.elapsedMs })
  const wav = Buffer.from(response.audioBase64 ?? '', 'base64')
  if (wav.byteLength < 44 || wav.toString('ascii', 0, 4) !== 'RIFF')
    throw new Error('ZeroTTS trả WAV không hợp lệ.')
  const audio = new Uint8Array(wav)
  rememberAudio(text, audio)
  return audio
}

// The protocol serializes jobs. Cancellation is cooperative between generated
// chunks, preserving the loaded model; the timeout is a last-resort safeguard.
export async function streamMaiChi(text: string, signal: AbortSignal, onChunk: (audioBase64: string) => void): Promise<void> {
  signal.throwIfAborted()
  await ensureMaiChiWorker()
  signal.throwIfAborted()
  const child = processHandle
  if (!child) throw new Error('Mai Chi worker unavailable')
  const id = ++sequence
  await new Promise<void>((resolve, reject) => {
    let settled = false
    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      jobs.delete(id)
      error ? reject(error) : resolve()
    }
    const abort = () => {
      if (!settled && processHandle === child)
        child.stdin.write(JSON.stringify({ type: 'cancel', id }) + '\n', () => {})
    }
    const timer = setTimeout(() => {
      if (processHandle === child) stopWorker('Mai Chi stream timeout')
      finish(new Error('Mai Chi stream timeout'))
    }, 90_000)
    jobs.set(id, {
      resolve: () => finish(signal.aborted ? new Error('Cancelled') : undefined),
      reject: finish,
      chunk: audio => { if (!signal.aborted) onChunk(audio) },
    })
    signal.addEventListener('abort', abort, { once: true })
    child.stdin.write(JSON.stringify({ id, text, stream: true }) + '\n', 'utf8', err => { if (err) finish(err) })
    if (signal.aborted) abort()
  })
}
