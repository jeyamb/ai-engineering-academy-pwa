var e={day:30,phase:5,title:`LLM Inference Architecture`,tagline:`What happens between a request and the last token: prefill and decode, the KV cache, batching, queueing, and the numbers that decide latency, throughput and memory.`,estimatedMinutes:150,objectives:[`Explain the two phases of LLM inference — prefill and decode — and which resources limit each.`,`Measure time to first token, prefill speed, decode speed and prefix-cache effects on a real model.`,`Compute KV-cache and weight memory from a model's configuration and relate them to GPU capacity.`,`Measure latency and throughput under concurrent load, and explain queueing and saturation.`,`Explain static versus continuous batching and why serving engines batch at the token level.`],introduction:`Phase 5 moves from building AI applications to **running** them: inference servers, local models, containers, GPUs, serving engines, Kubernetes and monitoring. It starts with the mechanics every later day depends on: what an inference server does with a request.

A generation request has two phases:

1. **Prefill:** the whole prompt is processed in one parallel pass, producing the **KV cache** (the attention keys and values for every prompt token) and the first output token. It is compute-heavy, and its cost grows with prompt length.
2. **Decode:** one token at a time, each step reading the entire model weights and the KV cache from GPU memory. It is **memory-bandwidth bound**, so its speed is roughly constant per token, regardless of how hard the arithmetic is.

Today you measure these on the course machine — a GeForce GTX 1650 with 4 GB of VRAM, running llama3.2 (3.2B parameters, Q4_K_M) in Ollama:

- decode at about **43–48 tokens/s**; prefill at about **150–390 tokens/s** for fresh prompts;
- a 2,797-token prompt took **7.3 s** to the first token — and **0.21 s** when sent again, thanks to the prefix cache;
- under load, throughput rose from 24.8 to about **44 tokens/s** and then stayed there, while median latency rose from 3.0 s to 7.6 s: one decode stream, saturated, with requests waiting in a queue.

A small simulation then shows what real serving engines do instead: **continuous batching**, which doubled throughput and cut median latency by more than half compared with static batching in the same model of the GPU.`,whyItExists:`Every design decision in an AI product — which model, which hardware, how many users per GPU, which context length, streaming or not — is an inference-economics decision. Without understanding prefill, decode, KV-cache memory and batching, teams buy the wrong GPUs, promise latencies they cannot meet, or set context lengths that silently cap concurrency.

Inference architecture is also where AI engineering meets classic systems engineering: queues, saturation, memory budgets and throughput-versus-latency trade-offs. The same few numbers — prefill speed, decode speed, KV bytes per token — explain most performance surprises you will meet in production.`,problemItSolves:`- **Latency budgets:** knowing that time to first token is driven by prefill (prompt length) and total time by decode (output length).
- **Capacity planning:** KV-cache memory per token and per sequence determines how many concurrent users fit on a GPU.
- **Cost:** batching multiplies tokens per GPU-second, which is where serving cost is decided.
- **Diagnosis:** distinguishing a slow model from a saturated queue.`,internalWorking:`#### Prefill and decode

For a transformer with \`L\` layers, each token produces a key and a value vector per layer and per KV head. **Prefill** computes them for all prompt tokens at once — large matrix multiplications that use the GPU's compute well. **Decode** generates one token per step; each step must read all weights (about 1.7 GiB here) plus the growing KV cache. A GPU's memory bandwidth divided by the bytes read per step gives a rough ceiling on single-stream decode speed — which is why decode speed is nearly independent of prompt content and why smaller (quantised) weights decode faster.

#### The KV cache

Per token: \`2 (K and V) × layers × kv_heads × head_dim × bytes\`. For llama3.2: \`2 × 28 × 8 × 128 × 2 bytes = 112 KiB\` at fp16. A 4,096-token sequence needs 0.44 GiB; the model's maximum 131,072 tokens would need 14 GiB — far more than the weights. **Grouped-query attention** (8 KV heads for 24 query heads here) already cuts this by 3×. Serving engines manage KV memory in pages (PagedAttention, Day 34) and reuse it across requests with the same prefix (**prefix caching**), which is what made the repeated prompt fast today.

#### Latency metrics

- **TTFT** (time to first token): queueing + prefill. Users perceive it as responsiveness.
- **TPOT / ITL** (time per output token, inter-token latency): decode speed per stream.
- **End-to-end latency:** TTFT + output tokens × TPOT.
- **Throughput:** total output tokens per second across all requests — what determines cost.

#### Queueing and batching

A server that decodes one sequence at a time saturates at its single-stream speed: extra concurrent requests only wait. In today's log, Ollama used a single slot (\`id 0\`), so throughput levelled at about 44 tokens/s for 2, 4 and 8 concurrent clients, while latency grew with queue length. (The rise from 1 to 2 clients came from removing idle gaps between requests, not from parallel decoding.)

**Batching** runs several sequences in one decode step. Because a step is dominated by reading the weights, adding a sequence costs little, so throughput rises almost linearly until compute or KV memory runs out. **Static batching** waits until the whole batch finishes before admitting new requests — short requests wait for the longest one. **Continuous (in-flight) batching** admits and retires sequences at every step, keeping the batch full.`,architecture:{overview:`An inference server: requests are queued, scheduled into a batch, and processed in prefill and decode steps that share GPU memory.`,diagram:`
 clients ──HTTP──> API layer ──> request queue ──> scheduler (admit while KV memory allows)
                                                        │
                    ┌───────────────── GPU ─────────────┴──────────────────────────┐
                    │ weights (Q4: ~1.7 GiB)  — read on EVERY decode step          │
                    │ KV cache (112 KiB/token/sequence) — grows with each token    │
                    │                                                              │
                    │ prefill: whole prompt, parallel ──> KV for prompt + token 1  │
                    │ decode step: all running sequences × 1 token ──> append KV   │
                    └──────────────────────────────────────────────────────────────┘
                                                        │ tokens streamed back
 TTFT = queue wait + prefill        end-to-end = TTFT + n_out × time per token`,steps:[`The API layer accepts a request and places it in a queue.`,`The scheduler admits requests into the running batch while KV-cache memory allows.`,`Prefill processes each new prompt and produces its first token; decode steps then add one token per running sequence.`,`Finished sequences free their KV memory; streamed tokens reach clients as they are produced.`]},terminology:[{term:`Prefill`,definition:`The parallel pass over the prompt that builds the KV cache and produces the first output token.`},{term:`Decode`,definition:`The token-by-token generation phase, limited mainly by memory bandwidth.`},{term:`KV cache`,definition:`Stored attention keys and values for all previous tokens of a sequence, reused at every decode step.`},{term:`TTFT`,definition:`Time to first token: queue wait plus prefill time.`},{term:`Throughput`,definition:`Output tokens per second across all concurrent requests on a server.`},{term:`Continuous batching`,definition:`Adding and removing sequences from the running batch at every decode step.`},{term:`Prefix caching`,definition:`Reusing the KV cache of an identical prompt prefix from an earlier request.`},{term:`Grouped-query attention (GQA)`,definition:`Several query heads share one key/value head, shrinking the KV cache.`}],realWorldExamples:[`Chat products stream tokens so that users see a response after the TTFT rather than after the whole answer.`,`Hosted APIs discount cached prompt prefixes because prefix caching saves real prefill compute.`,`Serving teams cap maximum context length per deployment to guarantee a minimum number of concurrent users per GPU.`,`Batch-processing jobs (summarising millions of documents) run with large batches for throughput, accepting higher per-request latency.`],cppBridge:`Inference performance is a classic memory-hierarchy problem:

- Decode is **memory-bound** like a large \`std::vector\` scan: each step streams the weights from VRAM, so the arithmetic intensity is low and bandwidth sets the speed. Batching raises arithmetic intensity — one read of the weights serves many sequences, like processing several rows per cache line.
- The KV cache is an **append-only buffer per sequence**; PagedAttention manages it with fixed-size blocks and a block table, exactly like virtual-memory pages or a pool allocator avoiding fragmentation.
- The request queue and scheduler are a **producer–consumer** system; Little's law (in-flight requests = arrival rate × latency) applies as in any server.
- Measuring TTFT with a streaming client is like timing the first \`recv()\` versus the full transfer.`,implementation:"Measure inference on your own machine (Ollama running with llama3.2):\n\n1. Run `python measure.py 50`, `python measure.py 500` and `python measure.py 2000`, then the last one again. Compare TTFT, prefill and decode speed, and the cached token count.\n2. Run `python load_test.py` and note throughput and latency for concurrency 1, 2, 4 and 8.\n3. Run `python memory_budget.py` and relate KV-cache size to your GPU memory.\n4. Run `python batching_sim.py` and change `MAX_BATCH` and the request mix.\n5. Write down for your machine: TTFT for a 2,000-token prompt, decode tokens/s, saturation throughput, and the maximum context you could serve to four users.",codeExamples:[{id:`measure`,title:`measure.py — TTFT, prefill and decode speed`,language:`python`,code:`"""Time to first token, prefill speed and decode speed for one streaming request (Ollama)."""
import json
import sys
import time

import httpx

prompt_words = int(sys.argv[1]) if len(sys.argv) > 1 else 50
prompt = ("Incident log line: checkout error rate rising after deploy. " * (prompt_words // 8 + 1)
          + "\\nSummarise the incident in three sentences.")
body = {"model": "llama3.2", "prompt": prompt, "stream": True,
        "options": {"temperature": 0, "num_predict": 128}}

t0 = time.perf_counter()
ttft = None
with httpx.stream("POST", "http://127.0.0.1:11434/api/generate", json=body, timeout=300) as r:
    for line in r.iter_lines():
        chunk = json.loads(line)
        if ttft is None and chunk.get("response"):
            ttft = time.perf_counter() - t0               # first visible token
        if chunk.get("done"):
            final = chunk
total = time.perf_counter() - t0

prefill_tps = final["prompt_eval_count"] / (final["prompt_eval_duration"] / 1e9)
decode_tps = final["eval_count"] / (final["eval_duration"] / 1e9)
print(f"prompt tokens {final['prompt_eval_count']:5d} | output tokens {final['eval_count']:4d} | "
      f"cached {final.get('prompt_eval_cached_count', 0):5d} | TTFT {ttft:.2f}s | prefill {prefill_tps:7.0f} tok/s | decode {decode_tps:5.1f} tok/s | "
      f"total {total:.2f}s (load {final['load_duration'] / 1e9:.2f}s)")`,walkthrough:[{lines:`8-12`,text:`Build a prompt of roughly the requested size and cap the output at 128 tokens with temperature 0, so runs are comparable.`},{lines:`14-23`,text:`Stream the response and record the time of the first non-empty token — the user-visible TTFT, including queueing and prefill.`},{lines:`25-26`,text:`Ollama's final chunk reports token counts and durations in nanoseconds for prompt evaluation (prefill) and evaluation (decode).`},{lines:`27-29`,text:`Print prompt and output tokens, how many prompt tokens came from the cache, TTFT, both speeds, total time and model load time.`}],runNote:`Real runs (GTX 1650 4 GB, llama3.2 Q4_K_M, Ollama 0.40.22): 113 prompt tokens → TTFT 1.11 s, prefill 150 tok/s, decode 47.8 tok/s. 729 tokens → TTFT 2.06 s, prefill 375 tok/s, decode 46.3 tok/s. 2,797 tokens → TTFT 7.32 s, prefill 392 tok/s, decode 42.7 tok/s. The same 2,797-token prompt again → TTFT 0.21 s (prefix cache). A 2,104-token prompt sharing its beginning with the previous one → 2,089 tokens cached, TTFT 0.62 s; sent again → 2,103 cached, TTFT 0.15 s. Decode slows slightly as context grows, because each step reads a larger KV cache.`},{id:`load-test`,title:`load_test.py — throughput and latency under concurrency`,language:`python`,code:`"""Latency and throughput under concurrent load (Ollama)."""
import asyncio
import statistics
import sys
import time

import httpx

QUESTIONS = [f"In two sentences, explain what error code {500 + i} usually means for a web service." for i in range(16)]


async def one(client: httpx.AsyncClient, q: str) -> tuple[float, int]:
    t0 = time.perf_counter()
    r = await client.post("http://127.0.0.1:11434/api/generate", json={
        "model": "llama3.2", "prompt": q, "stream": False, "options": {"temperature": 0, "num_predict": 96}})
    return time.perf_counter() - t0, r.json()["eval_count"]


async def run(concurrency: int, n: int = 8) -> None:
    sem = asyncio.Semaphore(concurrency)              # at most \`concurrency\` requests in flight

    async def limited(q):
        async with sem:
            return await one(client, q)

    async with httpx.AsyncClient(timeout=600) as client:
        t0 = time.perf_counter()
        results = await asyncio.gather(*(limited(q) for q in QUESTIONS[:n]))
        wall = time.perf_counter() - t0
    lat = sorted(r[0] for r in results)
    tokens = sum(r[1] for r in results)
    print(f"concurrency {concurrency}: {n} requests in {wall:5.1f}s | throughput {tokens / wall:5.1f} output tok/s | "
          f"latency p50 {statistics.median(lat):5.1f}s  max {lat[-1]:5.1f}s")


for c in map(int, sys.argv[1:] or ["1", "2", "4", "8"]):
    asyncio.run(run(c))`,walkthrough:[{lines:`9`,text:`Sixteen distinct short prompts, so the prefix cache does not distort the results.`},{lines:`12-16`,text:`One non-streaming request, returning its latency and the number of output tokens.`},{lines:`19-24`,text:`A semaphore limits how many requests are in flight — the concurrency level of the load test.`},{lines:`26-33`,text:`Run 8 requests, then report wall time, aggregate output tokens/s, and median and maximum latency.`}],runNote:"Real run (96 max output tokens). Concurrency 1: 8 requests in 23.5 s, 24.8 tok/s, p50 3.0 s. Concurrency 2: 13.2 s, 44.9 tok/s, p50 3.2 s. Concurrency 4: 13.3 s, 44.6 tok/s, p50 6.5 s. Concurrency 8: 13.4 s, 44.3 tok/s, p50 7.6 s, max 13.4 s. The Ollama server log showed a single slot (`id 0`) in use, so the server decodes one sequence at a time: beyond 2 clients only the waiting time grows."},{id:`memory-budget`,title:`memory_budget.py — weights and KV cache from model metadata`,language:`python`,code:`"""Where GPU memory goes: weights plus KV cache, computed from the model's own metadata."""
import httpx

info = httpx.post("http://127.0.0.1:11434/api/show", json={"model": "llama3.2"}).json()["model_info"]
layers = info["llama.block_count"]
kv_heads = info["llama.attention.head_count_kv"]
head_dim = info["llama.attention.key_length"]
params = info["general.parameter_count"]

kv_bytes_per_token = 2 * layers * kv_heads * head_dim * 2      # K and V, fp16 = 2 bytes
print(f"{params / 1e9:.2f}B parameters, {layers} layers, {kv_heads} KV heads x {head_dim} dims")
print(f"KV cache: {kv_bytes_per_token / 1024:.0f} KiB per token (fp16)")
for ctx in (4096, 32768, 131072):
    print(f"  one sequence of {ctx:6d} tokens: {kv_bytes_per_token * ctx / 2**30:5.2f} GiB")
for bits, name in ((16, "fp16"), (8, "int8"), (4.5, "Q4_K_M (~4.5 bits)")):
    print(f"weights at {name:18}: {params * bits / 8 / 2**30:5.2f} GiB")
loaded = next(m for m in httpx.get("http://127.0.0.1:11434/api/ps").json()["models"] if m["name"].startswith("llama3.2"))
vram = loaded["size_vram"] / 2**30
kv = kv_bytes_per_token * loaded["context_length"] / 2**30
print(f"Ollama reports {vram:.2f} GiB in VRAM at context {loaded['context_length']}: "
      f"~{params * 4.5 / 8 / 2**30:.2f} weights + {kv:.2f} KV cache + ~{vram - kv - params * 4.5 / 8 / 2**30:.2f} buffers")
free = 4.0 - vram
print(f"4 GiB card: {free:.2f} GiB left -> about {free * 2**30 // (kv_bytes_per_token * 4096):.0f} more "
      f"4096-token sequences of KV cache")`,walkthrough:[{lines:`4-8`,text:"Read the architecture from Ollama's `/api/show`: layers, KV heads, head dimension and parameter count."},{lines:`10-14`,text:`KV bytes per token = 2 × layers × KV heads × head dim × 2 bytes; multiplied by context length per sequence.`},{lines:`15-16`,text:`Weight memory at three precisions; Q4_K_M averages about 4.5 bits per weight.`},{lines:`17-21`,text:"Compare with what Ollama actually loaded (`/api/ps`): weights estimate, KV cache for its context, and the remainder for compute buffers."},{lines:`22-24`,text:`Remaining VRAM translated into additional 4,096-token sequences.`}],runNote:`Real output: 3.21B parameters, 28 layers, 8 KV heads × 128 dims; KV cache 112 KiB per token: 0.44 GiB at 4,096 tokens, 3.50 GiB at 32,768, 14.00 GiB at 131,072. Weights: 5.98 GiB fp16, 2.99 GiB int8, 1.68 GiB Q4_K_M. Ollama reported 2.39 GiB in VRAM at context 4,096 (≈1.68 weights + 0.44 KV + 0.26 buffers), leaving 1.61 GiB — about 3 more 4,096-token sequences (the display and other processes also use some VRAM).`},{id:`batching-sim`,title:`batching_sim.py — static versus continuous batching`,language:`python`,code:`"""Simulate a GPU decoding with static batching vs continuous batching.
Model: one decode step takes 25 ms + 2 ms per sequence in the batch (batching is cheap per sequence)."""
import random
import statistics

random.seed(7)
REQUESTS = [(i * 0.05, random.choice([20, 40, 80, 300])) for i in range(64)]   # (arrival s, output tokens)
MAX_BATCH = 8


def step_time(batch_size: int) -> float:
    return 0.025 + 0.002 * batch_size


def simulate(continuous: bool) -> dict:
    t, queue, running, done = 0.0, list(REQUESTS), [], {}
    while queue or running:
        arrived = [r for r in queue if r[0] <= t]
        if continuous or not running:                 # static: only refill when the batch is empty
            while arrived and len(running) < MAX_BATCH:
                r = arrived.pop(0)
                queue.remove(r)
                running.append([r, r[1]])
        if not running:
            t = queue[0][0]                           # idle until the next arrival
            continue
        t += step_time(len(running))
        for item in running:
            item[1] -= 1                              # every sequence in the batch gets one token
        for item in [x for x in running if x[1] == 0]:
            running.remove(item)
            done[item[0]] = t - item[0][0]            # latency = finish - arrival
    lat = sorted(done.values())
    tokens = sum(r[1] for r in REQUESTS)
    return {"makespan": t, "tok/s": tokens / t, "p50": statistics.median(lat), "p95": lat[int(0.95 * len(lat))]}


for name, cont in (("static", False), ("continuous", True)):
    r = simulate(cont)
    print(f"{name:10}: all done in {r['makespan']:5.1f}s | {r['tok/s']:6.0f} tok/s | "
          f"latency p50 {r['p50']:5.1f}s p95 {r['p95']:5.1f}s")
seq = sum(r[1] for r in REQUESTS) * step_time(1)
print(f"no batching: {seq:5.1f}s of pure decode time at {1 / step_time(1):.0f} tok/s")`,walkthrough:[{lines:`6-8`,text:`64 requests arriving every 50 ms with a mix of short and long outputs, and at most 8 sequences per batch.`},{lines:`11-12`,text:`The cost model: a decode step costs 25 ms plus 2 ms per sequence, because reading the weights dominates. This is a simplification; prefill is ignored.`},{lines:`17-23`,text:`Static batching admits new requests only when the batch is empty; continuous batching tops the batch up at every step.`},{lines:`24-32`,text:`Advance time by one step, give every running sequence a token, and record the latency of finished ones.`},{lines:`33-35`,text:`Report makespan, throughput and latency percentiles.`},{lines:`38-43`,text:`Compare both policies and the time without any batching.`}],runNote:`Output: static batching — all done in 75.0 s, 87 tok/s, latency p50 33.2 s, p95 65.2 s. Continuous batching — 37.3 s, 174 tok/s, p50 12.6 s, p95 29.6 s. Without batching the same tokens need 175.5 s of decode time at 37 tok/s. These are simulated numbers from the stated cost model, not measurements.`}],exercises:[{title:`Your latency budget`,level:`beginner`,task:`Using your measured numbers, estimate TTFT and end-to-end latency for a RAG request with a 3,000-token prompt and a 250-token answer. Then run it and compare.`,solution:`TTFT ≈ 3,000 / prefill speed (plus queueing); end-to-end ≈ TTFT + 250 / decode speed. On the course machine that is about 7.7 s + 5.8 s ≈ 13.5 s, which shows why RAG prompts should be kept short and answers streamed.`},{title:`Parallel slots`,level:`intermediate`,task:"Restart Ollama with `OLLAMA_NUM_PARALLEL=2` (Windows: set it as a user environment variable and restart the app), then rerun `load_test.py` and `memory_budget.py`.",solution:`With two slots Ollama decodes two sequences together, so saturation throughput should rise, at the cost of a KV cache for each slot. Compare the measured throughput and VRAM use; on a 4 GB GPU the extra KV memory limits how far this goes.`},{title:`Batch size sweep`,level:`intermediate`,task:"In the simulation, sweep `MAX_BATCH` over 1, 2, 4, 8, 16 and 32 for continuous batching and plot throughput and p95 latency.",solution:`Throughput rises steeply and then flattens as the per-sequence cost grows; latency first drops (less queueing) and later rises (slower steps). Real servers also hit a KV-memory limit that caps the batch.`},{title:`Capacity plan`,level:`advanced`,task:`For an 8B model with 32 layers, 8 KV heads and 128-dim heads on a 24 GB GPU with 4-bit weights, compute how many concurrent 8,192-token conversations fit, and what changes with an 8-bit KV cache.`,solution:`KV per token = 2 × 32 × 8 × 128 × 2 = 128 KiB → 1 GiB per 8,192-token sequence. With ~4.5 GiB of weights and ~2 GiB of overhead, about 17 sequences fit; an 8-bit KV cache roughly doubles that. Always confirm with measurements.`}],commonMistakes:[`Reporting tokens per second without saying whether it is prefill, single-stream decode or aggregate throughput.`,`Benchmarking with one client and assuming the result holds under concurrent load.`,`Forgetting model load time in the first request of a benchmark (or including it in every request).`,`Setting the maximum context length far beyond need, wasting KV memory and reducing concurrency.`,`Measuring with identical prompts and attributing prefix-cache speed-ups to the model.`,`Expecting more concurrency to raise throughput on a server that decodes one sequence at a time.`],industryUseCases:[`Choosing GPU types by memory bandwidth and capacity for decode-heavy chat workloads.`,`Setting service-level objectives separately for TTFT and time per output token.`,`Prompt design that keeps stable prefixes first to benefit from prefix caching.`,`Separating interactive (low-latency) and batch (high-throughput) traffic onto different deployments.`],interviewQuestions:[{question:`Why is LLM decoding memory-bandwidth bound?`,answer:`Each decode step produces one token per sequence but must read all model weights and the sequence's KV cache from GPU memory. The arithmetic per byte read is small, so the speed is limited by bandwidth, not compute — which is why batching (one weight read for many sequences) and quantisation help.`},{question:`How do you calculate KV-cache memory?`,answer:`Two (keys and values) × layers × KV heads × head dimension × bytes per element, per token, times the context length and the number of concurrent sequences. For llama3.2 3B in fp16 that is 112 KiB per token, 0.44 GiB per 4,096-token sequence.`},{question:`What is continuous batching and why does it matter?`,answer:`The scheduler adds new sequences and removes finished ones at every decode step instead of waiting for a whole batch to finish. The GPU stays full, so throughput rises and short requests no longer wait behind long ones.`},{question:`Which metrics would you use for an LLM serving SLO?`,answer:`Time to first token and time per output token at given percentiles, end-to-end latency, throughput in tokens per second, error and rejection rates, queue length, and GPU memory and utilisation, measured under realistic prompt and output length distributions.`}],checkpoint:[`Can you explain why a 2,797-token prompt took 7.3 s to the first token and 0.21 s the second time?`,`Can you compute KV-cache memory for a model from its configuration?`,`Can you explain why throughput stopped rising beyond two concurrent clients on Ollama here?`,`Can you explain how continuous batching improves both throughput and latency?`],summary:[`Prefill processes the prompt in parallel and sets TTFT; decode generates tokens one step at a time and is bandwidth-bound.`,`The KV cache costs 112 KiB per token for llama3.2 — at long contexts it dwarfs the weights.`,`Measured on a GTX 1650: ~43–48 tok/s decode, ~390 tok/s prefill, and prefix caching cutting TTFT from 7.3 s to 0.21 s.`,`A one-sequence server saturates at its single-stream speed; more clients only add waiting time.`,`Continuous batching keeps the GPU full: in the simulation it doubled throughput and more than halved median latency.`],resources:[{title:`Ollama API documentation`,url:`https://github.com/ollama/ollama/blob/main/docs/api.md`},{title:`Efficient Memory Management for LLM Serving with PagedAttention (vLLM paper)`,url:`https://arxiv.org/abs/2309.06180`},{title:`Orca: A Distributed Serving System for Transformer-Based Generative Models (OSDI 2022)`,url:`https://www.usenix.org/conference/osdi22/presentation/yu`},{title:`Claude docs — Prompt caching`,url:`https://platform.claude.com/docs/en/build-with-claude/prompt-caching`}],versionNotes:[`Measured on a GeForce GTX 1650 (4 GB) with Ollama 0.40.22 and llama3.2 Q4_K_M at temperature 0; your numbers will differ with hardware, drivers, model and settings.`]};export{e as default};