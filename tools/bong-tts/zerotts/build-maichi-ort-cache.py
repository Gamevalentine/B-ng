import gc, json, os, pathlib, time
import onnxruntime as ort
root=pathlib.Path(__file__).resolve().parent / "model-int8-candidate"
cache=root/"ort-cpu-cache-v1"
if cache.exists():
    raise RuntimeError("Cache exists; will not overwrite")
cache.mkdir()
entries=[]
files=[root/"onnx"/name for name in ["prefix_step.onnx","local_frame_decode.onnx","text_encoder.onnx"]]
files += sorted((root/"onnx"/"codec").glob("*.onnx"))
for src in files:
    t=time.perf_counter()
    options=ort.SessionOptions()
    options.intra_op_num_threads=2
    options.inter_op_num_threads=1
    options.add_session_config_entry("session.intra_op.allow_spinning","0")
    options.add_session_config_entry("session.inter_op.allow_spinning","0")
    options.graph_optimization_level=ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    out=cache/(src.stem+".ort")
    options.optimized_model_filepath=str(out)
    options.add_session_config_entry("session.save_model_format","ORT")
    s=ort.InferenceSession(str(src),sess_options=options,providers=["CPUExecutionProvider"])
    del s
    gc.collect()
    if not out.is_file() or out.stat().st_size<1000:
        raise RuntimeError("No optimized model: "+src.name)
    entries.append({"source":src.relative_to(root).as_posix(),"source_bytes":src.stat().st_size,"source_mtime":src.stat().st_mtime_ns,"cache":out.name,"cache_bytes":out.stat().st_size})
    print(json.dumps({"built":src.name,"sec":round(time.perf_counter()-t,2),"MB":round(out.stat().st_size/1e6,2)}),flush=True)
(cache/"manifest.json").write_text(json.dumps({"format":"bong-ort-cache-v1","ort":ort.__version__,"entries":entries},indent=2),encoding="utf-8")
print("CACHE_COMPLETE",flush=True)
