var e={day:37,phase:6,title:`Inference Architecture`,tagline:`What happens between raw input and a decision: preprocessing, the model runtime, postprocessing, model artifacts and the contract that keeps a Python-trained model and a C++ service in agreement.`,estimatedMinutes:130,objectives:[`Break an inference service into preprocessing, model execution and postprocessing, and measure where time goes.`,`Define what a model artifact must contain so another runtime can reproduce the training pipeline exactly.`,`Implement the same pipeline in Python and C++ and prove parity with test vectors.`,`Explain training-serving skew and why it can hide behind correct-looking labels.`,`Use batching and confidence thresholds as architecture tools, not afterthoughts.`],introduction:`Phase 6 connects what you have learned about AI to your C++ background. It starts with the shape of every inference system, from a 3-billion-parameter LLM to a small classifier:

**raw input → preprocessing → model → postprocessing → decision**

Today you build that pipeline twice for one model, a log-severity classifier trained in Python with scikit-learn: once in Python with NumPy, and once in C++20. The model is a logistic regression over 1,024 hashed word features. Its training data is synthetic, generated from templates, which is why its test accuracy was 1.000.

**A note on the C++ toolchain.** Visual Studio 2022 on the course laptop has \`cl.exe\` but no C++ headers, libraries or Windows SDK, so it cannot build programs. All Phase 6 C++ is therefore compiled with **GCC 14.4 and CMake 3.31 inside a Docker container** (Debian), which also matches the Linux servers these services usually run on.

What the measurements show:

- **Parity:** C++ probabilities matched Python/scikit-learn within **7.9 × 10⁻⁸**.
- **Skew:** a C++ build that "forgot" one preprocessing rule (mapping numbers to \`<num>\`) still predicted the **same five labels**, but its probabilities differed by up to **0.125**. Only the parity test noticed.
- **Where time goes:** in Python one request at a time, preprocessing took 51% and the model 37%. With a batch of 20,000, preprocessing took 92%, because the model became one matrix multiplication. C++ handled **160,000–174,000 lines/s** one at a time, against about **26,000** for Python one at a time and **42,000** batched.
- **Postprocessing matters:** "Kernel panic on node-7", which looks like nothing in the training data, got only 0.66 confidence and was routed to \`needs_review\` instead of being called a warning.`,whyItExists:`Training produces a model, but users need decisions inside real systems: a C++ monitoring agent, a Java backend, an embedded device. Those systems rarely run the training code. They load an exported artifact into an inference runtime and wrap it in preprocessing and postprocessing written in their own language.

Every boundary in that chain is a place where behaviour can change: tokenisation, normalisation, feature order, numeric precision, label order and thresholds. Inference architecture is the discipline of making those boundaries explicit, versioned and tested, and of putting the time and memory budget where it matters.`,problemItSolves:`- **Reproducibility across languages:** a written preprocessing spec and test vectors let C++ reproduce Python's results.
- **Silent skew:** parity tests catch differences that still produce plausible labels.
- **Performance planning:** per-stage timing shows whether to optimise preprocessing, the model or the I/O around them.
- **Safety in decisions:** confidence thresholds turn uncertain predictions into "needs review" instead of confident mistakes.
- **Deployment flexibility:** one artifact can be served by Python, C++ or a dedicated runtime such as ONNX Runtime (Day 38).`,internalWorking:`#### The stages

1. **Preprocessing** turns raw input into the model's input tensor: tokenisation, normalisation, resizing images, scaling numbers, hashing features. It is ordinary code, and it often dominates CPU time, as it did here (51–92%).
2. **Model execution** runs the computational graph: here a 3 × 1,024 matrix-vector product plus bias; in an LLM, billions of multiply-adds per token on a GPU (Days 30–34).
3. **Postprocessing** turns raw outputs into decisions: softmax, argmax, label mapping, thresholds, calibration, non-maximum suppression for detection, or detokenisation for text.

#### The model artifact is more than weights

To reproduce a prediction elsewhere you need:

- **Preprocessing spec:** the exact tokeniser rules, hash function, vocabulary size, normalisation and feature order.
- **Weights and structure:** here a weight matrix and a bias vector; in general a computational graph (ONNX, Day 38) or a framework checkpoint.
- **Output contract:** label order, the meaning of each output, and the thresholds used in production.
- **Test vectors:** inputs with expected outputs, so any runtime can prove it reproduces the original.
- **Version metadata:** which data and code produced it.

This lesson's \`model.json\` holds all of these (21.8 KB). Large models split them across files, such as weights in \`safetensors\`, tokenizer in \`tokenizer.json\` and config in \`config.json\` (Day 5), but the contract is the same.

#### Training-serving skew

If serving preprocessing differs from training preprocessing, the model receives inputs it never saw. Common causes: a different tokeniser version, a missing lowercase step, different Unicode handling, float32 versus float64, or a reordered label list. Skew is dangerous because the output usually stays well-formed. In today's test the five labels were identical, but confidences moved by up to 0.125, enough to cross a 0.80 threshold for other inputs.

**Defences:** share one preprocessing spec, generate test vectors from the training code, compare probabilities (not just labels) with a tolerance in CI for every runtime, and monitor the distribution of inputs and confidences in production (Day 36).

#### Batching and where time goes

Batching turns many small matrix-vector products into one matrix-matrix product, which uses vector units and caches far better. In Python the model's share fell from 37% to 6% when batched. Python preprocessing is a per-line loop, so it then dominated. C++ runs that loop natively, which is why it was 6–7× faster than batched Python, even one line at a time. Measure before optimising: the slowest stage is often not the model.`,architecture:{overview:`One model artifact, two runtimes, one contract.`,diagram:`
  training (Python, scikit-learn)                 artifact: model.json (21.8 KB)
  ┌──────────────────────────────┐   export   ┌───────────────────────────────────────┐
  │ templates -> 1,800 log lines │ ─────────> │ preprocessing spec: lower, [a-z0-9]+, │
  │ features(): FNV-1a hash 1024 │            │   digits-><num>, FNV-1a % 1024, L2    │
  │ LogisticRegression (3 class) │            │ weights 3x1024, bias 3, labels order  │
  └──────────────────────────────┘            │ test vectors: 5 texts + probabilities │
                                              └──────────────┬────────────────────────┘
                     ┌───────────────────────────────────────┴───────────────┐
                     v                                                       v
  Python service (NumPy)                                 C++20 service (GCC 14, nlohmann/json)
  preprocess -> X @ W.T + b -> softmax -> threshold      tokens() -> fnv1a() -> dot -> softmax -> threshold
  parity 5.96e-08 vs sklearn                             parity 7.90e-08 vs sklearn
  26k lines/s single, 42k batched                        160-174k lines/s single
                     │                                                       │
                     └──────> decision: label, or needs_review below 0.80 <──┘`,steps:[`Training code defines preprocessing once and uses it both to train and to generate test vectors.`,`The export writes the preprocessing spec, weights, label order and test vectors into one versioned artifact.`,`Each runtime implements the spec and must reproduce the test vectors within a tolerance before it is released.`,`At run time: preprocess, run the model, postprocess with a confidence threshold, and return a decision.`,`Production monitoring watches confidences and the share of needs_review decisions for drift.`]},terminology:[{term:`Preprocessing`,definition:`Converting raw input into the model's input tensor: tokenising, normalising, hashing, scaling.`},{term:`Postprocessing`,definition:`Converting raw model outputs into decisions: softmax, argmax, labels, thresholds.`},{term:`Model artifact`,definition:`Everything needed to reproduce predictions: weights or graph, preprocessing spec, label contract, test vectors and version data.`},{term:`Training-serving skew`,definition:`A difference between the processing used in training and in production, which silently changes predictions.`},{term:`Test vectors`,definition:`Known inputs with expected outputs, used to prove that a runtime reproduces the reference implementation.`},{term:`Feature hashing`,definition:`Mapping tokens to a fixed number of features with a hash function, avoiding a stored vocabulary.`},{term:`Confidence threshold`,definition:`A minimum probability below which a prediction is routed to a fallback such as human review.`}],realWorldExamples:[`A fraud model trained in Python and served in a Java or C++ payment service, with parity tests in CI.`,`Mobile apps that run image models on device, where resizing and colour-channel order must match training.`,`LLM serving where a tokenizer version mismatch changes token IDs and degrades answers.`,`Monitoring agents written in C++ that classify log lines locally before sending summaries.`],cppBridge:"This day is C++ from end to end, so the connections are direct:\n\n- **Hashing must match bit for bit.** FNV-1a uses 32-bit unsigned arithmetic. In C++, `uint32_t` multiplication wraps modulo 2³² by definition. In Python, integers are unbounded, so the code masks with `& 0xFFFFFFFF`. Signed overflow in C++ would be undefined behaviour, so always use unsigned types for hashes.\n- **Character handling.** `std::isalnum` and `std::tolower` take an `int` and are undefined for negative `char` values, so the code iterates as `unsigned char` and limits itself to ASCII, matching Python's `[a-z0-9]+` on lowercased text. Non-ASCII input is a classic skew source; decide on a rule and test it.\n- **Floating point.** Python computed in float32 (NumPy) and float64 (scikit-learn); C++ in float32. Summation order differs, so results agree to about 10⁻⁷, not exactly. Compare with a tolerance, never with `==`.\n- **Memory layout.** `std::vector<std::vector<float>>` is simple but not contiguous. A single `std::vector<float>` in row-major order with stride `dim` is faster and maps directly onto runtime tensors such as ONNX Runtime's (Day 40).\n- **Build hygiene.** CMake with `find_package(nlohmann_json)`, C++20, `-Wall -Wextra` and a Release build. Compile options like `-DSKEW_NO_NUM` are an easy way to test that your parity check really fails when it should.",implementation:'Build the pipeline in both languages:\n\n1. Run `python train_export.py`. It trains on synthetic lines, prints test accuracy and predictions for five probe lines, and writes `model.json`.\n2. Run `python pipeline.py` and note the parity with scikit-learn and the per-stage times for single and batched inference.\n3. Build the C++ version. With a C++ toolchain installed: `cmake -S . -B build -G Ninja && cmake --build build && ./build/infer model.json`. Or use Docker: build the `cpp-ai-dev` image (GCC 14 + CMake + Ninja + libcurl + nlohmann/json), then `docker run --rm -v "$PWD:/work" cpp-ai-dev:1 sh -c "cmake -S . -B build -G Ninja && cmake --build build && ./build/infer"`.\n4. Confirm that the parity line shows a difference below 10⁻⁶.\n5. Build with `-DSKEW_NO_NUM` and watch the parity check fail while the labels stay the same.',codeExamples:[{id:`train-export`,title:`train_export.py — training code that also defines the serving contract`,language:`python`,code:`"""Train a tiny log-severity classifier and export everything a separate runtime needs: preprocessing spec,
weights, labels and test vectors. The data is synthetic, generated from templates below."""
import json
import random
import re

import numpy as np
from sklearn.linear_model import LogisticRegression

DIM = 1024
LABELS = ["info", "warning", "critical"]
TEMPLATES = {
    "info": ["user {u} logged in from {ip}", "backup finished in {n} minutes", "deployed version {v} to {env}",
             "cache warmed with {n} keys", "scheduled job {j} completed", "health check ok for {svc}"],
    "warning": ["disk usage {p}% on {host}", "latency p95 {n}ms above target on {svc}", "retrying request to {svc} attempt {n}",
                "certificate for {svc} expires in {n} days", "memory usage {p}% on {host}", "slow query took {n}ms"],
    "critical": ["{svc} returned 500 for {p}% of requests", "database {host} is down", "out of memory killed {svc}",
                 "all replicas of {svc} unavailable", "payment failures on {svc}", "data corruption detected on {host}"],
}
FILL = {"u": ["alice", "bob", "carol"], "ip": ["10.0.0.5", "10.0.3.9"], "n": [str(i) for i in range(1, 400, 7)],
        "v": ["2.3.1", "2.4.0"], "env": ["staging", "prod"], "j": ["nightly", "cleanup"],
        "svc": ["checkout", "search", "auth", "orders"], "p": [str(i) for i in range(50, 100, 3)],
        "host": ["db-1", "db-2", "web-3"]}


def tokens(text):
    """Preprocessing spec: lowercase, split on non-alphanumerics, map pure numbers to <num>."""
    return ["<num>" if t.isdigit() else t for t in re.findall(r"[a-z0-9]+", text.lower())]


def fnv1a(token):
    h = 2166136261
    for b in token.encode("utf-8"):
        h = ((h ^ b) * 16777619) & 0xFFFFFFFF
    return h


def features(text):
    x = np.zeros(DIM, dtype=np.float32)
    for t in tokens(text):
        x[fnv1a(t) % DIM] += 1.0
    norm = np.linalg.norm(x)
    return x / norm if norm else x


def sample(rng, label):
    return rng.choice(TEMPLATES[label]).format(**{k: rng.choice(v) for k, v in FILL.items()})


def main():
    rng = random.Random(7)
    data = [(sample(rng, lab), i) for _ in range(600) for i, lab in enumerate(LABELS)]
    rng.shuffle(data)
    train, test = data[:1500], data[1500:]
    X = np.stack([features(t) for t, _ in train])
    y = np.array([lab for _, lab in train])
    clf = LogisticRegression(max_iter=1000, C=10.0).fit(X, y)
    acc = clf.score(np.stack([features(t) for t, _ in test]), [lab for _, lab in test])
    print(f"train {len(train)} / test {len(test)} synthetic lines, test accuracy {acc:.3f}")

    probe = ["Checkout returned 500 for 40% of requests", "disk usage 91% on db-2", "user dave logged in from 10.1.1.1",
             "Kernel panic on node-7", "certificate for auth expires in 3 days"]
    probs = clf.predict_proba(np.stack([features(t) for t in probe]))
    for t, p in zip(probe, probs):
        print(f"  {LABELS[int(p.argmax())]:8} {p.max():.3f}  {t}")
    json.dump({"dim": DIM, "labels": LABELS, "hash": "fnv1a32", "tokenizer": "lower, [a-z0-9]+, digits-><num>, l2",
               "weights": clf.coef_.astype(float).tolist(), "bias": clf.intercept_.astype(float).tolist(),
               "test_vectors": [{"text": t, "probs": p.tolist()} for t, p in zip(probe, probs)]},
              open("model.json", "w"))
    print("wrote model.json:", clf.coef_.shape, "weights")


if __name__ == "__main__":
    main()`,walkthrough:[{lines:`10-24`,text:`Feature size, label order and the templates that generate synthetic training lines for each class.`},{lines:`26-43`,text:`The preprocessing spec in code: lowercase, alphanumeric tokens, numbers mapped to <num>, 32-bit FNV-1a hashing into 1,024 buckets, L2 normalisation.`},{lines:`50-59`,text:`Generate 1,800 labelled lines, train a logistic regression on 1,500 and test on 300.`},{lines:`61-65`,text:`Probe lines, including one unlike anything in training, show confidence behaviour.`},{lines:`66-70`,text:`Export the spec, weights, bias, label order and test vectors with the exact probabilities.`}],runNote:`Real run: "train 1500 / test 300 synthetic lines, test accuracy 1.000" (templated data is easy). Probes: critical 0.987 "Checkout returned 500 for 40% of requests"; warning 0.993 "disk usage 91% on db-2"; info 0.988 "user dave logged in from 10.1.1.1"; warning 0.664 "Kernel panic on node-7"; warning 0.990 "certificate for auth expires in 3 days". model.json: 3 × 1,024 weights, 21,807 bytes.`},{id:`pipeline-py`,title:`pipeline.py — the Python serving pipeline, timed per stage`,language:`python`,code:`"""The serving pipeline from model.json alone (no sklearn): preprocess -> infer -> postprocess, timed per stage."""
import json
import time

import numpy as np

from train_export import features          # the SAME preprocessing code used in training

m = json.load(open("model.json"))
W, b, LABELS = np.array(m["weights"], dtype=np.float32), np.array(m["bias"], dtype=np.float32), m["labels"]
THRESHOLD = 0.80                            # below this confidence, send to a human


def infer(X):                               # X: (batch, dim) -> probabilities (batch, classes)
    logits = X @ W.T + b
    e = np.exp(logits - logits.max(axis=1, keepdims=True))
    return e / e.sum(axis=1, keepdims=True)


def postprocess(probs):
    return [(LABELS[i] if p[i] >= THRESHOLD else "needs_review", float(p[i])) for p, i in zip(probs, probs.argmax(1))]


diff = max(abs(a - b) for tv in m["test_vectors"] for a, b in zip(infer(features(tv["text"])[None])[0], tv["probs"]))
print(f"parity with sklearn: max |diff| = {diff:.2e}")
for tv in m["test_vectors"]:
    print("  ", postprocess(infer(features(tv["text"])[None]))[0], tv["text"])

lines = [tv["text"] for tv in m["test_vectors"]] * 4000          # 20,000 requests
for mode in ("one at a time", "batch of 20000"):
    t0 = time.perf_counter()
    if mode == "one at a time":
        t_pre = t_inf = t_post = 0.0
        for line in lines:
            a = time.perf_counter(); x = features(line)[None]
            c = time.perf_counter(); p = infer(x)
            d = time.perf_counter(); postprocess(p)
            e = time.perf_counter()
            t_pre, t_inf, t_post = t_pre + c - a, t_inf + d - c, t_post + e - d
    else:
        a = time.perf_counter(); X = np.stack([features(line) for line in lines])
        c = time.perf_counter(); P = infer(X)
        d = time.perf_counter(); postprocess(P)
        e = time.perf_counter()
        t_pre, t_inf, t_post = c - a, d - c, e - d
    total = time.perf_counter() - t0
    print(f"{mode:15}: total {total * 1e3:7.1f} ms = {len(lines) / total:8.0f} lines/s | preprocess {t_pre / total:4.0%} "
          f"inference {t_inf / total:4.0%} postprocess {t_post / total:4.0%}")`,walkthrough:[{lines:`7-11`,text:`Reuse the training preprocessing, load only model.json (no scikit-learn), and set the review threshold.`},{lines:`14-21`,text:`Inference is a matrix product plus bias and a numerically stable softmax; postprocessing applies the threshold.`},{lines:`24-27`,text:`Parity check against the probabilities stored at export time.`},{lines:`29-48`,text:`Time 20,000 requests one at a time and as one batch, splitting the time into the three stages.`}],runNote:`Real run (Windows, Python 3.10, NumPy 2.2.6): parity with sklearn max |diff| = 5.96e-08. "Kernel panic on node-7" → (needs_review, 0.664). One at a time: 770.8 ms = 25,946 lines/s; preprocessing 51%, inference 37%, postprocessing 11%. Batch of 20,000: 471.2 ms = 42,448 lines/s; preprocessing 92%, inference 6%, postprocessing 2%.`},{id:`infer-cpp`,title:`infer.cpp — the same pipeline in C++20`,language:`cpp`,code:`// The same pipeline in C++: preprocessing must match Python exactly, or predictions silently differ.
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

using Clock = std::chrono::steady_clock;

struct Model {
    int dim = 0;
    std::vector<std::string> labels;
    std::vector<std::vector<float>> weights;  // [classes][dim]
    std::vector<float> bias;
};

static uint32_t fnv1a(const std::string& s) {
    uint32_t h = 2166136261u;
    for (unsigned char c : s) { h ^= c; h *= 16777619u; }  // unsigned overflow wraps mod 2^32, as in Python's & 0xFFFFFFFF
    return h;
}

static std::vector<std::string> tokens(const std::string& text) {
    std::vector<std::string> out;
    std::string cur;
    auto flush = [&] {
        if (cur.empty()) return;
        bool digits = std::all_of(cur.begin(), cur.end(), [](unsigned char c) { return std::isdigit(c); });
#ifdef SKEW_NO_NUM
        (void)digits; out.push_back(cur);                 // deliberate bug: forget the <num> mapping
#else
        out.push_back(digits ? "<num>" : cur);
#endif
        cur.clear();
    };
    for (unsigned char c : text) {
        if (c < 128 && std::isalnum(c)) cur += static_cast<char>(std::tolower(c));  // ASCII only, like [a-z0-9]+
        else flush();
    }
    flush();
    return out;
}

static std::vector<float> features(const std::string& text, int dim) {
    std::vector<float> x(dim, 0.0f);
    for (const auto& t : tokens(text)) x[fnv1a(t) % dim] += 1.0f;
    float norm = 0.0f;
    for (float v : x) norm += v * v;
    norm = std::sqrt(norm);
    if (norm > 0) for (float& v : x) v /= norm;
    return x;
}

static std::vector<float> infer(const Model& m, const std::vector<float>& x) {
    std::vector<float> p(m.labels.size());
    for (size_t k = 0; k < p.size(); ++k) {
        float z = m.bias[k];
        for (int i = 0; i < m.dim; ++i) z += m.weights[k][i] * x[i];
        p[k] = z;
    }
    float mx = *std::max_element(p.begin(), p.end()), sum = 0.0f;
    for (float& v : p) { v = std::exp(v - mx); sum += v; }
    for (float& v : p) v /= sum;
    return p;
}

static std::pair<std::string, float> postprocess(const Model& m, const std::vector<float>& p, float threshold) {
    size_t best = std::max_element(p.begin(), p.end()) - p.begin();
    return {p[best] >= threshold ? m.labels[best] : "needs_review", p[best]};
}

int main(int argc, char** argv) {
    std::ifstream f(argc > 1 ? argv[1] : "model.json");
    if (!f) { std::cerr << "cannot open model.json\\n"; return 1; }
    nlohmann::json j = nlohmann::json::parse(f);
    Model m{j["dim"], j["labels"], j["weights"], j["bias"]};

    double max_diff = 0.0;
    std::vector<std::string> lines;
    for (const auto& tv : j["test_vectors"]) {
        auto p = infer(m, features(tv["text"], m.dim));
        for (size_t k = 0; k < p.size(); ++k) max_diff = std::max(max_diff, std::abs(p[k] - tv["probs"][k].get<double>()));
        auto [label, conf] = postprocess(m, p, 0.80f);
        std::cout << "  " << label << " " << conf << "  " << tv["text"].get<std::string>() << "\\n";
        lines.push_back(tv["text"]);
    }
    std::cout << "parity with Python/sklearn: max |diff| = " << max_diff << "\\n";

    double t_pre = 0, t_inf = 0, t_post = 0;
    size_t n = 0, reviews = 0;
    auto start = Clock::now();
    for (int rep = 0; rep < 4000; ++rep) {
        for (const auto& line : lines) {
            auto a = Clock::now(); auto x = features(line, m.dim);
            auto b = Clock::now(); auto p = infer(m, x);
            auto c = Clock::now(); reviews += postprocess(m, p, 0.80f).first == "needs_review";
            auto d = Clock::now();
            t_pre += std::chrono::duration<double>(b - a).count();
            t_inf += std::chrono::duration<double>(c - b).count();
            t_post += std::chrono::duration<double>(d - c).count();
            ++n;
        }
    }
    double total = std::chrono::duration<double>(Clock::now() - start).count();
    std::cout << "one at a time: " << n << " lines in " << total * 1e3 << " ms = " << static_cast<long>(n / total)
              << " lines/s | preprocess " << 100 * t_pre / total << "% inference " << 100 * t_inf / total
              << "% postprocess " << 100 * t_post / total << "% | needs_review " << reviews << "\\n";
}`,walkthrough:[{lines:`15-26`,text:`The model held in memory, and 32-bit FNV-1a using unsigned wrap-around, matching Python's masked arithmetic.`},{lines:`28-47`,text:`The tokeniser: ASCII alphanumerics lowercased, numbers mapped to <num>. The SKEW_NO_NUM switch builds a deliberately wrong version.`},{lines:`49-57`,text:`Hashed bag of words with L2 normalisation, identical to the Python features().`},{lines:`59-75`,text:`Dot products plus bias, stable softmax, then argmax with the 0.80 review threshold.`},{lines:`77-92`,text:`Load model.json with nlohmann/json, run the test vectors and report the largest probability difference.`},{lines:`94-113`,text:`Time 20,000 single requests with per-stage totals using steady_clock.`}],runNote:`Real run (GCC 14.4.0, CMake 3.31.6, Ninja, Release, in Docker on the same laptop): five labels identical to Python, including "needs_review 0.664394" for the kernel panic. Parity with Python/sklearn: max |diff| = 7.90312e-08. One at a time: 20,000 lines in 125.0 ms = 159,949 lines/s (114.6 ms = 174,476 on a second run); preprocessing 36.7%, inference 61.3%, postprocessing 1.0%. Built with -DSKEW_NO_NUM: same five labels, but probabilities changed (info 0.900 instead of 0.988), and parity max |diff| = 0.125161.`}],exercises:[{title:`Find the skew threshold`,level:`beginner`,task:`Add five more probe lines to train_export.py, re-export, and run the SKEW_NO_NUM build. Does any label change, or any decision cross the 0.80 threshold?`,solution:`Lines with several numbers change most, because each number becomes a different hashed token instead of the shared <num>. Even when labels stay the same, decisions near the threshold can flip between a label and needs_review, which is why parity tests compare probabilities.`},{title:`Contiguous weights`,level:`intermediate`,task:`Change Model::weights to one std::vector<float> of size classes × dim and index it as w[k * dim + i]. Measure inference speed again.`,solution:`A contiguous row-major layout improves cache use and lets the compiler vectorise the inner loop. Expect inference time to drop. This is also the layout runtimes such as ONNX Runtime expect for tensors.`},{title:`Sparse features`,level:`intermediate`,task:`A line has about 6–10 tokens but the feature vector has 1,024 entries. Rewrite features() and infer() to use (index, value) pairs and skip zeros.`,solution:`With sparse features, inference costs O(tokens × classes) instead of O(dim × classes), so the model stage nearly disappears. Specialised preprocessing and representation often beat a general-purpose runtime for small models.`},{title:`Parity test in CI`,level:`advanced`,task:`Turn the parity check into a CTest test that fails when max |diff| exceeds 1e-6, and run it for both the normal and the SKEW_NO_NUM build.`,solution:`Return a non-zero exit code from a test mode of infer, add_test() it in CMake, and expect failure for the skew build with WILL_FAIL. Regenerate test vectors whenever the model is retrained, and version them together with the artifact.`}],commonMistakes:[`Reimplementing preprocessing "from memory" in another language without a written spec and test vectors.`,`Comparing only predicted labels, so probability skew goes unnoticed.`,`Using signed integers or platform-dependent char handling in hash functions.`,`Optimising the model while preprocessing or I/O takes most of the time.`,`Reporting accuracy on synthetic or templated data as if it were real-world accuracy.`,`Returning a confident label for inputs unlike the training data instead of routing them for review.`],industryUseCases:[`Cross-language serving: Python training, C++/Java/Go inference with shared specs and parity suites.`,`Edge inference on devices where preprocessing is written in C++ for speed.`,`Feature stores that compute features once and serve the same values to training and inference.`,`Human-in-the-loop systems that route low-confidence predictions to reviewers.`],interviewQuestions:[{question:`What does a model artifact need to contain for another team to serve it?`,answer:`The weights or graph, the exact preprocessing spec (tokenizer, normalisation, feature order), the output contract (label order, meaning, thresholds), test vectors with expected outputs, and version metadata about the data and code that produced it.`},{question:`What is training-serving skew and how do you catch it?`,answer:`A difference between training and production processing, such as a missing normalisation step or a different tokenizer. It often still produces plausible labels. Catch it with shared specs, test vectors compared at the probability level with a tolerance in CI, and production monitoring of input and confidence distributions.`},{question:`Why can batching make a Python service faster even though each request is the same?`,answer:`Batching replaces many small matrix-vector products and Python-level loop overhead with one large matrix multiplication in optimised native code. Here the model's share of time fell from 37% to 6% and throughput rose from 26k to 42k lines/s; preprocessing, still a Python loop, then dominated.`},{question:`Why does the C++ hash use uint32_t?`,answer:`The algorithm is defined with 32-bit unsigned arithmetic that wraps modulo 2^32. Unsigned overflow is well defined in C++, while signed overflow is undefined behaviour. Python needs an explicit mask to emulate the same wrap-around.`}],checkpoint:[`Can you name the three stages of an inference pipeline and measure each one?`,`Can you list what a model artifact must contain to be served by another runtime?`,`Can you write a parity test and explain why it compares probabilities?`,`Can you explain the measured Python and C++ throughput differences?`],summary:[`Inference = preprocessing → model → postprocessing; preprocessing took 51–92% of Python time here.`,`An artifact is weights plus preprocessing spec, output contract, test vectors and version data.`,`C++ matched Python within 7.9e-8; a one-rule preprocessing bug kept the labels but moved probabilities by 0.125.`,`Batching helps the model stage; native preprocessing helps the rest (C++ 160–174k lines/s vs Python 26–42k).`,`Thresholds turn uncertain predictions into needs_review instead of confident mistakes.`],resources:[{title:`scikit-learn — LogisticRegression`,url:`https://scikit-learn.org/stable/modules/generated/sklearn.linear_model.LogisticRegression.html`},{title:`scikit-learn — Feature hashing`,url:`https://scikit-learn.org/stable/modules/feature_extraction.html#feature-hashing`},{title:`nlohmann/json — JSON for Modern C++`,url:`https://github.com/nlohmann/json`},{title:`Google — Rules of Machine Learning (training-serving skew)`,url:`https://developers.google.com/machine-learning/guides/rules-of-ml`},{title:`CMake — find_package`,url:`https://cmake.org/cmake/help/latest/command/find_package.html`}],versionNotes:[`Python side: Python 3.10, NumPy 2.2.6, scikit-learn 1.7.2 on Windows. C++ side: GCC 14.4.0, CMake 3.31.6, Ninja 1.12.1, nlohmann/json 3.11.3 in a Debian 13 container (image gcc:14). Python and C++ timings come from different environments on the same laptop, so treat the ratio as indicative.`]};export{e as default};