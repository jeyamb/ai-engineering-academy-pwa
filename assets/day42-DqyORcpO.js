var e={day:42,phase:6,title:`Performance Optimization`,tagline:`Measure, profile, change one thing, measure again: latency percentiles, instruction counts with callgrind, ONNX Runtime and Python profilers, Amdahl's law, and GPU layer offload, with every number from real runs.`,estimatedMinutes:170,objectives:[`Benchmark properly: warm-up, many samples, percentiles (p50, p90, p99), repeated runs and a correctness check for every variant.`,`Profile CPU code with callgrind, ONNX Runtime's profiler and Python's cProfile, and know what each one distorts.`,`Remove hot spots one at a time in C++ and quantify each step, using Amdahl's law to predict the ceiling.`,`Measure GPU offload of an LLM and explain why partial offload helps decoding so little.`,`Recognise benchmark traps: noisy timers, profiler overhead, caches that skip work, and shared state between variants.`],introduction:`Performance work is a loop: **measure, find where time goes, change one thing, check the output is still correct, measure again.** Today runs that loop on the Day 40 C++ classifier and on an LLM.

**C++ classifier, five variants** (identical outputs, three runs each, batch 1):

| Variant | Instructions per call | p50 | p99 | 4 threads |
|---|---|---|---|---|
| v0 Day 40 baseline | 64,499 | 11.3–12.1 µs | 39.0–42.0 µs | 148–193k/s |
| v1 one-pass featurize | 58,351 | 10.7–12.8 µs | 36.1–38.1 µs | 161–202k/s |
| v2 + reused input buffer | 57,014 | 10.5–12.1 µs | 35.1–38.9 µs | 137–201k/s |
| v3 + preallocated output | 54,086 | 9.9–10.6 µs | 33.7–34.0 µs | 200–248k/s |
| v4 + sparse features | 45,035 | 8.5–8.6 µs | 30.7–31.9 µs | 251–273k/s |

Instruction counts (callgrind) fell 30% and are exactly repeatable; wall-clock steps v1 to v3 are partly hidden by noise, but v0 to v4 is clear in every run. The rest of each call is ONNX Runtime: one kernel alone accounts for 22,269 instructions, half of v4's total.

**The LLM** (llama3.2 3B, Q4_K_M, GTX 1650): decode ran at 5.4 tokens/s on the CPU, 16.0 with 22 of 29 layers on the GPU, and **45.2 with all 29**. Partial offload helps little because the slowest part dominates.

Three traps appeared along the way. A sparse variant was fast but **wrong** (logits off by 9.7) because \`thread_local\` buffers are shared by every instance on a thread. A GPU run reported **2,521 tokens/s** prefill on the CPU because Ollama had cached the prompt; the real figure was 37. And the profilers themselves doubled the time they measured.`,whyItExists:`Intuition about performance is usually wrong. Developers optimise the code they find interesting instead of the code that runs most, and a 10× speed-up of 5% of the runtime saves almost nothing. Profilers and disciplined benchmarks replace guesses with data.

For AI systems this matters at every layer. Preprocessing in Python can cost more than the model (Day 37). Small models are dominated by per-call overhead, large models by memory bandwidth (Day 33). Where layers run (GPU or CPU), batching and allocation patterns can change throughput by factors of two to ten.`,problemItSolves:`- **Finds the real bottleneck:** callgrind showed a 4 KB memset and a dense loop over 1,024 values on every call, neither visible in the source as "expensive".
- **Quantifies each change:** instruction counts per variant make even small gains measurable and repeatable.
- **Sets expectations:** Amdahl's law says that caching a Python function taking 22% of the time can give at most about 1.3×; three runs gave 1.1–1.4×, a spread as large as the effect.
- **Guides hardware decisions:** the offload sweep shows that a model must fit (almost) completely on the GPU to benefit.
- **Prevents false wins:** parity checks and fresh loads caught a wrong result and a cached result that would have looked like big speed-ups.`,internalWorking:`#### Benchmarking rules

1. **Warm up** before timing (first calls pay for page faults, lazy initialisation, caches).
2. **Many samples, percentiles:** report p50 (typical), p90/p99 (tail) and max, not only the mean. Here p99 was about 3× p50 and max reached 280–960 µs from OS scheduling.
3. **Repeat the whole run.** Single-thread throughput of the same v0 binary varied from 68k to 77k/s between runs on a 4-vCPU VM shared with other containers.
4. **Know your timer.** Every latency here was a multiple of 0.1 µs: the clock in this VM ticks in 100 ns steps, about 1% of a 10 µs call.
5. **Check correctness for every variant.** A fast wrong answer is not an optimisation.
6. **Prefer deterministic metrics when possible:** instruction counts from callgrind do not change between runs.

#### Profilers and their distortions

| Tool | What it measures | Distortion seen today |
|---|---|---|
| callgrind (valgrind) | Instructions per function, by simulating the CPU | Runs tens of times slower; counts instructions, not cache misses or stalls |
| ONNX Runtime profiler | Per-run and per-operator durations (JSON) | model_run median 16–21 µs vs about 9–10 µs per whole call without it |
| cProfile (Python) | Calls and time per Python function | 25–28 µs per line under the profiler vs 13.5–13.8 µs without |
| perf / sampling profilers | Where the CPU is, sampled at intervals | Low overhead; needs kernel support (not used in this container) |

Use profilers to find **where** time goes, then confirm the gain with an unprofiled benchmark.

#### What the profiles showed

- **callgrind, v0:** the classify function itself (inlined featurize) cost 10,187 instructions per call; \`memset\` 4,182 (zeroing 1,024 floats); \`malloc\`, \`_int_malloc\` and \`free\` about 4,840; ONNX Runtime's hottest function (no symbols in the Debian build) 22,269.
- **v4:** classify's own cost fell to 971 instructions per call; the memset disappeared; ONNX Runtime's 22,269 stayed, now 49% of the total. Further gains must come from ONNX Runtime or from batching (Day 40: 3.4 µs per line at batch 34).
- **ONNX Runtime profiler:** the fused first Gemm (with its ReLU) took 7–9 µs and the second Gemm 1–2 µs; the rest of each run was overhead outside the kernels.
- **cProfile:** \`fnv1a\` (a Python loop per byte) took 22% of the time; caching it with \`functools.lru_cache\` (93,116 hits, 70 misses) gave 1.1–1.4×.

#### Amdahl's law

If a fraction *p* of the time is sped up by a factor *s*, the overall speed-up is 1 / ((1 − p) + p / s). With p = 0.22 and s → ∞, the limit is 1.28×. The measured 1.1–1.4× is that limit plus noise (and cProfile's per-call overhead makes functions with many calls look bigger than they are). In C++, the one-pass featurizer saved about 1 µs per line, so it could only move a 12–13 µs call by about 1 µs.

#### GPU offload is Amdahl's law with hardware

During decode, each token passes through every layer in order. Layers in system RAM run on the CPU at a fraction of GPU speed, so the token waits for them. With 22 of 29 layers on the GPU, decode was 16.0 tokens/s; moving the last 7 tripled it to 45.2.`,architecture:{overview:`The optimisation loop applied to the C++ classifier.`,diagram:`
  ┌──────────── measure ────────────┐      bench.cpp: warm-up, 20,000 calls, p50/p90/p99/max,
  │                                  │      1 and 4 threads, parity vs v0 on 34 texts
  v                                  │
  profile ── callgrind: instructions per function (deterministic)
     │       ORT profiler: per-operator time (adds overhead)
     v
  hot spot?  v0: string per token · memset 4 KB · dense L2 over 1,024 · ORT output allocation
     │
     v
  change ONE thing ──> v1 one-pass featurize ──> v2 reuse buffer ──> v3 preallocated output ──> v4 sparse
     │                    58,351 instr/call        57,014                54,086                    45,035
     v
  correct? (parity) ── no ──> fix (v4: thread_local buffer shared between instances -> RAII-reset own buffer)
     │ yes
     └──> measure again; stop when the remaining time is in code you do not own (ORT GEMM: 22,269 instr/call)`,steps:[`Write a benchmark with warm-up, many samples, percentiles, thread counts and a correctness check.`,`Profile to find where time goes; prefer deterministic counts, and remember each profiler's overhead.`,`Change one thing at a time and keep the output identical.`,`Measure again across repeated runs and keep only changes that win consistently.`,`Stop when the remaining cost is outside your code, then change the shape of the work (batching, hardware) instead.`]},terminology:[{term:`Latency percentile (p50, p99)`,definition:`The value below which 50% or 99% of measured requests fall; p99 describes the slow tail users notice.`},{term:`Throughput`,definition:`Work completed per unit of time, such as classifications or tokens per second.`},{term:`Profiler`,definition:`A tool that attributes run time or instructions to functions or operators.`},{term:`callgrind`,definition:`A valgrind tool that counts executed instructions per function by simulating the program.`},{term:`Amdahl's law`,definition:`The overall speed-up is limited by the fraction of time that is not improved.`},{term:`Hot spot`,definition:`The small part of the code where most of the time is spent.`},{term:`Layer offload`,definition:`Placing some or all model layers in GPU memory; the rest run on the CPU from system RAM.`},{term:`Warm-up`,definition:`Untimed calls before measurement so one-time costs do not distort results.`}],realWorldExamples:[`Inference services reporting p50 and p99 latency per model version and blocking releases that regress them.`,`C++ teams using perf, VTune or callgrind in CI to catch instruction-count regressions.`,`LLM deployments choosing model size and quantization so that every layer fits in GPU memory.`,`Python data pipelines moving hot loops to vectorised NumPy, caches or compiled extensions after profiling.`],cppBridge:"Most of today's lessons are classic C++ performance practice applied to AI code:\n\n- **Allocation is expensive in hot paths:** v0 created a `std::string` per token and a new input vector per call. `std::string_view`, one-pass parsing and reused buffers removed most of it.\n- **`thread_local` has a sharp edge:** a function-level `thread_local` is shared by every object on that thread, not owned by one instance. The first v4 assumed its buffer was all zeros, but v3 had left data in it, and logits were off by 9.7. The fix gives sparse mode its own buffer and an RAII guard that restores the invariant even if `Run` throws.\n- **Avoid work proportional to capacity:** zeroing and normalising 1,024 floats when about 10 are non-zero is O(capacity), not O(input). Tracking touched slots made it O(tokens).\n- **`constexpr` hashing:** `fnv1a(\"<num>\")` is computed at compile time.\n- **Preallocated outputs:** ONNX Runtime's `Run` overload with caller-owned output values avoids an allocation per call (I/O binding generalises this to device memory).\n- **Build type:** RelWithDebInfo gives optimised code with symbols, so profilers can name your functions; the Debian ONNX Runtime library has no symbols, so its functions appear as addresses.",implementation:"Run each experiment from the `d42` folder:\n\n1. Copy `parity.json` (Day 40) and `classifier.onnx` (Day 38) into the folder.\n2. Build in the Phase 6 container with valgrind added (`cpp-ai-dev:3`): `cmake -S . -B build -G Ninja && cmake --build build`.\n3. `./build/bench` three times; compare the ranges, not single numbers.\n4. `sh callgrind.sh` for instruction counts per variant and the top functions of v4.\n5. `python ort_profile_summary.py ort_profile_<date>.json` on the profile written by the benchmark.\n6. On the host: `python profile_python.py` (needs the Day 37 code in `../d37`).\n7. `python gpu_offload.py` with nothing else on the GPU; it loads llama3.2 3B five times and unloads it at the end.",codeExamples:[{id:`tuned-classifier`,title:`tuned_classifier.hpp — each optimisation behind a switch`,language:`cpp`,code:`// TunedClassifier: the Day 40 classifier with each optimisation behind a switch, so every step can be measured.
#pragma once
#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <span>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>

#include <onnxruntime_cxx_api.h>

struct Tuning {
    bool fast_featurize = false;   // one pass, no std::string per token
    bool reuse_buffers = false;    // thread_local input buffer instead of a new vector per call
    bool prealloc_output = false;  // write logits into a caller-owned tensor instead of letting ORT allocate
    bool sparse_features = false;  // touch only non-zero slots: no 4 KB memset, no dense normalisation
};

constexpr uint32_t fnv1a(std::string_view s) {
    uint32_t h = 2166136261u;
    for (unsigned char c : s) { h ^= c; h *= 16777619u; }
    return h;
}

class TunedClassifier {
public:
    static constexpr int kDim = 1024;
    static constexpr std::array<const char*, 3> kLabels{"info", "warning", "critical"};
    struct Prediction { const char* label; float confidence; std::array<float, 3> logits; };

    TunedClassifier(const char* model_path, Tuning t, bool profile = false)
        : tuning_(t), env_(ORT_LOGGING_LEVEL_WARNING, "tuned"), session_(nullptr) {
        Ort::SessionOptions opts;
        opts.SetIntraOpNumThreads(1);
        opts.SetGraphOptimizationLevel(GraphOptimizationLevel::ORT_ENABLE_ALL);
        if (profile) opts.EnableProfiling("ort_profile");                // writes ort_profile_<date>.json
        session_ = Ort::Session(env_, model_path, opts);
    }

    std::string end_profiling() { Ort::AllocatorWithDefaultOptions a; return session_.EndProfilingAllocated(a).get(); }

    void classify(std::span<const std::string> texts, std::span<Prediction> out) const {
        const int64_t n = static_cast<int64_t>(texts.size());
        const size_t count = static_cast<size_t>(n) * kDim;
        // thread_local buffers are shared by every instance on this thread, so sparse mode gets its own buffer
        // whose invariant (all zero between calls) is restored by an RAII guard, even if Run throws.
        thread_local std::vector<float> reused, sparse_buf;
        thread_local std::vector<float*> touched;
        struct ResetTouched {
            ~ResetTouched() { for (float* v : touched) *v = 0.0f; touched.clear(); }
        } reset_on_exit;
        std::vector<float> fresh;
        std::vector<float>& input = tuning_.sparse_features ? sparse_buf : tuning_.reuse_buffers ? reused : fresh;
        if (tuning_.sparse_features) {
            if (input.size() < count) input.resize(count, 0.0f);          // invariant: all zero between calls
            for (int64_t i = 0; i < n; ++i) featurize_sparse(texts[i], &input[i * kDim], touched);
        } else {
            input.assign(count, 0.0f);                                    // no reallocation once capacity is reached
            for (int64_t i = 0; i < n; ++i)
                tuning_.fast_featurize ? featurize_fast(texts[i], &input[i * kDim]) : featurize_baseline(texts[i], &input[i * kDim]);
        }

        static const Ort::MemoryInfo mem = Ort::MemoryInfo::CreateCpu(OrtArenaAllocator, OrtMemTypeDefault);
        std::array<int64_t, 2> in_shape{n, kDim}, out_shape{n, 3};
        Ort::Value in = Ort::Value::CreateTensor<float>(mem, input.data(), count, in_shape.data(), 2);
        const char* in_names[] = {"features"};
        const char* out_names[] = {"logits"};
        const float* logits;
        thread_local std::vector<float> out_buf;
        std::vector<Ort::Value> allocated;
        if (tuning_.prealloc_output) {
            out_buf.resize(static_cast<size_t>(n) * 3);
            Ort::Value o = Ort::Value::CreateTensor<float>(mem, out_buf.data(), out_buf.size(), out_shape.data(), 2);
            session_.Run(Ort::RunOptions{nullptr}, in_names, &in, 1, out_names, &o, 1);
            logits = out_buf.data();
        } else {
            allocated = session_.Run(Ort::RunOptions{nullptr}, in_names, &in, 1, out_names, 1);
            logits = allocated[0].GetTensorData<float>();
        }

        for (int64_t i = 0; i < n; ++i) {
            std::array<float, 3> z{logits[i * 3], logits[i * 3 + 1], logits[i * 3 + 2]};
            float mx = *std::max_element(z.begin(), z.end()), sum = 0.0f, best_p = 0.0f;
            size_t best = 0;
            for (size_t k = 0; k < 3; ++k) {
                float p = std::exp(z[k] - mx);
                sum += p;
                if (p > best_p) { best_p = p; best = k; }
            }
            float conf = best_p / sum;
            out[i] = {conf >= 0.80f ? kLabels[best] : "needs_review", conf, z};
        }
    }

    // Day 40 version: builds a std::string per token and hashes it afterwards.
    static void featurize_baseline(const std::string& text, float* x) {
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
        if (norm > 0) for (int i = 0; i < kDim; ++i) x[i] /= std::sqrt(norm);   // sqrt inside the loop, as on Day 40
    }

    // Same result in one pass: hash while scanning, remember whether the token was all digits.
    static void featurize_fast(std::string_view text, float* x) {
        scan(text, [x](uint32_t slot) { x[slot] += 1.0f; });
        float norm = 0.0f;
        for (int i = 0; i < kDim; ++i) norm += x[i] * x[i];
        if (norm > 0) {
            float inv = 1.0f / std::sqrt(norm);
            for (int i = 0; i < kDim; ++i) x[i] *= inv;
        }
    }

    // Same again, but only the few non-zero slots are recorded, normalised and later reset.
    static void featurize_sparse(std::string_view text, float* x, std::vector<float*>& touched) {
        const size_t first = touched.size();
        scan(text, [&](uint32_t slot) {
            if (x[slot] == 0.0f) touched.push_back(&x[slot]);
            x[slot] += 1.0f;
        });
        float norm = 0.0f;
        for (size_t i = first; i < touched.size(); ++i) norm += *touched[i] * *touched[i];
        if (norm > 0) {
            float inv = 1.0f / std::sqrt(norm);
            for (size_t i = first; i < touched.size(); ++i) *touched[i] *= inv;
        }
    }

private:
    template <class Add>                         // tokenise ASCII letters/digits, lower-case, <num> for digit-only
    static void scan(std::string_view text, Add add) {
        constexpr uint32_t kNum = fnv1a("<num>");
        uint32_t h = 2166136261u;
        bool in_token = false, digits = true;
        for (unsigned char c : text) {
            bool alpha = (c | 0x20) >= 'a' && (c | 0x20) <= 'z', digit = c >= '0' && c <= '9';
            if (alpha || digit) {
                h = (h ^ (alpha ? (c | 0x20) : c)) * 16777619u;
                digits &= digit;
                in_token = true;
            } else if (in_token) {
                add((digits ? kNum : h) % kDim);
                h = 2166136261u, digits = true, in_token = false;
            }
        }
        if (in_token) add((digits ? kNum : h) % kDim);
    }

    Tuning tuning_;
    Ort::Env env_;
    mutable Ort::Session session_;
};`,walkthrough:[{lines:`16-27`,text:`Four switches, one per optimisation, and a constexpr FNV-1a usable at compile time.`},{lines:`46-65`,text:`Input buffers: a fresh vector, a reused thread_local one, or a separate sparse buffer kept all-zero by an RAII guard.`},{lines:`67-83`,text:`Run either lets ONNX Runtime allocate the output or writes into a preallocated thread_local tensor.`},{lines:`85-96`,text:`Softmax and threshold without allocations; labels are string literals, not std::string.`},{lines:`99-116`,text:`The Day 40 featurizer, kept as the baseline: a std::string per token and dense normalisation.`},{lines:`118-142`,text:`One-pass featurize (dense normalisation) and sparse featurize, which records touched slots so only those are normalised and reset.`},{lines:`145-162`,text:`The shared scanner: hashes lower-cased ASCII letters and digits on the fly and maps digit-only tokens to <num>.`}],runNote:`All variants produced logits identical to v0 on the 34 parity texts (max difference 0.0). Featurize alone: baseline 2.38–2.49 µs per line, one-pass 1.38–1.44 µs. The first sparse version without its own buffer gave a difference of 9.7 and was fixed as shown.`},{id:`bench`,title:`bench.cpp — parity, latency percentiles and threads for every variant`,language:`cpp`,code:`// Measure each optimisation of the classifier: parity, latency percentiles, threads, and a mode for profilers.
#include <algorithm>
#include <chrono>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <thread>

#include <nlohmann/json.hpp>

#include "tuned_classifier.hpp"

using Clock = std::chrono::steady_clock;
static double us(Clock::duration d) { return std::chrono::duration<double, std::micro>(d).count(); }

static const std::vector<std::pair<const char*, Tuning>> kVariants{
    {"v0 Day 40 baseline", {}},
    {"v1 + one-pass featurize", {true, false, false}},
    {"v2 + reused input buffer", {true, true, false}},
    {"v3 + preallocated output", {true, true, true}},
    {"v4 + sparse features", {true, true, true, true}},
};

int main(int argc, char** argv) {
    nlohmann::json ref = nlohmann::json::parse(std::ifstream("parity.json"));
    std::vector<std::string> texts;
    for (const auto& c : ref["cases"]) texts.push_back(c["text"]);
    std::vector<TunedClassifier::Prediction> out(texts.size());

    if (argc == 3) {                                   // ./bench <variant> <calls>: a plain loop for valgrind/perf
        int v = std::atoi(argv[1]), calls = std::atoi(argv[2]);
        TunedClassifier clf("classifier.onnx", kVariants[v].second);
        for (int i = 0; i < calls; ++i) clf.classify(std::span(texts).subspan(i % texts.size(), 1), out);
        std::cout << kVariants[v].first << ": " << calls << " calls done\\n";
        return 0;
    }

    {   // preprocessing alone: how much of a call is featurize?
        std::vector<float> x(TunedClassifier::kDim);
        for (int fast = 0; fast < 2; ++fast) {
            auto a = Clock::now();
            for (int r = 0; r < 20000; ++r)
                for (const auto& t : texts) {
                    std::fill(x.begin(), x.end(), 0.0f);
                    fast ? TunedClassifier::featurize_fast(t, x.data()) : TunedClassifier::featurize_baseline(t, x.data());
                }
            std::cout << (fast ? "featurize one-pass: " : "featurize baseline: ") << us(Clock::now() - a) / (20000.0 * texts.size())
                      << " us/line\\n";
        }
    }

    std::vector<std::array<float, 3>> base;
    for (const auto& [name, tuning] : kVariants) {
        TunedClassifier clf("classifier.onnx", tuning);
        clf.classify(texts, out);                        // parity against v0 on all 34 texts
        double diff = 0;
        if (base.empty()) for (auto& p : out) base.push_back(p.logits);
        for (size_t i = 0; i < out.size(); ++i)
            for (int k = 0; k < 3; ++k) diff = std::max(diff, double(std::abs(out[i].logits[k] - base[i][k])));

        const int calls = 20000;                         // latency distribution, batch 1
        std::vector<double> lat(calls);
        for (int i = 0; i < 1000; ++i) clf.classify(std::span(texts).subspan(i % texts.size(), 1), out);
        for (int i = 0; i < calls; ++i) {
            auto a = Clock::now();
            clf.classify(std::span(texts).subspan(i % texts.size(), 1), out);
            lat[i] = us(Clock::now() - a);
        }
        std::sort(lat.begin(), lat.end());
        auto pct = [&](double p) { return lat[static_cast<size_t>(p * (calls - 1))]; };
        double mean = 0;
        for (double l : lat) mean += l / calls;

        double tput[2];
        for (int t : {1, 4}) {                           // throughput, one shared session
            const int per_thread = 10000;
            auto a = Clock::now();
            {
                std::vector<std::jthread> pool;
                for (int w = 0; w < t; ++w)
                    pool.emplace_back([&, w] {
                        std::vector<TunedClassifier::Prediction> o(1);
                        for (int i = 0; i < per_thread; ++i) clf.classify(std::span(texts).subspan((i + w) % texts.size(), 1), o);
                    });
            }
            tput[t == 4] = t * per_thread / (us(Clock::now() - a) / 1e6);
        }
        std::printf("%-26s diff %.1e | mean %5.2f p50 %5.2f p90 %5.2f p99 %6.2f max %7.1f us | 1 thr %6.0f/s 4 thr %6.0f/s\\n",
                    name, diff, mean, pct(0.50), pct(0.90), pct(0.99), lat.back(), tput[0], tput[1]);
    }

    TunedClassifier prof("classifier.onnx", kVariants[4].second, true);   // ONNX Runtime's own per-operator profile
    for (int i = 0; i < 2000; ++i) prof.classify(std::span(texts).subspan(i % texts.size(), 1), out);
    std::cout << "ORT profile written to " << prof.end_profiling() << "\\n";
}`,walkthrough:[{lines:`16-22`,text:`The five variants, each adding one optimisation.`},{lines:`30-36`,text:`A plain loop mode for profilers: ./bench <variant> <calls>.`},{lines:`38-50`,text:`Time featurize alone to know its share of a call.`},{lines:`53-59`,text:`Parity: every variant must reproduce v0's logits on all 34 texts.`},{lines:`61-72`,text:`Warm-up, then 20,000 timed single calls, sorted for p50, p90, p99 and max.`},{lines:`74-89`,text:`Throughput with 1 and 4 threads sharing one session.`},{lines:`92-94`,text:`A short run of v4 with ONNX Runtime profiling enabled.`}],runNote:`Three real runs (GCC 14.4, RelWithDebInfo, ONNX Runtime 1.21.0, 4 vCPUs). Means: v0 13.17–13.96 µs, v1 12.26–13.85, v2 11.92–13.85, v3 11.10–11.71, v4 9.54–10.14. Single-thread throughput: v0 68–77k/s, v4 98–104k/s. Max latencies 279–960 µs. The intermediate steps overlap between runs: v1 and v2 were sometimes worse than v0 in mean latency or 4-thread throughput, while v3 and v4 were better on both in every run.`},{id:`callgrind`,title:`callgrind.sh — deterministic instruction counts`,language:`bash`,code:`#!/bin/sh
# Count instructions inside classify() for each variant: deterministic, unlike wall-clock time.
CALLS=2000
for v in 0 1 2 3 4; do
  valgrind --tool=callgrind --callgrind-out-file=callgrind.v$v.out "--toggle-collect=TunedClassifier::classify*" \\
    ./build/bench $v $CALLS >/dev/null 2>&1
  total=$(callgrind_annotate callgrind.v$v.out 2>/dev/null | grep "PROGRAM TOTALS" | awk '{gsub(",","",$1); print $1}')
  echo "variant $v: $((total / CALLS)) instructions per call"
done
echo "top functions, variant 4:"
callgrind_annotate callgrind.v4.out 2>/dev/null | grep -E "^ *[0-9,]+ \\(" | head -6 | cut -c1-140`,walkthrough:[{lines:`1-3`,text:`Instruction counts do not depend on load, clock speed or other containers, so small changes become visible.`},{lines:`4-9`,text:`--toggle-collect limits counting to classify(), excluding session creation and JSON parsing; divide by the number of calls.`},{lines:`10-11`,text:`callgrind_annotate lists functions by their own (exclusive) instruction count.`}],runNote:`Real output: 64,499 / 58,351 / 57,014 / 54,086 / 45,035 instructions per call for v0–v4. Top of v4: an unnamed ONNX Runtime function 44,538,000 instructions (49.45%, identical in every variant), free 4.6%, malloc 3.1%, classify itself 2.2% (1,942,739 for 2,000 calls). In v0 classify itself was 15.8% and memset 6.5%.`},{id:`ort-profile`,title:`ort_profile_summary.py — reading ONNX Runtime's profile`,language:`python`,code:`"""Summarise an ONNX Runtime profile: time per model run versus time inside operator kernels."""
import json
import sys
from collections import defaultdict
from statistics import median

events = json.load(open(sys.argv[1], encoding="utf-8"))
runs = [e["dur"] for e in events if e.get("cat") == "Session" and e["name"] == "model_run"]
execs = [e["dur"] for e in events if e.get("cat") == "Session" and e["name"] == "SequentialExecutor::Execute"]
kernels = defaultdict(list)
for e in events:
    if e.get("cat") == "Node" and e["name"].endswith("_kernel_time"):
        kernels[(e["args"]["op_name"], e["name"].removesuffix("_kernel_time"))].append(e["dur"])
print(f"{len(runs)} model_run events, median {median(runs)} us; executor median {median(execs)} us")
total = 0
for (op, node), d in sorted(kernels.items(), key=lambda kv: -median(kv[1])):
    total += median(d)
    print(f"  {op:12} {node:32} median {median(d):4} us over {len(d)} calls")
print(f"sum of kernel medians {total} us; the rest of model_run is outside the kernels "
      "(input checks, output allocation, executor setup, and the profiler's own recording)")`,walkthrough:[{lines:`7-9`,text:`The profile is a JSON list of trace events; model_run and the executor are session-level events.`},{lines:`10-13`,text:`Per-operator kernel times, keyed by operator type and node name.`},{lines:`14-20`,text:`Medians per operator, compared with the median model_run.`}],runNote:`Real output for 2,000 v4 calls: model_run median 21 µs, executor 17 µs, FusedGemm (first Gemm with ReLU) 9 µs, Gemm 2 µs. Across runs model_run medians were 16–21 µs, about twice the 9–10 µs a whole call takes without profiling, so use the profile for proportions, not absolute times. The trace can be opened in chrome://tracing or Perfetto.`},{id:`profile-python`,title:`profile_python.py — cProfile, a cache and Amdahl's law`,language:`python`,code:`"""Profile the Python preprocessing with cProfile, fix the hot spot, and measure the gain."""
import cProfile
import functools
import json
import pstats
import sys
import timeit

import numpy as np

sys.path.insert(0, "../d37")
import train_export as tx                       # Day 37 preprocessing: tokens -> fnv1a -> 1024 buckets -> L2

texts = [c["text"] for c in json.load(open("parity.json", encoding="utf-8"))["cases"]]


def run(n=300):
    for _ in range(n):
        for t in texts:
            tx.features(t)


cProfile.run("run()", "features.prof")
pstats.Stats("features.prof").strip_dirs().sort_stats("tottime").print_stats(6)

before = [tx.features(t) for t in texts]
base = min(timeit.repeat(lambda: run(100), number=1, repeat=5)) / (100 * len(texts)) * 1e6
tx.fnv1a = functools.lru_cache(maxsize=65536)(tx.fnv1a)    # log vocabularies repeat: hash each token once
cached = min(timeit.repeat(lambda: run(100), number=1, repeat=5)) / (100 * len(texts)) * 1e6
after = [tx.features(t) for t in texts]
print(f"features(): {base:.1f} us/line -> {cached:.1f} us/line with a cached fnv1a "
      f"({base / cached:.1f}x); identical output: {all(np.array_equal(a, b) for a, b in zip(before, after))}; "
      f"cache {tx.fnv1a.cache_info()}")`,walkthrough:[{lines:`17-24`,text:`Profile 10,200 calls of the Day 37 features() and print the functions with the most time of their own.`},{lines:`26-27`,text:`Unprofiled baseline: best of five runs with timeit.`},{lines:`28-33`,text:`Cache the token hash, measure again, and check the features are identical.`}],runNote:`Real output: 340,960 function calls in 0.255–0.282 s under cProfile. features 0.064–0.070 s own time, fnv1a 55,800 calls 0.057–0.062 s, NumPy norm 0.028–0.032 s, re.findall 0.015–0.017 s. Unprofiled: 13.5–13.8 µs per line, 9.7–12.7 µs with the cache (1.1–1.4× over three runs), identical output, 93,116 cache hits and 70 misses. The C++ one-pass featurizer does the same work in about 1.4 µs.`},{id:`gpu-offload`,title:`gpu_offload.py — layers on the GPU versus speed`,language:`python`,code:`"""How much of the model is on the GPU? Sweep Ollama's num_gpu (layers offloaded) and measure speed and utilisation."""
import json
import subprocess
import urllib.request

OLLAMA, MODEL = "http://127.0.0.1:11434", "llama3.2:latest"          # llama3.2 3B, Q4_K_M
PROMPT = "Incident log:\\n" + "\\n".join(f"10:{i:02d} WARN checkout latency p99 {400 + 7 * i} ms" for i in range(60)) \\
         + "\\nWrite a short incident summary:"


def post(path, body):
    req = urllib.request.Request(OLLAMA + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        return json.loads(r.read())


print(f"{'num_gpu':>7} {'VRAM GiB':>8} {'RAM GiB':>7} {'prefill t/s':>11} {'decode t/s':>10} {'GPU util %':>10}")
for layers in (0, 8, 15, 22, 29):
    post("/api/generate", {"model": MODEL, "keep_alive": 0})          # fresh load: no cached prompt from a previous run
    opts = {"num_gpu": layers, "num_ctx": 4096, "temperature": 0, "seed": 0}
    post("/api/generate", {"model": MODEL, "prompt": "hi", "stream": False, "options": {**opts, "num_predict": 1}})  # load
    smi = subprocess.Popen(["nvidia-smi", "--query-gpu=utilization.gpu", "--format=csv,noheader,nounits", "-lms", "200"],
                           stdout=subprocess.PIPE, text=True)
    r = post("/api/generate", {"model": MODEL, "prompt": f"[run {layers}] {PROMPT}", "raw": True, "stream": False,
                               "options": {**opts, "num_predict": 128}})
    smi.terminate()
    samples = smi.communicate()[0].splitlines()
    util = [int(x) for x in samples if x.strip().isdigit()]          # nvidia-smi sometimes prints "[Unknown Error]"
    ps = next(m for m in json.loads(urllib.request.urlopen(OLLAMA + "/api/ps").read())["models"] if m["name"] == MODEL)
    assert r["prompt_eval_count"] > 700, "prompt was not fully evaluated"
    print(f"{layers:>7} {ps['size_vram'] / 2**30:>8.2f} {(ps['size'] - ps['size_vram']) / 2**30:>7.2f} "
          f"{r['prompt_eval_count'] / r['prompt_eval_duration'] * 1e9:>11.0f} {r['eval_count'] / r['eval_duration'] * 1e9:>10.1f} "
          f"{sum(util) / len(util):>10.0f}  ({len(util)}/{len(samples)} samples readable)", flush=True)
post("/api/generate", {"model": MODEL, "keep_alive": 0})`,walkthrough:[{lines:`18-21`,text:`Unload, then load with num_gpu layers on the GPU (Ollama passes this to llama.cpp).`},{lines:`22-25`,text:`Sample GPU utilisation every 200 ms while generating from a prompt that is unique per run, so no cached prefix can skip the prefill.`},{lines:`26-28`,text:`Stop sampling and keep only readable samples.`},{lines:`29-33`,text:`VRAM and RAM split from /api/ps, a guard that the full prompt was evaluated, and the speeds from Ollama's counters.`}],runNote:`Real output (llama3.2 3B Q4_K_M, 734-token prompt, 128 tokens generated). num_gpu 0: 0.00 GiB VRAM, 2.39 GiB RAM, prefill 37 tok/s, decode 5.4, GPU 0% (only 6 of 204 nvidia-smi samples readable; the rest printed "[Unknown Error]"). 8 layers: 0.91 / 1.53 GiB, 212, 5.6, 37%. 15: 1.41 / 0.63, 233, 8.7, 37%. 22: 1.91 / 0.36, 264, 16.0, 45%. 29: 2.39 / 0.00, 317, 45.2, 82%. The server log confirmed "offloaded 8/29 layers" and so on. A first version without unloading reported 2,521 tok/s prefill because the prompt was already cached.`}],exercises:[{title:`Batch versus tune`,level:`beginner`,task:`Add batch sizes 8 and 34 to bench.cpp for v0 and v4 and report microseconds per line.`,solution:`Batching spreads ONNX Runtime's per-call overhead over many lines; Day 40 measured 3.4 µs per line at batch 34 with the baseline code. Expect batching to beat all four micro-optimisations combined, which is the point: change the shape of the work once your own code is no longer the bottleneck.`},{title:`Benchmark noise`,level:`intermediate`,task:`Run ./build/bench ten times, compute the mean and standard deviation of v0 and v4 p50 and 4-thread throughput, and decide which differences are real.`,solution:`Differences smaller than about two standard deviations of run-to-run variation are not reliable. On this VM the v1–v3 steps were inside the noise, while v0 to v4 was outside it. Pinning CPU frequency, closing other workloads and using instruction counts reduce noise.`},{title:`Profile with perf`,level:`intermediate`,task:`On a Linux machine (not inside Docker Desktop), run perf record -g ./build/bench 0 200000 and perf report, and compare the hot spots with callgrind's.`,solution:`perf samples real CPU time, so it also shows cache misses and stalls that callgrind's instruction counts miss. The ORT GEMM and allocation functions should still dominate; if a symbol-stripped library hides names, install debug symbols or build ONNX Runtime from source.`},{title:`Choosing hardware`,level:`advanced`,task:`Using the offload results, estimate decode speed for a model that fits only 80% on your GPU, and decide whether a smaller quantization (Day 41) or a smaller model is better.`,solution:`With 22 of 29 layers (76%) on the GPU decode was 16 tokens/s, about a third of full offload. A quantization that fits all layers (Q4 instead of Q8, or a smaller model) usually wins by a wide margin, as long as quality passes your evaluation.`}],commonMistakes:[`Optimising code that is not hot, without profiling first.`,`Reporting a single run or only the mean, and hiding the p99 tail.`,`Benchmarking without checking that the output is unchanged.`,`Trusting absolute times measured under a profiler.`,`Benchmarking with warm caches (prompt or KV caches) and reporting the cached speed as real.`,`Using function-level thread_local buffers as if each object owned them.`,`Expecting partial GPU offload to give proportional speed-ups.`],industryUseCases:[`Latency SLOs (for example p99 below 200 ms) for AI endpoints, enforced by load tests before release.`,`Continuous benchmarking in CI that fails builds on regressions in instruction counts or latency.`,`Capacity planning for GPU fleets based on measured tokens per second per model and quantization.`,`Profiling-driven rewrites of Python preprocessing into C++ or Rust extensions.`],interviewQuestions:[{question:`How do you benchmark a function properly?`,answer:`Warm up, collect many samples, report percentiles and not just the mean, repeat whole runs to see variance, control the environment, check outputs for correctness, and where possible use deterministic metrics such as instruction counts.`},{question:`You made preprocessing 1.7× faster but the service is only 15% faster. Why?`,answer:`Amdahl's law: preprocessing was only part of the time. Here featurize went from 2.4 to 1.4 µs per line, but the rest of the call, mostly ONNX Runtime, did not change. Profile to find the next bottleneck or change the shape of the work, for example by batching.`},{question:`What tools would you use to profile a C++ inference service?`,answer:`perf or a sampling profiler for real CPU time, callgrind for exact instruction counts, ONNX Runtime's built-in profiler for per-operator times, nvidia-smi or Nsight Systems for GPUs, and application-level percentiles and traces in production.`},{question:`Why does partially offloading an LLM to the GPU help so little?`,answer:`Every token passes through every layer in order, so layers in system RAM on the CPU become the bottleneck. In the measurement, 22 of 29 layers on the GPU gave 16 tokens/s, while all 29 gave 45.`}],checkpoint:[`Can you write a benchmark with warm-up, percentiles, repeated runs and a correctness check?`,`Can you use callgrind, ONNX Runtime's profiler and cProfile, and explain their distortions?`,`Can you apply Amdahl's law to predict the benefit of an optimisation?`,`Can you explain the effect of GPU layer offload on prefill and decode speed?`],summary:[`Performance work is a loop: measure, profile, change one thing, check correctness, measure again.`,`Four C++ changes cut instructions per call from 64,499 to 45,035 and raised 4-thread throughput from 148–193k to 251–273k per second.`,`The remaining cost is ONNX Runtime's kernel and overhead; batching is the next lever.`,`Profilers distort what they measure; caches and shared state can fake or break results.`,`An LLM decodes fast only when all of its layers are on the GPU: 5.4 → 16.0 → 45.2 tokens/s.`],resources:[{title:`Valgrind — Callgrind manual`,url:`https://valgrind.org/docs/manual/cl-manual.html`},{title:`Python — The Python profilers (cProfile)`,url:`https://docs.python.org/3/library/profile.html`},{title:`ONNX Runtime — Profiling tools`,url:`https://onnxruntime.ai/docs/performance/tune-performance/profiling-tools.html`},{title:`ONNX Runtime — I/O binding`,url:`https://onnxruntime.ai/docs/performance/tune-performance/iobinding.html`},{title:`Brendan Gregg — Linux perf examples`,url:`https://www.brendangregg.com/perf.html`},{title:`Google Benchmark (C++ micro-benchmark library)`,url:`https://github.com/google/benchmark`},{title:`Amdahl's law`,url:`https://en.wikipedia.org/wiki/Amdahl%27s_law`},{title:`Ollama — API option types, including num_gpu (source)`,url:`https://github.com/ollama/ollama/blob/main/api/types.go`}],versionNotes:[`C++: GCC 14.4.0 (RelWithDebInfo), ONNX Runtime 1.21.0 and valgrind 3.24.0 from Debian 13, in Docker Desktop with 4 vCPUs on an Intel Core i5-10300H (4 cores, 8 threads) with 7.9 GB RAM.`,`Python 3.10 on Windows 11. LLM: Ollama 0.40.22 with its Vulkan backend on a GTX 1650 4 GB, llama3.2 3B Q4_K_M, num_ctx 4096.`]};export{e as default};