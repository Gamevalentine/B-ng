"""Experimental native Q8 speech backend. CFG 1.0 only."""
import json
from pathlib import Path
import subprocess
import numpy as np
from zerotts.tokenizer import load_tokenizer
from zerotts.codec import MossCodecDecoder

class NativeMaiChi:
    def __init__(self, root):
        root = Path(root)
        native = root / "native-q8"
        base = root / "model-int8-candidate"
        self.tokenizer = load_tokenizer(json.loads((base / "config.json").read_text(encoding="utf-8")), base)
        self.codec = MossCodecDecoder(base / "onnx/codec", intra_op_num_threads=1)
        self.sample_rate = self.codec.sample_rate
        self.args = [str(native / "bong-stream-probe.exe"), str(native / "zerotts-q8_0.gguf"), str(native / "maichi.bin"), "2"]
        self.process = None
        self.start()

    def start(self):
        self.close()
        p = subprocess.Popen(self.args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8", bufsize=1, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        self.process = p
        try:
            if not json.loads(p.stdout.readline()).get("ready"):
                raise RuntimeError("Native startup failed")
        except Exception:
            self.close()
            raise

    def close(self):
        p, self.process = self.process, None
        if p is not None:
            if p.poll() is None:
                p.kill()
            p.wait(timeout=5)
            p.stdin.close()
            p.stdout.close()

    def synthesize_stream(self, text, **kwargs):
        if self.process is None or self.process.poll() is not None:
            self.start()
        p = self.process
        decoder = self.codec.streaming_decoder()
        frames = []
        n = 4
        done = False
        try:
            p.stdin.write(" ".join(map(str, self.tokenizer(text))) + "\n")
            p.stdin.flush()
            while True:
                line = p.stdout.readline()
                if not line:
                    raise RuntimeError("Native stream ended early")
                value = json.loads(line)
                if isinstance(value, dict):
                    if not value.get("done"):
                        raise RuntimeError("Native inference failed")
                    if frames:
                        yield decoder.decode_chunk(np.asarray(frames, dtype=np.int32).T)
                    done = True
                    break
                frames.append(value)
                if len(frames) >= n:
                    yield decoder.decode_chunk(np.asarray(frames, dtype=np.int32).T)
                    frames.clear()
                    n = min(n * 2, 16)
        finally:
            decoder.close()
            if not done:
                self.close()

    def synthesize(self, text, **kwargs):
        return np.concatenate([a.reshape(-1) for a in self.synthesize_stream(text, **kwargs)])
