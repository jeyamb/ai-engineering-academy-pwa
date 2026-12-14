var e={day:41,phase:6,title:`Model Quantization`,tagline:`Store weights in fewer bits: int8 and int4 by hand, ONNX Runtime dynamic and static quantization, GGUF quantization types, and real measurements of memory, speed and accuracy for one LLM at four precisions.`,estimatedMinutes:160,objectives:[`Explain scale, rounding and clipping, and why per-channel and group-wise scales beat one scale per tensor.`,`Quantize an ONNX model with ONNX Runtime dynamically and statically with calibration, and inspect what actually runs.`,`Read a GGUF file and explain why "Q4_K_M" averages more than 4 bits per weight.`,`Measure memory, prefill and decode speed, agreement with the full-precision model, and task accuracy across precisions.`,`Decide when quantization is worth it, and recognise when it does not make a model faster.`],introduction:`Quantization stores numbers with fewer bits: 16-bit floats instead of 32, 8-bit or 4-bit integers instead of floats. It is the main reason a 1-billion-parameter model runs on a 4 GB laptop GPU, and it is a trade: less memory and often more speed, for some loss of accuracy.

Today's measurements come from two models.

**The Day 38 classifier** (1024-64-3 MLP). Quantizing its main weight matrix to int8 by hand gave 1% relative weight error and 100% label agreement; int4 gave 15–22% weight error and still 100% agreement on this easy synthetic task. ONNX Runtime int8 quantization shrank the file from **263,638 to 68,361 bytes** (3.9×) with no label changes, but **latency did not improve**. In the Day 40 C++ app, 4 threads reached about 94–101k classifications/s with the int8 models against 169–182k with fp32.

**llama3.2 1B instruct in Ollama**, the same model at four precisions on the GTX 1650:

| Precision | File | VRAM | Decode | First token = fp16 | 32 tokens = fp16 | Arithmetic |
|---|---|---|---|---|---|---|
| F16 | 2.48 GB | 2.49 GiB | 56.2 tok/s | 25/25 | 25/25 | 17/40 |
| Q8_0 | 1.32 GB | 1.41 GiB | 60.8 tok/s | 25/25 | 20/25 | 15/40 |
| Q4_K_M | 0.81 GB | 0.94 GiB | 93.2 tok/s | 19/25 | 2/25 | 19/40 |
| Q2_K | 0.58 GB | 0.73 GiB | 80.0 tok/s | 17/25 | 0/25 | 0/40 |

Q4_K_M needs less than 40% of the VRAM and decodes 1.7× faster at decoding, but its greedy output differs from fp16 within 32 tokens on 23 of 25 prompts. Q2_K is smaller still, slower than Q4_K_M, and got every arithmetic question wrong. The 40-question test also shows a trap: Q4_K_M "beat" fp16 by 2 questions, which is noise, not improvement.`,whyItExists:`Model size grows faster than hardware memory. A model's weights must be read for every generated token, so memory capacity decides whether a model fits at all, and memory bandwidth largely decides how fast it decodes (Day 33). Halving the bytes per weight halves both the storage and the data read per token.

Training needs high precision for small gradient updates, but inference tolerates much less. Research such as LLM.int8(), GPTQ and AWQ, and formats such as GGUF's k-quants, made 8-bit and 4-bit weights practical for large language models, which is why most locally run LLMs today are quantized.`,problemItSolves:`- **Fit:** a 1B model drops from 2.49 GiB to 0.94 GiB of VRAM at Q4_K_M, leaving room for a larger context or a larger model.
- **Speed:** decode rose from 56 to 93 tokens/s, because fewer bytes are read per token.
- **Distribution:** files are 3–4× smaller to download, store and ship inside a product (68 KB instead of 264 KB for the classifier).
- **Edge and CPU deployment:** integer kernels and smaller weights make CPU and embedded inference feasible.

What it does **not** guarantee: lower latency for small models (the classifier did not speed up), better multi-threaded throughput (it got worse here), or unchanged quality (Q2_K failed arithmetic completely).`,internalWorking:`#### Scale, round, clip

Symmetric quantization maps a real value x to an integer q:

- **scale** = max|x| / qmax, where qmax is 127 for int8 and 7 for int4
- **q** = clip(round(x / scale), −qmax, qmax)
- **dequantized** x̂ = q × scale

Asymmetric quantization adds a **zero point** so ranges like [0, 6] after a ReLU use all 256 levels. The error per weight is at most half a step (scale / 2), so everything depends on how large the scale is.

#### Granularity: who shares a scale

| Scheme | Scale shared by | Measured on W1 (64×1024) |
|---|---|---|
| int8 per-tensor | all 65,536 weights | 1.10% relative error |
| int8 per-channel | one output row (1,024 weights) | 0.99% |
| int4 per-tensor | all weights | 22.09% |
| int4 per-channel | one row | 19.74% |
| int4 group of 32 | 32 weights (+ an fp16 scale: 4.5 bits/weight) | 14.82% |

Outliers make granularity critical. After injecting one weight of 3.0 (10× the largest real weight), int8 per-tensor error jumped to 9.95% and **34% of the other weights rounded to zero**; per-channel gave 1.60% and groups of 32 gave 0.81%. LLM activations and weights have such outliers, which is why LLM formats use small blocks.

#### Weights only, or activations too

- **Weight-only quantization** (GGUF k-quants, GPTQ, AWQ): weights are stored in few bits and dequantized inside the matrix-multiply kernel; activations stay in 16- or 32-bit floats.
- **Dynamic quantization** (ONNX Runtime \`quantize_dynamic\`): int8 weights; activation scales are computed **at run time** from each input tensor, then integer matrix multiplication runs. Simple, needs no data.
- **Static quantization** (\`quantize_static\`): activation scales are measured in advance by running **calibration data** through the model, then fixed in the graph. In the QDQ format, QuantizeLinear and DequantizeLinear nodes mark where values become integers; ONNX Runtime fuses them into integer kernels such as QGemm.

ONNX Runtime's guide recommends dynamic quantization for RNN and transformer models and static quantization for CNNs, and recommends running \`quant_pre_process\` first.

A measured side effect: with dynamic quantization the activation scale covers the **whole batch**, so a row's result depends on its neighbours. The same rows run alone and inside a batch of 300 differed by up to 0.398 logits. With static quantization the difference was 0.000.

#### GGUF quantization types

GGUF files (llama.cpp and Ollama) store tensors in blocks, each with its own scale. Reading the four files with the \`gguf\` package:

| File | Tensor types | Average |
|---|---|---|
| F16 | 113 F16 tensors (weights), 34 F32 (norms) | 16.00 bits/weight |
| Q8_0 | Q8_0 at 8.50 bits/weight: blocks of 32 int8 values plus a 16-bit scale | 8.50 |
| Q4_K_M | 96 Q4_K tensors (4.50 bits/w) + 17 Q6_K (6.56 bits/w): token_embd and some attn_v and ffn_down | 5.18 |
| Q2_K | Q2_K (2.62), Q3_K (3.44), Q4_K for attn_v, Q6_K for token_embd | 3.71 |

The "_M" (medium) and "_S" (small) variants choose how many sensitive tensors get more bits. The token embedding, 262.7 million of the 1.24 billion weights, stays at 6.56 bits even in Q2_K.

#### Why decode speeds up, and by how much

Each generated token reads all the weights once, so fewer bytes should mean proportionally faster decoding. Measured weight bytes × tokens/s: F16 about 129 GiB/s, Q8_0 74, Q4_K_M 69, Q2_K 43. The quantized kernels on this GPU's Vulkan backend did not reach the bandwidth fp16 reached, because dequantizing blocks costs compute. Bytes fell 3.1× from F16 to Q4_K_M, but speed rose only 1.66×; Q2_K's more complex blocks made it slower than Q4_K_M. Prefill, which is compute-bound, changed little (669–869 tokens/s).`,architecture:{overview:`Where quantization happens and what each runtime executes.`,diagram:`
  fp32/fp16 model
     │
     ├─ ONNX Runtime ── quant_pre_process ──┬── quantize_dynamic ─> int8 weights + DynamicQuantizeLinear
     │                                      │     executed as DynamicQuantizeMatMul (activation scale per call)
     │                                      └── quantize_static(calibration data) ─> QDQ graph
     │                                            executed as QuantizeLinear -> QGemm -> QGemm -> DequantizeLinear
     │
     └─ llama.cpp / Ollama ── quantize to GGUF ─> blocks of weights, each with a scale
             F16 16 b/w │ Q8_0 8.5 │ Q4_K_M 5.18 (Q4_K + Q6_K) │ Q2_K 3.71 (Q2_K/Q3_K/Q4_K/Q6_K)
             dequantized inside the GPU/CPU kernels during each matrix multiply

  evaluate every precision on: memory · prefill and decode speed · agreement with full precision · task accuracy`,steps:[`Choose the precision for weights (and, for static quantization, activations) and the granularity of scales.`,`Quantize: by hand for understanding, with ONNX Runtime for ONNX models, or with llama.cpp tools for GGUF.`,`Inspect what the runtime actually executes: the optimised ONNX graph or the GGUF tensor types.`,`Measure memory, latency and throughput under your real batch sizes and concurrency.`,`Measure quality against the full-precision model and on the task itself, with enough samples to see real differences.`]},terminology:[{term:`Scale`,definition:`The real-valued step size that maps integers back to real values: x ≈ q × scale.`},{term:`Zero point`,definition:`An integer offset in asymmetric quantization so that real zero maps exactly to an integer.`},{term:`Per-channel / group-wise quantization`,definition:`Using a separate scale for each output channel or each small block of weights, limiting the damage from outliers.`},{term:`Dynamic quantization`,definition:`Int8 weights with activation scales computed at run time from each input.`},{term:`Static quantization`,definition:`Activation scales measured in advance with calibration data and fixed in the model.`},{term:`QDQ format`,definition:`An ONNX representation that inserts QuantizeLinear and DequantizeLinear nodes around operators to mark integer computation.`},{term:`GGUF k-quants`,definition:`Block-wise quantization types in llama.cpp (Q2_K to Q6_K), with _S/_M/_L variants that keep sensitive tensors at higher precision.`},{term:`Bits per weight`,definition:`Total stored bits divided by the number of weights, including block scales; Q4_K_M measured 5.18.`}],realWorldExamples:[`Local LLM tools (Ollama, llama.cpp, LM Studio) defaulting to 4-bit GGUF models so they fit on consumer GPUs and laptops.`,`Mobile and embedded applications running int8 vision and speech models on CPUs and NPUs.`,`Cloud inference services serving 8-bit or 4-bit weights to fit larger models or more concurrent requests per GPU.`,`Desktop applications shipping quantized ONNX models to reduce download size.`],cppBridge:`C++ developers already know the trade-offs from fixed-point arithmetic, DSP and image processing:

- **Fixed point:** int8 quantization is fixed-point arithmetic with a per-tensor or per-block scale, like Q-format numbers in DSP code. Integer GEMM kernels accumulate int8 × int8 products in int32 to avoid overflow, then rescale once.
- **Saturation and rounding:** \`std::clamp(std::lround(x / scale), -127L, 127L)\` is the quantize step; mistakes in rounding mode or clipping show up as bias.
- **Memory layout:** GGUF blocks pack scales next to their weights so one cache line holds everything a kernel needs, like structure-of-arrays tuning in C++.
- **SIMD:** CPU int8 kernels rely on instructions such as AVX2, AVX-512 VNNI or ARM dot-product; performance depends on what the CPU supports, so benchmark on target hardware.
- **No free lunch under threads:** in the Day 40 C++ app the int8 models were slightly faster single-threaded but scaled worse with 4 threads. Profile your real concurrency pattern before choosing.`,implementation:"Run each experiment from the `d41` folder (Day 38's model and data must exist in `../d38`):\n\n1. `python quant_basics.py`: hand quantization of W1 at int8 and int4 with three granularities, and the outlier experiment.\n2. `python quantize_ort.py`: ONNX Runtime pre-processing, dynamic (per-tensor and per-channel) and static QDQ quantization; sizes, errors, accuracy, latency, executed graphs and the batch-dependence check.\n3. Copy a quantized file over `classifier.onnx` in a copy of the Day 40 folder and rerun the C++ app.\n4. `ollama pull llama3.2:1b-instruct-fp16`, `llama3.2:1b-instruct-q4_K_M` and `llama3.2:1b-instruct-q2_K` (about 3.9 GB together; `llama3.2:1b` is the Q8_0 build).\n5. `python gguf_inspect.py llama3.2:1b-instruct-fp16 llama3.2:1b llama3.2:1b-instruct-q4_K_M llama3.2:1b-instruct-q2_K` (needs `pip install gguf`).\n6. `python llm_quant_bench.py` with nothing else using the GPU; it unloads each model after measuring it.\n7. When you are done, remove models you no longer need with `ollama rm`.",codeExamples:[{id:`quant-basics`,title:`quant_basics.py — int8 and int4 by hand, and the effect of one outlier`,language:`python`,code:`"""Quantization by hand on the real Day 38 weights: int8 and int4, per-tensor, per-channel and group-wise."""
import numpy as np
import onnx
from onnx import numpy_helper

w = {i.name: numpy_helper.to_array(i) for i in onnx.load("classifier.onnx").graph.initializer}
names = sorted(w, key=lambda n: w[n].size, reverse=True)
W1 = w[names[0]]                                          # (64, 1024): 65,536 of the 65,795 parameters
print("initializers:", {n: w[n].shape for n in names}, "| W1 range", W1.min(), W1.max())


def quantize(x, bits, axis=None, group=None):
    """Symmetric quantization: q = round(x / scale), scale = max|x| / qmax. Returns the dequantized array."""
    qmax = 2 ** (bits - 1) - 1                            # 127 for int8, 7 for int4
    if group:                                             # one scale per \`group\` consecutive weights in a row
        g = x.reshape(x.shape[0], -1, group)
        scale = np.abs(g).max(axis=2, keepdims=True) / qmax
        return (np.clip(np.round(g / scale), -qmax, qmax) * scale).reshape(x.shape)
    amax = np.abs(x).max() if axis is None else np.abs(x).max(axis=axis, keepdims=True)
    scale = amax / qmax
    return np.clip(np.round(x / scale), -qmax, qmax) * scale


X = np.load("../d38/x_test.npy")
ref = np.load("../d38/torch_logits.npy")


def forward(w1):                                          # the model's math: Gemm, Relu, Gemm
    h = np.maximum(X @ w1.T + w[names[2]], 0)
    return h @ w[names[1]].T + w[names[3]]


print(f"{'scheme':28} {'bits/weight':>11} {'W1 bytes':>9} {'max|dW|':>9} {'rel err':>8} {'max|dlogit|':>11} {'argmax agree':>12}")
for label, bits, kw, bpw in [("fp32 (reference)", 32, None, 32),
                             ("int8 per-tensor", 8, {}, 8), ("int8 per-channel (row)", 8, {"axis": 1}, 8),
                             ("int4 per-tensor", 4, {}, 4), ("int4 per-channel (row)", 4, {"axis": 1}, 4),
                             ("int4 group 32 (+fp16 scale)", 4, {"group": 32}, 4.5)]:
    wq = W1 if kw is None else quantize(W1, bits, **kw)
    out = forward(wq)
    err = np.abs(wq - W1)
    print(f"{label:28} {bpw:>11} {int(W1.size * bpw / 8):>9} {err.max():>9.2e} "
          f"{np.linalg.norm(wq - W1) / np.linalg.norm(W1):>8.2%} {np.abs(out - ref).max():>11.2e} "
          f"{np.mean(out.argmax(1) == ref.argmax(1)):>12.1%}")

# One outlier weight (10x the largest real weight) stretches the scale for everything that shares it.
Wo = W1.copy()
Wo[5, 100] = 3.0
mask = np.ones_like(Wo, dtype=bool)
mask[5, 100] = False
print("\\nwith one injected outlier at [5, 100] = 3.0, relative error of the OTHER weights:")
for label, kw in [("int8 per-tensor", {}), ("int8 per-channel (row)", {"axis": 1}), ("int8 group 32", {"group": 32})]:
    wq = quantize(Wo, 8, **kw)
    zeroed = np.mean(np.round(wq[mask] / (np.abs(Wo).max() / 127)) == 0) if not kw else None
    print(f"  {label:24} {np.linalg.norm((wq - Wo)[mask]) / np.linalg.norm(Wo[mask]):7.2%}"
          + (f"  ({zeroed:.0%} of weights rounded to 0)" if zeroed is not None else ""))`,walkthrough:[{lines:`6-9`,text:`Load the real weights from the Day 38 ONNX file; W1 holds 65,536 of the model's 65,795 parameters.`},{lines:`12-21`,text:`Symmetric quantization with three granularities: one scale per tensor, per row (axis=1), or per group of 32 weights.`},{lines:`24-30`,text:`Recompute the model (Gemm, ReLU, Gemm) in NumPy with quantized W1, so the effect on logits and labels is visible.`},{lines:`33-43`,text:`For each scheme: storage, maximum and relative weight error, maximum logit change and label agreement with fp32.`},{lines:`45-55`,text:`Inject one outlier and compare how much it damages the other weights under each granularity.`}],runNote:`Real output: W1 range −0.302 to 0.309. int8 per-tensor: 65,536 bytes, relative error 1.10%, max logit change 5.25e-03, 100% agreement. int8 per-channel 0.99%. int4 per-tensor 22.09% (max logit change 6.16e-02), per-channel 19.74%, group 32 at 4.5 bits/weight 14.82%; all 100% agreement. With one outlier of 3.0: per-tensor 9.95% (34% of the other weights rounded to 0), per-channel 1.60%, group 32 0.81%.`},{id:`quantize-ort`,title:`quantize_ort.py — ONNX Runtime dynamic and static quantization`,language:`python`,code:`"""ONNX Runtime quantization of the Day 38 classifier: dynamic int8, static int8 (QDQ) with calibration."""
import os
import random
import sys
import time
from collections import Counter

import numpy as np
import onnx
import onnxruntime as ort
from onnxruntime.quantization import (CalibrationDataReader, QuantFormat, QuantType, quant_pre_process,
                                      quantize_dynamic, quantize_static)

sys.path.insert(0, "../d37")
from train_export import LABELS, features, sample   # same data as Day 38: seed 7, rows 1500+ are the test set

rng = random.Random(7)
data = [(sample(rng, lab), i) for _ in range(600) for i, lab in enumerate(LABELS)]
rng.shuffle(data)
X_train = np.stack([features(t) for t, _ in data[:1500]])
X = np.stack([features(t) for t, _ in data[1500:]])
y = np.array([lab for _, lab in data[1500:]])
assert np.allclose(X, np.load("../d38/x_test.npy"))


class Calib(CalibrationDataReader):
    """Feeds representative inputs so the quantizer can measure activation ranges."""
    def __init__(self, rows):
        self.it = iter([{"features": r[None, :]} for r in rows])

    def get_next(self):
        return next(self.it, None)


quant_pre_process("classifier.onnx", "classifier.pre.onnx")          # shape inference + cleanup, as recommended
quantize_dynamic("classifier.pre.onnx", "classifier.dyn.onnx", weight_type=QuantType.QInt8)
quantize_dynamic("classifier.pre.onnx", "classifier.dyn_pc.onnx", weight_type=QuantType.QInt8, per_channel=True)
quantize_static("classifier.pre.onnx", "classifier.qdq.onnx", Calib(X_train[:200]), quant_format=QuantFormat.QDQ,
                activation_type=QuantType.QInt8, weight_type=QuantType.QInt8, per_channel=True)


def session(path):
    o = ort.SessionOptions()
    o.intra_op_num_threads = 1
    o.log_severity_level = 3                    # hide the expected "serializing optimized model" warning
    o.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    o.optimized_model_filepath = path.replace(".onnx", ".optimized.onnx")   # what ORT actually executes
    return ort.InferenceSession(path, o, providers=["CPUExecutionProvider"])


def bench(s, x, n):
    s.run(None, {"features": x})
    t0 = time.perf_counter()
    for _ in range(n):
        s.run(None, {"features": x})
    return (time.perf_counter() - t0) / n * 1e6


ref = session("classifier.onnx").run(None, {"features": X})[0]
print(f"onnxruntime {ort.__version__} | fp32 logits range {ref.min():.2f} .. {ref.max():.2f}")
print(f"{'model':22} {'bytes':>7} {'max|dlogit|':>11} {'mean':>6} {'agree':>6} {'acc':>6} {'b1 us':>6} {'b300 us':>8}")
for path in ("classifier.onnx", "classifier.dyn.onnx", "classifier.dyn_pc.onnx", "classifier.qdq.onnx"):
    s = session(path)
    out = s.run(None, {"features": X})[0]
    d = np.abs(out - ref)
    print(f"{path:22} {os.path.getsize(path):>7} {d.max():>11.3f} {d.mean():>6.3f} "
          f"{np.mean(out.argmax(1) == ref.argmax(1)):>6.1%} {np.mean(out.argmax(1) == y):>6.1%} "
          f"{bench(s, X[:1], 5000):>6.1f} {bench(s, X, 300):>8.1f}")
for path in ("classifier.dyn.onnx", "classifier.qdq.onnx"):
    s = session(path)
    alone = np.concatenate([s.run(None, {"features": X[i:i + 1]})[0] for i in range(len(X))])
    batch = s.run(None, {"features": X})[0]
    saved = dict(Counter(n.op_type for n in onnx.load(path).graph.node))
    executed = dict(Counter(n.op_type for n in onnx.load(path.replace(".onnx", ".optimized.onnx")).graph.node))
    print(f"{path}\\n  saved graph:    {saved}\\n  executed graph: {executed}\\n"
          f"  same rows alone vs inside one batch of 300: max |dlogit| = {np.abs(batch - alone).max():.3f}")`,walkthrough:[{lines:`17-23`,text:`Rebuild the Day 38 data with the same seed and check it matches the saved test set, so labels are available for accuracy.`},{lines:`26-32`,text:`A calibration reader yields representative inputs one at a time; static quantization uses them to measure activation ranges.`},{lines:`35-39`,text:`Pre-process, then create three variants: dynamic int8 per-tensor, dynamic per-channel, and static QDQ int8 with 200 calibration rows.`},{lines:`42-48`,text:`One-thread sessions that also save the optimised graph ORT actually executes.`},{lines:`59-68`,text:`For each model: file size, logit error against fp32, label agreement, accuracy, and latency at batch 1 and 300.`},{lines:`69-76`,text:`Compare saved and executed graphs, and run the same rows alone and in one batch to expose dynamic quantization's batch dependence.`}],runNote:`Real output (onnxruntime 1.23.2, fp32 logits range −3.28 to 5.70): fp32 263,638 bytes; dynamic 68,361 (max |Δlogit| 0.684, mean 0.101); dynamic per-channel 68,696 (0.708, 0.119); static QDQ 69,701 (0.717, 0.119). All four: 100% agreement and 100% accuracy on 300 test rows. Batch 1 latency over five runs: fp32 28.5–34.2 µs, quantized 27.1–40.5 µs, with no consistent winner. Executed graphs: DynamicQuantizeMatMul ×2 + Relu; QuantizeLinear + QGemm ×2 + DequantizeLinear (the ReLU was absorbed). Same rows alone vs in a batch: dynamic 0.398, static 0.000.`},{id:`gguf-inspect`,title:`gguf_inspect.py — what is inside a GGUF file`,language:`python`,code:`"""What is inside a GGUF file? Tensor types, bytes and effective bits per weight for each Ollama model."""
import subprocess
import sys
from collections import defaultdict

from gguf import GGUFReader

for model in sys.argv[1:]:
    modelfile = subprocess.run(["ollama", "show", "--modelfile", model], capture_output=True, text=True, encoding="utf-8").stdout
    path = next(line[5:].strip() for line in modelfile.splitlines() if line.startswith("FROM "))
    r = GGUFReader(path)
    kinds = defaultdict(lambda: [0, 0, 0])                   # type -> [tensors, elements, bytes]
    examples = defaultdict(set)
    for t in r.tensors:
        k = kinds[t.tensor_type.name]
        k[0] += 1
        k[1] += int(t.n_elements)
        k[2] += int(t.n_bytes)
        examples[t.tensor_type.name].add(t.name.split(".", 2)[-1] if t.name.startswith("blk.") else t.name)
    elems = sum(k[1] for k in kinds.values())
    nbytes = sum(k[2] for k in kinds.values())
    print(f"{model}: {len(r.tensors)} tensors, {elems / 1e9:.3f} B weights, {nbytes / 2**20:.0f} MiB of tensor data, "
          f"{8 * nbytes / elems:.2f} bits/weight on average")
    for name, (n, e, b) in sorted(kinds.items(), key=lambda kv: -kv[1][2]):
        print(f"  {name:5} {n:4} tensors {e / 1e6:8.1f} M weights {b / 2**20:7.1f} MiB {8 * b / e:5.2f} bits/w"
              f"  e.g. {', '.join(sorted(examples[name])[:4])}")`,walkthrough:[{lines:`8-10`,text:`Find the model blob through ollama show --modelfile (decoded as UTF-8, because the output is not valid cp1252).`},{lines:`11-19`,text:`Open the file with GGUFReader (memory-mapped) and total tensors, weights and bytes per tensor type.`},{lines:`20-26`,text:`Report average bits per weight for the file and for each type, with example tensor names.`}],runNote:`Real output: all four files have 147 tensors and 1.236 B weights. F16: 2,357 MiB, 16.00 bits/w. Q8_0: 1,252 MiB, 8.50. Q4_K_M: 763 MiB, 5.18 (Q4_K 96 tensors, 830.5 M weights, 4.50 bits/w; Q6_K 17 tensors, 405.3 M weights incl. token_embd, 6.56 bits/w). Q2_K: 546 MiB, 3.71 (Q6_K token_embd 262.7 M weights; Q2_K 64 tensors at 2.62; Q3_K 32 at 3.44; Q4_K 16 attn_v at 4.50). Norm weights stay F32 in every file.`},{id:`llm-quant-bench`,title:`llm_quant_bench.py — one model, four precisions`,language:`python`,code:`"""Same model (llama3.2 1B instruct), four precisions: memory, speed, agreement with fp16 and a small accuracy test."""
import json
import math
import random
import subprocess
import sys
import urllib.request

OLLAMA = "http://127.0.0.1:11434"
MODELS = ["llama3.2:1b-instruct-fp16", "llama3.2:1b", "llama3.2:1b-instruct-q4_K_M", "llama3.2:1b-instruct-q2_K"]
OPTS = {"temperature": 0, "seed": 0, "num_ctx": 4096}

PROMPTS = [  # raw completions: the model continues the text, so no chat template is involved
    "The three primary colours of light are", "In C++, a std::unique_ptr is", "Kubernetes restarts a pod when",
    "def fibonacci(n):\\n    \\"\\"\\"Return the n-th Fibonacci number.\\"\\"\\"\\n", "The capital of Japan is",
    "2026-12-13 10:42:01 ERROR orders-db: connection refused (attempt 3/3).", "A hash table lookup is O(1) because",
    "To reduce GPU memory when serving a language model, engineers", "SELECT name, COUNT(*) FROM orders",
    "The difference between a process and a thread is", "Water boils at 100 degrees Celsius at",
    "#include <vector>\\n#include <algorithm>\\n\\nint main() {\\n", "Retrying failed HTTP requests should use",
    "Photosynthesis converts", "The Linux command to list open ports is", "Quantization reduces model size by",
    "Dear team,\\n\\nThe deployment scheduled for tonight", "In Python, a list comprehension", "The speed of light is about",
    "A Dockerfile starts with the instruction", "Gradient descent updates the weights by", "Mount Everest is located in",
    "The HTTP status code 404 means", "An ONNX model file contains", "CPU caches are fast because",
]


def call(path, body):
    req = urllib.request.Request(OLLAMA + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.loads(r.read())


def get(path):
    with urllib.request.urlopen(OLLAMA + path, timeout=60) as r:
        return json.loads(r.read())


def generate(model, prompt, n, **extra):
    return call("/api/generate", {"model": model, "prompt": prompt, "raw": True, "stream": False,
                                  "options": {**OPTS, "num_predict": n}, **extra})


rng = random.Random(41)
SUMS = [(a, b, op) for a, b, op in ((rng.randint(10, 99), rng.randint(2, 99), rng.choice("+*")) for _ in range(40))]
LONG = "Log excerpt:\\n" + "\\n".join(f"2026-12-13 10:{i // 60:02d}:{i % 60:02d} INFO svc-{i % 7} request {i} ok in {i % 90} ms"
                                    for i in range(120)) + "\\nSummary:"

sizes = {m["name"]: m["size"] for m in get("/api/tags")["models"]}
ref_tokens = {}
print(f"{'model':28} {'quant':6} {'file GB':>7} {'VRAM GB':>7} {'prefill t/s':>11} {'decode t/s':>10} "
      f"{'top1 agree':>10} {'same 32':>7} {'mean NLL':>8} {'arith':>6}")
for model in MODELS:
    show = subprocess.run(["ollama", "show", model], capture_output=True, text=True, encoding="utf-8").stdout
    quant = next(line.split()[-1] for line in show.splitlines() if "quantization" in line)
    generate(model, "Hello", 1)                                            # load
    ps = next(m for m in get("/api/ps")["models"] if m["name"] == model)
    r = generate(model, LONG, 64)
    prefill = r["prompt_eval_count"] / r["prompt_eval_duration"] * 1e9
    decode = r["eval_count"] / r["eval_duration"] * 1e9

    agree = same32 = 0
    nll = []
    for i, p in enumerate(PROMPTS):
        g = generate(model, p, 32, logprobs=True, top_logprobs=20)
        toks = [t["token"] for t in g["logprobs"]]
        if model == MODELS[0]:
            ref_tokens[i] = toks
        ref = ref_tokens[i]
        agree += toks[0] == ref[0]
        same32 += toks == ref
        # how likely does this model find fp16's first token? (-log p; capped when outside the top 20)
        top = {t["token"]: t["logprob"] for t in g["logprobs"][0]["top_logprobs"]}
        nll.append(-top.get(ref[0], math.log(1e-4)))

    correct = 0
    for a, b, op in SUMS:
        g = call("/api/chat", {"model": model, "stream": False, "options": {**OPTS, "num_predict": 12},
                               "messages": [{"role": "user", "content": f"What is {a} {op} {b}? Reply with only the number."}]})
        digits = "".join(ch for ch in g["message"]["content"] if ch.isdigit())
        correct += digits == str(a + b if op == "+" else a * b)

    print(f"{model:28} {quant:6} {sizes[model] / 1e9:>7.2f} {ps['size_vram'] / 2**30:>7.2f} {prefill:>11.0f} "
          f"{decode:>10.1f} {agree:>6}/{len(PROMPTS)} {same32:>4}/{len(PROMPTS)} {sum(nll) / len(nll):>8.3f} "
          f"{correct:>3}/{len(SUMS)}")
    sys.stdout.flush()
    call("/api/generate", {"model": model, "keep_alive": 0})               # unload before the next model`,walkthrough:[{lines:`9-11`,text:`The same llama3.2 1B instruct model at F16, Q8_0, Q4_K_M and Q2_K; greedy decoding with a fixed seed so differences come from precision.`},{lines:`13-24`,text:`25 raw-completion prompts covering facts, code, logs and prose; raw mode bypasses the chat template.`},{lines:`43-46`,text:`40 fixed arithmetic questions and a long log prompt for prefill speed.`},{lines:`52-59`,text:`Load the model, read its VRAM from /api/ps, then measure prefill and decode speed from Ollama's own counters.`},{lines:`61-73`,text:`Agreement with fp16: same first token, identical 32-token continuation, and how unlikely each model finds fp16's first token (negative log probability from the top-20 list).`},{lines:`75-86`,text:`Arithmetic accuracy through the chat API, one result row per model, then unload before the next model.`}],runNote:`Real output (Ollama 0.40.22, Vulkan backend, GTX 1650 4 GB, num_ctx 4096): F16 2.48 GB file, 2.49 GiB VRAM, prefill 669 tok/s, decode 56.2, first token 25/25, 32 tokens 25/25, mean NLL 0.918, arithmetic 17/40. Q8_0 1.32 GB, 1.41 GiB, 869, 60.8, 25/25, 20/25, 0.921, 15/40. Q4_K_M 0.81 GB, 0.94 GiB, 807, 93.2, 19/25, 2/25, 0.995, 19/40. Q2_K 0.58 GB, 0.73 GiB, 671, 80.0, 17/25, 0/25, 1.745, 0/40. A follow-up check showed Q2_K answered 35 of 40 with a bare number, all wrong (83 + 3 gave 91). Even fp16 answered 47 + 38 with 91: a 1B model is weak at arithmetic.`}],exercises:[{title:`Asymmetric quantization`,level:`beginner`,task:`Add a zero point to quantize() and quantize the ReLU outputs h (all ≥ 0) to uint8 symmetrically and asymmetrically. Compare the errors.`,solution:`Symmetric quantization wastes the negative half of the range on non-negative data, so its step is about twice as large. Asymmetric uint8 with scale = (max − min) / 255 and zero point = round(−min / scale) uses all 256 levels and roughly halves the error.`},{title:`Calibration size`,level:`intermediate`,task:`Rerun static quantization with 5, 20, 200 and 1,500 calibration rows, and with calibration rows from only one class. Compare logit error.`,solution:`Too few or unrepresentative rows give activation ranges that do not match production data, so some values clip or use only part of the range. Calibration data should look like real traffic; record which data was used, like any other model input.`},{title:`A fair quality test`,level:`intermediate`,task:`Extend the arithmetic test to 400 questions and report a 95% confidence interval for each precision. Is Q4_K_M really better than fp16?`,solution:`With 40 questions, a score of 17 has a 95% interval of roughly ±15 percentage points, so 17 vs 19 is noise. With 400 questions the interval narrows to about ±5 points. Compare precisions on the same questions (a paired test) and on the real task, not on one small benchmark.`},{title:`Find the 4-thread slowdown`,level:`advanced`,task:`Profile the Day 40 C++ app with the dynamic int8 model at 1 and 4 threads (perf, or ORT's built-in profiling with SessionOptions::EnableProfiling) and find where time goes.`,solution:`Compare per-operator times and look for allocations or synchronisation inside the quantized kernels, and for CPU frequency or cache effects. Then try options such as per-thread sessions or batching requests. The general lesson: quantization changes kernels, and kernel behaviour under concurrency must be measured, not assumed.`}],commonMistakes:[`Assuming quantization always makes a model faster; measure under real batch sizes and thread counts.`,`Judging quality from a handful of questions; small differences are noise.`,`Comparing only final labels on an easy task and missing logit drift that matters on harder inputs.`,`Using one scale per tensor when outliers exist.`,`Calibrating static quantization on data that does not look like production traffic.`,`Forgetting that dynamic quantization makes results depend on batch composition.`,`Choosing the smallest GGUF file that fits (Q2_K) instead of the smallest that passes your evaluation.`],industryUseCases:[`Serving 4-bit LLMs on consumer GPUs and laptops for local assistants and coding tools.`,`Fitting larger models or longer contexts on a fixed GPU budget in production inference services.`,`Int8 models on edge devices: cameras, industrial controllers and mobile phones.`,`Reducing model download size for desktop and mobile applications.`],interviewQuestions:[{question:`What is quantization and what does it trade?`,answer:`Storing weights (and possibly activations) in fewer bits, such as int8 or 4-bit blocks. It reduces memory and bandwidth, often increasing decode speed, at the cost of some accuracy. In the measured run, Q4_K_M used 0.94 GiB instead of 2.49 GiB and decoded at 93 vs 56 tokens/s, but diverged from fp16 output on most prompts within 32 tokens.`},{question:`Dynamic versus static quantization?`,answer:`Dynamic quantization stores int8 weights and computes activation scales at run time, so it needs no data but results depend on the batch. Static quantization measures activation ranges with calibration data ahead of time and fixes them, giving fully integer graphs and batch-independent results, but it needs representative data.`},{question:`Why do LLM quantization formats use small blocks?`,answer:`Outliers stretch the scale for every value that shares it. In the experiment one outlier made 34% of the weights round to zero with per-tensor int8, while groups of 32 kept the error under 1%. Block scales cost a little extra storage (4.5 bits per weight for Q4_K).`},{question:`How would you choose a quantization level for production?`,answer:`Define a task evaluation large enough to detect meaningful differences, measure memory, latency and throughput on target hardware at real concurrency, and choose the smallest precision that passes the quality bar with headroom. Q8 is usually close to full precision; 4-bit is a common sweet spot; 2-bit often breaks tasks.`}],checkpoint:[`Can you quantize and dequantize a tensor by hand and explain scale, rounding and clipping?`,`Can you explain per-tensor, per-channel and group-wise scales and why outliers matter?`,`Can you run ONNX Runtime dynamic and static quantization and inspect the executed graph?`,`Can you read GGUF tensor types and compute bits per weight?`,`Can you design a fair comparison of precisions for memory, speed and quality?`],summary:[`Quantization maps values to integers with a scale; the error depends on who shares the scale.`,`ONNX Runtime int8 made the classifier 3.9× smaller with no label changes, but not faster, and slower under 4 threads in C++.`,`Dynamic quantization made outputs depend on the batch (0.398 logits); static calibration removed that.`,`Q4_K_M is really 5.18 bits per weight; it cut VRAM from 2.49 to 0.94 GiB and raised decode from 56 to 93 tokens/s.`,`Quality falls with precision: Q8_0 matched fp16 closely, Q4_K_M diverged in wording, and Q2_K failed every arithmetic question.`],resources:[{title:`ONNX Runtime — Quantize ONNX models`,url:`https://onnxruntime.ai/docs/performance/model-optimizations/quantization.html`},{title:`GGUF format specification (ggml)`,url:`https://github.com/ggml-org/ggml/blob/master/docs/gguf.md`},{title:`llama.cpp — quantize tool and types`,url:`https://github.com/ggml-org/llama.cpp/blob/master/tools/quantize/README.md`},{title:`Hugging Face — GGUF on the Hub`,url:`https://huggingface.co/docs/hub/gguf`},{title:`gguf Python package`,url:`https://pypi.org/project/gguf/`},{title:`Ollama — llama3.2 tags (quantization variants)`,url:`https://ollama.com/library/llama3.2/tags`},{title:`Ollama — Generate API (logprobs)`,url:`https://docs.ollama.com/api/generate`},{title:`LLM.int8(): 8-bit Matrix Multiplication for Transformers at Scale`,url:`https://arxiv.org/abs/2208.07339`},{title:`GPTQ: Accurate Post-Training Quantization for Generative Pre-trained Transformers`,url:`https://arxiv.org/abs/2210.17323`},{title:`AWQ: Activation-aware Weight Quantization for LLM Compression and Acceleration`,url:`https://arxiv.org/abs/2306.00978`}],versionNotes:[`Python 3.10 with NumPy 2.2.6, onnx 1.23.2, onnxruntime 1.23.2 and gguf 0.19.0 on Windows 11. C++ runs used the Day 40 app with ONNX Runtime 1.21.0 (Debian 13) in Docker with 4 vCPUs.`,`LLM runs: Ollama 0.40.22 on Windows using its Vulkan backend on a GTX 1650 4 GB (driver 462.30), llama3.2 1B instruct tags 1b-instruct-fp16, 1b (Q8_0), 1b-instruct-q4_K_M and 1b-instruct-q2_K, num_ctx 4096, temperature 0, seed 0. Speeds on CUDA or other GPUs will differ.`,`The classifier task is synthetic and easy (100% accuracy), so it shows size and drift but cannot show accuracy loss; use a harder, real evaluation set for decisions.`]};export{e as default};