import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const executable = resolve(process.argv[2] || 'apps/stage-tamagotchi/dist/win-unpacked/BONG.exe')
const profile = await mkdtemp(join(tmpdir(), 'bong-smoke-'))
const port = await new Promise((res, rej) => {
  const server = createServer().once('error', rej)
  server.listen(0, '127.0.0.1', () => {
    const port = server.address().port
    server.close(() => res(port))
  })
})
const child = spawn(executable, [
  '--remote-debugging-address=127.0.0.1',
  '--remote-debugging-port=' + port,
  '--user-data-dir=' + profile,
], { env: { ...process.env, APP_USER_DATA_PATH: profile }, stdio: 'ignore' })
child.on('error', err => console.error(err))
let nextId = 0
async function waitFor(label, fn, timeout = 90000) {
  const end = Date.now() + timeout
  let lastError
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error('BONG exited: ' + child.exitCode)
    try { const value = await fn(); if (value) return value }
    catch (err) { lastError = err }
    await delay(500)
  }
  throw new Error(label + ' not ready: ' + (lastError?.message ?? 'timeout'))
}
async function targets() {
  const res = await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(3000) })
  return (await res.json()).filter(t => t.type === 'page' && t.webSocketDebuggerUrl)
}
async function cdp(target, method, params = {}) {
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  const id = ++nextId
  try {
    return await new Promise((res, rej) => {
      const timeout = setTimeout(() => rej(new Error('CDP timeout: ' + method)), 5000)
      const fail = error => { clearTimeout(timeout); rej(error) }
      ws.addEventListener('error', () => fail(new Error('CDP socket error')), {once:true})
      ws.addEventListener('open', () => ws.send(JSON.stringify({id, method, params})), {once:true})
      ws.addEventListener('message', ev => {
        const value = JSON.parse(ev.data)
        if (value.id !== id) return
        clearTimeout(timeout)
        if (value.error) rej(new Error(value.error.message))
        else res(value.result)
      })
    })
  } finally { ws.close() }
}
async function evaluate(target, expression) {
  const result = await cdp(target,'Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
  if (result.exceptionDetails) throw Error('Renderer evaluation failed')
  return result.result.value
}
try {
  const onboarding = await waitFor('onboarding window', async () => (await targets()).find(t => t.url.includes('#/onboarding')))
  const coords = await waitFor('visible local setup button', async () => evaluate(onboarding, `(() => {
    const buttons = [...document.querySelectorAll('button')];
    const b = buttons.find(e => !e.disabled && /setup.*provider|set up.*provider|thiết lập nhà cung cấp|setup without|thiết lập.*không đăng nhập/i.test(e.innerText));
    const r = b?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    return b.contains(document.elementFromPoint(x,y)) ? {x,y} : null;
  })()`))
  await cdp(onboarding,'Input.dispatchMouseEvent',{type:'mouseMoved',...coords})
  await cdp(onboarding,'Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...coords})
  await cdp(onboarding,'Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...coords})
  await waitFor('Gemini provider selection', async () => evaluate(onboarding, '/Gemini|Google Generative AI/i.test(document.body.innerText)'))
  const stage = await waitFor('main renderer', async () => (await targets()).find(t => t.url.split('#')[1]?.split('?')[0] === '/'))
  await waitFor('stage loading overlay cannot intercept input', async () => evaluate(stage, `(() => {
    const overlay = [...document.querySelectorAll('div')].find(e => e.classList.contains('z-99') && e.textContent.trim()==='Loading...');
    return !!overlay && getComputedStyle(overlay).pointerEvents === 'none';
  })()`))
  console.log('Packaged BONG startup: onboarding button click, provider selection and non-blocking stage overlay PASS')
} finally {
  child.kill()
  await delay(1000)
  await rm(profile,{recursive:true,force:true}).catch(() => {})
}
