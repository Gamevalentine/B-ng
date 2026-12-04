import base64
import io
import json
import os
from pathlib import Path
import sys
import time

import numpy as np
import soundfile as sf
from zerotts import ZeroTTS, normalize_vi_text
from zerotts.chunking import chunk_text, clean_segment_punctuation, normalize_punctuation

# In an installer the model is shipped next to the worker; never download
# a different revision during a conversation.
model_dir = os.environ.get("BONG_MAICHI_MODEL_DIR")
if model_dir:
    model = ZeroTTS.from_pretrained(Path(model_dir), local_files_only=True)
else:
    model = ZeroTTS.from_pretrained(
        "zeroweight-ai/ZeroTTS",
        revision="c2bfbd67dc648cac455077333f7cf5c18a2e3bb4",
        local_files_only=True,
    )
print(json.dumps({"type": "ready", "voice": "maichi"}), flush=True)

for raw in sys.stdin:
    job_id = None
    try:
        job = json.loads(raw)
        job_id = int(job["id"])
        text = job["text"]
        if not isinstance(text, str) or not text.strip() or len(text) > 900:
            raise ValueError("Unsupported speech length")
        t0 = time.monotonic()
        normalized = normalize_vi_text(text)
        segments = [clean_segment_punctuation(x) for x in chunk_text(normalize_punctuation(normalized), max_chunk_sec=12)]
        parts = [model.synthesize(segment, voice="maichi", cfg_scale=1.5).reshape(-1) for segment in segments if segment]
        if not parts:
            raise ValueError("No speakable Vietnamese text")
        audio = np.concatenate(parts)
        if not np.isfinite(audio).all() or not audio.size:
            raise ValueError("Invalid audio")
        data = io.BytesIO()
        sf.write(data, audio.reshape(-1), model.sample_rate, format="WAV")
        print(json.dumps({"type": "result", "id": job_id, "ok": True,
                          "elapsedMs": round((time.monotonic() - t0) * 1000),
                          "audioBase64": base64.b64encode(data.getvalue()).decode("ascii")}), flush=True)
    except Exception as exc:
        print(json.dumps({"type": "result", "id": job_id, "ok": False,
                          "error": type(exc).__name__}), flush=True)
