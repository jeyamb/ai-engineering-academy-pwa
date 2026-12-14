var e={day:40,phase:6,title:`C++ Inference Integration`,tagline:`Put the Day 38 ONNX model behind a C++ class: Ort::Env and Ort::Session, zero-copy input tensors, preprocessing that matches Python exactly, an end-to-end parity test, latency and throughput, and one session shared across threads.`,estimatedMinutes:150,objectives:[`Load an ONNX model with the ONNX Runtime C++ API and read its input and output contract from the model.`,`Wrap a contiguous C++ buffer as an input tensor without copying, run the session and read the output.`,`Reimplement Python preprocessing in C++ and prove end-to-end parity with a reference file.`,`Measure per-call latency, batching gains and multi-threaded throughput on one shared session.`,`Recognise integration bugs that are not model bugs: file encodings, Unicode handling and packaging noise.`],introduction:`Day 37 split a model into preprocessing, inference and postprocessing. Day 38 exported the PyTorch classifier to ONNX and ran it from Python. Today the same \`classifier.onnx\` (263,638 bytes, two Gemm layers and a ReLU) runs **inside a C++ program**, which is how most C++ products ship AI: the model is a file, ONNX Runtime is a library, and the application owns everything around them.

The \`SeverityClassifier\` class is about 90 lines. It was built with GCC 14.4 against Debian's \`libonnxruntime-dev\` 1.21.0 (ORT API version 21) in the Phase 6 container, and tested against a reference file of 34 log lines produced by Python preprocessing and PyTorch:

- **Parity:** maximum logit difference **9.54e-07**, **0** label mismatches, including a line with quotes, a line starting with "Ü" and an empty string.
- **Latency:** 12.4–12.8 µs per call for one line, including C++ preprocessing. A batch of 34 took about 115 µs, or **3.4 µs per line**.
- **Threads:** one session shared by 1, 2 and 4 threads gave about 78–81k, 134–136k and 178–184k classifications per second (two runs, 4 vCPUs).

The first run did not get that far. It aborted with \`parse error … invalid string: ill-formed UTF-8 byte\`: the Python script had written the reference file in Windows' default cp1252 encoding, so "Ü" was not valid UTF-8. The fix was one argument, \`encoding="utf-8"\`. Integration bugs like this are more common than model bugs, which is why the parity test exists.`,whyItExists:`A model trained in Python is only useful once it runs where the product runs: a service written in C++, a medical or industrial device, a desktop application or an edge box. Embedding the Python interpreter there is heavy and fragile. Calling a remote model server (Day 39) adds network latency and a dependency.

ONNX Runtime gives a third option: load the exported graph in-process through a stable C API with a header-only C++ wrapper, with optimised CPU kernels and optional GPU and NPU execution providers. The application keeps full control of memory, threads and error handling, which is exactly what C++ teams want.`,problemItSolves:`- **No Python at runtime:** the product links one shared library and loads one model file.
- **Microsecond inference:** no network hop and no interpreter; 12.8 µs per line including preprocessing in the measured run.
- **Verified correctness:** the parity test proves C++ preprocessing plus ORT matches Python preprocessing plus PyTorch.
- **Concurrency:** one session serves many threads, so memory for weights is paid once.
- **Contract checking:** names and shapes are read from the model, so a wrong model file fails at start-up, not in production traffic.`,internalWorking:"#### The objects\n\n| C++ object | Role | Lifetime |\n|---|---|---|\n| `Ort::Env` | Logging and global state | Create before any session; destroy after all sessions |\n| `Ort::SessionOptions` | Threads, optimisation level, execution providers | Only needed while creating the session |\n| `Ort::Session` | The loaded, optimised graph | Long-lived; shared across threads |\n| `Ort::MemoryInfo` | Where a tensor's memory lives (CPU here) | Per call or cached |\n| `Ort::Value` | A tensor: data pointer, element type and shape | Per call |\n\nMember order matters: `env_` is declared before `session_`, so C++ destroys the session first and the environment last.\n\n#### One inference call\n\n1. **Featurize** each text into a row of a contiguous, row-major `std::vector<float>` of shape [n, 1024].\n2. **Wrap, do not copy:** `Ort::Value::CreateTensor<float>(mem, data, count, shape, rank)` creates a tensor that points at your buffer. The buffer must outlive `Run`.\n3. **Run** with the input and output names read from the model at start-up. ORT allocates the output tensor and returns it as an `Ort::Value`.\n4. **Postprocess** the [n, 3] logits: softmax, argmax, confidence threshold (0.80, else `needs_review`).\n\nErrors are reported as `Ort::Exception`. A missing file, a wrong input name or a shape mismatch throws, so wrap session creation where you can report it clearly.\n\n#### Threads\n\nONNX Runtime's design documentation states that multiple threads can call `Run()` on the same session; kernels are stateless. In the C++ wrapper `Run` is a non-const member function, so a const `classify` method needs the session member declared `mutable`. There are two kinds of parallelism:\n\n- **Intra-op threads** (`SetIntraOpNumThreads`): ORT splits one operator across threads. Useful for large single requests.\n- **Request-level threads:** your own threads each call `Run`. For many small requests this scales better; here intra-op threads were set to 1 and throughput rose 2.3× from 1 to 4 threads.\n\nThroughput did not rise 4×. Likely reasons: the 4 vCPUs of the Docker VM are shared with the OS and other running containers, and each call is short, so per-call allocation (the input vector and the output tensor) and memory traffic weigh heavily.\n\n#### Parity is end-to-end\n\nChecking only the model (feed the same feature vector to both runtimes) misses the most common skew: **preprocessing**. The reference file therefore holds raw text and PyTorch logits computed from Python features, and the C++ test runs its own featurizer on the same text. Both sides lower-case the text, keep ASCII letters and digits as tokens, map all-digit tokens to `<num>`, hash with 32-bit FNV-1a into 1,024 buckets and L2-normalise.\n\nByte-level C++ and Unicode-aware Python agree on \"Ü\" (both treat it as a separator), but not on every input: Python lower-cases the Kelvin sign (U+212A, drawn like a capital K) to ASCII \"k\", giving `['kernel', 'panic']`, while the C++ code drops its three UTF-8 bytes and produces \"ernel\". Parity tests should include such inputs from real logs.",architecture:{overview:`How the class, the model file and the test fit together.`,diagram:`
  start-up                                   per call: classify(span<const string>)
  ────────                                   ───────────────────────────────────────
  Ort::Env (logging)                         texts ──> featurize (FNV-1a, <num>, L2)
  SessionOptions: 1 intra-op thread,                    │ rows of one vector<float> [n,1024]
                  ORT_ENABLE_ALL                        v
  Ort::Session("classifier.onnx")            Ort::Value::CreateTensor (no copy)
    read input/output names                             │
    check input shape [batch, 1024]                     v
                                             session_.Run  <── shared by many threads
                                                        │ logits [n,3]
  test: parity.json (Python + PyTorch)                  v
    34 texts + reference logits  ──compare──> softmax, argmax, 0.80 threshold
    max |diff| 9.54e-07, 0 mismatches        -> Prediction{label, confidence, logits}`,steps:[`Create the environment and session once, reading names and checking the input shape from the model.`,`Featurize a batch of texts into one contiguous buffer with the same rules as the Python training code.`,`Wrap the buffer as a tensor without copying and run the session.`,`Turn logits into labels with softmax and a confidence threshold.`,`Prove end-to-end parity against a reference file produced by the Python pipeline, then measure latency and throughput.`]},terminology:[{term:`Ort::Env`,definition:`The ONNX Runtime environment object holding logging and global state; created before any session.`},{term:`Ort::Session`,definition:`A loaded and optimised model that executes inference with Run().`},{term:`Ort::Value`,definition:`The C++ type for a tensor (or other ONNX value) passed to and returned from Run().`},{term:`Zero-copy tensor`,definition:`A tensor created over memory the application already owns, so no data is copied before inference.`},{term:`Intra-op threads`,definition:`Threads ONNX Runtime uses to parallelise a single operator within one Run() call.`},{term:`End-to-end parity test`,definition:`A test comparing the full production pipeline, including preprocessing, with the reference pipeline on the same raw inputs.`},{term:`Training-serving skew`,definition:`A difference between how data is processed in training and in production, causing silent accuracy loss.`}],realWorldExamples:[`Medical imaging and patient-monitoring software running classifiers in-process in C++ for predictable latency.`,`Desktop applications shipping ONNX models for features such as noise suppression or text classification.`,`Industrial inspection systems running vision models on edge devices with ONNX Runtime.`,`High-throughput C++ log and telemetry pipelines scoring events with small models.`],cppBridge:"This lesson is C++ throughout; points worth stating explicitly:\n\n- **RAII everywhere:** every `Ort::` type owns its C handle and releases it in its destructor, so there are no explicit release calls. Declare members in dependency order (`env_` before `session_`).\n- **const and thread-safety:** `classify` is logically const and thread-safe, but `Ort::Session::Run` is not a const member, hence `mutable Ort::Session`. The comment next to it records why, because `mutable` is often a code-review red flag.\n- **`std::span<const std::string>`** accepts a vector, an array or a slice (`std::span(texts).first(1)`) without copying.\n- **Contiguous row-major buffers** are what the tensor API expects; `std::vector<float>` with index `i * 1024 + j` is exactly that.\n- **`std::jthread`** joins on destruction, so clearing the vector waits for all workers.\n- **Byte-level text processing:** `std::isalnum` and `std::tolower` must receive values representable as `unsigned char`; passing a negative `char` is undefined behaviour. The loop iterates over `unsigned char` for that reason.",implementation:"Integrate the model and prove it:\n\n1. Copy `classifier.onnx` from Day 38 and run `python make_parity.py` to write `parity.json` (UTF-8) with Python features and PyTorch logits.\n2. In the Phase 6 container (or any Linux machine with the ONNX Runtime and nlohmann/json development packages): `cmake -S . -B build -G Ninja && cmake --build build`.\n3. Run `./build/app` from the folder that contains the model and the reference file. Check the parity line first: a large difference or any label mismatch means the pipelines disagree.\n4. Compare batch 1 and batch 34 per-line latency, and 1, 2 and 4 threads.\n5. With Debian's package, redirect stderr (`./build/app 2> err.txt`); see the version notes for the start-up messages.",codeExamples:[{id:`severity-classifier`,title:`severity_classifier.hpp — preprocessing, ONNX Runtime and postprocessing in one class`,language:`cpp`,code:`// SeverityClassifier: Day 37 preprocessing + the Day 38 ONNX model behind one thread-safe C++ interface.
#pragma once
#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <span>
#include <stdexcept>
#include <string>
#include <vector>

#include <onnxruntime_cxx_api.h>

class SeverityClassifier {
public:
    static constexpr int kDim = 1024;
    static constexpr std::array<const char*, 3> kLabels{"info", "warning", "critical"};

    struct Prediction { std::string label; float confidence; std::array<float, 3> logits; };

    explicit SeverityClassifier(const char* model_path, int threads = 1)
        : env_(ORT_LOGGING_LEVEL_WARNING, "severity"), session_(nullptr) {
        Ort::SessionOptions opts;
        opts.SetIntraOpNumThreads(threads);
        opts.SetGraphOptimizationLevel(GraphOptimizationLevel::ORT_ENABLE_ALL);
        session_ = Ort::Session(env_, model_path, opts);
        Ort::AllocatorWithDefaultOptions alloc;                           // read the contract from the model itself
        input_name_ = session_.GetInputNameAllocated(0, alloc).get();
        output_name_ = session_.GetOutputNameAllocated(0, alloc).get();
        auto shape = session_.GetInputTypeInfo(0).GetTensorTypeAndShapeInfo().GetShape();
        if (shape.size() != 2 || shape[1] != kDim) throw std::runtime_error("model input is not [batch, 1024]");
    }

    // Classify a batch. Thread-safe: Ort::Session::Run may be called concurrently.
    std::vector<Prediction> classify(std::span<const std::string> texts, float threshold = 0.80f) const {
        const int64_t n = static_cast<int64_t>(texts.size());
        std::vector<float> input(static_cast<size_t>(n) * kDim, 0.0f);    // contiguous, row-major [n, 1024]
        for (int64_t i = 0; i < n; ++i) featurize(texts[i], &input[i * kDim]);

        auto mem = Ort::MemoryInfo::CreateCpu(OrtArenaAllocator, OrtMemTypeDefault);
        std::array<int64_t, 2> shape{n, kDim};
        Ort::Value in = Ort::Value::CreateTensor<float>(mem, input.data(), input.size(), shape.data(), shape.size());
        const char* in_names[] = {input_name_.c_str()};
        const char* out_names[] = {output_name_.c_str()};
        auto out = session_.Run(Ort::RunOptions{nullptr}, in_names, &in, 1, out_names, 1);
        const float* logits = out[0].GetTensorData<float>();

        std::vector<Prediction> result;
        result.reserve(texts.size());
        for (int64_t i = 0; i < n; ++i) {
            std::array<float, 3> z{logits[i * 3], logits[i * 3 + 1], logits[i * 3 + 2]};
            float mx = *std::max_element(z.begin(), z.end()), sum = 0.0f;
            std::array<float, 3> p{};
            for (int k = 0; k < 3; ++k) sum += p[k] = std::exp(z[k] - mx);
            size_t best = std::max_element(p.begin(), p.end()) - p.begin();
            float conf = p[best] / sum;
            result.push_back({conf >= threshold ? kLabels[best] : "needs_review", conf, z});
        }
        return result;
    }

private:
    static uint32_t fnv1a(const std::string& s) {
        uint32_t h = 2166136261u;
        for (unsigned char c : s) { h ^= c; h *= 16777619u; }
        return h;
    }

    static void featurize(const std::string& text, float* x) {          // writes kDim floats, L2-normalised
        std::string cur;
        auto flush = [&] {
            if (cur.empty()) return;
            bool digits = std::all_of(cur.begin(), cur.end(), [](unsigned char c) { return std::isdigit(c); });
            x[fnv1a(digits ? std::string("<num>") : cur) % kDim] += 1.0f;
            cur.clear();
        };
        for (unsigned char c : text) {
            if (c < 128 && std::isalnum(c)) cur += static_cast<char>(std::tolower(c));
            else flush();
        }
        flush();
        float norm = 0.0f;
        for (int i = 0; i < kDim; ++i) norm += x[i] * x[i];
        if (norm > 0) for (int i = 0; i < kDim; ++i) x[i] /= std::sqrt(norm);
    }

    Ort::Env env_;
    mutable Ort::Session session_;     // Run() is not const in the C++ API, but ONNX Runtime documents it as thread-safe
    std::string input_name_, output_name_;
};`,walkthrough:[{lines:`15-20`,text:`Fixed contract: 1,024 features, three labels, and a Prediction that keeps the raw logits for testing.`},{lines:`22-33`,text:`Create the session with one intra-op thread and all graph optimisations, then read input and output names from the model and reject a model whose input is not [batch, 1024].`},{lines:`35-46`,text:`Featurize the batch into one contiguous buffer, wrap it as a tensor without copying, and run the session.`},{lines:`47-60`,text:`Softmax with the maximum subtracted for numerical stability, then the 0.80 confidence threshold.`},{lines:`64-86`,text:`FNV-1a hashing and tokenisation that mirror the Python code: ASCII letters and digits, lower case, <num> for digit-only tokens, L2 normalisation.`},{lines:`88-90`,text:`Members in dependency order; the session is mutable because Run is non-const yet documented as safe to call concurrently.`}],runNote:`Real run (GCC 14.4.0, ONNX Runtime 1.21.0 from Debian 13, 4 vCPUs): session created in 346–354 ms; parity over 34 cases max |logit diff| 9.53674e-07, argmax mismatches 0. Last four predictions: needs_review 0.669 "Kernel panic on node-7", needs_review 0.571 for the quoted line, warning 0.986 "ÜNICODE disk usage 97% on db-1", needs_review 0.421 for the empty string.`},{id:`app`,title:`app.cpp — parity test, latency and shared-session throughput`,language:`cpp`,code:`// Integration test and benchmark for SeverityClassifier: end-to-end parity, latency, and shared use across threads.
#include <chrono>
#include <fstream>
#include <iostream>
#include <thread>

#include <nlohmann/json.hpp>

#include "severity_classifier.hpp"

using Clock = std::chrono::steady_clock;

static double micros(Clock::time_point a, Clock::time_point b) {
    return std::chrono::duration<double, std::micro>(b - a).count();
}

int main() {
    auto t0 = Clock::now();
    SeverityClassifier clf("classifier.onnx");
    std::cout << "session created in " << micros(t0, Clock::now()) / 1000 << " ms (ORT API version " << ORT_API_VERSION << ")\\n";

    nlohmann::json ref = nlohmann::json::parse(std::ifstream("parity.json"));
    std::vector<std::string> texts;
    for (const auto& c : ref["cases"]) texts.push_back(c["text"]);
    auto preds = clf.classify(texts);
    double max_diff = 0;
    int label_mismatch = 0;
    for (size_t i = 0; i < texts.size(); ++i) {
        const auto& expect = ref["cases"][i]["logits"];
        size_t best_ref = 0;
        for (int k = 0; k < 3; ++k) {
            max_diff = std::max(max_diff, std::abs(preds[i].logits[k] - expect[k].get<double>()));
            if (expect[k].get<double>() > expect[best_ref].get<double>()) best_ref = k;
        }
        size_t best = std::max_element(preds[i].logits.begin(), preds[i].logits.end()) - preds[i].logits.begin();
        label_mismatch += best != best_ref;
    }
    std::cout << "end-to-end parity (C++ preprocessing + ORT vs Python preprocessing + PyTorch): " << texts.size()
              << " cases, max |logit diff| = " << max_diff << ", argmax mismatches = " << label_mismatch << "\\n";
    for (size_t i = texts.size() - 4; i < texts.size(); ++i)
        std::cout << "  " << preds[i].label << " " << preds[i].confidence << "  \\"" << texts[i] << "\\"\\n";

    for (int batch : {1, 34}) {                           // latency per call, after warm-up
        std::vector<std::string> b(texts.begin(), texts.begin() + batch);
        clf.classify(b);
        const int n = batch == 1 ? 5000 : 1000;
        auto a = Clock::now();
        for (int i = 0; i < n; ++i) clf.classify(b);
        double us = micros(a, Clock::now()) / n;
        std::cout << "batch " << batch << ": " << us << " us/call, " << us / batch << " us/line\\n";
    }

    for (int threads : {1, 2, 4}) {                       // one shared session, several worker threads
        const int per_thread = 4000;
        auto a = Clock::now();
        std::vector<std::jthread> pool;
        for (int t = 0; t < threads; ++t)
            pool.emplace_back([&] { for (int i = 0; i < per_thread; ++i) clf.classify(std::span(texts).first(1)); });
        pool.clear();                                     // jthread joins on destruction
        double s = micros(a, Clock::now()) / 1e6;
        std::cout << threads << " thread(s) sharing one session: " << static_cast<long>(threads * per_thread / s)
                  << " classifications/s\\n";
    }
}`,walkthrough:[{lines:`17-20`,text:`Time session creation, which includes loading and optimising the graph.`},{lines:`22-41`,text:`Load the Python reference, classify all 34 texts in one batch, and report the largest logit difference and any argmax mismatch.`},{lines:`43-51`,text:`Latency after a warm-up call: 5,000 calls of batch 1 and 1,000 calls of batch 34.`},{lines:`53-63`,text:`1, 2 and 4 jthreads share one classifier and each make 4,000 single-line calls.`}],runNote:`Two real runs: batch 1 took 12.43 and 12.83 µs per call; batch 34 took 114.4 and 114.9 µs per call (3.37 and 3.38 µs per line). Shared session: 78,094 / 80,906 classifications/s with 1 thread, 136,051 / 133,834 with 2, and 178,260 / 184,495 with 4. For comparison, Day 38 measured 32.9 µs for the same model through ONNX Runtime from Python at batch 1, without preprocessing.`},{id:`cmake`,title:`CMakeLists.txt — linking ONNX Runtime and nlohmann/json`,language:`cmake`,code:`cmake_minimum_required(VERSION 3.20)
project(severity_app CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()
find_package(onnxruntime REQUIRED)            # Debian: libonnxruntime-dev provides onnxruntime::onnxruntime
find_package(nlohmann_json 3.11 REQUIRED)
add_executable(app app.cpp)
target_link_libraries(app PRIVATE onnxruntime::onnxruntime nlohmann_json::nlohmann_json)
target_compile_options(app PRIVATE -Wall -Wextra)`,walkthrough:[{lines:`1-4`,text:`C++20, required, for std::span and std::jthread.`},{lines:`5-7`,text:`A Release build by default, so the timings measure optimised code.`},{lines:`8-12`,text:`Find ONNX Runtime and nlohmann/json through their CMake packages and link the imported targets.`}],runNote:`Debian's libonnxruntime-dev 1.21.0 installs the onnxruntime CMake package with the target onnxruntime::onnxruntime. ldd shows the binary loading libonnxruntime.so.1.21, libonnx.so.1 and libonnx_proto.so.1.`},{id:`make-parity`,title:`make_parity.py — the reference file from the Python pipeline`,language:`python`,code:`"""Reference outputs for the C++ integration test: Python preprocessing + PyTorch logits for sample log lines."""
import json
import random
import sys

import numpy as np
import torch

sys.path.insert(0, "../d37")
from train_export import LABELS, features, sample

rng = random.Random(2026)
texts = [sample(rng, lab) for lab in LABELS for _ in range(10)] + [
    "Kernel panic on node-7", "said \\"stop\\" then crashed", "ÜNICODE disk usage 97% on db-1", ""]
model = torch.load("../d38/classifier.pt", weights_only=False).eval()
with torch.no_grad():
    logits = model(torch.tensor(np.stack([features(t) for t in texts]))).numpy()
json.dump({"labels": LABELS, "cases": [{"text": t, "logits": l.tolist()} for t, l in zip(texts, logits)]},
          open("parity.json", "w", encoding="utf-8"), ensure_ascii=False)   # explicit: Windows defaults to cp1252
print(f"wrote parity.json with {len(texts)} cases")`,walkthrough:[{lines:`9-10`,text:`Reuse the exact training-time features and sample generator from Day 37.`},{lines:`12-14`,text:`30 generated lines plus four edge cases: a real-looking line, quotes, a non-ASCII letter and an empty string.`},{lines:`15-17`,text:`PyTorch logits from the Day 38 model, the reference the C++ pipeline must match.`},{lines:`18-19`,text:`Write UTF-8 explicitly. Without encoding="utf-8", Python on Windows wrote cp1252 and nlohmann/json rejected the file.`}],runNote:`Real error from the first attempt: [json.exception.parse_error.101] parse error at line 1, column 3805: syntax error while parsing value - invalid string: ill-formed UTF-8 byte. After adding encoding="utf-8" the file parsed and parity passed.`}],exercises:[{title:`Find a skew case`,level:`beginner`,task:`Add "\\u212Aernel panic on node-7" (Kelvin sign) to make_parity.py and rerun the parity test.`,solution:`Python lower-cases U+212A to ASCII "k" and tokenises ["kernel", "panic", ...]; the C++ code treats the three UTF-8 bytes as separators and produces "ernel". Expect a logit difference far above 1e-6, and possibly a different label. Fix it by normalising text the same way on both sides (for example, ASCII-only lower-casing in Python, or Unicode case folding in C++ with ICU).`},{title:`Intra-op versus request threads`,level:`intermediate`,task:`Construct the classifier with 4 intra-op threads and rerun the benchmark. Then try batch 256.`,solution:`For tiny single-line calls, intra-op threads usually add coordination overhead and lower request-level throughput. For large batches they can help, because one operator has enough work to split. Choose based on measured request sizes, and avoid oversubscription: intra-op threads times request threads should not greatly exceed the cores.`},{title:`Clear start-up errors`,level:`intermediate`,task:`Point the program at a missing file and at the Day 37 model.json, and make it print one clear message instead of terminating.`,solution:`Catch Ort::Exception around construction and print e.what() with the path, then exit with a non-zero code. A missing or invalid file fails at session creation; a model with the wrong input shape fails the constructor's own check with "model input is not [batch, 1024]".`},{title:`Micro-batching service`,level:`advanced`,task:`Build a queue in front of the classifier: worker threads collect requests for up to 1 ms or 32 items, call classify once, and fulfil std::promise objects.`,solution:`Per-line cost dropped from 12.8 µs at batch 1 to 3.4 µs at batch 34 here, so batching raises throughput at the cost of up to 1 ms extra latency. Track queue time and batch size as metrics, and bound the queue so overload is rejected rather than growing memory.`}],commonMistakes:[`Testing only the model with shared feature vectors, and missing preprocessing skew between Python and C++.`,`Writing reference files without an explicit UTF-8 encoding on Windows.`,`Creating a new Ort::Session per request instead of once (session creation took about 350 ms here).`,`Letting the input buffer go out of scope before Run when using a zero-copy tensor.`,`Hard-coding input and output names instead of reading them from the model.`,`Setting many intra-op threads and many request threads together, oversubscribing the CPU.`,`Passing a negative char to std::isalnum or std::tolower.`],industryUseCases:[`Embedding classifiers and detectors in C++ services where Python is not allowed in production.`,`Shipping one ONNX model to Windows, Linux and embedded targets with the same C++ code.`,`Regulated products that need repeatable, version-pinned inference with documented parity tests.`,`Replacing remote model calls with in-process inference for small, latency-critical models.`],interviewQuestions:[{question:`How do you run an ONNX model from C++?`,answer:`Create an Ort::Env, configure Ort::SessionOptions, create an Ort::Session from the model file, read input and output names and shapes, wrap your input buffer with Ort::Value::CreateTensor, call Run and read the output tensor. Create the session once and reuse it.`},{question:`Is an ONNX Runtime session thread-safe?`,answer:`ONNX Runtime documents that multiple threads can call Run on the same session. Each thread uses its own input and output values. In the measured run one shared session scaled from about 80k to 184k classifications per second on 4 threads.`},{question:`How do you prove a C++ port of a Python model is correct?`,answer:`With an end-to-end parity test on raw inputs: generate reference outputs with the Python pipeline, run the C++ pipeline on the same raw text, and compare outputs within a tolerance and labels exactly. Include edge cases such as empty strings, quotes and non-ASCII text.`},{question:`When should you batch inference calls?`,answer:`When throughput matters and you can tolerate a little extra latency. Here a batch of 34 cost 3.4 µs per line versus 12.8 µs for single calls. Use a short time and size limit so latency stays bounded.`}],checkpoint:[`Can you create a session, read its input and output contract and run it from C++?`,`Can you build a zero-copy input tensor from a std::vector and explain its lifetime rule?`,`Can you write an end-to-end parity test that includes preprocessing?`,`Can you explain intra-op threads versus request-level threads?`],summary:[`ONNX Runtime runs an exported model in-process in C++ through RAII wrappers over a stable C API.`,`Measured: 0 label mismatches and 9.54e-07 maximum logit difference against Python plus PyTorch on 34 raw inputs.`,`Batch 1 took about 12.8 µs per line including preprocessing; batch 34 took 3.4 µs per line.`,`One shared session served 4 threads at about 180k classifications per second.`,`The real bugs were integration bugs: a cp1252 reference file, and Unicode cases where Python and C++ tokenise differently.`],resources:[{title:`ONNX Runtime — Get started with C++`,url:`https://onnxruntime.ai/docs/get-started/with-cpp.html`},{title:`ONNX Runtime — C and C++ API reference`,url:`https://onnxruntime.ai/docs/api/c/`},{title:`ONNX Runtime — Ort::Session reference`,url:`https://onnxruntime.ai/docs/api/c/struct_ort_1_1_session.html`},{title:`ONNX Runtime — High-level design (concurrent Run)`,url:`https://onnxruntime.ai/docs/reference/high-level-design.html`},{title:`ONNX Runtime — Thread management`,url:`https://onnxruntime.ai/docs/performance/tune-performance/threading.html`},{title:`Debian — libonnxruntime-dev (trixie)`,url:`https://packages.debian.org/trixie/libonnxruntime-dev`},{title:`nlohmann/json`,url:`https://github.com/nlohmann/json`}],versionNotes:[`Built with GCC 14.4.0, CMake 3.31.6 and Debian 13 packages libonnxruntime-dev 1.21.0 (ORT_API_VERSION 21) and nlohmann-json 3.11.3, in a Docker container on Windows with 4 vCPUs. The model and reference outputs come from PyTorch 2.14.1 (CPU) on the host.`,`With this Debian build, every run printed 567 "Schema error: Trying to register schema with name … but it is already registered" lines to stderr during start-up. Both locations named in each message are the same ONNX source file, which suggests the operator schemas are registered twice (the binary also links the separately packaged libonnx.so.1). Parity and labels were unaffected. Check start-up output when choosing between a distribution package and Microsoft's release archives.`]};export{e as default};