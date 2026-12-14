var e={day:47,phase:7,title:`Enterprise Architecture`,tagline:`Design a secure, scalable AI system from measured numbers: a concurrency benchmark of the LLM tier, a capacity model checked against queueing theory, and an architecture document with decision records that state their trade-offs.`,estimatedMinutes:190,objectives:[`Turn a prototype into an architecture: requirements with numbers, components, trust zones and failure modes.`,`Measure how an LLM server behaves under concurrency, and explain why throughput and latency diverge.`,`Size each tier with a capacity model, and check the model against queueing theory.`,`Record decisions as ADRs with context, consequences and rejected alternatives.`,`Explain the main trade-offs: build vs buy, self-hosted vs API, sync vs async, isolation vs efficiency.`],introduction:`Phases 1–6 built working pieces, and Days 44–46 added evaluation, security and observability. Enterprise architecture is the step where you decide how those pieces serve many teams reliably and at an acceptable cost, and where you write the reasons down so others can review them.

Today's design is the **Incident Assistant**, logtriage (Day 43) as a service for 40 product teams. Every sizing decision starts from a measurement:

- **The LLM tier does not scale with concurrency on one replica.** Eight requests (237 prompt tokens, 100 output tokens) to llama3.2 3B took 24.1–24.6 s at every concurrency level from 1 to 8, about 19.7 requests/min. Median latency rose from 3.01 s to 13.81 s, and the slowest request took 24.57 s. Ollama ran this model with one sequence slot, so extra requests just queued.
- **A capacity model turns that into replicas.** With Poisson arrivals and the measured 3.01 s service time, keeping p95 at or below 10 s needs 1 replica at 5 incidents/min, 4 at 60/min and 7 at 120/min. The simulation matches the Erlang C formula exactly for M/M/2 (mean 3.51 s both ways). Variability matters: with exponential service times, the same replica counts give p95 of 10–13 s.
- **The classifier tier is cheap.** 50,000 lines/s at the measured 1.4–1.7 µs per line is about 0.085 CPU-seconds per second.
- **Cost frames the build-vs-buy choice.** 60 summaries/min on an API would cost $6.37/day on Claude Haiku 5.5 or $127.35/day on Sonnet 5.5 at list prices.

\`ARCHITECTURE.md\` puts it together: requirements, components, trust zones, capacity, failure modes, five ADRs and open questions.`,whyItExists:`Most AI prototypes fail on the way to production for reasons unrelated to model quality: unknown load, shared budgets, data that may not leave the company, an LLM outage taking the whole feature down, or nobody remembering why a choice was made.

Architecture work makes these explicit before they become incidents. Numbers replace adjectives ("fast", "scalable"), trust boundaries are drawn deliberately, and decision records let a reviewer, or you in six months, see which constraints a design depends on and what to revisit when they change.`,problemItSolves:`- **Guessing capacity:** measured service times plus a queueing model give replica counts for a latency target.
- **Concurrency myths:** more parallel requests to one LLM replica raised latency 4.6× at concurrency 8 with no throughput gain.
- **Shared-fate failures:** classification and reports keep working when the LLM tier is down (degraded mode).
- **Security by accident:** credentials, redaction and policy live in one gateway; tenant identity comes from authentication.
- **Unreviewable designs:** ADRs record context, decision, consequences and rejected alternatives.
- **Cost surprises:** API and self-hosted options are compared with the same token counts.`,internalWorking:`#### 1. From prototype to service: requirements with numbers

| Requirement | Target |
|---|---|
| Classify log lines | 50,000 lines/s peak, < 1 s behind real time |
| Summarise incidents | 60/min peak, p95 ≤ 10 s |
| Availability | classification 99.9%; summaries best effort with degraded mode |
| Security | tenant isolation, no secrets to the LLM, audit of every tool call |
| Quality | Day 44 gate: critical recall ≥ 0.80, no critical line labelled info |

The targets are examples for this design; the method is the point. Each one must be testable, and each later section refers back to them.

#### 2. Measuring the LLM tier under concurrency

| Concurrency | Wall time for 8 requests | Requests/min | Output tok/s | Latency p50 | Latency max |
|---|---|---|---|---|---|
| 1 | 24.1 s | 19.9 | 33.2 | 3.01 s | 3.06 s |
| 2 | 24.2 s | 19.8 | 33.1 | 4.54 s | 6.08 s |
| 4 | 24.4 s | 19.6 | 32.7 | 7.62 s | 12.22 s |
| 8 | 24.6 s | 19.5 | 32.6 | 13.81 s | 24.57 s |

The Ollama log showed \`n_seq_max = 1\` (OLLAMA_NUM_PARALLEL was left on automatic), so the server processed one sequence at a time. Throughput is a property of the replica; concurrency only decides how long requests wait. Servers with continuous batching (vLLM, Day 34) or more parallel slots raise throughput per GPU at some latency cost, but the lesson holds for any server: measure the throughput curve, then put a **bounded queue** in front of it and shed load once the queue is full. Do not fan requests out and hope.

#### 3. Capacity model

\`capacity.py\` simulates a FIFO queue with Poisson arrivals and c identical replicas (200,000 requests per point). It first checks itself: for M/M/2 at 15/min with a 3.01 s mean service time, the simulated mean response time is 3.51 s and Erlang C gives 3.51 s. Then it finds the smallest replica count that keeps p95 ≤ 10 s:

| Incidents/min | Replicas | Utilisation | p50 | p95 | p95 with exponential service |
|---|---|---|---|---|---|
| 5 | 1 | 25% | 3.01 s | 5.86 s | 12.08 s |
| 15 | 2 | 38% | 3.01 s | 4.94 s | 10.19 s |
| 30 | 3 | 50% | 3.01 s | 4.78 s | 10.00 s |
| 60 | 4 | 75% | 3.01 s | 6.64 s | 12.58 s |
| 120 | 7 | 86% | 3.41 s | 6.99 s | 12.88 s |

Three lessons:

- **Tail targets need headroom.** At 15/min one replica would be 75% busy, yet p95 would exceed 10 s, so two are needed.
- **Larger pools run hotter.** 7 replicas meet the target at 86% utilisation, because one queue served by several replicas absorbs bursts better than one replica.
- **Variability costs capacity.** The measured service time was nearly constant (fixed prompt and output length). Real prompts vary, and the exponential column shows the same replica counts missing the target. Measure the real distribution, then add one replica for N+1 failure tolerance.

#### 4. Architecture and trust zones

The design has five parts:

1. **Log bus**, partitioned by tenant.
2. **Stateless C++ classifier workers** (ONNX Runtime).
3. **Incident grouper and queue.**
4. **Summariser workers**, which reach models only through a **model gateway**.
5. **Results store and API/UI** behind single sign-on (SSO) and role-based access control (RBAC).

The gateway is the only component holding model credentials. It applies the Day 45 and Day 46 controls (redaction, budgets, caching, output caps, routing, metrics) in one place. Tenant identity comes from the authenticated service identity, never from log content.

#### 5. Decisions and trade-offs

| ADR | Decision | Main trade-off |
|---|---|---|
| 1 | Two tiers: C++ classifier for every line, LLM only for incidents | cost and speed vs the small model's recall (0.20 on unseen line types in Day 44, so retrain first) |
| 2 | One model gateway for all LLM access | central policy and audit vs an extra hop that must be highly available |
| 3 | Self-hosted pool for restricted tenants, cheapest gated API model for the rest | data control vs two paths to evaluate and run |
| 4 | Asynchronous summaries from a queue | classification never waits vs summaries arriving later |
| 5 | Isolation by authenticated tenant id, tenant-scoped caches | safety and clean deletion vs a lower cache hit ratio |

Good ADRs are short. Each states the context that forced the decision, the decision, its consequences, both good and bad, and the alternatives rejected. When a measured number in the context changes, for example API prices or the model's recall, the ADR tells you what to revisit.`,architecture:{overview:`The Incident Assistant as a multi-tenant service.`,diagram:`
  producers ─(service identity = tenant)─> log bus (partitioned by tenant)
                                              │
                                              v
                         classifier workers (C++, ONNX Runtime, stateless, 1.4–1.7 µs/line)
                                              │ labels ──────────────────────────────┐
                                              v                                      │
                         incident grouper ─> incident queue (bounded, shed when full) │
                                              │                                      │
                                              v                                      v
                         summariser workers ─> model gateway ─────────────> results store + audit
                                 credentials · redaction · budgets · cache · routing · metrics
                                   │                     │                     │
                                   v                     v                     v
                         self-hosted LLM pool     external API model     degraded mode
                         (restricted tenants,     (cheapest model that   (report without
                          N+1 replicas)            passes the Day 44 gate) summaries)

  API + UI (SSO, RBAC) ──> engineers          Prometheus + logs ──> Day 46 alerts`,steps:[`Write requirements as numbers that can be tested.`,`Measure each tier's throughput curve, then size it with a capacity model and N+1 headroom.`,`Draw trust zones: where tenant identity comes from, which component holds credentials, what untrusted text can reach.`,`List failure modes and the degraded behaviour for each.`,`Record decisions as ADRs and revisit them when their measured context changes.`]},terminology:[{term:`Non-functional requirement`,definition:`A measurable quality the system must have, such as p95 latency, throughput, availability or cost.`},{term:`Throughput curve`,definition:`Requests per second a component sustains as offered load or concurrency rises, together with the resulting latency.`},{term:`Erlang C`,definition:`The queueing formula for the probability of waiting and the mean wait in an M/M/c system (Poisson arrivals, exponential service, c servers).`},{term:`Utilisation`,definition:`The fraction of time servers are busy; tail latency grows sharply as it approaches 100%.`},{term:`N+1 redundancy`,definition:`Provisioning one more replica than the load needs, so one failure does not breach the target.`},{term:`Load shedding`,definition:`Rejecting work early, with a clear error, when a bounded queue is full, instead of letting latency grow without limit.`},{term:`ADR`,definition:`Architecture decision record: a short document with the context, decision, consequences and alternatives of one design choice.`},{term:`Model gateway`,definition:`A service that mediates all model access and applies credentials, policy, routing, caching and metering.`}],realWorldExamples:[`Internal AI platforms where every team calls models through one gateway with budgets and audit logs.`,`Observability products that classify telemetry with small models and summarise incidents with LLMs asynchronously.`,`Regulated companies that route restricted data to self-hosted models and other traffic to external APIs.`,`Capacity reviews that size GPU pools from measured tokens per second and latency targets.`],cppBridge:`The C++ tiers of this design reuse decisions measured earlier in the course:

- **Scale inside the process first.** One ONNX Runtime session serves concurrent \`Run()\` calls (Day 40: 1 thread 78–81k lines/s, 4 threads 178–184k/s). Threads sharing a session save memory compared with one process per core. Processes give isolation and simpler crash recovery, so choose deliberately.
- **Bounded queues give backpressure.** A worker pool fed by a bounded queue (a mutex and condition variable, or a lock-free ring buffer) blocks or rejects producers when it is full. That is the in-process version of load shedding in front of the LLM tier.
- **Batching is a capacity lever.** Day 43 classified 5,000 lines in 7.2–8.6 ms at batch 64, against 48.7–72.2 ms one line at a time. Workers should read from the log bus in batches.
- **Clients for the platform:** librdkafka for Kafka, gRPC or HTTP (libcurl, as in Day 43) for the gateway, and prometheus-cpp for metrics (Day 46).
- **Statelessness:** keep classifier workers free of per-request state so a scheduler can add, move or kill them. State lives in the bus offsets and the results store.`,implementation:"Reproduce the measurements and write your own design:\n\n1. `python concurrency_bench.py` loads llama3.2, sends 8 requests at concurrency 1, 2, 4 and 8, and writes `concurrency.json`. Check the `n_seq_max` value in the Ollama server log.\n2. `python capacity.py` reads the measured service time, validates the simulation against Erlang C, and prints replicas per incident rate plus API cost.\n3. Copy `ARCHITECTURE.md` as a template and fill it in for a system you know, with your own numbers.\n4. Write one ADR for a decision you made recently, including the alternative you rejected.\n5. Ask someone to review it: can they find a requirement with no number, or a decision with no consequence?",codeExamples:[{id:`concurrency`,title:`concurrency_bench.py — the LLM tier under concurrent load`,language:`python`,code:`"""How does one local LLM server behave under concurrent load? 8 requests at each concurrency level,
each a unique ~250-token prompt with a 100-token output cap, llama3.2 3B on one GTX 1650."""
import json
import statistics
import threading
import time
import urllib.request

OLLAMA, MODEL = "http://127.0.0.1:11434", "llama3.2"
LOG = ("checkout returned 503 for 92% of requests; database db-1 is down; retrying connection to db-1; "
       "all replicas of checkout unavailable; payment failures on checkout; ") * 5


def call(i, out):
    body = {"model": MODEL, "stream": False, "keep_alive": "10m",
            "options": {"temperature": 0, "num_predict": 100},
            "messages": [{"role": "user", "content": f"Incident {i}-{time.time_ns()}. List every possible cause of "
                                                     f"this outage as a long numbered list:\\n{LOG}"}]}
    req = urllib.request.Request(OLLAMA + "/api/chat", json.dumps(body).encode(), {"Content-Type": "application/json"})
    t0 = time.perf_counter()
    r = json.loads(urllib.request.urlopen(req, timeout=600).read())
    out.append({"latency": time.perf_counter() - t0, "tokens": r["eval_count"], "prompt": r["prompt_eval_count"],
                "server_s": r["total_duration"] / 1e9})


urllib.request.urlopen(urllib.request.Request(OLLAMA + "/api/generate", json.dumps(
    {"model": MODEL, "prompt": "", "stream": False, "keep_alive": "10m"}).encode()))      # load once
results = {}
for level in (1, 2, 4, 8):
    out, t0 = [], time.perf_counter()
    for wave in range(8 // level):
        threads = [threading.Thread(target=call, args=(wave * level + k, out)) for k in range(level)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
    wall = time.perf_counter() - t0
    lat = sorted(o["latency"] for o in out)
    tok = sum(o["tokens"] for o in out)
    results[level] = {"wall_s": wall, "out_tokens": tok, "agg_tok_s": tok / wall, "req_per_min": len(out) / wall * 60,
                      "p50": statistics.median(lat), "max": lat[-1],
                      "server_mean_s": statistics.mean(o["server_s"] for o in out),
                      "prompt_tokens": statistics.mean(o["prompt"] for o in out)}
    r = results[level]
    print(f"concurrency {level}: 8 requests in {wall:5.1f} s | {r['req_per_min']:5.1f} req/min | "
          f"{r['agg_tok_s']:5.1f} output tok/s | latency p50 {r['p50']:5.2f} s, max {r['max']:5.2f} s | "
          f"server time per request {r['server_mean_s']:.2f} s | prompt {r['prompt_tokens']:.0f} tok, "
          f"output {tok / len(out):.0f} tok")
urllib.request.urlopen(urllib.request.Request(OLLAMA + "/api/generate", json.dumps(
    {"model": MODEL, "prompt": "", "stream": False, "keep_alive": 0}).encode()))
json.dump(results, open("concurrency.json", "w"), indent=1)`,walkthrough:[{lines:`9-11`,text:`A fixed log excerpt so every request has the same prompt length (237 tokens).`},{lines:`14-23`,text:`One request with a unique prefix (no prompt-cache reuse) and a 100-token cap; record client latency, token counts and server time.`},{lines:`26-27`,text:`Load the model once so no level pays the load time.`},{lines:`29-48`,text:`For each concurrency level, send 8 requests in waves of that size and compute wall time, requests/min, output tokens/s and latency.`},{lines:`49-51`,text:`Unload the model and save the results for the capacity model.`}],runNote:`Real run: concurrency 1: 24.1 s, 19.9 req/min, 33.2 tok/s, p50 3.01 s; 2: 24.2 s, 19.8, 33.1, p50 4.54 s (max 6.08); 4: 24.4 s, 19.6, 32.7, p50 7.62 s (max 12.22); 8: 24.6 s, 19.5, 32.6, p50 13.81 s (max 24.57). Every request: 237 prompt tokens, 100 output tokens.`},{id:`capacity`,title:`capacity.py — replicas for a latency target`,language:`python`,code:`"""Size the LLM tier from measured numbers: how many single-slot model replicas keep p95 latency under a
target at a given incident rate? A queue simulation, checked against the Erlang C formula for M/M/c."""
import heapq
import json
import math
import random

bench = json.load(open("concurrency.json"))
S = bench["1"]["p50"]                       # measured service time per summary at concurrency 1 (seconds)
TARGET_P95 = 10.0                           # seconds, an example SLO for an incident summary


def simulate(rate_per_min, servers, service, n=200_000, seed=47):
    """FIFO queue with Poisson arrivals and \`servers\` identical replicas; returns response-time percentiles."""
    rng = random.Random(seed)
    free = [0.0] * servers                  # time at which each replica becomes free
    t, resp = 0.0, []
    for _ in range(n):
        t += rng.expovariate(rate_per_min / 60)
        start = max(t, heapq.heappop(free))
        done = start + service(rng)
        heapq.heappush(free, done)
        resp.append(done - t)
    resp.sort()
    return resp[n // 2], resp[int(0.95 * n)], sum(resp) / n


def erlang_c_mean_response(rate_per_min, c, s):
    """Mean response time of M/M/c (exponential service with mean s)."""
    lam, mu = rate_per_min / 60, 1 / s
    a, rho = lam / mu, lam / (c * mu)
    if rho >= 1:
        return math.inf
    tail = a ** c / math.factorial(c) / (1 - rho)
    p_wait = tail / (sum(a ** k / math.factorial(k) for k in range(c)) + tail)
    return p_wait / (c * mu - lam) + s


print(f"measured service time S = {S:.2f} s -> one replica serves at most {60 / S:.1f} summaries/min")
check = simulate(15, 2, lambda r: r.expovariate(1 / S))
print(f"check, M/M/2 at 15/min: simulated mean {check[2]:.2f} s vs Erlang C {erlang_c_mean_response(15, 2, S):.2f} s")

print(f"\\nreplicas needed for p95 <= {TARGET_P95:.0f} s (constant service time {S:.2f} s, Poisson arrivals):")
for rate in (5, 15, 30, 60, 120):
    c = max(1, math.ceil(rate * S / 60))    # the minimum that is stable (utilisation < 1)
    while True:
        if rate * S / 60 / c < 1:
            p50, p95, _ = simulate(rate, c, lambda r: S)
            if p95 <= TARGET_P95:
                break
        c += 1
    util = rate * S / 60 / c
    _, p95_exp, _ = simulate(rate, c, lambda r: r.expovariate(1 / S))
    print(f"  {rate:4d} incidents/min: {c:2d} replicas, utilisation {util:4.0%}, p50 {p50:5.2f} s, p95 {p95:5.2f} s "
          f"| if service times were exponential: p95 {p95_exp:5.2f} s")

# Cost of the same traffic on an API instead (Day 46 list prices, tokens from the benchmark prompt and cap).
tin, tout = bench["1"]["prompt_tokens"], bench["1"]["out_tokens"] / 8
for model, (pin, pout) in {"claude-haiku-5-5": (0.10, 0.50), "claude-sonnet-5-5": (2.00, 10.00)}.items():
    per = (tin * pin + tout * pout) / 1e6
    print(f"API alternative {model}: \${per:.6f} per summary -> \${per * 60 * 60 * 24:.2f} per day at 60/min")`,walkthrough:[{lines:`8-10`,text:`The measured service time and the latency target.`},{lines:`13-25`,text:`A FIFO queue simulation: Poisson arrivals, each request takes the replica that frees up first.`},{lines:`28-36`,text:`Erlang C for M/M/c, used only to check the simulation.`},{lines:`39-41`,text:`The check: the same M/M/2 case through both methods.`},{lines:`43-55`,text:`For each incident rate, the smallest stable replica count whose p95 meets the target, plus the same count with exponential service times.`},{lines:`57-61`,text:`The API alternative priced with Day 46 list prices and the benchmark's token counts.`}],runNote:`Real output: S = 3.01 s (19.9/min per replica); check 3.51 s vs 3.51 s. Replicas: 5/min → 1 (p95 5.86 s), 15 → 2 (4.94), 30 → 3 (4.78), 60 → 4 (6.64), 120 → 7 (6.99); exponential service p95 12.08, 10.19, 10.00, 12.58, 12.88 s. API: $0.000074 per summary, $6.37/day at 60/min on Haiku 5.5; $0.001474, $127.35/day on Sonnet 5.5.`},{id:`architecture-doc`,title:`ARCHITECTURE.md — design document with ADRs`,language:`text`,code:`# Incident Assistant: enterprise architecture

Status: proposal for review. Numbers marked (measured) come from the course runs on one laptop
(i5-10300H, GTX 1650 4 GB); everything else is a requirement or an estimate and says so.

## 1. Context and requirements

Turn the logtriage prototype (Day 43) into a service for 40 product teams.

| Requirement | Target | Basis |
|---|---|---|
| Classify log lines | 50,000 lines/s peak, < 1 s behind real time | estimate from today's log volume |
| Summarise incidents | 60 incidents/min peak, p95 <= 10 s | on-call expectation |
| Availability | classification 99.9%; summaries best effort (degraded mode) | the report never depends on the LLM (Day 43) |
| Security | tenant isolation, no secrets to the LLM, audit of every tool call | Day 45 |
| Cost | per-team budgets, monthly report | Day 46 |
| Quality gate | critical recall >= 0.80, no critical labelled info | Day 44 |

## 2. Components

\`\`\`
 producers (apps, k8s) ─> log bus (Kafka, partitioned by tenant) ─> classifier workers (C++, ONNX Runtime)
                                                                     │ 1.4-1.7 us/line (measured, batch 64)
                                                                     v
                                 incident grouper ─> incident queue ─> summariser workers ─> model gateway
                                                                                              │  routes per policy
                                                         ┌────────────────────────────────────┼─────────────────┐
                                                         v                                    v                 v
                                            self-hosted LLM pool (GPU)          external API (Claude)   local fallback
                                                         │
 results store (Postgres) <───── summaries, labels, audit log ───────────────────────────────┘
 API + UI (RBAC, SSO) ──> engineers        metrics + logs (Prometheus, Loki) ──> alerts (Day 46 rules)
\`\`\`

## 3. Request path and trust zones

1. Producers write to the log bus with a tenant id from their service identity, never from the payload.
2. Classifier workers are stateless; they scale with partitions. Only messages (no secrets after
   redaction, Day 45 patterns) leave this zone.
3. The model gateway is the only component with model credentials. It enforces budgets, caching,
   output caps, redaction and routing, and records tokens and cost per tenant.
4. Summaries are advisory text. Nothing executes model output; tool use is out of scope for v1.

## 4. Capacity (from capacity.py)

- Classification: 50,000 lines/s at 1.7 us/line is 0.085 CPU-seconds per second; 2 workers for
  redundancy, 4 for headroom and rebalancing.
- Summaries: one single-slot replica serves 19.9/min (measured S = 3.01 s). For 60/min with p95 <= 10 s
  the simulation needs 4 replicas at 75% utilisation (p95 6.64 s); 5 to survive one replica failure.
- Concurrency to one replica does not add throughput (measured: 19.9, 19.8, 19.6, 19.5 req/min at
  concurrency 1, 2, 4, 8) but multiplies latency, so the gateway must queue and shed load, not fan out.

## 5. Failure modes

| Failure | Effect | Handling |
|---|---|---|
| LLM pool down | no summaries | reports still produced, marked degraded (exit/status 3), alert |
| Gateway overloaded | queue grows | bounded queue, reject with retry-after, autoscale on queue depth |
| Bad model or prompt release | quality drops | Day 44 gate in CI, canary 5% of tenants, rollback by config |
| Tenant floods traffic | others starve | per-tenant partitions, rate limits and token budgets |
| Prompt injection in logs | misleading summary | spotlighting, severity floor from classifier, advisory only |

## 6. Architecture decision records

### ADR-1: Two tiers, small model first
Context: 50,000 lines/s cannot go to an LLM (3.01 s per call, measured).
Decision: every line is classified by the C++ ONNX model; only grouped incidents reach an LLM.
Consequences: cheap and fast at volume; the small model's accuracy limits recall (Day 44: 0.20 accuracy on
unseen line types), so it must be retrained on real data before launch. Alternative rejected: LLM for every
line (cost and latency).

### ADR-2: A model gateway owns all LLM access
Decision: one internal service for routing, budgets, caching, redaction, metrics and credentials.
Consequences: one place for policy and audit; one more hop (about 1 ms in-cluster, an estimate) and a
component that must be highly available. Alternative rejected: each team calls providers directly.

### ADR-3: Self-hosted pool plus an external API, routed by policy
Context: API cost for 60 summaries/min is $6.37/day on Haiku 5.5 and $127.35/day on Sonnet 5.5
(list prices, measured token counts); some tenants forbid data leaving the company.
Decision: tenants flagged "restricted" use only the self-hosted pool; others use the API model that
passes the Day 44 gate at the lowest cost, with the self-hosted pool as fallback.
Consequences: two code paths to evaluate and monitor; GPU capacity must be bought for restricted
tenants regardless of API prices.

### ADR-4: Asynchronous summaries
Decision: summaries are produced from a queue and pushed to the UI; the classification path never waits.
Consequences: users may see an incident before its summary; queue depth becomes the autoscaling and
alerting signal.

### ADR-5: Tenant isolation by identity, not by prompt
Decision: tenant id comes from authenticated service identity; storage, budgets, caches and metrics are
keyed by it; the cache key includes the tenant.
Consequences: no cross-tenant cache hits (lower hit ratio than the 31% measured on Day 46, which was
per process); clean deletion per tenant.

## 7. Open questions

- Data retention per tenant and provider retention settings.
- Who approves model and prompt releases, and what the rollback time objective is.
- Whether summaries need human review before they reach status pages.`,walkthrough:[{lines:`1-17`,text:`Status, where the numbers come from, and requirements as testable targets with their basis.`},{lines:`19-42`,text:`Components and the request path through trust zones: tenant from identity, redaction before the model, credentials only in the gateway.`},{lines:`44-61`,text:`Capacity from the measurements, and failure modes with their handling.`},{lines:`63-94`,text:`Five ADRs, each with context, decision, consequences and a rejected alternative.`},{lines:`96-100`,text:`Open questions: the decisions that are not made yet and who owns them.`}],runNote:`A design document, not program output. Every number in it is labelled as measured (with its day) or as a requirement or estimate.`}],exercises:[{title:`Find the knee`,level:`beginner`,task:`Rerun capacity.py with targets of 5 s and 20 s and plot replicas against incident rate for each.`,solution:`Tighter targets need more replicas at low load, where a single replica's queue dominates; at high load all targets converge towards rate × S / 60 plus headroom.`},{title:`Parallel slots`,level:`intermediate`,task:`Set OLLAMA_NUM_PARALLEL=4, restart Ollama, rerun concurrency_bench.py and compare throughput and latency.`,solution:`With several slots the server batches sequences, so requests/min can rise while per-request latency also rises. Use the new curve as S(c) in the capacity model, and watch VRAM, because each slot needs its own KV cache.`},{title:`Write ADR-6`,level:`intermediate`,task:`Write an ADR on where incident summaries are stored and for how long, including a rejected alternative.`,solution:`Context: tenant retention requirements and deletion requests. Decision example: Postgres with per-tenant retention and a nightly purge. Consequences: simple queries, but storage grows with retention. Alternative rejected: storing summaries only in logs (no per-tenant deletion).`},{title:`Failure drill`,level:`advanced`,task:`Using the Day 43 tool and the Day 46 metrics, simulate the LLM pool being down for 5 minutes and write the timeline: alerts, degraded output and recovery.`,solution:`Classification and reports continue, summaries are marked degraded with status 3, the error-ratio alert fires within its for: duration, and the queue drains after recovery at 19.9 summaries/min per replica. Check whether the backlog clears within your SLO.`}],commonMistakes:[`Requirements without numbers ("fast", "scalable", "secure").`,`Raising concurrency to one LLM replica to get more throughput; here it only raised latency.`,`Sizing for the average and ignoring tail latency and variability.`,`Running at high utilisation with no N+1 headroom.`,`Letting every team call model providers directly, with credentials spread across services.`,`Taking tenant identity from request content instead of authentication.`,`Decisions with no written record of why, so nobody knows what to revisit when prices or models change.`],industryUseCases:[`Platform teams designing shared AI gateways and model hosting.`,`Architecture reviews for AI features in regulated industries.`,`Capacity planning and budgeting for GPU inference clusters.`,`Solution architecture proposals that compare build, buy and hybrid options.`],interviewQuestions:[{question:`Design an incident summarisation service for 40 teams.`,answer:`Two tiers: a stateless C++ classifier for every log line and an LLM only for grouped incidents, through an asynchronous queue. A model gateway holds credentials and applies redaction, budgets, caching and routing. Tenants are isolated by authenticated identity. The report never depends on the LLM (degraded mode). I size each tier from measured throughput with a capacity model and N+1 headroom.`},{question:`Why not just send more concurrent requests to the model server?`,answer:`Throughput is bounded by the server's slots and batching. I measured one llama3.2 replica at about 19.7 requests/min at concurrency 1, 2, 4 and 8, while p50 latency grew from 3.0 s to 13.8 s. Above capacity you need more replicas or a server with continuous batching, plus a bounded queue that sheds load.`},{question:`How many replicas do you need?`,answer:`Measure service time, choose a tail-latency target, then use a queueing model or simulation. With 3.01 s per summary and p95 ≤ 10 s, 60 incidents/min need 4 replicas at 75% utilisation. Add one for failures, and re-check with the real service-time distribution, since variability raised p95 to about 12.6 s with the same 4.`},{question:`Self-hosted or API?`,answer:`It depends on data constraints, volume and quality. At 60 summaries/min an API would cost about $6.37/day on Haiku 5.5 or $127/day on Sonnet 5.5 at list prices, compared with buying and running GPUs for the self-hosted pool. Restricted data may force self-hosting regardless. I record the choice in an ADR with the numbers, so it can be revisited when prices change.`}],checkpoint:[`Can you write five non-functional requirements with numbers for an AI feature?`,`Can you measure a model server's throughput curve and explain what concurrency does to latency?`,`Can you size a tier for a p95 target with a simulation or Erlang C, and add failure headroom?`,`Can you draw trust zones and say where credentials and tenant identity live?`,`Can you write an ADR with context, decision, consequences and a rejected alternative?`],summary:[`One llama3.2 replica: about 19.7 requests/min at any concurrency; latency grew from 3.0 s to 13.8 s.`,`Capacity model, checked against Erlang C: 4 replicas for 60 incidents/min at p95 ≤ 10 s, plus one for failures.`,`Service-time variability raised p95 from 6.6 s to 12.6 s with the same replicas.`,`A model gateway centralises credentials, redaction, budgets, caching, routing and metrics.`,`ADRs make trade-offs reviewable and tell you what to revisit when the numbers change.`],resources:[{title:`Michael Nygard — Documenting Architecture Decisions`,url:`https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions`},{title:`The C4 model for visualising software architecture`,url:`https://c4model.com/`},{title:`AWS Well-Architected Framework — Generative AI Lens`,url:`https://docs.aws.amazon.com/wellarchitected/latest/generative-ai-lens/generative-ai-lens.html`},{title:`Google SRE book — Handling Overload`,url:`https://sre.google/sre-book/handling-overload/`},{title:`Wikipedia — Erlang (unit), including the Erlang C formula`,url:`https://en.wikipedia.org/wiki/Erlang_(unit)`},{title:`Ollama — FAQ (OLLAMA_NUM_PARALLEL and concurrent requests)`,url:`https://docs.ollama.com/faq`},{title:`Claude Docs — Pricing`,url:`https://platform.claude.com/docs/en/about-claude/pricing`}],versionNotes:[`Measured on Windows 11, i5-10300H, GTX 1650 4 GB; Ollama 0.40.22 (Vulkan), llama3.2 3B Q4_K_M, OLLAMA_NUM_PARALLEL automatic (n_seq_max = 1 in the server log).`,`Python 3.10 standard library only for the benchmark and the capacity model; 200,000 simulated requests per point, seed 47.`,`API prices: Claude list prices on 14 December 2026 (Day 46); token counts from the llama tokenizer, so API costs are estimates.`]};export{e as default};