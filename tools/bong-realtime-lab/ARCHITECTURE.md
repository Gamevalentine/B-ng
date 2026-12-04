# Realtime architecture decision
Keep BÔNG stable branch unchanged. Realtime lab only.

## Candidates and measured evidence
- Existing Gemini + Native Q8 remains fallback. Previous synthetic real app playback dispatch: 3.705 s (not mic latency).
- Live 3.1 preview: prior two text-only turns on one socket, first audio/transcription 532/536 ms, turn complete 1760/1806 ms. No complete Live-to-Mai-Chi measurement yet.
- Native Live requires AUDIO response; output transcription costs extra and local Mai Chi performs a second synthesis. Google bills accumulated context per turn on paid tier. Do not assume unused server audio is free.
- Also compare direct text streaming with a short context and low/minimal thinking supported by model; it avoids cloud audio generation. Do not assume newer Live models are faster. Evaluate a local LLM only if quality and measured memory/CPU permit.
- Local ASR by default. No cloud microphone audio without distinct consent. Keep credentials on trusted backend/main process; use ephemeral tokens if direct client access.

## Architecture
1. Local AEC + VAD + streaming ASR, commit only finalized speech; independently detect credible barge-in.
2. Persistent conversation transport, bounded context, idle close, session resumption, GoAway handling. Serial turns. No speculative auto-replay of already-sent requests.
3. Stream confirmed Vietnamese clauses to Native Q8, cancel queued audio and generation IDs together. FP32 C fallback. Keep Live2D and actual played-text history distinct from generated text.
4. Route tasks requiring long reasoning/tools to existing Gemini path, not every turn. No parallel requests by default; avoid duplicate cost and actions.
5. Local metrics only: VAD end, ASR final, first transcript, first speakable clause, first actual audio, stop-to-silence, underruns; no transcript logs in metrics.
6. Release idle workers; no always-on listening unless user enables it.

## Promotion gate (targets, not achieved)
At least 30 identical short/medium Vietnamese turns per route (warm and cold separated); report p50/p95 actual end-of-speech-to-audible, interruption-to-silence, WER, underruns, cost and RAM. Target warm p50 <=2s and p95 <=3s; no regression in intelligibility or loss of user utterances. Real microphone/headphone/speaker checks and disconnect/reconnect tests required. Do not promote based on TTFT alone.
Coordinator tests simulate events and clocks; not real sockets, audio or microphone. Live-to-local synthesis probe was blocked by execution tool; do not bypass.
Docs: https://aistudio.google.com/docs/live-api/capabilities ; https://aistudio.google.com/docs/live-api/best-practices ; https://aistudio.google.com/docs/pricing .
