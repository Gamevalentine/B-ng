Native Q8 experiment (not production)

Upstream revision 319c3e07c8575c1e38617f07c773ec76a780a1f1; clone recursively. On MinGW, guard the fmemopen buffer loader with !defined(_WIN32) instead of !defined(_MSC_VER). Copy bong-stream-probe.cpp to cpp/test and add to CMakeLists.txt: add_executable(bong-stream-probe test/bong-stream-probe.cpp) and target_link_libraries(bong-stream-probe PRIVATE zerotts). Build Release with GGML_OPENMP=OFF and GGML_NATIVE=ON. Tested LLVM-MinGW 20260616. Use official Q8 GGUF and local ZeroTTS model assets. Run benchmark.py --help for options. CFG 1.0 only; keep Mai Chi C (CFG 1.5) unchanged. First decoded PCM is not actual speaker playback; min_play_start_s is theoretical.

Results on i5-1135G7, 2 threads: startup 4.483s; first PCM 0.342/0.332/0.438/0.609s; total 0.928/1.206/2.825/5.770s; audio 1.44/1.92/4.24/8.08s; RTF 0.644/0.628/0.666/0.714. No listening comparison or production integration yet.
