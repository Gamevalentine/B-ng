import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { synthesizeMaiChi, shutdownMaiChiWorker } from '../apps/stage-tamagotchi/src/main/services/electron/bong-zero-tts.ts'

test('worker shutdown, retry, late old exit and malformed WAV', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bong-tts-'))
  const oldEnv = process.env.BONG_ZEROTTS_DIR
  process.env.BONG_ZEROTTS_DIR = dir
  try {
    await mkdir(join(dir,'venv','Scripts'), {recursive:true})
    await writeFile(join(dir,'worker-maichi.py'), '')
    await writeFile(join(dir,'venv','Scripts','python.exe'), `#!/usr/bin/env node
const readline = require('node:readline');
process.on('SIGTERM', () => setTimeout(() => process.exit(0), 220));
setTimeout(() => console.log(JSON.stringify({type:'ready'})), 80);
readline.createInterface({input:process.stdin}).on('line', line => {
  const {id,text}=JSON.parse(line);
  if(text==='slow') return;
  const buf=Buffer.alloc(44); buf.write('RIFF'); buf.write(text==='bad'?'NOPE':'WAVE',8);
  setTimeout(()=>console.log(JSON.stringify({type:'result',id,ok:true,audioBase64:buf.toString('base64')})),text==='replacement'?350:10);
});
`, {mode:0o755})
    const starting = synthesizeMaiChi('slow')
    const startupRejected = assert.rejects(starting, /đang đóng/)
    await delay(15)
    shutdownMaiChiWorker()
    await startupRejected
    await synthesizeMaiChi('warmup')
    const ac = new AbortController()
    const pending = synthesizeMaiChi('slow',ac.signal)
    const aborted = assert.rejects(pending,/dừng theo yêu cầu|hủy lượt đọc/)
    await delay(30)
    ac.abort()
    await aborted
    const result = await synthesizeMaiChi('replacement')
    assert.equal(result.length,44)
    await assert.rejects(synthesizeMaiChi('bad'), /WAV không hợp lệ/)
    assert.equal((await synthesizeMaiChi('retry')).length,44)
  } finally {
    shutdownMaiChiWorker()
    if(oldEnv===undefined) delete process.env.BONG_ZEROTTS_DIR; else process.env.BONG_ZEROTTS_DIR=oldEnv
    await delay(250)
    await rm(dir,{recursive:true,force:true})
  }
})
