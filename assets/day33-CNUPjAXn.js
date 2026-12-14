var e={day:33,phase:5,title:`GPU and VRAM`,tagline:`How a GPU runs an LLM: memory bandwidth versus compute, what fills VRAM, reading nvidia-smi, estimating whether a model fits, and the context limits that silently cut your prompt.`,estimatedMinutes:130,objectives:[`Explain why LLM decode is limited by memory bandwidth and prefill by compute, and confirm it with GPU counters.`,`Account for VRAM: weights, KV cache, runtime buffers and other processes, and compare an estimate with what the server reports.`,`Use nvidia-smi to read memory, utilisation, clocks and temperature, and sample them during a request.`,`Estimate which model, quantisation and context length fit on a given GPU, and how many sequences it can serve.`,`Detect silent prompt truncation when a prompt exceeds the configured context.`],introduction:`Day 30 gave you formulas for KV-cache memory and Day 31 showed what happens when a model does not fit in VRAM. Today you look inside the GPU while it works, using the 4 GB GeForce GTX 1650 in the course laptop and \`nvidia-smi\`.

The measurements answer three practical questions:

- **Where does VRAM go?** llama3.2 3B (Q4_K_M, 2.02 GB file) occupied **2.39 GiB** at a 4,096-token context. nvidia-smi and Ollama agreed to within 0.01 GiB. The desktop and other processes used 134 MiB before any model was loaded.
- **What limits speed?** During decode the GPU's memory controller was busy **58–64%** of the time, while prefill of the same prompt kept it busy only **4–13%**. Decode reads every weight once per token. 43.8 tokens/s × 2.02 GB of weights works out to about **88 GB/s** of effective memory bandwidth.
- **Did the model see the whole prompt?** A 10,434-token prompt sent with \`num_ctx\` 4,096 was cut to **2,050 tokens** without any error in the response. Only the server log said "truncating input prompt".

You will also build a fit table that estimates which Llama models fit on 4, 8, 24 and 80 GB GPUs. You will see why such estimates are only a starting point: the 3B model at an 8K context "fits" on paper, but on Day 31 Ollama still put 8% of it on the CPU.`,whyItExists:`LLM serving is mostly a memory problem. A model's weights and KV cache must sit in GPU memory, and generating each token means streaming those weights through the GPU's memory system. The size of VRAM decides which models you can run and how many users you can serve at once. Memory bandwidth decides how fast each user gets tokens. Compute matters most when processing long prompts.

GPUs are also the most expensive part of an AI system, whether bought or rented by the hour. Engineers who can read nvidia-smi, estimate memory before buying or renting hardware, and recognise offloading and truncation save money and avoid slow, wrong systems.`,problemItSolves:`- **Capacity planning:** estimate weights + KV cache + overhead before choosing a GPU, model and context length.
- **Performance diagnosis:** tell bandwidth-bound decode from compute-bound prefill, and spot CPU offload or thermal throttling.
- **Cost control:** pick the smallest GPU that meets the latency and concurrency target.
- **Correctness:** catch prompts that are silently truncated because they exceed the context window.
- **Operations:** monitor memory, utilisation and temperature on shared GPU machines.`,internalWorking:`#### The GPU as a machine

A GPU has many simple cores grouped into **streaming multiprocessors (SMs)**, a small amount of very fast on-chip memory (registers, shared memory, L2 cache), and **VRAM**: several gigabytes of high-bandwidth memory on the card. The GTX 1650 (Turing architecture) has 4 GB of VRAM on a 128-bit bus and no tensor cores. A data-centre H100 has 80 GB of HBM with 2–3.35 TB/s of bandwidth (depending on the version) and tensor cores for matrix math.

Programs reach the GPU through a compute API. **CUDA** is NVIDIA's own and the most widely used. **Vulkan** is a cross-vendor graphics and compute API. On the course laptop, Ollama's log shows it running the model through its **Vulkan** backend (\`library=Vulkan\`, \`ggml-vulkan.dll\`): its CUDA GPU discovery failed, most likely because driver 462.30 is older than its CUDA libraries need. The model still runs fully on the GPU. Backend choice affects speed and features, not the memory arithmetic below.

#### Two phases, two bottlenecks

- **Prefill** processes all prompt tokens at once as large matrix multiplications. Each weight loaded from VRAM is reused for many tokens, so the arithmetic units are the limit (**compute-bound**). Measured here: 320–547 prompt tokens/s, with the memory controller mostly idle.
- **Decode** produces one token at a time for each sequence. Each weight is read from VRAM and used once per sequence, so the speed of the memory system is the limit (**memory-bandwidth-bound**). An upper bound on decode speed is *bandwidth ÷ bytes read per token*.

This is why batching helps decode (Day 30): one weight read serves many sequences. It is also why quantisation speeds up decode: fewer bytes per weight means fewer bytes to read per token.

#### What fills VRAM

1. **Weights:** parameters × bits per weight ÷ 8. The llama3.2 3B Q4_K_M file is 2.02 GB, about 5.0 bits per weight, because embeddings and some tensors are stored at higher precision.
2. **KV cache:** 2 (K and V) × layers × KV heads × head dimension × bytes per value × tokens × sequences. That is 112 KiB per token for llama3.2 3B in fp16 (Day 30).
3. **Runtime buffers:** activations and the compute graph, typically tens to hundreds of MB.
4. **Everything else on the GPU:** the desktop, browsers and other processes. Here that was 134 MiB before any model was loaded.

The Ollama server log prints this breakdown when it loads a model. For llama3.2 3B at a 4,096-token context it showed **model 1,918 MiB + context (KV cache) 448 MiB + compute 76 MiB = 2,442 MiB** on the GPU. That matches the formula exactly (112 KiB × 4,096 = 448 MiB). Another 308 MiB of weights stayed memory-mapped on the host (\`CPU_Mapped\`). The log also showed that Ollama keeps a **minimum reserve of 457 MiB** free, leaving only **3.1 GiB available** for models on this 4 GiB card.

When the total exceeds VRAM, a runtime either refuses to load, offloads layers to the CPU (Ollama, much slower) or pre-allocates a fixed fraction and rejects requests that do not fit (vLLM, Day 34).

#### Reading nvidia-smi

\`nvidia-smi --query-gpu=memory.used,utilization.gpu,utilization.memory,clocks.sm,temperature.gpu --format=csv\` returns machine-readable counters:

- \`utilization.gpu\` is the share of time *any* kernel was running, not how much of the GPU was busy.
- \`utilization.memory\` is the share of time the memory controller was reading or writing.
- Falling SM clocks at high temperature mean **thermal throttling**, which matters on laptops.

#### Context limits and truncation

The KV cache is allocated for \`num_ctx\` tokens. When a prompt does not fit, Ollama keeps only part of it and drops the rest without returning an error (the log line includes \`keep=4\`, the number of tokens always kept from the start). In this version, a 10,434-token prompt was cut to 2,050 tokens at \`num_ctx\` 4,096 and to 4,098 at 8,192. Always compare \`prompt_eval_count\` with your own token count.`,architecture:{overview:`Where data moves during one decode step on the course GPU.`,diagram:`
   VRAM 4 GiB (GDDR, 128-bit bus)                       GPU chip (Turing, no tensor cores)
  ┌────────────────────────────────────┐   ~88 GB/s     ┌──────────────────────────────┐
  │ weights 1918 MiB (read every token)│ ─────────────> │ SM SM SM SM ...              │
  │ KV cache 448 MiB @ 4K ctx          │ <────────────> │ registers / shared mem / L2  │
  │ compute buffer 76 MiB              │                └──────────────────────────────┘
  │ desktop + other apps 134 MiB       │                   prefill: compute-bound
  │ Ollama reserve ~457 MiB + free     │                   decode : bandwidth-bound
  └────────────────────────────────────┘
          ^ PCIe (load weights once; CPU-offloaded layers cross it every token)
          │
   system RAM 8 GB + CPU (layers that did not fit run here, much slower)`,steps:[`Loading copies the weights from disk over PCIe into VRAM once.`,`Prefill pushes all prompt tokens through every layer as large matrix multiplications, so compute sets the speed.`,`Each decode step reads all the weights and the sequence's KV cache from VRAM to produce one token, so bandwidth sets the speed.`,`If some layers live in system RAM, every token also waits for the CPU, and speed falls sharply.`]},terminology:[{term:`VRAM`,definition:`Memory on the GPU card; holds weights, KV cache and buffers. Its size limits model and context size.`},{term:`Memory bandwidth`,definition:`Bytes per second the GPU can read from VRAM; the main limit on decode speed.`},{term:`SM (streaming multiprocessor)`,definition:`A GPU building block containing many cores, registers and shared memory.`},{term:`Tensor cores`,definition:`Units specialised for matrix multiply-accumulate at low precision; present on RTX and data-centre GPUs, absent on the GTX 1650.`},{term:`Compute-bound vs memory-bound`,definition:`Whether arithmetic throughput or data movement limits a workload; prefill is usually the first and decode the second.`},{term:`Arithmetic intensity`,definition:`Operations performed per byte moved from memory; low intensity means the workload is memory-bound.`},{term:`Thermal throttling`,definition:`Lowering clock speeds to stay within temperature or power limits, which reduces performance.`}],realWorldExamples:[`Choosing an 80 GB H100 instead of two smaller GPUs because a 70B model in 8-bit needs about 75 GB with its KV cache.`,`Serving an 8B model on a 24 GB GPU and sizing the maximum batch from the memory left for KV cache.`,`Diagnosing a slow deployment that turned out to be partly offloaded to the CPU after the context length was raised.`,`Monitoring GPU memory and temperature on a shared inference node to catch leaks and throttling.`],cppBridge:"A GPU is a coprocessor with its own memory, and the C++ ideas you already use apply directly:\n\n- **Two address spaces.** Host memory (`new`, `malloc`) and device memory (`cudaMalloc`) are separate. Data moves across PCIe with `cudaMemcpy`. Loading a model is a large host-to-device copy, and CPU-offloaded layers cross PCIe on every token, which is why offload is so slow.\n- **Kernels are functions run by thousands of threads.** A CUDA kernel is C++ (`__global__ void matvec(...)`) launched over a grid of thread blocks. Decode is essentially a matrix-vector product per layer, with low arithmetic intensity.\n- **The roofline model.** As with CPU code limited by cache misses, a GPU kernel is limited either by FLOPs or by bytes moved. Divide operations by bytes to find out which. Matrix-vector work (decode) is far below the ridge point, so it is memory-bound.\n- **Memory-access patterns matter.** Coalesced access, where neighbouring threads read neighbouring addresses, is the GPU version of cache-friendly iteration over a contiguous `std::vector`.\n- **Backends.** llama.cpp implements the same operations several times, as CUDA kernels, Vulkan compute shaders, Metal and CPU code, behind one interface: a classic C++ strategy pattern. That is how Ollama could fall back to Vulkan on this machine.\n- **Tooling.** Engines such as llama.cpp, vLLM and TensorRT-LLM are C++ with CUDA (and other) kernels. Nsight Systems and Nsight Compute are the GPU equivalents of a profiler like perf or VTune.",implementation:"Measure your own GPU:\n\n1. Run `nvidia-smi` and note the GPU model, total memory, driver version and the memory already in use before you load anything.\n2. Run `python gpu_probe.py` with Ollama running. It loads each model, compares nvidia-smi with Ollama's own report, and samples utilisation every 0.2 s during prefill and decode.\n3. Compute the effective bandwidth (decode tokens/s × weight bytes) and compare it with your GPU's published memory bandwidth.\n4. Run `python truncation.py` and compare `prompt_eval_count` with the prompt you sent. Look for \"truncating input prompt\" in the Ollama server log (`%LOCALAPPDATA%\\Ollama\\server.log` on Windows).\n5. Run `python fit_table.py`, add your own GPU to `GPUS`, and check the estimate against `/api/ps` for a model you can load.",codeExamples:[{id:`gpu-probe`,title:`gpu_probe.py — VRAM, utilisation and effective bandwidth`,language:`python`,code:`"""What the GPU is doing: VRAM per model, utilisation during prefill and decode, and effective memory bandwidth."""
import subprocess
import threading
import time

import httpx

FIELDS = "memory.used,utilization.gpu,utilization.memory,clocks.sm,clocks.mem,temperature.gpu"
http = httpx.Client(base_url="http://127.0.0.1:11434", timeout=600)


def smi(fields=FIELDS):
    out = subprocess.run(["nvidia-smi", f"--query-gpu={fields}", "--format=csv,noheader,nounits"],
                         capture_output=True, text=True, check=True).stdout
    return [float(x) if x.strip().replace(".", "").isdigit() else x.strip() for x in out.split(",")]


def sample(stop, rows):
    while not stop.is_set():
        rows.append((time.perf_counter(), *smi()))
        time.sleep(0.2)


def unload_all():
    for m in http.get("/api/ps").json()["models"]:
        http.post("/api/generate", json={"model": m["name"], "keep_alive": 0})
    time.sleep(2)


print("GPU:", *(smi("name,memory.total,clocks.max.sm,clocks.max.mem")))
sizes = {m["name"]: m["size"] for m in http.get("/api/tags").json()["models"]}
long_prompt = "Summarise these log lines in one sentence:\\n" + "\\n".join(
    f"2026-12-13T10:{i % 60:02d}:00 api-{i % 7} GET /orders/{i} 200 {40 + i % 90}ms" for i in range(400))

for model in ("llama3.2:1b", "llama3.2:latest"):
    unload_all()
    base = smi("memory.used")[0]
    http.post("/api/generate", json={"model": model, "prompt": "hi", "stream": False,
                                     "options": {"num_ctx": 4096, "num_predict": 1}})
    ps = next(m for m in http.get("/api/ps").json()["models"] if m["name"] == model)
    used = smi("memory.used")[0]
    print(f"\\n{model}: weights file {sizes[model] / 2**30:.2f} GiB | Ollama size_vram {ps['size_vram'] / 2**30:.2f} GiB"
          f" | nvidia-smi {base:.0f} -> {used:.0f} MiB (+{(used - base) / 1024:.2f} GiB)")

    rows, stop = [], threading.Event()
    t = threading.Thread(target=sample, args=(stop, rows))
    t.start()
    r = http.post("/api/generate", json={"model": model, "prompt": long_prompt, "stream": False,
                                         "options": {"num_ctx": 4096, "num_predict": 300, "temperature": 0}}).json()
    stop.set()
    t.join()
    end = time.perf_counter()
    decode_start = end - r["eval_duration"] / 1e9
    prefill = [row for row in rows if row[0] < decode_start]
    decode = [row for row in rows if row[0] >= decode_start + 0.3]
    for name, part in (("prefill", prefill), ("decode", decode)):
        if part:
            print(f"  {name:7}: {len(part):3d} samples | GPU util avg {sum(p[2] for p in part) / len(part):5.1f}% | "
                  f"memory-controller util avg {sum(p[3] for p in part) / len(part):5.1f}% | "
                  f"SM clock max {max(p[4] for p in part):.0f} MHz")
    tps = r["eval_count"] / (r["eval_duration"] / 1e9)
    print(f"  prompt {r['prompt_eval_count']} tokens at {r['prompt_eval_count'] / (r['prompt_eval_duration'] / 1e9):.0f} tok/s,"
          f" decode {r['eval_count']} tokens at {tps:.1f} tok/s")
    print(f"  effective bandwidth during decode ~ {tps:.1f} tok/s x {sizes[model] / 1e9:.2f} GB weights"
          f" = {tps * sizes[model] / 1e9:.0f} GB/s")
    print(f"  max temperature {max(row[6] for row in rows):.0f} C")
unload_all()
print("\\nafter unload:", smi("memory.used")[0], "MiB used")`,walkthrough:[{lines:`8-15`,text:`Query nvidia-smi in CSV form, without units, and convert the numbers to floats.`},{lines:`18-21`,text:`A background thread samples memory, utilisation, clocks and temperature every 0.2 s while a request runs.`},{lines:`24-27`,text:`Unload every model so each measurement starts from an empty GPU.`},{lines:`35-43`,text:`Load a model with a 4,096-token context and compare the nvidia-smi increase with Ollama's size_vram.`},{lines:`45-60`,text:`Send a long prompt, then split the samples into prefill and decode using the decode duration that Ollama reports, skipping the first 0.3 s of decode.`},{lines:`61-66`,text:`Print prompt and decode speed, and estimate effective bandwidth as tokens per second × bytes of weights read per token.`}],runNote:`Real run (GTX 1650 4 GB, driver 462.30, Ollama 0.40.22 on its Vulkan backend). Max clocks 1,785 MHz SM and 6,001 MHz memory; 134 MiB in use with no model loaded. llama3.2:1b (Q8_0, 1.32 GB file): +1.42 GiB in nvidia-smi vs 1.41 GiB size_vram. Prefill 547 tok/s with GPU util 35% and memory-controller util 4.2%; decode 63.6 tok/s with GPU util 85.7% and memory util 58.5%; ~84 GB/s effective. llama3.2 3B (Q4_K_M, 2.02 GB): +2.39 GiB in both. Prefill 320 tok/s, GPU util 80.5%, memory util 12.7%; decode 43.8 tok/s, GPU util 90.2%, memory util 64.0%; ~88 GB/s effective. Max temperature 64 °C, no throttling seen. After unloading: back to 134 MiB. The long prompt was truncated to 2,050 tokens (see truncation.py).`},{id:`truncation`,title:`truncation.py — catching a silently shortened prompt`,language:`python`,code:`"""Does a long prompt fit the context window? Ollama truncates silently, so check prompt_eval_count."""
import httpx

http = httpx.Client(base_url="http://127.0.0.1:11434", timeout=600)
lines = [f"2026-12-13T10:{i % 60:02d}:00 api-{i % 7} GET /orders/{i} 200 {40 + i % 90}ms" for i in range(400)]
prompt = "Summarise these log lines in one sentence:\\n" + "\\n".join(lines)
for num_ctx in (4096, 8192):
    r = http.post("/api/generate", json={"model": "llama3.2:1b", "prompt": prompt, "stream": False,
                                         "options": {"num_ctx": num_ctx, "num_predict": 1}}).json()
    print(f"num_ctx {num_ctx}: model saw {r['prompt_eval_count']} prompt tokens")
http.post("/api/generate", json={"model": "llama3.2:1b", "keep_alive": 0})`,walkthrough:[{lines:`5-6`,text:`Build a prompt of 400 log lines, far more than a 4K context.`},{lines:`7-10`,text:`Send it with two context sizes and print how many prompt tokens the model actually processed.`},{lines:`11`,text:`Unload the model to free the GPU.`}],runNote:`Real run: num_ctx 4,096 → the model saw 2,050 prompt tokens; num_ctx 8,192 → 4,098. The responses contained no error. The Ollama server log recorded: msg="truncating input prompt" limit=2050 prompt=10434 keep=4 new=2050 (and limit=4098 for the second run). So about four fifths of the logs never reached the model. In this version, prompts were truncated to about half of num_ctx.`},{id:`fit-table`,title:`fit_table.py — will it fit? (estimates)`,language:`python`,code:`"""Estimate VRAM for model + KV cache, and which GPUs it fits on. Estimates only: check with the real server."""
MODELS = {  # parameters, layers, KV heads, head dim: from each model's published config.json
    "Llama 3.2 3B": (3.21e9, 28, 8, 128),
    "Llama 3.1 8B": (8.03e9, 32, 8, 128),
    "Llama 3.1 70B": (70.6e9, 80, 8, 128),
}
FORMATS = {"fp16": 16, "int8": 8, "Q4_K_M": 4.9}      # average bits per weight (approximate)
GPUS = {"GTX 1650 4GB": 4, "RTX 4060 8GB": 8, "RTX 4090 24GB": 24, "A100/H100 80GB": 80}
OVERHEAD = 1.10                                     # ~10% for runtime buffers and activations


def need_gib(params, layers, kv_heads, head_dim, bits, ctx, seqs, kv_bytes=2):
    weights = params * bits / 8
    kv = 2 * layers * kv_heads * head_dim * kv_bytes * ctx * seqs
    return (weights + kv) * OVERHEAD / 2**30, weights / 2**30, kv / 2**30


print(f"{'model':14} {'format':7} {'weights':>8} {'KV 8K x1':>9} {'total':>7}  fits on")
for name, cfg in MODELS.items():
    for fmt, bits in FORMATS.items():
        total, w, kv = need_gib(*cfg, bits, ctx=8192, seqs=1)
        fits = [g for g, mem in GPUS.items() if total <= mem * 0.95] or ["none (multi-GPU)"]
        print(f"{name:14} {fmt:7} {w:7.1f}G {kv:8.2f}G {total:6.1f}G  {fits[0]}")

print("\\nServing Llama 3.1 8B Q4_K_M on a 24 GB GPU: how many 8K-token sequences at once?")
p, l, h, d = MODELS["Llama 3.1 8B"]
weights = p * FORMATS["Q4_K_M"] / 8 * OVERHEAD
for kv_bytes, label in ((2, "fp16 KV"), (1, "8-bit KV")):
    per_seq = 2 * l * h * d * kv_bytes * 8192
    print(f"  {label}: {(24 * 0.95 * 2**30 - weights) // per_seq:.0f} sequences")`,walkthrough:[{lines:`2-9`,text:`Architecture numbers from each model's published configuration, average bits per weight for three formats, GPU sizes, and a 10% allowance for buffers.`},{lines:`12-15`,text:`Weights = parameters × bits ÷ 8; KV cache = 2 × layers × KV heads × head dimension × bytes × tokens × sequences.`},{lines:`18-23`,text:`For each model and format, estimate memory at an 8K context and report the smallest listed GPU with 5% headroom.`},{lines:`25-30`,text:`Concurrency planning: how many 8K-token sequences fit next to an 8B Q4 model on a 24 GB GPU, with fp16 or 8-bit KV cache.`}],runNote:`Real output (estimates, not measurements): Llama 3.2 3B fp16 7.5G → 8 GB GPU; Q4_K_M 3.0G → GTX 1650 4GB. Llama 3.1 8B fp16 17.6G → 24 GB; Q4_K_M 6.1G → 8 GB. Llama 3.1 70B fp16 147.4G → needs several GPUs; int8 75.1G and Q4_K_M 47.0G → one 80 GB GPU. An 8B Q4 model on a 24 GB GPU leaves room for 17 sequences of 8K tokens with fp16 KV cache, or 35 with 8-bit KV. Compare with reality: on Day 31, the 3B model at 8K context ran only 92% on the 4 GB GPU, although this table says it fits. The log explains why: Ollama keeps a 457 MiB reserve and the desktop uses 134 MiB, so only 3.1 GiB was available for the model. Confirm with the server.`}],exercises:[{title:`Your bandwidth ceiling`,level:`beginner`,task:`Look up your GPU's published memory bandwidth. Divide it by the weight file size of llama3.2 to get a theoretical maximum decode speed, then compare it with your measured decode speed.`,solution:`For a 192 GB/s GPU and a 2.02 GB model the ceiling is about 95 tokens/s; this machine measured 43.8 (about 46% of it). Real kernels also read the KV cache and never reach peak bandwidth, so 40–70% is typical. If you are far below that, check for CPU offload or throttling.`},{title:`Prefill versus decode counters`,level:`intermediate`,task:`Change the prompt length in gpu_probe.py (50, 500 and 2,000 tokens) and record memory-controller utilisation during prefill. What happens as the prompt grows?`,solution:`Longer prompts make prefill a larger matrix multiplication with more reuse per weight read, so GPU utilisation rises while memory-controller utilisation stays low. Very short prompts behave more like decode.`},{title:`Guard against truncation`,level:`intermediate`,task:`Write a wrapper for /api/generate that counts the prompt tokens first (send the prompt with num_predict 0 or use a tokenizer) and refuses or chunks prompts that would exceed the safe limit.`,solution:`Compare the token count with the context minus the output budget. If it is too long, summarise in chunks (map-reduce) or retrieve only relevant parts (RAG). After every call, check prompt_eval_count against the expected count and log a warning if it is lower.`},{title:`Size a deployment`,level:`advanced`,task:`A team needs Llama 3.1 8B for 30 concurrent users with 8K contexts. Use fit_table.py to choose between one 24 GB GPU and one 80 GB GPU, and state your assumptions.`,solution:`At Q4 with fp16 KV, 24 GB holds about 17 such sequences, and 35 with 8-bit KV, if quality is acceptable. An 80 GB GPU holds all 30 at fp16 or even bf16 weights. Validate with the real server (vLLM reports its KV-cache capacity at start-up) and load-test, because not every user needs the full 8K at once.`}],commonMistakes:[`Reading utilization.gpu as "how much of the GPU is used"; it only means a kernel was running.`,`Estimating memory from weights alone and forgetting KV cache, buffers and other processes.`,`Trusting a fit estimate without checking the server's real placement.`,`Sending prompts longer than the context window and not noticing the silent truncation.`,`Benchmarking on a hot laptop without watching clocks and temperature.`,`Assuming a GPU with more compute is faster at decode, when memory bandwidth matters more.`],industryUseCases:[`Choosing GPU types and counts for inference clusters from memory and bandwidth estimates.`,`GPU monitoring with NVIDIA DCGM and Prometheus exporters on Kubernetes nodes.`,`Quantising models to fit cheaper GPUs or to serve more concurrent users.`,`Performance engineering of CUDA kernels in inference engines.`],interviewQuestions:[{question:`Why is LLM decode memory-bandwidth-bound?`,answer:`Each decode step multiplies one new token's vector by every weight matrix, so each weight is read from VRAM and used once per sequence. Arithmetic per byte is tiny, so memory bandwidth limits speed. Batching several sequences reuses each read, which is why it raises throughput.`},{question:`How do you estimate the VRAM needed to serve a model?`,answer:`Weights (parameters × bits ÷ 8) plus KV cache (2 × layers × KV heads × head dimension × bytes × tokens × concurrent sequences) plus runtime overhead of roughly 10–20%. Then subtract memory used by other processes and verify with the serving engine's report.`},{question:`nvidia-smi shows 90% GPU utilisation. Is the GPU fully used?`,answer:`Not necessarily. utilization.gpu is the fraction of time at least one kernel was running. A memory-bound kernel can keep it at 90% while most SMs wait on memory. Use memory-controller utilisation, achieved bandwidth or a profiler to judge efficiency.`},{question:`A summarisation service gives answers that ignore most of the document. What do you check first?`,answer:`Whether the prompt exceeded the context window and was truncated. Compare the prompt token count with the model's processed count (prompt_eval_count in Ollama) and the server logs, then chunk or retrieve instead of sending everything.`}],checkpoint:[`Can you explain why prefill and decode have different bottlenecks, using measured counters?`,`Can you list everything that uses VRAM and estimate each part for a given model?`,`Can you sample nvidia-smi during a request and interpret the numbers?`,`Can you detect and prevent silent prompt truncation?`],summary:[`Decode is bandwidth-bound: about 88 GB/s of effective reads here, with the memory controller busy 58–64% of the time. Prefill is compute-bound.`,`VRAM = weights + KV cache + buffers + other processes; nvidia-smi and Ollama agreed at 2.39 GiB for llama3.2 3B at 4K context.`,`Fit estimates guide hardware choices, but the server's real placement decides.`,`A prompt longer than the context is truncated silently; check prompt_eval_count.`,`Watch clocks and temperature when benchmarking, especially on laptops.`],resources:[{title:`NVIDIA — CUDA Programming Guide`,url:`https://docs.nvidia.com/cuda/cuda-programming-guide/`},{title:`llama.cpp — build options and GPU backends (CUDA, Vulkan, ...)`,url:`https://github.com/ggml-org/llama.cpp/blob/master/docs/build.md`},{title:`NVIDIA — nvidia-smi documentation`,url:`https://docs.nvidia.com/deploy/nvidia-smi/index.html`},{title:`NVIDIA — GPU performance background (math vs memory bound)`,url:`https://docs.nvidia.com/deeplearning/performance/dl-performance-gpu-background/index.html`},{title:`Ollama FAQ — context window and GPU use`,url:`https://docs.ollama.com/faq`}],versionNotes:[`Measured on a GeForce GTX 1650 4 GB (driver 462.30, reporting CUDA 11.2) with Ollama 0.40.22 using its Vulkan backend. The truncation behaviour (keeping about half of num_ctx) is from this Ollama version's logs and may change. Current CUDA 12 builds of PyTorch need a newer driver than 462, which is why this course uses Ollama for GPU work and CPU-only PyTorch elsewhere.`]};export{e as default};