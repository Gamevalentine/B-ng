"""Offline Vietnamese ASR worker. No recording is written to disk."""
import base64, json, sys, pathlib, numpy as np, sherpa_onnx
base = pathlib.Path(sys.argv[1])
r = sherpa_onnx.OfflineRecognizer.from_transducer(
    encoder=str(base/"encoder.int8.onnx"), decoder=str(base/"decoder.onnx"),
    joiner=str(base/"joiner.int8.onnx"), tokens=str(base/"tokens.txt"),
    num_threads=4, sample_rate=16000, feature_dim=80, decoding_method="greedy_search", provider="cpu")
print(json.dumps({"type":"ready"}), flush=True)
for line in sys.stdin:
    req = {}
    try:
        req = json.loads(line)
        pcm = base64.b64decode(req["pcm"], validate=True)
        if not pcm or len(pcm) % 2 or len(pcm) > 1920000:
            raise ValueError("Invalid PCM16")
        s = r.create_stream()
        s.accept_waveform(16000, np.frombuffer(pcm, dtype="<i2").astype(np.float32)/32768)
        r.decode_stream(s)
        print(json.dumps({"id":req["id"],"text":s.result.text}, ensure_ascii=True),flush=True)
    except Exception:
        print(json.dumps({"id":req.get("id") if isinstance(req,dict) else None,"error":"Recognition failed"}),flush=True)
