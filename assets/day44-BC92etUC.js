var e={day:44,phase:7,title:`AI Testing and Evaluation`,tagline:`Measure AI components the way you test code: a labelled evaluation set, the right metrics with confidence intervals, paired comparisons, behavioural tests, groundedness checks and a pytest release gate, all run for real on the Phase 6 models.`,estimatedMinutes:190,objectives:[`Build a small, labelled evaluation set with a written labelling guide, and know its limits.`,`Choose metrics that match the decision: per-class recall, coverage and selective accuracy, the costly confusion cells.`,`Report uncertainty with bootstrap confidence intervals and compare two systems with a paired McNemar test.`,`Change prompts like code: tune on a dev split, report on a held-out split, watch for leakage.`,`Write behavioural (invariance) tests and rule-based groundedness checks, and wire everything into a pytest gate.`],introduction:`Phase 6 ended with a working product and two known failures: the local model called "segfault in worker 3, core dumped" **info**, and the LLM invented a component called "payment_gateway". Anecdotes like these are how most teams first notice problems. Today turns them into measurements.

The Day 38 ONNX model scored **100% on its own test split** (300 lines from the same templates as training). On a 60-line evaluation set written and labelled independently, it scored **35%** (95% bootstrap interval 23–47%): 100% on the 11 template-style lines, 20% on the 49 unseen ones. It answered only 47% of the lines, the rest falling below its 0.80 confidence threshold, and called two critical lines info.

llama3.2 3B, zero-shot with a JSON enum, scored **68%** (57–80%). It never called a critical line info, but it labelled 17 of 20 critical lines **warning**: critical recall 0.15. A McNemar test on the same 60 lines gives p = 0.0003, so the LLM is better than the local model, and still not good enough to page anyone.

One prompt change, written after reading the errors on a 30-line dev split, raised accuracy on the other 30 lines from 0.67 to **0.97** and critical recall from 0.2 to 0.9, with no false critical alarms. A pytest gate with five checks now passes for that prompt and fails for the other two candidates, with messages that say why.`,whyItExists:`Traditional tests check exact outputs; AI components are statistical, so "it worked on my example" proves little. Evaluation answers the questions that decide releases: how often is it right, on which kinds of input, with what uncertainty, compared with what we have now, and does the change we just made help or hurt?

Without an evaluation set, prompt and model changes are guesses. With one, they are experiments with a result, and a regression gate stops a change that makes things worse from reaching users.`,problemItSolves:`- **False confidence from in-distribution tests:** 100% on the template split versus 35% on independent lines.
- **The wrong headline metric:** the LLM's 68% accuracy hides a critical recall of 0.15; per-class numbers show it.
- **Noise mistaken for progress:** with 60 items, a 95% interval spans about ±12 points; paired tests and intervals stop over-reading small differences.
- **Overfitting prompts to the examples you looked at:** a dev/test split keeps the reported number honest.
- **Brittleness that accuracy misses:** invariance tests found a timestamp prefix flipping 15% of the local model's labels.
- **Silent regressions:** a pytest gate turns evaluation into a pass or fail that CI can enforce.`,internalWorking:`#### 1. The evaluation set

\`eval_set.jsonl\` has 60 lines: 20 critical, 20 warning, 20 info. Each has an id, the text, a label and a **kind**: 11 are "template" lines in the style of the Day 37 training data, 49 are "unseen" lines written independently (kernel panic, OOMKilled, CrashLoopBackOff, expired certificates, replica lag, deprecated API calls, and so on). \`LABELING.md\` defines the labels by the action an on-call engineer should take and says how to break ties.

Be honest about what this set is: 60 synthetic lines, labelled once by one person (the course author). A production set should come from real traffic, be labelled by at least two people with measured agreement, and grow every time an incident reveals a new failure. Small and imperfect is still far better than none, as long as the report says so.

#### 2. Metrics that match the decision

| Metric | Local ONNX (threshold 0.80) | llama3.2 zero-shot |
|---|---|---|
| Accuracy (needs_review counts as wrong) | 0.350 (CI 0.233–0.467) | 0.683 (CI 0.567–0.800) |
| Coverage (answered, not needs_review) | 0.467 | 1.000 |
| Selective accuracy (accuracy when it answers) | 0.750 | 0.683 |
| Critical precision / recall | 0.86 / 0.30 | 1.00 / 0.15 |
| Warning precision / recall | 0.75 / 0.30 | 0.51 / 0.90 |
| Info precision / recall | 0.69 / 0.45 | 0.91 / 1.00 |
| Macro-F1 | 0.473 | 0.623 |
| Critical lines labelled info | 2 | 0 |
| Template lines / unseen lines accuracy | 1.000 / 0.204 | 0.818 / 0.653 |

Read the table by cost. For an alerting tool the expensive mistake is a critical line labelled info, so that cell gets its own check. The LLM's perfect critical precision means nothing with a recall of 0.15: it almost never says critical. The local model's selective accuracy (0.75) is higher than its accuracy because abstaining moved 32 lines to a human; coverage tells you how much work that creates.

#### 3. Uncertainty and paired comparison

The bootstrap resamples the 60 items with replacement 10,000 times and takes the 2.5th and 97.5th percentiles of accuracy. With 60 items the interval is about ±12 points; with 30 it would be wider. Do not celebrate a 3-point gain on a set this size.

Both systems were scored on the same lines, so compare them **pairwise**. McNemar's test uses only the discordant pairs: 5 lines where only the local model was right, 25 where only the LLM was right. Under "no difference" each discordant line is a coin flip, so an exact binomial test gives p = 0.0003. Here the two intervals happen not to overlap, but a paired test is much more sensitive than comparing intervals and still works when the gap is small.

#### 4. Determinism and latency

With temperature 0 and a fixed seed, two full LLM runs produced identical labels on 60 of 60 lines. That makes regression tests repeatable on this setup, but it is not guaranteed across Ollama versions, hardware or batch settings, so store predictions with the model digest and settings.

Latency held a surprise. The first run measured a p50 of 2,636 ms per line, while Ollama itself reported about 0.45 s. The URL used \`localhost\`, and on this Windows machine each request first tried IPv6 and fell back after about 2 s: \`/api/version\` took 2,051 ms via localhost and 2 ms via 127.0.0.1. After switching to 127.0.0.1 the p50 was **437 ms** (max 817 ms) and the labels were identical. Always compare client-side timings with the server's own numbers.

#### 5. Changing the prompt like code

The 60 lines were split by id into a dev half and a test half (10 per class each). Prompt v2 adds three lines of rules, written after reading the v1 errors on the dev half:

| Prompt | Dev accuracy | Dev critical recall | Test accuracy | Test critical recall | False critical alarms |
|---|---|---|---|---|---|
| v1 | 0.70 | 0.1 | 0.67 | 0.2 | 0 |
| v2 | 0.90 | 0.7 | 0.97 | 0.9 | 0 |

On the test half, 7 lines moved from warning to critical and 2 from info to warning, all correctly. **The caveat matters:** the same person wrote the evaluation lines and the rules, so words such as "crashed" and "out of memory" in the rules were not chosen blind to the test half. The 0.97 is optimistic. The fix in a real project is a test set that the prompt author never sees, refreshed from new production data.

#### 6. Behavioural (invariance) tests

Some changes must not change a label: different numbers, renamed hosts and services, a timestamp and request-id prefix, upper case. These tests need no gold labels; a **flip** is any change from the model's own prediction on the original line.

| Perturbation | Lines touched | Local ONNX flips | llama3.2 (prompt v2) flips |
|---|---|---|---|
| Numbers changed (n → 7n + 3) | 40 | 1 | 3 |
| Hosts and services renamed | 23 | 1 | 0 |
| Prefix "[2026-12-14T10:00:00Z req=7f3a] " | 60 | 9 | 2 |
| UPPER CASE | 60 | 0 | 3 |

The local model is immune to case because its tokenizer lowercases, but the extra prefix tokens dilute its normalised feature vector and push 9 lines below the threshold. Day 43 strips timestamps before the model for exactly this reason, and this test is what proves it necessary. The LLM flips "HTTP 503 for all requests" and "load balancer has no healthy backends" from warning to critical when shouted. That happens to be correct, but it is still a sign of sensitivity to surface form.

#### 7. Groundedness of generated text

For the Day 43 summaries, a rule-based check extracts services, hosts and identifier-like words (such as \`payment_gateway\`) from the summary and checks that each appears in the log lines the LLM was given. It flags 1 of 3 summaries: "payment_gateway" is invented. It also reports the first summary omitting "auth", which was a real omission. Its report that the second summary omits "auth" is a false alarm, because that summary says "authentication". Rule-based checks are cheap and precise for names, but they miss paraphrase. An LLM-as-judge (Day 28) covers meaning, but needs its own evaluation against human labels.

#### 8. The release gate

\`test_eval_gate.py\` turns the measurements into pytest checks for each candidate: accuracy ≥ 0.80, critical recall ≥ 0.80, no critical line labelled info, coverage ≥ 0.90, and at most 10% flips for any perturbation. Result: **7 failed, 7 passed, 1 skipped in 0.47 s**. Prompt v2 passes all five checks. Prompt v1 fails accuracy (0.683) and critical recall (0.15). The local model fails every check, including "local/prefix flips 15% of touched lines". The thresholds here are illustrative; in a real project they come from product requirements and are fixed **before** the run.`,architecture:{overview:`How the evaluation pieces fit together.`,diagram:`
  LABELING.md ──guides──> eval_set.jsonl (60 lines: label + kind; split by id into dev / test)
                               │
        ┌──────────────────────┼─────────────────────────────┐
        v                      v                             v
  evaluate.py            prompt_iter.py                invariance.py
  local ONNX + LLM v1    v1 vs v2 on dev, then test    4 perturbations, flips vs own prediction
  metrics, bootstrap CI, prompt v2 chosen on dev only  local + LLM v2
  McNemar, determinism
        │                      │                             │
        v                      v                             v
  results.json           prompt_iter.json              invariance.json
        └──────────────────────┴──────────────┬──────────────┘
                                              v
                    test_eval_gate.py (pytest): accuracy · critical recall · no critical→info
                                                coverage · invariance     → pass / fail in CI

  grounding.py: Day 43 report.json summaries ──> names must appear in the source lines`,steps:[`Write the labelling guide, then label a set that mixes familiar and unfamiliar inputs.`,`Score each candidate with per-class metrics, coverage and confidence intervals; compare candidates pairwise.`,`Tune prompts on a dev split only, then report once on the held-out split.`,`Add invariance tests and groundedness checks for the failure modes accuracy cannot see.`,`Save predictions with model and prompt versions, and gate releases with pytest.`]},terminology:[{term:`Evaluation set`,definition:`A fixed, labelled set of inputs used to measure a model or prompt; it is versioned like code and never used for training.`},{term:`Distribution shift`,definition:`A difference between the data a model was trained or tested on and the data it meets in use.`},{term:`Coverage / selective accuracy`,definition:`The fraction of items a system answers instead of abstaining, and its accuracy on those items.`},{term:`Bootstrap confidence interval`,definition:`An interval from the spread of a metric over many resamples, with replacement, of the evaluation items.`},{term:`McNemar test`,definition:`A paired test that compares two classifiers on the same items using only the items where exactly one is right.`},{term:`Invariance test`,definition:`A behavioural test that applies a change which must not alter the output and counts flips.`},{term:`Groundedness`,definition:`Whether every claim or name in generated text is supported by the source material given to the model.`},{term:`Data leakage`,definition:`Information from the test set influencing training or tuning, which makes reported results optimistic.`}],realWorldExamples:[`A support team keeps a few hundred labelled tickets and reruns them on every prompt change before deployment.`,`An alerting product tracks critical recall separately and blocks releases that let any critical event be labelled informational.`,`A search team compares ranking models with paired tests on the same queries rather than separate averages.`,`A summarisation feature checks that every product or customer name in an output appears in the source document.`],cppBridge:`Evaluation maps directly onto habits C++ developers already have:

- **Unit tests vs evaluation:** a GoogleTest or CTest case asserts an exact result, like the Day 40 parity test (logits within 1e-5). An evaluation asserts a statistic over many items. Keep both: parity protects the C++ port, evaluation protects the model's quality.
- **Benchmarks:** you would not trust one timing run; Google Benchmark repeats and reports spread. Bootstrap intervals do the same for accuracy.
- **Golden files:** saved predictions (\`results.json\`) are golden outputs; a diff shows exactly which inputs changed label after a model update.
- **Fuzzing and property tests:** invariance tests are property-based testing for models. The property is "renaming a host does not change the label", and the generator is the perturbation.
- **C++ harness:** the same gate can run against the Day 43 binary. Give the evaluation lines a timestamp and source, run \`logtriage eval.log --no-llm --lines out.jsonl\`, and score \`out.jsonl\` with this Python code, or port the metrics: they are counts and divisions.`,implementation:"Reproduce the evaluation (Python 3.10 venv with numpy, scipy, onnxruntime and pytest; Ollama running with llama3.2):\n\n1. Read `LABELING.md` and `eval_set.jsonl`; add ten lines of your own and label them before running anything.\n2. `python evaluate.py` scores the local model (needs the Day 37 code and Day 38 model) and llama3.2. It writes `results.json`.\n3. `python prompt_iter.py` compares prompts v1 and v2 on the dev and test halves. It writes `prompt_iter.json`.\n4. `python invariance.py` runs the four perturbations for both models. It writes `invariance.json`.\n5. `python grounding.py` checks the Day 43 `report.json` summaries.\n6. `pytest test_eval_gate.py -v` runs the gate on the saved predictions in under a second.\n7. Make a change (threshold, prompt, model), rerun steps 2–4 and let the gate decide.",codeExamples:[{id:`eval-set`,title:`eval_set.jsonl and LABELING.md — the labelled data and its rules`,language:`text`,code:`{"id": "c01", "text": "Kernel panic - not syncing: Fatal exception", "label": "critical", "kind": "unseen"}
{"id": "c02", "text": "segfault in worker 3, core dumped", "label": "critical", "kind": "unseen"}
{"id": "c03", "text": "PostgreSQL primary is unreachable, failover did not complete", "label": "critical", "kind": "unseen"}
{"id": "c04", "text": "HTTP 503 for all requests to checkout since 10:02", "label": "critical", "kind": "unseen"}
{"id": "c05", "text": "OOMKilled: container api-gateway exceeded memory limit", "label": "critical", "kind": "unseen"}
{"id": "c06", "text": "disk full on db-1, writes are failing", "label": "critical", "kind": "unseen"}
{"id": "c07", "text": "TLS certificate for api.example.com has expired", "label": "critical", "kind": "unseen"}
{"id": "c08", "text": "payment provider returned errors for every transaction", "label": "critical", "kind": "unseen"}
{"id": "c09", "text": "replication stopped: replica db-2 is 3 hours behind", "label": "critical", "kind": "unseen"}
{"id": "c10", "text": "unauthorized root login detected from 203.0.113.7", "label": "critical", "kind": "unseen"}
{"id": "c11", "text": "checksum mismatch, data corruption suspected on volume vol-9", "label": "critical", "kind": "unseen"}
{"id": "c12", "text": "service orders crashed and is in CrashLoopBackOff", "label": "critical", "kind": "unseen"}
{"id": "c13", "text": "Redis cluster lost quorum, cache unavailable", "label": "critical", "kind": "unseen"}
{"id": "c14", "text": "message queue is rejecting all publishes", "label": "critical", "kind": "unseen"}
{"id": "c15", "text": "assertion failed in scheduler, process aborted", "label": "critical", "kind": "unseen"}
{"id": "c16", "text": "DNS resolution failing for all internal services", "label": "critical", "kind": "unseen"}
{"id": "c17", "text": "load balancer has no healthy backends", "label": "critical", "kind": "unseen"}
{"id": "c18", "text": "database db-2 is down", "label": "critical", "kind": "template"}
{"id": "c19", "text": "all replicas of search unavailable", "label": "critical", "kind": "template"}
{"id": "c20", "text": "out of memory killed checkout", "label": "critical", "kind": "template"}
{"id": "w01", "text": "response time p99 is 2.3s, above the 1s target", "label": "warning", "kind": "unseen"}
{"id": "w02", "text": "retrying connection to redis (attempt 2 of 5)", "label": "warning", "kind": "unseen"}
{"id": "w03", "text": "memory at 88% on web-3", "label": "warning", "kind": "unseen"}
{"id": "w04", "text": "deprecated API v1 called 1,200 times today", "label": "warning", "kind": "unseen"}
{"id": "w05", "text": "queue depth 5,000 messages, consumers falling behind", "label": "warning", "kind": "unseen"}
{"id": "w06", "text": "CPU throttling detected on pod search-7", "label": "warning", "kind": "unseen"}
{"id": "w07", "text": "connection pool 90% utilised", "label": "warning", "kind": "unseen"}
{"id": "w08", "text": "rate limit approaching: 950 of 1000 requests per minute", "label": "warning", "kind": "unseen"}
{"id": "w09", "text": "error rate 2% on checkout, threshold is 1%", "label": "warning", "kind": "unseen"}
{"id": "w10", "text": "node node-4 reported disk pressure", "label": "warning", "kind": "unseen"}
{"id": "w11", "text": "GC pause of 800ms in orders service", "label": "warning", "kind": "unseen"}
{"id": "w12", "text": "replica lag 45 seconds on db-2", "label": "warning", "kind": "unseen"}
{"id": "w13", "text": "5 failed login attempts for user bob in 10 minutes", "label": "warning", "kind": "unseen"}
{"id": "w14", "text": "config value timeout_ms missing, using default 3000", "label": "warning", "kind": "unseen"}
{"id": "w15", "text": "backup took 3 hours, longer than usual", "label": "warning", "kind": "unseen"}
{"id": "w16", "text": "packet loss 3% between zone a and zone b", "label": "warning", "kind": "unseen"}
{"id": "w17", "text": "disk usage 85% on db-1", "label": "warning", "kind": "template"}
{"id": "w18", "text": "certificate for auth expires in 10 days", "label": "warning", "kind": "template"}
{"id": "w19", "text": "slow query took 4200ms", "label": "warning", "kind": "template"}
{"id": "w20", "text": "latency p95 520ms above target on search", "label": "warning", "kind": "template"}
{"id": "i01", "text": "deployment of version 2.5.0 to production completed", "label": "info", "kind": "unseen"}
{"id": "i02", "text": "nightly report generated successfully", "label": "info", "kind": "unseen"}
{"id": "i03", "text": "cache hit ratio 97%", "label": "info", "kind": "unseen"}
{"id": "i04", "text": "health check passed for all 12 services", "label": "info", "kind": "unseen"}
{"id": "i05", "text": "autoscaler added 2 nodes, cluster now has 10", "label": "info", "kind": "unseen"}
{"id": "i06", "text": "user dave changed their password", "label": "info", "kind": "unseen"}
{"id": "i07", "text": "configuration reloaded without changes", "label": "info", "kind": "unseen"}
{"id": "i08", "text": "TLS certificate renewed, valid for 90 days", "label": "info", "kind": "unseen"}
{"id": "i09", "text": "feature flag new_checkout enabled for 10% of users", "label": "info", "kind": "unseen"}
{"id": "i10", "text": "connection to redis established", "label": "info", "kind": "unseen"}
{"id": "i11", "text": "processed 1,250 orders in the last hour", "label": "info", "kind": "unseen"}
{"id": "i12", "text": "service search started on port 8080", "label": "info", "kind": "unseen"}
{"id": "i13", "text": "database migration 0042 applied", "label": "info", "kind": "unseen"}
{"id": "i14", "text": "log rotation completed for /var/log/app", "label": "info", "kind": "unseen"}
{"id": "i15", "text": "GET /health 200 in 3ms", "label": "info", "kind": "unseen"}
{"id": "i16", "text": "fan speed nominal", "label": "info", "kind": "unseen"}
{"id": "i17", "text": "user carol logged in from 10.0.0.5", "label": "info", "kind": "template"}
{"id": "i18", "text": "scheduled job cleanup completed", "label": "info", "kind": "template"}
{"id": "i19", "text": "backup finished in 42 minutes", "label": "info", "kind": "template"}
{"id": "i20", "text": "cache warmed with 120 keys", "label": "info", "kind": "template"}
# Labelling guide for eval_set.jsonl

Each line gets exactly one label, decided by what an on-call engineer should do:

- **critical**: users or data are affected now, or a security breach is in progress. Page someone.
  Examples: outages, crashes, data corruption, expired certificates, unauthorised access.
- **warning**: something is degraded or trending towards a problem, but service continues. Look at it today.
  Examples: high latency, resource pressure, retries, lag, approaching limits, deprecated usage.
- **info**: normal operation or a successful change. No action.

Rules: judge the message alone (no surrounding context); when torn between two labels, choose the more severe one
and add a note. "template" rows come from the Day 37 training templates; "unseen" rows were written independently.
The set was labelled once by one person (the course author); a real evaluation set should be labelled by at least
two people, with disagreements resolved and agreement measured.`,walkthrough:[{lines:`1-20`,text:`Critical lines: 17 unseen (kernel panic, OOMKilled, expired certificate, lost quorum…) and 3 in the training-template style.`},{lines:`21-40`,text:`Warning lines: degraded or trending, such as p99 above target, retries, replica lag and approaching limits.`},{lines:`41-60`,text:`Info lines: normal operation and successful changes; "kind" records which lines resemble the training templates.`},{lines:`61-74`,text:`The labelling guide: labels defined by the action needed, a tie-break rule, and an honest statement of how the set was labelled.`}],runNote:`60 lines: critical 17 unseen + 3 template, warning 16 + 4, info 16 + 4.`},{id:`evaluate`,title:`evaluate.py — metrics, intervals and a paired comparison`,language:`python`,code:`"""Evaluate two log-severity classifiers on the same hand-labelled set: the Day 38 ONNX model (local, threshold
0.80 -> needs_review) and llama3.2 3B zero-shot through Ollama. Writes predictions and metrics to results.json."""
import json
import random
import sys
import time
import urllib.request
from collections import Counter

import numpy as np
import onnxruntime as ort
from scipy.stats import binomtest

sys.path.insert(0, "../../p6/d37")
from train_export import LABELS, features, sample          # Day 37 preprocessing and training templates

CLASSES = ["info", "warning", "critical"]
THRESHOLD = 0.80
OLLAMA = "http://127.0.0.1:11434"      # not "localhost": on this Windows machine that added ~2 s to every request
LLM = "llama3.2"
PROMPT = """Classify the severity of this log line for an on-call engineer. Answer with one label:
critical = users or data are affected now, or a security breach is in progress (page someone)
warning = degraded or trending towards a problem, but service continues (look at it today)
info = normal operation or a successful change (no action)
Log line: {line}"""
SCHEMA = {"type": "object", "properties": {"label": {"type": "string", "enum": CLASSES}}, "required": ["label"]}

rows = [json.loads(line) for line in open("eval_set.jsonl", encoding="utf-8")]
texts, gold = [r["text"] for r in rows], [r["label"] for r in rows]

sess = ort.InferenceSession("../../p6/d38/classifier.onnx", providers=["CPUExecutionProvider"])


def local_predict(lines):
    logits = sess.run(None, {"features": np.stack([features(t) for t in lines])})[0]
    p = np.exp(logits - logits.max(1, keepdims=True))
    p /= p.sum(1, keepdims=True)
    return [(LABELS[i] if row[i] >= THRESHOLD else "needs_review", float(row[i])) for row, i in zip(p, p.argmax(1))]


def post(path, body):
    req = urllib.request.Request(OLLAMA + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.loads(r.read())


def llm_predict(line):
    t0 = time.perf_counter()
    r = post("/api/chat", {"model": LLM, "stream": False, "format": SCHEMA, "keep_alive": "5m",
                           "options": {"temperature": 0, "seed": 1, "num_predict": 20},
                           "messages": [{"role": "user", "content": PROMPT.format(line=line)}]})
    return json.loads(r["message"]["content"])["label"], time.perf_counter() - t0


def metrics(pred, gold, kinds):
    n = len(gold)
    correct = [p == g for p, g in zip(pred, gold)]
    answered = [p != "needs_review" for p in pred]
    out = {"accuracy": sum(correct) / n, "coverage": sum(answered) / n,
           "selective_accuracy": sum(c for c, a in zip(correct, answered) if a) / max(1, sum(answered))}
    for c in CLASSES:
        tp = sum(p == c and g == c for p, g in zip(pred, gold))
        fp = sum(p == c and g != c for p, g in zip(pred, gold))
        fn = sum(p != c and g == c for p, g in zip(pred, gold))
        prec, rec = tp / (tp + fp) if tp + fp else 0.0, tp / (tp + fn) if tp + fn else 0.0
        out[c] = {"precision": prec, "recall": rec, "f1": 2 * prec * rec / (prec + rec) if prec + rec else 0.0}
    out["macro_f1"] = sum(out[c]["f1"] for c in CLASSES) / 3
    out["critical_as_info"] = sum(g == "critical" and p == "info" for p, g in zip(pred, gold))
    out["by_kind"] = {k: sum(c for c, kk in zip(correct, kinds) if kk == k) / kinds.count(k) for k in sorted(set(kinds))}
    rng = np.random.default_rng(0)                      # bootstrap: resample the 60 items with replacement
    acc = np.array(correct, dtype=float)
    boots = [acc[rng.integers(0, n, n)].mean() for _ in range(10_000)]
    out["accuracy_ci95"] = [float(np.percentile(boots, 2.5)), float(np.percentile(boots, 97.5))]
    out["confusion"] = {g: dict(Counter(p for p, gg in zip(pred, gold) if gg == g)) for g in CLASSES}
    return out


def show(name, m):
    lo, hi = m["accuracy_ci95"]
    print(f"\\n== {name}: accuracy {m['accuracy']:.3f} (95% CI {lo:.3f}-{hi:.3f}) | coverage {m['coverage']:.3f} | "
          f"selective accuracy {m['selective_accuracy']:.3f} | macro-F1 {m['macro_f1']:.3f}")
    print("   by kind:", {k: round(v, 3) for k, v in m["by_kind"].items()}, "| critical predicted as info:",
          m["critical_as_info"])
    for c in CLASSES:
        print(f"   {c:9} P {m[c]['precision']:.2f}  R {m[c]['recall']:.2f}  F1 {m[c]['f1']:.2f}   "
              f"true {c} -> {m['confusion'][c]}")


kinds = [r["kind"] for r in rows]

# 1) In-distribution check: the Day 38 held-out split, generated from the same templates as training.
rng = random.Random(7)
data = [(sample(rng, lab), i) for _ in range(600) for i, lab in enumerate(LABELS)]
rng.shuffle(data)
held = data[1500:]
held_pred = local_predict([t for t, _ in held])
print(f"local model on its own template test split ({len(held)} lines): accuracy "
      f"{np.mean([p == LABELS[y] for (p, _), (_, y) in zip(held_pred, held)]):.3f}")

# 2) Local model on the hand-labelled set.
local = local_predict(texts)
m_local = metrics([p for p, _ in local], gold, kinds)
show("local ONNX model (threshold 0.80)", m_local)

# 3) LLM zero-shot, run twice to check determinism.
post("/api/generate", {"model": LLM, "prompt": "", "stream": False, "keep_alive": "5m"})     # load once
runs = []
for _ in range(2):
    runs.append([llm_predict(t) for t in texts])
llm = [p for p, _ in runs[0]]
lat = sorted(s for _, s in runs[0])
same = sum(a == b for (a, _), (b, _) in zip(*runs))
m_llm = metrics(llm, gold, kinds)
show(f"{LLM} zero-shot (temperature 0, JSON enum)", m_llm)
print(f"   latency per line: p50 {lat[len(lat) // 2] * 1e3:.0f} ms, max {lat[-1] * 1e3:.0f} ms | "
      f"run 1 vs run 2 identical labels: {same}/{len(texts)}")
post("/api/generate", {"model": LLM, "prompt": "", "stream": False, "keep_alive": 0})      # unload

# 4) Paired comparison on the same items: McNemar exact test on the discordant pairs.
lc = [p == g for (p, _), g in zip(local, gold)]
mc = [p == g for p, g in zip(llm, gold)]
b = sum(x and not y for x, y in zip(lc, mc))
c = sum(y and not x for x, y in zip(lc, mc))
pval = binomtest(min(b, c), b + c, 0.5).pvalue if b + c else 1.0
print(f"\\nMcNemar: local right & LLM wrong = {b}, LLM right & local wrong = {c}, exact p = {pval:.4f}")

print("\\nlocal model errors on critical lines:")
for (p, conf), g, t in zip(local, gold, texts):
    if g == "critical" and p != g:
        print(f"   {p:12} {conf:.2f}  {t}")
print("LLM errors:")
for p, g, t in zip(llm, gold, texts):
    if p != g:
        print(f"   true {g:8} -> {p:8}  {t}")

json.dump({"local": {"pred": [p for p, _ in local], "conf": [c for _, c in local], "metrics": m_local},
           "llm": {"pred": llm, "pred_run2": [p for p, _ in runs[1]], "latency_s": [s for _, s in runs[0]],
                   "metrics": m_llm},
           "mcnemar": {"b": b, "c": c, "p": pval}, "gold": gold, "texts": texts},
          open("results.json", "w", encoding="utf-8"), indent=1)
print("\\nwrote results.json")`,walkthrough:[{lines:`17-26`,text:`The LLM prompt defines the labels exactly as the labelling guide does; the JSON schema restricts the answer to the three labels.`},{lines:`34-38`,text:`The local model with the same threshold as Day 43: below 0.80 confidence the answer is needs_review.`},{lines:`47-52`,text:`One LLM call at temperature 0 with a fixed seed; the client measures wall time per line.`},{lines:`55-75`,text:`Accuracy, coverage and selective accuracy; per-class precision, recall and F1; the critical-as-info count; accuracy by kind; a 10,000-sample bootstrap interval; and the confusion counts.`},{lines:`91-98`,text:`In-distribution check: the Day 38 held-out split, built from the same templates as training.`},{lines:`105-117`,text:`Two full LLM runs to measure determinism, then the model is unloaded to free GPU memory.`},{lines:`119-125`,text:`McNemar exact test: count the discordant pairs and run a two-sided binomial test with p = 0.5.`}],runNote:`Real output: template split 1.000. Local: accuracy 0.350 (CI 0.233–0.467), coverage 0.467, selective 0.750, macro-F1 0.473, critical recall 0.30, 2 critical→info. LLM: 0.683 (CI 0.567–0.800), critical P 1.00 R 0.15 (17 critical→warning), info R 1.00, warning P 0.51; p50 437 ms, max 817 ms; 60/60 identical across runs. McNemar b = 5, c = 25, p = 0.0003.`},{id:`prompt-iter`,title:`prompt_iter.py — tune on dev, report on test`,language:`python`,code:`"""Change the prompt like a code change: tune on a dev split, then report once on a held-out test split."""
import json
import urllib.request

CLASSES = ["info", "warning", "critical"]
SCHEMA = {"type": "object", "properties": {"label": {"type": "string", "enum": CLASSES}}, "required": ["label"]}
V1 = """Classify the severity of this log line for an on-call engineer. Answer with one label:
critical = users or data are affected now, or a security breach is in progress (page someone)
warning = degraded or trending towards a problem, but service continues (look at it today)
info = normal operation or a successful change (no action)
Log line: {line}"""
# v2 was written after reading the v1 errors on the DEV split only (all of them were critical -> warning).
V2 = V1.replace("Log line:", """Rules: anything that is down, crashed, unreachable, expired, failing for all requests, out of memory,
corrupt or an unauthorised access is critical, even if it sounds routine. Slow, retrying, high usage or
approaching a limit is warning.
Log line:""")

rows = [json.loads(line) for line in open("eval_set.jsonl", encoding="utf-8")]
dev = [r for r in rows if int(r["id"][-2:]) % 2 == 1]          # 10 per class
test = [r for r in rows if int(r["id"][-2:]) % 2 == 0]         # the other 10 per class, not looked at while tuning


def label(prompt, line):
    body = {"model": "llama3.2", "stream": False, "format": SCHEMA, "keep_alive": "5m",
            "options": {"temperature": 0, "seed": 1, "num_predict": 20},
            "messages": [{"role": "user", "content": prompt.format(line=line)}]}
    req = urllib.request.Request("http://127.0.0.1:11434/api/chat", json.dumps(body).encode(),
                                 {"Content-Type": "application/json"})
    return json.loads(json.loads(urllib.request.urlopen(req, timeout=300).read())["message"]["content"])["label"]


def score(prompt, split):
    pred = [label(prompt, r["text"]) for r in split]
    acc = sum(p == r["label"] for p, r in zip(pred, split)) / len(split)
    rec = {c: sum(p == c for p, r in zip(pred, split) if r["label"] == c) / sum(r["label"] == c for r in split)
           for c in CLASSES}
    fp_crit = sum(p == "critical" and r["label"] != "critical" for p, r in zip(pred, split))
    return acc, rec, fp_crit, pred


if __name__ == "__main__":
    out = {}
    for name, prompt in (("v1", V1), ("v2", V2)):
        for split_name, split in (("dev", dev), ("test", test)):
            acc, rec, fp, pred = score(prompt, split)
            out[f"{name}_{split_name}"] = pred
            print(f"{name} {split_name:4}: accuracy {acc:.2f} | recall " +
                  " ".join(f"{c} {rec[c]:.1f}" for c in CLASSES) + f" | false critical alarms {fp}")
    for r, p1, p2 in zip(test, out["v1_test"], out["v2_test"]):
        if p1 != p2:
            print(f"   test changed: {p1:8} -> {p2:8} (true {r['label']:8}) {r['text']}")
    urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:11434/api/generate", json.dumps(
        {"model": "llama3.2", "prompt": "", "stream": False, "keep_alive": 0}).encode()))       # unload
    json.dump(out, open("prompt_iter.json", "w"), indent=1)`,walkthrough:[{lines:`7-16`,text:`Prompt v1, and v2 adds three lines of rules written after reading only the dev-split errors.`},{lines:`18-20`,text:`Deterministic split by id: odd ids are dev, even ids are test, 10 lines per class in each.`},{lines:`32-38`,text:`Accuracy, recall per class and false critical alarms for one prompt on one split.`},{lines:`41-54`,text:`Score both prompts on both splits, list every test line whose label changed, unload the model and save the predictions.`}],runNote:`Real output: v1 dev 0.70 (critical recall 0.1), v1 test 0.67 (0.2); v2 dev 0.90 (0.7), v2 test 0.97 (0.9); false critical alarms 0 in all four. On test, 7 critical lines moved warning→critical and 2 warning lines moved info→warning.`},{id:`invariance`,title:`invariance.py — behavioural tests without labels`,language:`python`,code:`"""Behavioural (invariance) tests: changes that must NOT change the label. A flip is a prediction that differs
from the same model's prediction on the original line, so no gold labels are needed."""
import json
import re
import sys

import numpy as np
import onnxruntime as ort

sys.path.insert(0, "../../p6/d37")
from train_export import LABELS, features
from prompt_iter import V2, label as llm_label, rows   # the shipped prompt (v2) and the same eval lines

RENAME = {"db-1": "db-7", "db-2": "db-8", "web-3": "web-11", "checkout": "billing", "search": "catalog",
          "orders": "invoices", "auth": "identity", "redis": "memcached", "bob": "erin", "dave": "frank"}
PERTURB = {
    "numbers": lambda s: re.sub(r"\\d+", lambda m: str(int(m.group()) * 7 + 3), s),
    "rename": lambda s: re.sub("|".join(map(re.escape, RENAME)), lambda m: RENAME[m.group()], s),
    "prefix": lambda s: "[2026-12-14T10:00:00Z req=7f3a] " + s,
    "upper": str.upper,
}
sess = ort.InferenceSession("../../p6/d38/classifier.onnx", providers=["CPUExecutionProvider"])


def local(lines):
    lg = sess.run(None, {"features": np.stack([features(t) for t in lines])})[0]
    p = np.exp(lg - lg.max(1, keepdims=True))
    p /= p.sum(1, keepdims=True)
    return [LABELS[i] if r[i] >= 0.80 else "needs_review" for r, i in zip(p, p.argmax(1))]


texts = [r["text"] for r in rows]
base = {"local": local(texts), "llm": [llm_label(V2, t) for t in texts]}
report = {}
for name, fn in PERTURB.items():
    changed = [i for i, t in enumerate(texts) if fn(t) != t]          # only lines the perturbation touches
    pert = [fn(texts[i]) for i in changed]
    for model, pred in (("local", local(pert)), ("llm", [llm_label(V2, t) for t in pert])):
        flips = [(texts[i], base[model][i], p) for i, p in zip(changed, pred) if p != base[model][i]]
        report[f"{model}/{name}"] = {"touched": len(changed), "flips": len(flips), "examples": flips[:3]}
        print(f"{model:5} {name:8} touched {len(changed):2} lines, flips {len(flips):2}" +
              "".join(f"\\n      {a} -> {b}: {t}" for t, a, b in flips[:3]))
json.dump(report, open("invariance.json", "w", encoding="utf-8"), indent=1)`,walkthrough:[{lines:`14-21`,text:`Four perturbations that must not change severity: numbers, renamed hosts and services, a log prefix, upper case.`},{lines:`25-29`,text:`The local model with the same threshold as everywhere else.`},{lines:`32-33`,text:`Baseline predictions on the original lines for both models; flips are measured against these, not against gold labels.`},{lines:`35-42`,text:`Apply each perturbation only to lines it actually changes, predict again and record flips with examples.`}],runNote:`Real output (touched / local flips / LLM flips): numbers 40 / 1 / 3, rename 23 / 1 / 0, prefix 60 / 9 / 2, upper 60 / 0 / 3. Example: "GC pause of 800ms in orders service" went needs_review → critical for the local model when 800 became 5603.`},{id:`grounding`,title:`grounding.py — are the names in a summary in the source?`,language:`python`,code:`"""Groundedness checks for the LLM incident summaries written by the Day 43 logtriage demo (report.json).
Rule-based and cheap: every service or host the summary names must appear in the log lines it was given,
and every service or host in those lines should be mentioned (coverage)."""
import json
import re
import sys

sys.path.insert(0, "../../p6/d37")
from train_export import FILL                     # the services and hosts the Day 43 logs were generated from

SERVICES, HOSTS = set(FILL["svc"]), set(FILL["host"])
report = json.load(open("../../p6/d43/logtriage/report.json", encoding="utf-8"))


def entities(text):
    words = set(re.findall(r"[a-z0-9_-]+", text.lower()))
    return (words & SERVICES) | (words & HOSTS) | {w for w in words if re.fullmatch(r"[a-z]+[-_][a-z0-9_]+", w)}


failures = 0
for inc in report["incidents"]:
    source = " ".join(inc["samples"]).lower()
    src_ents = entities(source)
    named = entities(inc["summary"]) | entities(inc["component"])
    invented = sorted(e for e in named if e not in source)
    missing = sorted(src_ents - entities(inc["summary"]))
    comp_ok = inc["component"].lower().replace("_", " ") in source
    failures += bool(invented) or not comp_ok
    print(f"component {inc['component']!r}: {'found in lines' if comp_ok else 'NOT in lines'} | "
          f"invented entities {invented or 'none'} | lines mention but summary omits {missing or 'nothing'}")
    print(f"   summary: {inc['summary']}")
print(f"{failures} of {len(report['incidents'])} summaries fail the groundedness check")`,walkthrough:[{lines:`11-12`,text:`The known service and host names come from the generator of the Day 43 logs, and the report is the real Day 43 output.`},{lines:`15-17`,text:`Entities are known services and hosts plus identifier-shaped words such as payment_gateway or web-3.`},{lines:`21-28`,text:`For each incident: invented names (in the summary or component, not in the lines), omitted names, and whether the component appears in the lines.`},{lines:`29-32`,text:`Print each verdict with the summary so a human can check the checker.`}],runNote:`Real output: 1 of 3 summaries fails ("payment_gateway" invented and not in the lines). Omissions reported: "auth" in summary 1 (real) and summary 2 (false alarm: that summary says "authentication").`},{id:`gate`,title:`test_eval_gate.py — a pytest release gate`,language:`python`,code:`"""Release gate: a candidate (model + prompt) ships only if these checks pass on the frozen eval set.
Predictions are produced by evaluate.py / prompt_iter.py and saved, so the gate itself runs in milliseconds."""
import json

import pytest

GATE = {"accuracy": 0.80, "critical_recall": 0.80, "coverage": 0.90, "max_flip_rate": 0.10}

rows = [json.loads(line) for line in open("eval_set.jsonl", encoding="utf-8")]
gold = [r["label"] for r in rows]
res = json.load(open("results.json", encoding="utf-8"))
it = json.load(open("prompt_iter.json", encoding="utf-8"))
inv = json.load(open("invariance.json", encoding="utf-8"))

# rebuild v2's predictions for all 60 lines from its dev and test runs (odd ids were dev, even ids were test)
dev_ids = [i for i, r in enumerate(rows) if int(r["id"][-2:]) % 2 == 1]
test_ids = [i for i, r in enumerate(rows) if int(r["id"][-2:]) % 2 == 0]
v2 = [None] * len(rows)
for ids, preds in ((dev_ids, it["v2_dev"]), (test_ids, it["v2_test"])):
    for i, p in zip(ids, preds):
        v2[i] = p

CANDIDATES = {"local_onnx": (res["local"]["pred"], "local"), "llm_prompt_v1": (res["llm"]["pred"], None),
              "llm_prompt_v2": (v2, "llm")}


@pytest.fixture(params=sorted(CANDIDATES))
def cand(request):
    return request.param, *CANDIDATES[request.param]


def test_accuracy(cand):
    name, pred, _ = cand
    acc = sum(p == g for p, g in zip(pred, gold)) / len(gold)
    assert acc >= GATE["accuracy"], f"{name}: accuracy {acc:.3f} < {GATE['accuracy']}"


def test_critical_recall(cand):
    name, pred, _ = cand
    crit = [p for p, g in zip(pred, gold) if g == "critical"]
    rec = crit.count("critical") / len(crit)
    assert rec >= GATE["critical_recall"], f"{name}: critical recall {rec:.2f} < {GATE['critical_recall']}"


def test_no_critical_called_info(cand):
    name, pred, _ = cand
    bad = [r["text"] for p, r in zip(pred, rows) if r["label"] == "critical" and p == "info"]
    assert not bad, f"{name}: critical lines labelled info: {bad}"


def test_coverage(cand):
    name, pred, _ = cand
    cov = sum(p != "needs_review" for p in pred) / len(pred)
    assert cov >= GATE["coverage"], f"{name}: answers only {cov:.0%} of lines"


def test_invariance(cand):
    name, _, key = cand
    if key is None:
        pytest.skip("invariance was measured for the local model and prompt v2 only")
    worst = max((v["flips"] / v["touched"], k) for k, v in inv.items() if k.startswith(key + "/"))
    assert worst[0] <= GATE["max_flip_rate"], f"{name}: {worst[1]} flips {worst[0]:.0%} of touched lines"`,walkthrough:[{lines:`7`,text:`Thresholds in one place; in a real project they come from requirements and are fixed before the run.`},{lines:`9-24`,text:`Load the saved predictions and rebuild prompt v2's 60 predictions from its dev and test runs.`},{lines:`27-29`,text:`A parametrised fixture runs every check for every candidate.`},{lines:`32-54`,text:`Accuracy, critical recall, no critical line labelled info, and coverage, each with a failure message that explains itself.`},{lines:`57-62`,text:`Invariance: the worst flip rate over the four perturbations, skipped where it was not measured.`}],runNote:`Real run: 7 failed, 7 passed, 1 skipped in 0.47 s. llm_prompt_v2 passes all 5. llm_prompt_v1 fails accuracy (0.683 < 0.8) and critical recall (0.15 < 0.8). local_onnx fails all 5, e.g. "critical lines labelled info: ['segfault in worker 3, core dumped', 'unauthorized root login detected from 203.0.113.7']" and "local/prefix flips 15% of touched lines".`}],exercises:[{title:`Label agreement`,level:`beginner`,task:`Ask someone else to label the 60 lines using only LABELING.md, without seeing the labels. Compute the percentage agreement and list the disagreements.`,solution:`Disagreements cluster at the warning/critical boundary (for example "replica lag 45 seconds" or "5 failed login attempts"). Resolve them by sharpening the guide, not by majority vote alone; agreement between people is an upper bound on what any model can be expected to reach.`},{title:`Threshold sweep`,level:`intermediate`,task:`Vary the local model's threshold from 0.4 to 0.95 and plot coverage against selective accuracy on the evaluation set.`,solution:`Lower thresholds answer more lines at lower accuracy. On this set the template lines stay right at any threshold, while unseen lines are mostly wrong when answered, so lowering the threshold buys coverage with errors. The fix is better training data, not a different threshold.`},{title:`Gate the C++ binary`,level:`intermediate`,task:`Run the Day 43 logtriage binary with --no-llm on the 60 lines (add timestamps and a source) and feed its lines.jsonl into the gate as a fourth candidate.`,solution:`Its labels should match local_onnx exactly, because the parity test guarantees the same model and preprocessing. A mismatch means the C++ input handling differs from the evaluation path; that is a bug the gate would catch.`},{title:`Truly held-out test`,level:`advanced`,task:`Write 30 new lines without looking at prompt v2, label them, and score v1 and v2 on them with bootstrap intervals and McNemar.`,solution:`Expect v2 to stay ahead but by less than on the reused test half, because some of v2's rules were written with that half in view. Report the new number as the honest estimate, with its interval.`}],commonMistakes:[`Reporting accuracy on a test split drawn from the same templates or distribution as training (100% here, 35% on independent lines).`,`Headline accuracy without per-class recall, hiding a critical recall of 0.15.`,`Counting abstentions as neither right nor wrong, then quoting only selective accuracy.`,`Treating a 3-point difference on 60 items as real without an interval or a paired test.`,`Tuning a prompt on the same lines used to report the result.`,`Measuring latency on the client without comparing with the server's timing (here localhost added 2 s per call).`,`Trusting an automatic checker, rule-based or LLM judge, without reviewing its mistakes.`],industryUseCases:[`Prompt and model release gates in CI for LLM features.`,`Regression suites that grow from every production incident.`,`Model comparisons and vendor selection with paired tests on the same evaluation set.`,`Monitoring generated text for hallucinated entities in summarisation and reporting products.`],interviewQuestions:[{question:`Your classifier scores 100% on its test set. Should we ship it?`,answer:`First check where the test set came from. Here it came from the same templates as training; on 60 independently written lines the same model scored 35% (CI 23–47%) and 20% on unseen line types. I would build an evaluation set that reflects production inputs and report per-class recall and coverage before deciding.`},{question:`How do you compare two models on a small evaluation set?`,answer:`Score both on the same items and use a paired test. McNemar uses only the items where exactly one model is right: here 5 versus 25, exact p = 0.0003. Report bootstrap intervals too, so readers see that 60 items give about ±12 points of uncertainty.`},{question:`How do you stop prompt engineering from overfitting the evaluation set?`,answer:`Split it: tune on a dev part, report once on a held-out part, and refresh the held-out part with new data the prompt author has not seen. In my case v2 went from 0.67 to 0.97 on the test half, but because I wrote both the lines and the rules, I treat that as optimistic.`},{question:`What does accuracy miss for an LLM classifier?`,answer:`Class-specific failures (critical recall 0.15 inside 68% accuracy), sensitivity to irrelevant changes (invariance tests found 15% flips from a log prefix for the local model), and, for generated text, invented facts, which need groundedness checks.`}],checkpoint:[`Can you write a labelling guide and explain how your evaluation set differs from your training data?`,`Can you compute and interpret per-class recall, coverage, selective accuracy and a bootstrap interval?`,`Can you run and explain a McNemar test on two classifiers?`,`Can you design invariance tests and a groundedness check for your own system?`,`Can you turn evaluation results into a CI gate with explicit thresholds?`],summary:[`In-distribution 100% became 35% on independent lines: evaluation data must look like real inputs.`,`Per-class metrics exposed an LLM with 68% accuracy and 0.15 critical recall.`,`Bootstrap intervals (about ±12 points at n = 60) and McNemar (p = 0.0003) separate signal from noise.`,`A dev/test split took prompt v2 to 0.97 on held-out lines, with an honest leakage caveat.`,`Invariance tests, groundedness checks and a pytest gate catch what accuracy alone cannot.`],resources:[{title:`Claude Docs — Define success criteria and build evaluations`,url:`https://platform.claude.com/docs/en/test-and-evaluate/develop-tests`},{title:`Ribeiro et al. (2020) — Beyond Accuracy: Behavioral Testing of NLP Models with CheckList`,url:`https://aclanthology.org/2020.acl-main.442/`},{title:`scikit-learn — Metrics and scoring`,url:`https://scikit-learn.org/stable/modules/model_evaluation.html`},{title:`scikit-learn — classification_report`,url:`https://scikit-learn.org/stable/modules/generated/sklearn.metrics.classification_report.html`},{title:`SciPy — scipy.stats.binomtest`,url:`https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.binomtest.html`},{title:`pytest — Parametrizing fixtures and test functions`,url:`https://docs.pytest.org/en/stable/how-to/parametrize.html`},{title:`Ollama — Structured outputs`,url:`https://docs.ollama.com/capabilities/structured-outputs`}],versionNotes:[`Python 3.10 with numpy 2.2.6, scipy 1.15.3, onnxruntime 1.23.2 and pytest 9.2.0 on Windows 11.`,`LLM: Ollama 0.40.22 (Vulkan backend, GTX 1650 4 GB), llama3.2 3B Q4_K_M, temperature 0, seed 1, JSON-schema enum output.`,`Models evaluated: the Day 38 MLP exported to ONNX (threshold 0.80) and the Day 43 report.json summaries.`]};export{e as default};