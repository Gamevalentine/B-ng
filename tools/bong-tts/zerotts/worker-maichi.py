import base64
import io
import json
import sys
import time

import soundfile as sf

import numpy as np
from zerotts import ZeroTTS, normalize_vi_text
from zerotts.chunking import chunk_text, clean_segment_punctuation, normalize_punctuation

# All model files and temp files live on E:, with no network at inference time.
model = ZeroTTS.from_pretrained("zeroweight-ai/ZeroTTS")
print(json.dumps({"type": "ready", "voice": "maichi"}), flush=True)

for raw in sys.stdin:
    try:
        job = json.loads(raw)
        job_id = int(job["id"])
        text = str(job["text"])
        if not text.strip() or len(text) > 900:
            raise ValueError("Unsupported speech length")
        t0 = time.monotonic()
        # Match Mai Chi's user-preferred C reference sample.
        normalized = normalize_vi_text(text)
        segments = [clean_segment_punctuation(x) for x in chunk_text(normalize_punctuation(normalized), max_chunk_sec=12)]
        parts = [model.synthesize(segment, voice='maichi', cfg_scale=1.5).reshape(-1) for segment in segments if segment]
        if not parts:
            raise ValueError('No speakable Vietnamese text')
        audio = np.concatenate(parts)
        data = io.BytesIO()
        sf.write(data, audio.reshape(-1), model.sample_rate, format="WAV")
        encoded = base64.b64encode(data.getvalue()).decode("ascii")
        print(json.dumps({"type": "result", "id": job_id, "ok": True,
                          "elapsedMs": round((time.monotonic() - t0) * 1000),
                          "audioBase64": encoded}), flush=True)
    except Exception as exc:
        print(json.dumps({"type": "result", "id": job.get("id") if "job" in locals() else None,
                          "ok": False, "error": type(exc).__name__}), flush=True)
