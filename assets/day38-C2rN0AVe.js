var e={day:38,phase:6,title:`ONNX and ONNX Runtime`,tagline:`A portable model format and a fast, embeddable runtime: exporting from PyTorch, reading the graph, running it with ONNX Runtime, checking parity, and understanding graph optimisations and execution providers.`,estimatedMinutes:130,objectives:[`Explain what ONNX stores (a graph of standard operators, weights, opset and typed inputs/outputs) and why that makes models portable.`,`Export a PyTorch model to ONNX with a dynamic batch dimension and validate it with the ONNX checker.`,`Run the model with ONNX Runtime, prove numerical parity with PyTorch and measure latency.`,`Describe graph optimisations and execution providers, and read what the runtime actually executes.`,`Decide when ONNX Runtime is the right deployment target and when it is not.`],introduction:`Day 37 exported a model as a hand-written JSON file and reimplemented the maths in C++. That works for a logistic regression, but not for networks with dozens of operator types. **ONNX** (Open Neural Network Exchange) solves this with a standard file format for computational graphs. **ONNX Runtime** is Microsoft's open-source engine that executes those graphs from Python, C, C++, C#, Java and JavaScript.

Today you train a small neural network in PyTorch on the Day 37 features (1,024 hashed inputs → 64 hidden units → 3 classes), export it to ONNX, inspect it, and run it with ONNX Runtime 1.23.2:

- The exported file is **263,638 bytes**: two \`Gemm\` nodes and one \`Relu\`, four weight tensors, opset 17, and a symbolic **batch** dimension.
- ONNX Runtime matched PyTorch within **9.5 × 10⁻⁷**, with identical predicted classes on all 300 test rows.
- The runtime rewrote the graph: \`Gemm + Relu\` became one **\`FusedGemm\`** node.
- On one CPU thread it took **32.9 µs** per single-row call against **46.6 µs** for PyTorch eager mode, and **440.5 µs against 598.9 µs** for a batch of 300 (1.47 µs per row).
- Turning graph optimisations off made no measurable difference for this tiny model (25.9 µs against 26.1 µs). Optimisations pay off on larger graphs, so measure on your own model.`,whyItExists:`Training frameworks are large, Python-centred and change quickly. Production systems want a stable, small and fast way to run a trained model, often from C++ or on devices without Python. Before ONNX, each framework had its own export format and each hardware vendor had to support each framework.

ONNX (started by Microsoft and Facebook in 2017, now a Linux Foundation AI project) defines a common intermediate representation: a graph of versioned standard operators. Frameworks export to it, and runtimes and hardware vendors implement it once. ONNX Runtime is the most widely used implementation. It adds graph optimisation and pluggable **execution providers** for CPUs, NVIDIA CUDA and TensorRT, DirectML, OpenVINO, CoreML and others.`,problemItSolves:`- **Framework independence:** train in PyTorch, serve without PyTorch.
- **Language independence:** the same file runs from Python, C++ (Day 40), C#, Java or the browser.
- **Hardware choice:** swap execution providers without changing the model.
- **Performance:** graph fusion and optimised kernels gave about 1.4× lower latency than PyTorch eager mode here.
- **Inspectability:** the graph, operators, shapes and weights can be read and validated before deployment.`,internalWorking:"#### What is in an .onnx file\n\nAn ONNX model is a Protocol Buffers message containing:\n\n- **graph.node:** operators in topological order, each with an `op_type` (`Gemm`, `Relu`, `MatMul`, `Conv`, `Softmax` …), named inputs and outputs, and attributes.\n- **graph.initializer:** constant tensors, which are the weights (`0.weight` [64, 1024] and so on).\n- **graph.input / graph.output:** typed tensors with shapes. A dimension can be a fixed number or a symbolic name such as `batch`.\n- **opset_import:** the operator-set version (17 here), which fixes the exact semantics of each operator.\n- **ir_version:** the file-format version (8 here).\n\nA `Gemm` computes *Y = αAB + βC*. Here it is one `nn.Linear` layer: input × weightᵀ + bias.\n\n#### Exporting from PyTorch\n\n`torch.onnx.export` runs the model on an example input, records the operations and maps them to ONNX operators. Points to watch:\n\n- **Dynamic axes:** without them the batch size is fixed to the example's size.\n- **Exporter choice:** since PyTorch 2.9 the default exporter is based on `torch.export` and needs the `onnxscript` package. This lesson used the legacy TorchScript exporter (`dynamo=False`), which printed a deprecation warning. New projects should use the default.\n- **Control flow and custom operations** may not export, or may export only for the traced path. Always validate with test inputs.\n- **Keep postprocessing explicit:** the model outputs logits; softmax and thresholds stay in application code, as on Day 37.\n\n#### Inside ONNX Runtime\n\n1. **Load and validate** the graph.\n2. **Optimise** it: constant folding, removing redundant nodes, and fusing operators (Gemm + Relu → FusedGemm here). Levels: disabled, basic, extended, all. ONNX Runtime warned that a model saved at the highest level may contain hardware-specific optimisations, so use such a saved model only on the same kind of machine.\n3. **Partition** the graph across execution providers: each node goes to the first provider in your list that supports it, with the CPU as fallback. This installation listed `AzureExecutionProvider` and `CPUExecutionProvider`. GPU providers need the `onnxruntime-gpu` package and a matching CUDA setup.\n4. **Run:** an `InferenceSession` is created once (expensive) and then called many times (cheap). Sessions are thread-safe for concurrent `Run` calls.\n\n#### When to use it\n\nGood fit: CPU or edge inference, C++/C#/Java services, classic ML and vision or encoder models, and consistent behaviour across platforms. For large LLM serving on GPUs, dedicated engines (vLLM, TensorRT-LLM, llama.cpp) usually win, because they add KV-cache management and continuous batching (Day 34). ONNX Runtime has its own generative-AI extensions for some LLM cases.",architecture:{overview:`From a PyTorch module to an optimised ONNX Runtime session.`,diagram:`
  PyTorch nn.Sequential(Linear 1024->64, ReLU, Linear 64->3)
        │ torch.onnx.export(example input, dynamic_axes={batch}, opset 17)
        v
  classifier.onnx (263,638 bytes)                     onnx.checker: OK
  ┌─────────────────────────────────────────────────────────────────────┐
  │ input  features float32 [batch, 1024]                               │
  │ Gemm(0.weight[64,1024], 0.bias[64]) -> Relu -> Gemm(2.weight[3,64]) │
  │ output logits   float32 [batch, 3]                                  │
  └─────────────────────────────────────────────────────────────────────┘
        │ InferenceSession(options, providers=[CPUExecutionProvider])
        v
  graph optimiser: Gemm + Relu -> FusedGemm        (saved as classifier.opt.onnx)
  partitioner: nodes -> execution providers (CUDA / TensorRT / DirectML / ... / CPU)
        v
  session.run({"features": X}) -> logits     parity with PyTorch: 9.5e-7`,steps:[`Train in a framework and export to ONNX with named inputs and outputs and a dynamic batch dimension.`,`Validate the file with onnx.checker and inspect its operators, shapes and opset.`,`Create one InferenceSession per model, choosing optimisation level, threads and execution providers.`,`Call run() with named NumPy arrays (or C++ tensors) many times; apply postprocessing in application code.`,`Prove parity with the original framework on held-out inputs before releasing the ONNX model.`]},terminology:[{term:`ONNX`,definition:`An open standard file format for machine-learning models as graphs of versioned operators plus weights.`},{term:`Opset`,definition:`The version of the ONNX operator set; it fixes the exact behaviour of every operator in the model.`},{term:`Initializer`,definition:`A constant tensor stored in the ONNX graph, usually a weight or bias.`},{term:`Dynamic axis`,definition:`A symbolic dimension such as "batch" that may change between calls.`},{term:`InferenceSession`,definition:`ONNX Runtime's loaded, optimised model, created once and run many times.`},{term:`Execution provider`,definition:`A backend that executes graph nodes on specific hardware, such as CPU, CUDA, TensorRT or DirectML.`},{term:`Operator fusion`,definition:`Combining several operators into one kernel, for example Gemm and Relu into FusedGemm, to reduce memory traffic.`}],realWorldExamples:[`Windows and Office features running models through ONNX Runtime with DirectML on many kinds of GPU.`,`C++ industrial and medical applications embedding vision models via the ONNX Runtime C/C++ API.`,`Search and recommendation services serving exported transformer encoders on CPUs.`,`Browser apps running small models with ONNX Runtime Web.`],cppBridge:"ONNX Runtime is a C++ library with a stable C API and a header-only C++ wrapper, so it fits naturally into C++ systems:\n\n- **The C++ API** (`onnxruntime_cxx_api.h`) wraps the C API in RAII types: `Ort::Env`, `Ort::SessionOptions`, `Ort::Session`, `Ort::Value` and `Ort::MemoryInfo`. Objects release their resources in destructors and errors become `Ort::Exception`. Day 40 uses it from a CMake project.\n- **Tensors are views over your memory.** `Ort::Value::CreateTensor` can wrap an existing `std::vector<float>` without copying, if it is contiguous and row-major. That is why Day 37 suggested a flat weight layout.\n- **Session lifetime = object lifetime.** Create the session once at start-up, like a database connection pool, and share it across threads; `Run` is thread-safe.\n- **Fusion is a compiler optimisation.** Gemm + Relu → FusedGemm is like the compiler inlining a function and merging two loops so data is read from memory once instead of twice.\n- **The file is Protocol Buffers.** You can parse an .onnx file from C++ with protobuf and the ONNX schema, just as `onnx.load` does in Python, and tools like Netron display the graph.",implementation:'Export and run the model:\n\n1. Install the packages: `pip install torch onnx onnxruntime` (this lesson: torch 2.14.1 CPU, onnx 1.23.2, onnxruntime 1.23.2).\n2. Run `python export_onnx.py`. It trains the MLP on the Day 37 features, exports `classifier.onnx`, validates it and prints its inputs, outputs, operators and weights.\n3. Open `classifier.onnx` in Netron (netron.app) to see the graph.\n4. Run `python run_ort.py` for parity, the optimised graph, latency against PyTorch, and the effect of optimisation levels.\n5. Change `dynamic_axes` to `None`, re-export, and try a batch of 2. On the course machine ONNX Runtime rejected it with "INVALID_ARGUMENT : Got invalid dimensions for input: features … index: 0 Got: 2 Expected: 1".',codeExamples:[{id:`export-onnx`,title:`export_onnx.py — train, export and inspect`,language:`python`,code:`"""Train a small PyTorch classifier on the Day 37 features, export it to ONNX and inspect the graph."""
import random
import sys
from collections import Counter

import numpy as np
import onnx
import torch
from torch import nn

sys.path.insert(0, "../d37")
from train_export import LABELS, features, sample   # same preprocessing and synthetic data as Day 37

torch.manual_seed(0)
rng = random.Random(7)
data = [(sample(rng, lab), i) for _ in range(600) for i, lab in enumerate(LABELS)]
rng.shuffle(data)
X = torch.tensor(np.stack([features(t) for t, _ in data]))
y = torch.tensor([lab for _, lab in data])

model = nn.Sequential(nn.Linear(1024, 64), nn.ReLU(), nn.Linear(64, 3))      # logits; softmax stays outside
opt = torch.optim.Adam(model.parameters(), lr=1e-2)
for epoch in range(30):
    opt.zero_grad()
    loss = nn.functional.cross_entropy(model(X[:1500]), y[:1500])
    loss.backward()
    opt.step()
model.eval()
with torch.no_grad():
    acc = (model(X[1500:]).argmax(1) == y[1500:]).float().mean().item()
print(f"trained MLP 1024-64-3: final loss {loss.item():.4f}, test accuracy {acc:.3f}")

torch.onnx.export(model, (X[:1],), "classifier.onnx", input_names=["features"], output_names=["logits"],
                  dynamic_axes={"features": {0: "batch"}, "logits": {0: "batch"}}, opset_version=17, dynamo=False)
m = onnx.load("classifier.onnx")
onnx.checker.check_model(m)
print("ONNX checker: OK | opset", m.opset_import[0].version, "| IR version", m.ir_version)
for io in (m.graph.input[0], m.graph.output[0]):
    dims = [d.dim_param or d.dim_value for d in io.type.tensor_type.shape.dim]
    print(f"  {io.name}: float32 {dims}")
print("  nodes:", dict(Counter(n.op_type for n in m.graph.node)))
print("  initializers:", [(i.name, list(i.dims)) for i in m.graph.initializer])
np.save("x_test.npy", X[1500:].numpy())
with torch.no_grad():
    np.save("torch_logits.npy", model(X[1500:]).numpy())
torch.save(model, "classifier.pt")`,walkthrough:[{lines:`11-19`,text:`Reuse Day 37's preprocessing and synthetic data so both days use the same features.`},{lines:`21-31`,text:`A 1024-64-3 MLP producing logits, trained with Adam for 30 full-batch steps on 1,500 lines and tested on 300.`},{lines:`33-34`,text:`Export with an example input, named tensors, a dynamic batch dimension and opset 17, using the legacy exporter.`},{lines:`35-42`,text:`Load the file, run the ONNX checker, and print opset, shapes, operator counts and initialisers.`},{lines:`43-46`,text:`Save test inputs and PyTorch's outputs as the reference for the runtime parity check.`}],runNote:`Real run (torch 2.14.1+cpu, onnx 1.23.2): "trained MLP 1024-64-3: final loss 0.0043, test accuracy 1.000" (synthetic data). PyTorch printed a DeprecationWarning for the legacy TorchScript-based exporter. ONNX checker: OK | opset 17 | IR version 8; features: float32 ['batch', 1024]; logits: float32 ['batch', 3]; nodes: {Gemm: 2, Relu: 1}; initializers 0.weight [64, 1024], 0.bias [64], 2.weight [3, 64], 2.bias [3]. File size 263,638 bytes.`},{id:`run-ort`,title:`run_ort.py — parity, optimised graph and latency`,language:`python`,code:`"""Run the ONNX model with ONNX Runtime: parity with PyTorch, graph optimisation and latency."""
import time
from collections import Counter

import numpy as np
import onnx
import onnxruntime as ort
import torch

X = np.load("x_test.npy")                      # (300, 1024) float32
ref = np.load("torch_logits.npy")
print("onnxruntime", ort.__version__, "| available providers:", ort.get_available_providers())

opts = ort.SessionOptions()
opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
opts.optimized_model_filepath = "classifier.opt.onnx"     # save what the runtime actually executes
opts.intra_op_num_threads = 1
sess = ort.InferenceSession("classifier.onnx", opts, providers=["CPUExecutionProvider"])
print("inputs:", [(i.name, i.shape, i.type) for i in sess.get_inputs()],
      "outputs:", [(o.name, o.shape) for o in sess.get_outputs()])
print("optimised graph nodes:", dict(Counter(n.op_type for n in onnx.load("classifier.opt.onnx").graph.node)))

out = sess.run(["logits"], {"features": X})[0]
print(f"parity ORT vs PyTorch: max |diff| = {np.abs(out - ref).max():.2e}, "
      f"same argmax {np.mean(out.argmax(1) == ref.argmax(1)):.0%}")

torch.set_num_threads(1)
model = torch.load("classifier.pt", weights_only=False).eval()


def bench(fn, x, n):
    fn(x)                                          # warm-up
    t0 = time.perf_counter()
    for _ in range(n):
        fn(x)
    return (time.perf_counter() - t0) / n * 1e6


with torch.inference_mode():
    for batch, n in ((1, 5000), (300, 500)):
        x = X[:batch]
        t_ort = bench(lambda a: sess.run(None, {"features": a}), x, n)
        xt = torch.from_numpy(x)
        t_pt = bench(lambda a: model(a), xt, n)
        print(f"batch {batch:3d}: ONNX Runtime {t_ort:7.1f} us/call | PyTorch eager {t_pt:7.1f} us/call | "
              f"ORT per row {t_ort / batch:6.2f} us")

for level in ("ORT_DISABLE_ALL", "ORT_ENABLE_ALL"):
    o = ort.SessionOptions()
    o.graph_optimization_level = getattr(ort.GraphOptimizationLevel, level)
    o.intra_op_num_threads = 1
    s = ort.InferenceSession("classifier.onnx", o, providers=["CPUExecutionProvider"])
    print(f"{level:16}: batch 1 {bench(lambda a: s.run(None, {'features': a}), X[:1], 5000):6.1f} us/call")`,walkthrough:[{lines:`10-12`,text:`Load the test inputs and PyTorch's reference outputs, and list the execution providers in this installation.`},{lines:`14-21`,text:`Create a session with all graph optimisations and one thread, save the optimised graph, and print its inputs, outputs and nodes.`},{lines:`23-25`,text:`Run all 300 rows in one call and compare with PyTorch: largest absolute difference and agreement of predicted classes.`},{lines:`27-46`,text:`Benchmark ONNX Runtime against PyTorch eager mode (both single-threaded, with warm-up) at batch 1 and batch 300.`},{lines:`48-53`,text:`Compare latency with graph optimisations disabled and fully enabled.`}],runNote:`Real run (onnxruntime 1.23.2, Windows, i5-10300H, 1 thread): providers [AzureExecutionProvider, CPUExecutionProvider]. ONNX Runtime warned that the saved optimised model may contain hardware-specific optimisations. Optimised graph nodes: {FusedGemm: 1, Gemm: 1}. Parity: max |diff| = 9.54e-07, same argmax 100%. Batch 1: ONNX Runtime 32.9 µs/call vs PyTorch eager 46.6 µs. Batch 300: 440.5 µs vs 598.9 µs (1.47 µs per row). ORT_DISABLE_ALL 25.9 µs vs ORT_ENABLE_ALL 26.1 µs at batch 1: no measurable gain for this tiny graph.`}],exercises:[{title:`Read the graph`,level:`beginner`,task:`Open classifier.onnx and classifier.opt.onnx in Netron and compare them. Which nodes changed, and which attribute tells FusedGemm what to apply?`,solution:`The first Gemm and the Relu became one FusedGemm whose activation attribute is "Relu"; the final Gemm is unchanged. The weights are the same initialisers.`},{title:`Put softmax in the graph?`,level:`intermediate`,task:`Add nn.Softmax(dim=1) to the model, re-export, and compare the graph and outputs. When would you keep softmax outside the model?`,solution:`The graph gains a Softmax node and outputs probabilities. Keep it outside when consumers need logits (for calibration, temperature or numerically stable loss) or when thresholds and label mapping belong to application code. Either way, document the output contract.`},{title:`Threads and batch`,level:`intermediate`,task:`Set intra_op_num_threads to 1, 2 and 4 and measure batch 1 and batch 300. Where do extra threads help?`,solution:`Small single-row calls are dominated by fixed per-call overhead, so threads rarely help and can hurt. Large batches split matrix work across cores and benefit more. In a server handling many requests, keep threads per session low and run requests concurrently.`},{title:`Use the new exporter`,level:`advanced`,task:`Install onnxscript, export with the default exporter (dynamo=True, dynamic_shapes instead of dynamic_axes), and compare the graph, opset and parity with today's file.`,solution:`The torch.export-based exporter produces a graph from an exported program and may choose a newer opset and different node names. Parity on the same test inputs must still hold. Compare node types and run both through ONNX Runtime before switching.`}],commonMistakes:[`Exporting without dynamic axes, so the model only accepts the example's batch size.`,`Assuming export succeeded because a file was written, without running the checker and a parity test.`,`Creating an InferenceSession per request instead of once at start-up.`,`Shipping an optimised model saved on one machine to different hardware.`,`Requesting a GPU execution provider that is not installed and silently running on the CPU.`,`Forgetting that preprocessing and postprocessing are not in the ONNX file unless you put them there.`],industryUseCases:[`Cross-platform deployment of vision, speech and NLP encoder models.`,`Low-latency CPU inference in C++, C# and Java backend services.`,`Edge devices using hardware-specific execution providers.`,`Model interchange between research (PyTorch) and production teams.`],interviewQuestions:[{question:`What does an ONNX file contain?`,answer:`A protobuf graph of nodes using versioned standard operators, initialisers holding the weights, typed and shaped inputs and outputs (possibly with symbolic dimensions), the opset version and metadata. It does not contain your preprocessing or postprocessing unless you add them as operators.`},{question:`How do you verify an ONNX export?`,answer:`Run onnx.checker, inspect inputs, outputs, shapes and opset, then run the model in ONNX Runtime on held-out inputs and compare with the original framework using a tolerance. Here the largest difference was 9.5e-7 with identical classes. Also test edge cases such as different batch sizes.`},{question:`What are execution providers in ONNX Runtime?`,answer:`Pluggable backends such as CPU, CUDA, TensorRT, DirectML or OpenVINO. The runtime assigns each graph node to the first provider in your priority list that supports it, falling back to the CPU. You must install the package and drivers for a provider and check which one is actually used.`},{question:`Why might ONNX Runtime be faster than PyTorch for the same model?`,answer:`It is built for inference: no autograd bookkeeping, a lighter per-call path, graph optimisations such as operator fusion and constant folding, and tuned kernels. Here it was about 1.4× faster at batch 1 and batch 300 on one CPU thread. The gain depends on the model, so measure it.`}],checkpoint:[`Can you export a PyTorch model to ONNX with a dynamic batch dimension and validate it?`,`Can you read an ONNX graph: operators, initialisers, inputs, outputs and opset?`,`Can you run it with ONNX Runtime and prove parity with PyTorch?`,`Can you explain graph optimisation levels and execution providers?`],summary:[`ONNX is a portable graph format of standard operators plus weights; ONNX Runtime executes it from many languages.`,`The exported MLP was 263,638 bytes: two Gemm nodes and a Relu with a symbolic batch dimension.`,`Parity with PyTorch was 9.5e-7 with identical classes; the runtime fused Gemm + Relu into FusedGemm.`,`ONNX Runtime took 32.9 µs vs 46.6 µs (batch 1) and 440.5 vs 598.9 µs (batch 300) on one CPU thread.`,`Create sessions once, choose execution providers deliberately, and keep pre- and postprocessing in the contract.`],resources:[{title:`ONNX — Concepts`,url:`https://onnx.ai/onnx/intro/concepts.html`},{title:`ONNX — Operator reference`,url:`https://onnx.ai/onnx/operators/`},{title:`PyTorch — Exporting to ONNX`,url:`https://docs.pytorch.org/docs/stable/onnx_export.html`},{title:`ONNX Runtime — Documentation`,url:`https://onnxruntime.ai/docs/`},{title:`ONNX Runtime — Graph optimisations`,url:`https://onnxruntime.ai/docs/performance/model-optimizations/graph-optimizations.html`},{title:`ONNX Runtime — Execution providers`,url:`https://onnxruntime.ai/docs/execution-providers/`},{title:`Netron — model graph viewer`,url:`https://netron.app/`}],versionNotes:[`Measured with torch 2.14.1 (CPU build), onnx 1.23.2 and onnxruntime 1.23.2 on Windows (Python 3.10, i5-10300H, one thread). PyTorch 2.9 and later default to the torch.export-based ONNX exporter, which needs onnxscript; this lesson used the legacy exporter with dynamo=False.`]};export{e as default};