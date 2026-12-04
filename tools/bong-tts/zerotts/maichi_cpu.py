from pathlib import Path
import json
import onnxruntime as ort

def load_fast_cpu_model(root, threads=2, use_cache=True):
    """Use bounded, non-spinning per-session pools. Cache is optional and local."""
    from zerotts import ZeroTTS
    root=Path(root).resolve()
    cache=root/"ort-cpu-cache-v1"
    records={}
    if use_cache:
        try:
            m=json.loads((cache/"manifest.json").read_text(encoding="utf-8"))
            if m.get("format")=="bong-ort-cache-v1" and m.get("ort")==ort.__version__:
                records={g["source"]:g for g in m["entries"]}
        except (OSError,ValueError,KeyError,TypeError):
            pass
    original=ort.InferenceSession
    cache_count=0
    def session(file,sess_options=None,providers=None,**kwargs):
        nonlocal cache_count
        p=Path(file).resolve()
        def options(cached=False):
            o=ort.SessionOptions()
            o.intra_op_num_threads=1 if "codec" in p.parts else threads
            o.inter_op_num_threads=1
            o.add_session_config_entry("session.intra_op.allow_spinning","0")
            o.add_session_config_entry("session.inter_op.allow_spinning","0")
            o.graph_optimization_level=ort.GraphOptimizationLevel.ORT_DISABLE_ALL if cached else ort.GraphOptimizationLevel.ORT_ENABLE_ALL
            return o
        try:
            rel=p.relative_to(root).as_posix()
            g=records.get(rel)
            if g:
                q=cache/g["cache"]
                if q.parent==cache and q.suffix==".ort" and p.stat().st_size==g["source_bytes"] and p.stat().st_mtime_ns==g["source_mtime"] and q.stat().st_size==g["cache_bytes"]:
                    s=original(str(q),sess_options=options(True),providers=["CPUExecutionProvider"],**kwargs)
                    cache_count+=1
                    return s
        except Exception:
            # A stale or incompatible local cache must not prevent startup.
            pass
        return original(str(p),sess_options=options(),providers=["CPUExecutionProvider"],**kwargs)
    # Model construction is synchronous and occurs before the worker starts threads.
    ort.InferenceSession=session
    try:
        model=ZeroTTS.from_pretrained(str(root),local_files_only=True,intra_op_num_threads=threads,codec_intra_op_num_threads=1)
    finally:
        ort.InferenceSession=original
    return model, cache_count
