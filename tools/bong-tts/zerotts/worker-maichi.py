import base64
import io
import json
import queue
import sys
import threading
import time

# Electron sends UTF-8 NDJSON; redirected Windows pipes otherwise default to CP1252.
sys.stdin.reconfigure(encoding="utf-8", errors="strict")
sys.stdout.reconfigure(encoding="utf-8", errors="strict")

import numpy as np
import soundfile as sf
from zerotts import ZeroTTS, normalize_vi_text
from zerotts.chunking import chunk_text, clean_segment_punctuation, normalize_punctuation

# Only select a locally verified INT8 model. Keep Mai Chi C and FP32 recovery.
from pathlib import Path
import os

def load_model():
    if os.environ.get("BONG_MAICHI_PROFILE") == "native-q8":
        try:
            from maichi_native import NativeMaiChi
            return NativeMaiChi(Path(__file__).resolve().parent), "native-q8-cfg1"
        except Exception as exc:
            print("Native startup failed: " + type(exc).__name__, file=sys.stderr, flush=True)
            # Restore the approved voice, not another unverified engine.
    if os.environ.get("BONG_MAICHI_PROFILE") == "int8-experiment":
        candidate = Path(__file__).resolve().parent / "model-int8-candidate"
        manifest = json.loads((candidate / "bong-int8-validated.json").read_text(encoding="utf-8"))
        names = {"text_encoder.onnx", "prefix_step.onnx", "local_frame_decode.onnx"}
        if manifest.get("format") != "bong-int8-v1" or manifest.get("voice") != "maichi" or manifest.get("cfg") != 1.5 or {g["file"] for g in manifest["graphs"]} != names or not all((candidate / "onnx" / g["file"]).stat().st_size == g["bytes"] for g in manifest["graphs"]):
            raise ValueError("Invalid experimental INT8 assets")
        from maichi_cpu import load_fast_cpu_model
        model, cached = load_fast_cpu_model(candidate, threads=2)
        return model, "int8-experiment-cache"+str(cached)
    # Quality-first default: original unquantized ZeroTTS Mai Chi C.
    return ZeroTTS.from_pretrained("zeroweight-ai/ZeroTTS", local_files_only=True), "fp32-original-cfg15"

model, model_profile = load_model()
voice_cfg = 1.0 if model_profile == "native-q8-cfg1" else 1.5
pending = queue.Queue()
events = {}
lock = threading.Lock()

def read_commands():
    for raw in sys.stdin:
        try:
            job = json.loads(raw)
            job_id = int(job["id"])
            with lock:
                if job.get("type") == "cancel":
                    if job_id in events:
                        events[job_id].set()
                    continue
                event = threading.Event()
                events[job_id] = event
            pending.put((job, event))
        except Exception:
            continue
    with lock:
        for event in events.values():
            event.set()
    pending.put(None)

def encode(audio):
    data = io.BytesIO()
    sf.write(data, audio.reshape(-1), model.sample_rate, format="WAV")
    return base64.b64encode(data.getvalue()).decode("ascii")

threading.Thread(target=read_commands, daemon=True).start()
print(json.dumps({"type": "ready", "voice": "maichi", "profile": model_profile}), flush=True)
while True:
    item = pending.get()
    if item is None:
        break
    job, cancelled = item
    job_id = int(job["id"])
    try:
        text = str(job["text"])
        if not text.strip() or len(text) > 900:
            raise ValueError("Unsupported speech length")
        if cancelled.is_set():
            raise InterruptedError()
        t0 = time.monotonic()
        normalized = normalize_vi_text(text)
        segments = [clean_segment_punctuation(x) for x in chunk_text(normalize_punctuation(normalized), max_chunk_sec=12)]
        segments = [segment for segment in segments if segment]
        if not segments:
            raise ValueError("No speakable Vietnamese text")
        if job.get("stream"):
            for segment in segments:
                if cancelled.is_set():
                    raise InterruptedError()
                if model_profile == "fp32-original-cfg15":
                    # A stream request can arrive just before startup fallback.
                    audio = model.synthesize(segment, voice="maichi", cfg_scale=1.5)
                    if cancelled.is_set():
                        raise InterruptedError()
                    if audio.size:
                        print(json.dumps({"type": "chunk", "id": job_id, "audioBase64": encode(audio)}), flush=True)
                    continue
                stream = model.synthesize_stream(segment, voice="maichi", cfg_scale=voice_cfg, first_chunk_frames=4, max_chunk_frames=16)
                try:
                    for audio in stream:
                        if cancelled.is_set():
                            raise InterruptedError()
                        if audio.size:
                            print(json.dumps({"type": "chunk", "id": job_id, "audioBase64": encode(audio)}), flush=True)
                finally:
                    stream.close()
            result = {"type": "result", "id": job_id, "ok": True}
        else:
            parts = []
            for segment in segments:
                if cancelled.is_set():
                    raise InterruptedError()
                parts.append(model.synthesize(segment, voice="maichi", cfg_scale=voice_cfg).reshape(-1))
            if cancelled.is_set():
                raise InterruptedError()
            result = {"type": "result", "id": job_id, "ok": True, "audioBase64": encode(np.concatenate(parts))}
        result["elapsedMs"] = round((time.monotonic() - t0) * 1000)
        print(json.dumps(result), flush=True)
    except Exception as exc:
        print(json.dumps({"type": "result", "id": job_id, "ok": False, "error": type(exc).__name__}), flush=True)
    finally:
        with lock:
            events.pop(job_id, None)
