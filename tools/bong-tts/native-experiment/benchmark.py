import json, pathlib, subprocess, time, numpy as np, soundfile as sf
from zerotts import normalize_vi_text
from zerotts.tokenizer import load_tokenizer
from zerotts.codec import MossCodecDecoder
import argparse
parser=argparse.ArgumentParser()
for name in ("model-dir","gguf","exe","output"):
    parser.add_argument("--"+name,type=pathlib.Path,required=True)
args=parser.parse_args()
base=args.model_dir.resolve()
out=args.output.resolve()
out.mkdir(parents=True,exist_ok=False)
exe=args.exe.resolve()
gguf=args.gguf.resolve()
np.load(base/"voices/maichi/voice.npz")["voice_emb"].astype("<f4").tofile(out/"maichi.bin")
t0=time.perf_counter()
tokenizer=load_tokenizer(json.loads((base/"config.json").read_text(encoding="utf8")),base)
codec=MossCodecDecoder(base/"onnx/codec",intra_op_num_threads=1)
p=subprocess.Popen([str(exe),str(gguf),str(out/"maichi.bin"),"2"],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,encoding="utf8",bufsize=1)
try:
    if not json.loads(p.stdout.readline()).get("ready"): raise RuntimeError("not ready")
    print(json.dumps({"startup_s":round(time.perf_counter()-t0,3)}),flush=True)
    texts=["Em đang nghe anh nói đây.","Hôm nay anh có muốn trò chuyện không?","Em sẽ lắng nghe anh và giúp anh tìm ra cách giải quyết tốt nhất cho vấn đề này.","Hôm nay chúng ta sẽ cùng nhau xem lại những công việc cần hoàn thành, sắp xếp thời gian học tập hợp lý, rồi chuẩn bị những thứ cần thiết cho ngày mai."]
    for i,text in enumerate(texts):
        ids=tokenizer(normalize_vi_text(text))
        decoder=codec.streaming_decoder(); parts=[]; frames=[]; samples=0; arrivals=[]; n=4
        t=time.perf_counter();p.stdin.write(" ".join(map(str,ids))+"\n");p.stdin.flush()
        def emit():
            global samples,n
            a=decoder.decode_chunk(np.asarray(frames,dtype=np.int32).T)
            if not np.isfinite(a).all(): raise RuntimeError("bad audio")
            if a.size:
                arrivals.append((time.perf_counter()-t,samples/codec.sample_rate));parts.append(a.reshape(-1));samples+=a.size
            frames.clear();n=min(n*2,16)
        while True:
            line=p.stdout.readline()
            if not line: raise RuntimeError("unexpected native EOF")
            v=json.loads(line)
            if isinstance(v,dict):
                if not v.get("done"):raise RuntimeError(str(v))
                if frames:emit()
                break
            frames.append(v)
            if len(frames)>=n:emit()
        decoder.close()
        audio=np.concatenate(parts);duration=samples/codec.sample_rate;total=time.perf_counter()-t
        sf.write(out/f"native-stream-{i}.wav",audio,codec.sample_rate)
        print(json.dumps({"case":i,"first_s":round(arrivals[0][0],3),"total_s":round(total,3),"audio_s":round(duration,3),"rtf":round(total/duration,3),"min_play_start_s":round(max(a-b for a,b in arrivals),3),"chunks":len(parts)}),flush=True)
finally:
    try:p.stdin.write("QUIT\n");p.stdin.flush();p.wait(timeout=3)
    except Exception:p.kill();p.wait()
