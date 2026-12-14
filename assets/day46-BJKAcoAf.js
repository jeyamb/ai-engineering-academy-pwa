var e={day:46,phase:7,title:`Observability and Cost`,tagline:`Instrument an LLM client with Prometheus metrics and structured logs, enforce token budgets and caching, scrape it with a real Prometheus, unit-test the alert rules, and see where metrics and logs disagree.`,estimatedMinutes:190,objectives:[`Choose the signals for LLM features: latency and time to first token, tokens, errors, cache hits, cost, and resource use.`,`Instrument a client with Prometheus counters, histograms and gauges plus one JSON log line per request.`,`Control cost with token caps, per-tenant budgets, caching and routing, and estimate spend from token counts.`,`Write alert rules for errors, latency, spend and budgets, and unit-test them with promtool.`,`Understand the limits of metrics: histogram estimates, scrape gaps and counter extrapolation.`],introduction:`You cannot run what you cannot see. An LLM feature has failure modes that ordinary request metrics miss. A slow first token feels broken even when the total time is fine. Output can be silently truncated by a token cap. Token usage and therefore money grow with prompt size. One tenant can exhaust a shared budget.

Today's \`llm_obs.py\` wraps the Ollama client with Prometheus metrics, a JSON log per request, a response cache, per-tenant token budgets and a max_tokens cap. A two-phase workload ran against llama3.2 3B, while a real Prometheus 3.5 in Docker scraped it every 5 s and evaluated alert rules. In phase 1, two tenants sent 48 requests built from the Day 43 logs. In phase 2, for 75 s, a simulated bad deployment sent a third of the requests to a model that does not exist.

Final run:

- **93 requests:** 47 ok, 29 served from cache, 16 errors (HTTP 404), 1 rejected by team-b's 1,000-token budget.
- **Latency from the logs:** p50 2.05 s, p95 3.35 s. Time to first token p50 0.28 s, p95 1.69 s. The first request took 11.9 s, 10.5 s of it loading the model.
- **Tokens:** 7,059 in and 3,544 out. At list prices that volume would cost $0.0025 on Claude Haiku 5.5, $0.050 on Sonnet 5.5 and $0.099 on Opus 5.5.
- **Alerts:** all three expected alerts fired: high error rate, slow responses, and team-b over budget. The spend projection, correctly, did not.
- **Metrics vs logs:** Prometheus first scraped the client 15 s in, when one request was already counted. \`increase()\` then reported 48.2 requests for 47 real ones.

Metrics are for trends and alerts; logs are the record.`,whyItExists:`LLM workloads are expensive, slow compared with ordinary APIs, and variable: latency and cost depend on prompt and output length, model choice and cache hits. Without measurements, the first sign of a problem is a user complaint or an invoice.

Observability turns these into numbers you can graph, alert on and budget. The same token counts that explain latency also explain cost, so one instrumentation layer serves engineering and finance. It also closes the loop with Day 44: evaluation says whether a model is good enough before release, and observability says whether it stays fast, reliable and affordable after release.`,problemItSolves:`- **Slow responses:** histograms of total latency and time to first token, with p95 alerts.
- **Failures:** error counters by status, and an error-ratio alert (above 5% for 30 s) that fired during the injected outage.
- **Runaway spend:** token counters by tenant and direction, cost estimates, budget gauges and a spend-projection alert.
- **Noisy neighbours:** a per-tenant budget stopped team-b at 1,283 tokens used and raised an alert naming the tenant.
- **Waste:** a response cache served 29 of 93 requests (31%) without a model call.
- **Debugging a single request:** JSON logs with a request id, tokens, latency, TTFT and a truncation flag.`,internalWorking:`#### 1. What to measure

| Signal | Metric | Why for LLMs |
|---|---|---|
| Latency | \`llm_request_seconds\` histogram | Depends on output length; alert on p95, not the average |
| Time to first token | \`llm_time_to_first_token_seconds\` histogram | What users feel with streaming; dominated by model load and prefill |
| Traffic and errors | \`llm_requests_total{status}\` counter | ok, error, cache_hit and budget_exceeded are different outcomes |
| Tokens | \`llm_tokens_total{direction,tenant}\` counter | Drives latency, cost and rate limits |
| Cost | \`llm_cost_usd_total{tenant}\` counter | Tokens × price, per tenant |
| Saturation | \`llm_in_flight_requests\`, GPU utilisation and memory gauges | Queueing starts before errors do |
| Budget | \`llm_budget_tokens_remaining{tenant}\` gauge | Shows the limit before requests are refused |

These are the four golden signals from Google's SRE book (latency, traffic, errors, saturation), plus tokens and cost. **Labels must have few values:** model, tenant, status and direction are fine. Request ids, user ids or prompts belong in logs; as labels they would create a time series per request.

#### 2. One request, instrumented

\`LLMClient.chat\` handles a request in this order:

1. Look up the cache. A key is the SHA-256 of model, prompt and the token cap.
2. Check the tenant's budget.
3. Stream the response, recording the time of the first content token.
4. Read \`prompt_eval_count\` and \`eval_count\` from Ollama's final chunk.
5. Update the metrics and write one JSON log line. An error increments the error counter and logs the cause.

The instrumentation is cheap. A histogram observation took 2.74 µs, a counter increment 2.15 µs and the JSON log line 3.11 µs, about 20 µs per request against roughly 2 s of model time. A full \`/metrics\` scrape took 318 µs.

#### 3. Cost and cost controls

Local inference has no per-token bill, so the client prices tokens "as if" on an API. The price table holds the list prices per million input and output tokens shown on the Claude pricing page on 14 December 2026: Haiku 5.5 $0.10/$0.50, Sonnet 5.5 $2/$10, Opus 5.5 $4/$20. Tokens are counted by the llama tokenizer, so the figures are estimates; count with the target provider's tokenizer for real budgets.

| Control | Implementation | Measured effect |
|---|---|---|
| Output cap | \`num_predict\` = 120 tokens, truncation flagged in the log | 0 of 47 responses truncated (average output 75 tokens) |
| Response cache | exact-match key on model + prompt + cap | 29 of 93 requests served in 0 s |
| Per-tenant budget | check before each call | team-b refused at 1,283 of 1,000 tokens |
| Routing (Day 43) | local classifier for every line, LLM only for top incidents | 5,000 lines → 3 LLM calls |
| Model choice | the same tokens priced on three models | $0.0025 vs $0.050 vs $0.099 |

The budget overshoot is a real lesson: the check runs **before** a call whose size is unknown, so the last allowed call took team-b from under 1,000 to 1,283. To enforce a hard limit, reserve the input tokens plus max_tokens before the call and release the unused part afterwards.

#### 4. Alerts and their tests

\`alerts.yml\` has a recording rule for p95 latency over 2 minutes and four alerts:

| Alert | Condition | Severity |
|---|---|---|
| LLMHighErrorRate | errors / (ok + error) over 1 m > 5% for 30 s | page |
| LLMSlowResponses | p95 latency > 3 s for 1 m | ticket |
| LLMSpendProjection | cost rate over 5 m × 86,400 > $1 per day | ticket |
| LLMTenantOverBudget | any budget_exceeded in 5 m, per tenant | info |

\`promtool check config\` found the 5 rules valid. \`promtool test rules\` feeds synthetic series and asserts when each alert fires: the error alert must be silent at 1 m and firing at 4 m, and the budget alert must name team-b. It printed SUCCESS. Moving one expectation to 2 m 30 s made it fail with "got: []", which proves the test can fail.

In the live runs, LLMHighErrorRate and LLMTenantOverBudget fired, and LLMSpendProjection never did (its peak was $0.70 per day in the run where it was queried). LLMSlowResponses varied between runs. It fired in the final run and in the first two (Prometheus p95 4.42 s, 4.1 s and 4.95 s), but not in the third (p95 2.93 s); during the second, the laptop was visibly loaded by other programs. The same code on the same hardware can cross a threshold or not, which is why alerts use \`for:\` durations and thresholds with margin.

An early mistake: the budget alert did not fire in the second run even though a request was refused. A counter series that first appears with the value 1 has an \`increase()\` of 0, because Prometheus never saw it at 0. The fix is to create every expected label combination at 0 when the client starts.

#### 5. Metrics vs logs

| Quantity | Prometheus | JSON logs |
|---|---|---|
| p50 latency | 2.16 s (histogram estimate) | 2.05 s |
| p95 latency | 4.42 s (interpolated inside the 3–5 s bucket) | 3.35 s |
| p95 time to first token | 1.76 s | 1.69 s |
| Requests counted by increase() | 48.2 | 47 |

Histogram quantiles are estimates within bucket boundaries, so put boundaries near your SLO thresholds. \`rate()\` and \`increase()\` only see changes between scrapes and extrapolate to the window edges. In an earlier run on a busier machine, PromQL gave a p95 time to first token of 0.48 s against 1.87 s in the logs. That gap was too large for bucket interpolation, and the cause could not be confirmed afterwards. This is why the final run records when the first scrape happened. Use metrics for dashboards and alerts; use logs or billing records for exact accounting.`,architecture:{overview:`The observability pipeline used today.`,diagram:`
  workload ──> LLMClient.chat ──────────────────────────> Ollama /api/chat (stream)
                 │ cache? ─hit─> return (cache_hit)          llama3.2 3B, GTX 1650
                 │ budget? ─no─> BudgetExceeded
                 │ metrics: latency, TTFT, tokens, cost, status, in-flight, budget
                 │ log: one JSON line per request ──> requests.jsonl (exact record)
                 v
          /metrics on 127.0.0.1:8000  (+ GPU gauges sampled from nvidia-smi every 2 s)
                 │ scrape every 5 s
                 v
          Prometheus 3.5 (Docker) ── recording rule: p95 latency 2 m
                 │ alert rules: error ratio · p95 latency · spend projection · tenant budget
                 v
          /api/v1/alerts  ──> pager / ticket / chat (Alertmanager in production)

  promtool check config + promtool test rules  ──> run in CI before rules ship`,steps:[`Wrap every model call in one client that records metrics and writes a structured log line.`,`Apply cost controls in the same place: cache, token cap, per-tenant budget.`,`Expose /metrics and let Prometheus scrape it; keep labels low-cardinality.`,`Define recording and alert rules, unit-test them, and validate them in CI.`,`Reconcile metrics with logs or billing data for anything that must be exact.`]},terminology:[{term:`Time to first token (TTFT)`,definition:`Time from sending a request until the first generated token arrives; dominated by queueing, model loading and prefill.`},{term:`Histogram`,definition:`A metric that counts observations into cumulative buckets so quantiles can be estimated across many processes.`},{term:`Cardinality`,definition:`The number of distinct label combinations of a metric; each one is a separate time series.`},{term:`Recording rule`,definition:`A PromQL expression that Prometheus evaluates regularly and stores as a new series, used for expensive or shared queries.`},{term:`Token budget`,definition:`A limit on tokens a tenant or feature may consume in a period, enforced before calls are made.`},{term:`Golden signals`,definition:`Latency, traffic, errors and saturation, the four core signals for a user-facing service.`},{term:`Scrape`,definition:`Prometheus pulling the current metric values from a target's /metrics endpoint at a fixed interval.`}],realWorldExamples:[`An internal LLM gateway that meters tokens per team and blocks requests when a monthly budget is spent.`,`A chat product that alerts when p95 time to first token passes 2 s, because users abandon slow streams.`,`A FinOps dashboard comparing projected monthly spend per feature with its budget.`,`An incident where an error-ratio alert caught a deployment pointing at a retired model name.`],cppBridge:`Instrumenting the Day 43 C++ tool works the same way:

- **prometheus-cpp** provides Counter, Gauge and Histogram with an HTTP exposer. Register the metric families once at start-up and keep references; incrementing is then a cheap operation in the hot path.
- **Timing:** use \`std::chrono::steady_clock\`, never \`system_clock\`, for durations. The Day 42 benchmarks did the same.
- **Hot paths:** Day 43 classified 5,000 lines in 7.2–8.6 ms, under 2 µs per line. A counter increment took 2.15 µs in the Python client, about as long as classifying a line, so count per batch rather than per line (and measure the C++ library's cost the same way).
- **Structured logs:** emit one JSON object per event with nlohmann/json (already a Day 43 dependency) rather than formatting free text.
- **Push vs pull:** a short-lived C++ batch job may finish before Prometheus scrapes it. Push its final numbers to a Pushgateway or write them to a file the node exporter's textfile collector reads, so a 10 ms run is not invisible.
- **Cost of the observer:** measure instrumentation overhead, as \`overhead.py\` does, before putting it inside a loop.`,implementation:"Reproduce the run (Python venv with prometheus_client; Ollama with llama3.2; Docker):\n\n1. `docker run -d --name prom -p 127.0.0.1:9090:9090 -v <path>/prom:/etc/prometheus:ro prom/prometheus:v3.5.0 --config.file=/etc/prometheus/prometheus.yml`.\n2. `python workload.py` serves /metrics on 127.0.0.1:8000, runs both phases, waits for alerts, then prints PromQL results and log statistics.\n3. Open http://127.0.0.1:9090/alerts and the graph page while it runs; try `llm:request_seconds:p95_2m`.\n4. `docker run --rm -v <path>/prom:/p -w /p --entrypoint promtool prom/prometheus:v3.5.0 test rules alerts_test.yml`.\n5. `python overhead.py` measures the instrumentation cost.\n6. Remove the container when done: `docker rm -f prom`.",codeExamples:[{id:`llm-obs`,title:`llm_obs.py — an instrumented LLM client with budgets and a cache`,language:`python`,code:`"""An instrumented LLM client: Prometheus metrics, one JSON log line per request, a response cache,
per-tenant token budgets and a max_tokens cap. Talks to Ollama's /api/chat with streaming so that
time to first token (TTFT) can be measured."""
import hashlib
import json
import time
import urllib.error
import urllib.request
import uuid

from prometheus_client import Counter, Gauge, Histogram

OLLAMA = "http://127.0.0.1:11434"
# List prices in USD per million tokens (input, output), from the Claude pricing page on 2026-12-14.
# The local model costs no API fee; these turn its token counts into "what this would cost on the API".
PRICES = {"claude-haiku-5-5": (0.10, 0.50), "claude-sonnet-5-5": (2.00, 10.00), "claude-opus-5-5": (4.00, 20.00)}
PRICE_AS = "claude-haiku-5-5"

LATENCY = Histogram("llm_request_seconds", "End-to-end request latency", ["model"],
                    buckets=(0.1, 0.25, 0.5, 1, 1.5, 2, 3, 5, 10, 30))
TTFT = Histogram("llm_time_to_first_token_seconds", "Time to first streamed token", ["model"],
                 buckets=(0.05, 0.1, 0.25, 0.5, 1, 2, 5, 15))
REQUESTS = Counter("llm_requests_total", "Requests by outcome", ["model", "tenant", "status"])
TOKENS = Counter("llm_tokens_total", "Tokens processed", ["model", "tenant", "direction"])
COST = Counter("llm_cost_usd_total", f"API-equivalent cost at {PRICE_AS} list prices", ["tenant"])
CACHE = Counter("llm_cache_total", "Response cache lookups", ["result"])
IN_FLIGHT = Gauge("llm_in_flight_requests", "Requests currently running")
BUDGET_LEFT = Gauge("llm_budget_tokens_remaining", "Tokens left in the tenant's daily budget", ["tenant"])


class BudgetExceeded(Exception):
    pass


class LLMClient:
    def __init__(self, budgets, max_tokens=200, log=print):
        self.budgets = dict(budgets)            # tenant -> tokens per day (reset is out of scope here)
        self.used = {t: 0 for t in budgets}
        self.max_tokens = max_tokens
        self.cache = {}
        self.log = log
        for t, b in budgets.items():
            BUDGET_LEFT.labels(t).set(b)
            for status in ("ok", "error", "cache_hit", "budget_exceeded"):
                REQUESTS.labels("llama3.2", t, status)   # create at 0, or increase() misses the first event

    def chat(self, tenant, prompt, model="llama3.2"):
        rid = uuid.uuid4().hex[:12]
        key = hashlib.sha256(json.dumps([model, prompt, self.max_tokens]).encode()).hexdigest()
        rec = {"request_id": rid, "tenant": tenant, "model": model, "prompt_chars": len(prompt)}
        if key in self.cache:
            CACHE.labels("hit").inc()
            REQUESTS.labels(model, tenant, "cache_hit").inc()
            self.log(json.dumps({**rec, "status": "cache_hit", "latency_s": 0.0}))
            return self.cache[key]
        CACHE.labels("miss").inc()
        if self.used[tenant] >= self.budgets[tenant]:
            REQUESTS.labels(model, tenant, "budget_exceeded").inc()
            self.log(json.dumps({**rec, "status": "budget_exceeded", "used": self.used[tenant]}))
            raise BudgetExceeded(f"{tenant} used {self.used[tenant]} of {self.budgets[tenant]} tokens today")

        body = {"model": model, "stream": True, "keep_alive": "10m",
                "options": {"temperature": 0, "num_predict": self.max_tokens},     # the max_tokens cap
                "messages": [{"role": "user", "content": prompt}]}
        req = urllib.request.Request(OLLAMA + "/api/chat", json.dumps(body).encode(), {"Content-Type": "application/json"})
        t0 = time.perf_counter()
        ttft, text, final = None, [], {}
        IN_FLIGHT.inc()
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                for line in r:
                    chunk = json.loads(line)
                    if ttft is None and chunk.get("message", {}).get("content"):
                        ttft = time.perf_counter() - t0
                    text.append(chunk.get("message", {}).get("content", ""))
                    if chunk.get("done"):
                        final = chunk
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            status = f"HTTP {e.code}" if isinstance(e, urllib.error.HTTPError) else type(e).__name__
            REQUESTS.labels(model, tenant, "error").inc()
            self.log(json.dumps({**rec, "status": "error", "error": status,
                                 "latency_s": round(time.perf_counter() - t0, 3)}))
            raise
        finally:
            IN_FLIGHT.dec()
        latency = time.perf_counter() - t0
        tin, tout = final.get("prompt_eval_count", 0), final.get("eval_count", 0)
        pin, pout = PRICES[PRICE_AS]
        cost = (tin * pin + tout * pout) / 1e6
        LATENCY.labels(model).observe(latency)
        if ttft is not None:
            TTFT.labels(model).observe(ttft)
        TOKENS.labels(model, tenant, "input").inc(tin)
        TOKENS.labels(model, tenant, "output").inc(tout)
        COST.labels(tenant).inc(cost)
        REQUESTS.labels(model, tenant, "ok").inc()
        self.used[tenant] += tin + tout
        BUDGET_LEFT.labels(tenant).set(max(0, self.budgets[tenant] - self.used[tenant]))
        self.log(json.dumps({**rec, "status": "ok", "latency_s": round(latency, 3),
                             "ttft_s": round(ttft, 3) if ttft else None, "tokens_in": tin, "tokens_out": tout,
                             "truncated": final.get("done_reason") == "length", "cost_usd": round(cost, 8)}))
        out = "".join(text)
        self.cache[key] = out
        return out`,walkthrough:[{lines:`14-17`,text:`List prices per million tokens, used to price local token counts as if on an API.`},{lines:`19-28`,text:`The metrics: latency and TTFT histograms with explicit buckets, counters for outcomes, tokens, cost and cache, gauges for in-flight requests and remaining budget.`},{lines:`35-45`,text:`Budgets per tenant, and every expected label combination created at 0 so increase() sees the first event.`},{lines:`47-60`,text:`Cache lookup first, then the budget check; both outcomes are counted and logged.`},{lines:`62-85`,text:`Streamed call with the max_tokens cap; the first content chunk sets TTFT; errors are counted with their cause and re-raised.`},{lines:`86-104`,text:`Token counts from Ollama's final chunk, cost, metric updates, budget accounting and one JSON log line with a truncation flag.`}],runNote:`Example log line: {"request_id": "a40bff79ef39", "tenant": "team-a", "model": "llama3.2", "prompt_chars": 235, "status": "ok", "latency_s": 11.905, "ttft_s": 10.474, "tokens_in": 86, "tokens_out": 69, "truncated": false, "cost_usd": 4.31e-05} (the first request, including model load). Budget refusal: {"tenant": "team-b", "status": "budget_exceeded", "used": 1283}. Error: {"model": "llama3.2-missing", "status": "error", "error": "HTTP 404", "latency_s": 0.19}.`},{id:`workload`,title:`workload.py — traffic, an injected outage and the results from Prometheus`,language:`python`,code:`"""Drive the instrumented client with a realistic workload, expose /metrics for Prometheus, sample the GPU,
inject an outage, then ask Prometheus which alerts fired and what the PromQL queries say."""
import json
import random
import subprocess
import threading
import time
import urllib.parse
import urllib.request

from prometheus_client import Gauge, start_http_server

from llm_obs import PRICES, BudgetExceeded, LLMClient

PROM = "http://127.0.0.1:9090"
GPU_UTIL = Gauge("gpu_utilization_percent", "GPU utilisation sampled from nvidia-smi")
GPU_MEM = Gauge("gpu_memory_used_mib", "GPU memory used, MiB")
gpu_samples, stop = [], threading.Event()


def sample_gpu():
    while not stop.is_set():
        out = subprocess.run(["nvidia-smi", "--query-gpu=utilization.gpu,memory.used", "--format=csv,noheader,nounits"],
                             capture_output=True, text=True, encoding="utf-8").stdout.strip()
        parts = [p.strip() for p in out.split(",")]
        if len(parts) == 2 and all(p.isdigit() for p in parts):        # nvidia-smi sometimes prints [Unknown Error]
            GPU_UTIL.set(int(parts[0]))
            GPU_MEM.set(int(parts[1]))
            gpu_samples.append((int(parts[0]), int(parts[1])))
        stop.wait(2)


def prom(query):
    url = PROM + "/api/v1/query?" + urllib.parse.urlencode({"query": query})
    return json.loads(urllib.request.urlopen(url, timeout=60).read())["data"]["result"]


logf = open("requests.jsonl", "w", encoding="utf-8")
client = LLMClient({"team-a": 200_000, "team-b": 1_000}, max_tokens=120,
                   log=lambda s: (logf.write(s + "\\n"), logf.flush()))
lines = [l.split(" ", 2)[2] for l in open("../../p6/d43/logtriage/demo.log", encoding="utf-8") if l.count(" ") >= 2]
rng = random.Random(46)
prompts = [f"Summarise this incident for an on-call engineer in two sentences:\\n" +
           "\\n".join(rng.sample(lines, k)) for k in (5, 5, 10, 20, 40, 60) for _ in range(3)]

start_http_server(8000, addr="127.0.0.1")
threading.Thread(target=sample_gpu, daemon=True).start()
t_start = time.time()

# Phase 1: normal traffic, two tenants, about a quarter of requests repeat an earlier prompt.
for i in range(48):
    tenant = "team-b" if i % 4 == 3 else "team-a"
    p = rng.choice(prompts[:i // 2 + 1]) if i > 4 and rng.random() < 0.25 else prompts[i % len(prompts)]
    try:
        client.chat(tenant, p)
    except BudgetExceeded:
        pass
t_phase2 = time.time()

# Phase 2: a bad deployment points a third of the traffic at a model that does not exist (HTTP 404).
while time.time() - t_phase2 < 75:
    try:
        client.chat("team-a", rng.choice(prompts[:6]) + f"\\n(request {time.time()})",
                    model="llama3.2-missing" if rng.random() < 0.34 else "llama3.2")
    except Exception:
        pass
    time.sleep(0.5)
print(f"workload done after {time.time() - t_start:.0f} s; waiting for alerts")

fired = {}
deadline = time.time() + 120
while time.time() < deadline and len(fired) < 3:
    alerts = json.loads(urllib.request.urlopen(PROM + "/api/v1/alerts", timeout=60).read())["data"]["alerts"]
    for a in alerts:
        key = a["labels"]["alertname"] + "/" + a["labels"].get("tenant", "")
        if a["state"] == "firing" and key not in fired:
            fired[key] = round(time.time() - t_start)
    time.sleep(5)
print("alerts firing (seconds after start):", fired)

for name, q in [("p50 latency (s)", 'histogram_quantile(0.5, sum by (le) (rate(llm_request_seconds_bucket[10m])))'),
                ("p95 latency (s)", 'histogram_quantile(0.95, sum by (le) (rate(llm_request_seconds_bucket[10m])))'),
                ("p95 TTFT (s)", 'histogram_quantile(0.95, sum by (le) (rate(llm_time_to_first_token_seconds_bucket[10m])))'),
                ("requests by status", 'sum by (status) (llm_requests_total)'),
                ("tokens by direction", 'sum by (direction) (llm_tokens_total)'),
                ("cache hit ratio", 'sum(llm_cache_total{result="hit"}) / sum(llm_cache_total)'),
                ("cost USD by tenant", 'sum by (tenant) (llm_cost_usd_total)'),
                ("budget left", 'llm_budget_tokens_remaining'),
                ("GPU util max (%)", 'max_over_time(gpu_utilization_percent[10m])')]:
    res = prom(q)
    print(f"{name:20}", [(r["metric"].get("status") or r["metric"].get("direction") or r["metric"].get("tenant") or "",
                          round(float(r["value"][1]), 4)) for r in res])

# Diagnostics: when did Prometheus first see the counters, and do rate-based queries see every observation?
rng_q = urllib.parse.urlencode({"query": "sum(llm_time_to_first_token_seconds_count)", "start": t_start,
                                "end": time.time(), "step": 5})
series = json.loads(urllib.request.urlopen(PROM + "/api/v1/query_range?" + rng_q, timeout=60).read())["data"]["result"]
first_t, first_v = series[0]["values"][0]
print(f"first scrape with the TTFT counter: {float(first_t) - t_start:.0f} s after start, count already {first_v}")
print("increase() over the run:", prom("sum(increase(llm_time_to_first_token_seconds_count[15m]))")[0]["value"][1],
      "| final count:", series[0]["values"][-1][1])

recs = [json.loads(l) for l in open("requests.jsonl", encoding="utf-8")]
ok = [r for r in recs if r["status"] == "ok" and r["model"] == "llama3.2"]
ttfts = sorted(r["ttft_s"] for r in ok)
print(f"from the logs: TTFT p50 {ttfts[len(ttfts) // 2]:.2f} s, p95 {ttfts[int(0.95 * (len(ttfts) - 1))]:.2f} s")
lat = sorted(r["latency_s"] for r in ok)
tin, tout = sum(r["tokens_in"] for r in ok), sum(r["tokens_out"] for r in ok)
print(f"\\nfrom the JSON logs: {len(recs)} records, {len(ok)} ok; exact p50 {lat[len(lat) // 2]:.2f} s, "
      f"p95 {lat[int(0.95 * (len(lat) - 1))]:.2f} s; truncated at max_tokens: {sum(r['truncated'] for r in ok)}")
print(f"tokens in {tin:,}, out {tout:,}; this volume at list prices:",
      {m: round((tin * a + tout * b) / 1e6, 4) for m, (a, b) in PRICES.items()})
print("GPU samples:", len(gpu_samples), "max util", max(u for u, _ in gpu_samples), "% max mem",
      max(m for _, m in gpu_samples), "MiB")
print("example log line:", json.dumps(ok[0]))
stop.set()
urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:11434/api/generate", json.dumps(
    {"model": "llama3.2", "prompt": "", "stream": False, "keep_alive": 0}).encode()))`,walkthrough:[{lines:`21-35`,text:`A GPU sampler thread that ignores nvidia-smi's occasional "[Unknown Error]", and a PromQL query helper.`},{lines:`38-48`,text:`Two tenants (team-b with a 1,000-token budget), prompts built from 5 to 60 Day 43 log lines, and the /metrics server.`},{lines:`50-67`,text:`Phase 1: normal traffic with repeats; phase 2: 75 s in which a third of requests go to a missing model.`},{lines:`70-92`,text:`Poll /api/v1/alerts until alerts fire, then run the PromQL queries for quantiles, totals, cache ratio, cost, budget and GPU.`},{lines:`94-101`,text:`Diagnostics: the first scrape time and increase() compared with the true count.`},{lines:`103-118`,text:`Exact statistics from the JSON logs, cost of the same tokens on three models, GPU peaks, then unload the model.`}],runNote:`Final run: alerts firing 135 s after start: LLMHighErrorRate, LLMSlowResponses, LLMTenantOverBudget/team-b. PromQL: p50 2.16 s, p95 4.42 s, p95 TTFT 1.76 s; ok 47, error 16, cache_hit 29, budget_exceeded 1; tokens 7,059 in / 3,544 out; cache hit ratio 0.31; GPU peak 100%, 2,586 MiB. First scrape 15 s after start with the count already 1; increase() 48.2 vs 47. Logs: p50 2.05 s, p95 3.35 s, TTFT p50 0.28 s, p95 1.69 s; 0 truncated; $0.0025 / $0.0496 / $0.0991 on Haiku / Sonnet / Opus 5.5.`},{id:`prometheus`,title:`prometheus.yml and alerts.yml — scraping and alert rules`,language:`yaml`,code:`global:
  scrape_interval: 5s        # short for the demo; 15-60s is common in production
  evaluation_interval: 5s
rule_files:
  - /etc/prometheus/alerts.yml
scrape_configs:
  - job_name: llm-client
    static_configs:
      - targets: ["host.docker.internal:8000"]
groups:
  - name: llm
    rules:
      - record: llm:request_seconds:p95_2m
        expr: histogram_quantile(0.95, sum by (le) (rate(llm_request_seconds_bucket[2m])))
      - alert: LLMHighErrorRate
        expr: |
          sum(rate(llm_requests_total{status="error"}[1m]))
            / sum(rate(llm_requests_total{status=~"ok|error"}[1m])) > 0.05
        for: 30s
        labels: {severity: page}
        annotations:
          summary: "More than 5% of LLM requests are failing"
      - alert: LLMSlowResponses
        expr: llm:request_seconds:p95_2m > 3
        for: 1m
        labels: {severity: ticket}
        annotations:
          summary: "p95 LLM latency above 3 s for 1 minute"
      - alert: LLMSpendProjection
        expr: sum(rate(llm_cost_usd_total[5m])) * 86400 > 1
        for: 30s
        labels: {severity: ticket}
        annotations:
          summary: "At the current rate, API-equivalent spend would exceed 1 USD per day"
      - alert: LLMTenantOverBudget
        expr: increase(llm_requests_total{status="budget_exceeded"}[5m]) > 0
        labels: {severity: info}
        annotations:
          summary: "Tenant {{ $labels.tenant }} is hitting its daily token budget"`,walkthrough:[{lines:`1-9`,text:`Scrape and evaluate every 5 s for the demo, load the rules file, and scrape the client through host.docker.internal.`},{lines:`10-14`,text:`A recording rule stores the 2-minute p95 latency so alerts and dashboards share one definition.`},{lines:`15-22`,text:`Error ratio over ok + error (cache hits and budget refusals are not failures), above 5% for 30 s pages someone.`},{lines:`23-34`,text:`Slow responses and a daily spend projection open tickets.`},{lines:`35-39`,text:`Budget refusals raise an informational alert that names the tenant.`}],runNote:`promtool check config: "SUCCESS: 5 rules found".`},{id:`alert-tests`,title:`alerts_test.yml — unit tests for alert rules`,language:`yaml`,code:`rule_files:
  - alerts.yml
evaluation_interval: 15s
tests:
  - interval: 15s
    input_series:
      # 10 requests per 15 s; errors start at minute 2 at 2 per 15 s (20% of ok + error)
      - series: 'llm_requests_total{model="llama3.2",tenant="team-a",status="ok"}'
        values: '0+8x20'
      - series: 'llm_requests_total{model="llama3.2",tenant="team-a",status="error"}'
        values: '0x8 0+2x12'
      - series: 'llm_requests_total{model="llama3.2",tenant="team-b",status="budget_exceeded"}'
        values: '0x10 1x10'
    alert_rule_test:
      - eval_time: 1m
        alertname: LLMHighErrorRate
        exp_alerts: []
      - eval_time: 4m
        alertname: LLMHighErrorRate
        exp_alerts:
          - exp_labels: {severity: page}
            exp_annotations: {summary: "More than 5% of LLM requests are failing"}
      - eval_time: 2m
        alertname: LLMTenantOverBudget
        exp_alerts: []
      - eval_time: 3m
        alertname: LLMTenantOverBudget
        exp_alerts:
          - exp_labels: {severity: info, model: llama3.2, tenant: team-b, status: budget_exceeded}
            exp_annotations: {summary: "Tenant team-b is hitting its daily token budget"}`,walkthrough:[{lines:`1-3`,text:`The rules under test and the evaluation interval.`},{lines:`5-13`,text:`Synthetic counters: 8 ok requests per 15 s, errors from minute 2 at 2 per 15 s, one budget refusal at 2 m 45 s.`},{lines:`14-22`,text:`The error alert is silent at 1 m and firing at 4 m with its severity and summary.`},{lines:`23-30`,text:`The budget alert is silent at 2 m and firing at 3 m with the tenant in its labels and summary.`}],runNote:`promtool test rules alerts_test.yml: SUCCESS. With the 4 m expectation moved to 2 m 30 s it failed: exp LLMHighErrorRate, got: [].`},{id:`overhead`,title:`overhead.py — the cost of instrumentation`,language:`python`,code:`"""How much does instrumentation cost per request compared with the LLM call it measures?"""
import json
import timeit

from prometheus_client import Counter, Histogram, generate_latest

h = Histogram("bench_seconds", "x", ["model"], buckets=(0.1, 0.25, 0.5, 1, 1.5, 2, 3, 5, 10, 30))
c = Counter("bench_tokens_total", "x", ["model", "tenant", "direction"])
rec = {"request_id": "ce62d0a953b9", "tenant": "team-a", "model": "llama3.2", "status": "ok", "latency_s": 2.02}
n = 200_000
for name, stmt in [("histogram observe (labels lookup + observe)", lambda: h.labels("llama3.2").observe(2.02)),
                   ("counter inc (3 labels)", lambda: c.labels("llama3.2", "team-a", "input").inc(86)),
                   ("json.dumps of the log record", lambda: json.dumps(rec))]:
    t = min(timeit.repeat(stmt, number=n, repeat=3)) / n
    print(f"{name:45} {t * 1e6:6.2f} us")
t = min(timeit.repeat(generate_latest, number=200, repeat=3)) / 200
print(f"{'one /metrics scrape (generate_latest)':45} {t * 1e6:6.0f} us")`,walkthrough:[{lines:`7-10`,text:`Metrics with the same shape as the client's, and a typical log record.`},{lines:`11-15`,text:`Time each operation 200,000 times and keep the best of three runs.`},{lines:`16-17`,text:`Time a full /metrics exposition, which runs on every scrape.`}],runNote:`Real output: histogram observe 2.74 µs, counter inc 2.15 µs, json.dumps 3.11 µs, one scrape 318 µs (Python 3.10, prometheus_client 0.26.0).`}],exercises:[{title:`Hard budgets`,level:`beginner`,task:`Change the budget check to reserve prompt tokens plus max_tokens before the call and release the unused part afterwards. Show that team-b can no longer exceed 1,000 tokens.`,solution:`Estimate input tokens (or count them with the provider's tokenizer), refuse if used + reserved + estimate + max_tokens > budget, then settle with the real counts. The overshoot from 1,283 disappears at the cost of refusing slightly earlier.`},{title:`Bucket design`,level:`intermediate`,task:`Change the latency buckets to put boundaries at 2, 2.5, 3, 3.5 and 4 s, rerun, and compare the PromQL p95 with the exact p95 from the logs.`,solution:`The estimate moves closer to the exact value because the interpolation range around the 95th percentile shrinks. More buckets cost more series, so add resolution only near the SLO threshold.`},{title:`Semantic cache`,level:`intermediate`,task:`Normalise prompts before hashing (strip timestamps and request ids) and measure the cache hit ratio in phase 2.`,solution:`Phase 2 prompts differ only by a timestamp suffix, so normalisation turns misses into hits. Check correctness: a cache must never return an answer for a materially different prompt.`},{title:`Alert routing`,level:`advanced`,task:`Add Alertmanager to the setup, route severity=page to one receiver and severity=ticket to another, with grouping by alertname and tenant.`,solution:`Configure alerting.alertmanagers in prometheus.yml and a route tree in alertmanager.yml. Test with amtool config routes test before relying on it.`}],commonMistakes:[`Alerting on average latency instead of a high quantile.`,`Measuring only total latency for streaming features and ignoring time to first token.`,`Putting request ids, user ids or prompts in metric labels.`,`Creating counters lazily, so increase() misses the first event (the budget alert here).`,`Treating PromQL increase() or histogram quantiles as exact numbers for billing.`,`Checking budgets only before calls of unknown size, which allows overshoot.`,`Shipping alert rules without promtool tests, and thresholds with no margin for normal variation.`],industryUseCases:[`LLM gateways and proxies that meter tokens, enforce quotas and export metrics per team.`,`SLOs for AI features based on time to first token and error ratio.`,`Cost dashboards and forecasts per feature, customer or model.`,`Capacity planning for self-hosted inference from GPU utilisation and queue depth.`],interviewQuestions:[{question:`What would you monitor for an LLM-backed feature?`,answer:`The golden signals plus LLM-specific ones: latency and time to first token as histograms, requests by outcome (ok, error, cache hit, budget refused), input and output tokens by tenant, estimated cost, in-flight requests and GPU use. Keep labels low-cardinality and put request-level detail in structured logs.`},{question:`How do you control LLM cost?`,answer:`Measure tokens per request first, then cap output tokens, cache repeated requests (31% of today's requests), route easy work to cheaper or local models, choose the smallest model that meets the evaluation bar, and enforce per-tenant budgets with reservations so they cannot overshoot.`},{question:`Your Prometheus p95 differs from the p95 in your logs. Why?`,answer:`Histogram quantiles are interpolated inside buckets (4.42 s versus 3.35 s exact here), and rate-based queries only see changes between scrapes and extrapolate to the window edges (increase() gave 48.2 for 47 requests). Use metrics for trends and alerts, logs or billing data for exact figures.`},{question:`How do you know an alert rule works before an incident?`,answer:`Validate syntax with promtool check config and write promtool unit tests with synthetic series that assert when the alert must be silent and when it must fire, including labels. Make sure a test can fail, then run them in CI.`}],checkpoint:[`Can you list the metrics and labels you would add to an LLM client, and say which data goes to logs instead?`,`Can you estimate the cost of a workload from token counts on several models?`,`Can you write and unit-test an error-ratio alert with promtool?`,`Can you explain why histogram quantiles and increase() are approximations?`,`Can you implement a token budget that cannot overshoot?`],summary:[`Measured: p50 2.05 s and p95 3.35 s latency, p95 TTFT 1.69 s, 7,059 input and 3,544 output tokens for 47 calls.`,`Cache, caps, budgets and routing cut cost; 29 of 93 requests never reached the model.`,`All three expected alerts fired in the final run; the slow-response alert crossed its threshold in three of four runs.`,`promtool tests prove alert rules fire, and that the tests can fail.`,`Metrics estimate, logs record: 4.42 s vs 3.35 s p95, and 48.2 vs 47 requests.`],resources:[{title:`Google SRE book — Monitoring Distributed Systems (the four golden signals)`,url:`https://sre.google/sre-book/monitoring-distributed-systems/`},{title:`Prometheus — Histograms and summaries`,url:`https://prometheus.io/docs/practices/histograms/`},{title:`Prometheus — Metric and label naming`,url:`https://prometheus.io/docs/practices/naming/`},{title:`Prometheus — Alerting rules`,url:`https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/`},{title:`Prometheus — Unit testing for rules`,url:`https://prometheus.io/docs/prometheus/latest/configuration/unit_testing_rules/`},{title:`Prometheus Python client`,url:`https://prometheus.github.io/client_python/`},{title:`OpenTelemetry — semantic conventions for generative AI (repository)`,url:`https://github.com/open-telemetry/semantic-conventions-genai`},{title:`Claude Docs — Pricing`,url:`https://platform.claude.com/docs/en/about-claude/pricing`}],versionNotes:[`Python 3.10 with prometheus_client 0.26.0 on Windows 11; Prometheus and promtool 3.5.0 (prom/prometheus:v3.5.0) in Docker Desktop.`,`LLM: Ollama 0.40.22 (Vulkan backend, GTX 1650 4 GB), llama3.2 3B Q4_K_M, temperature 0, num_predict 120.`,`Prices: Claude list prices per million tokens as shown on the pricing page on 14 December 2026; token counts come from the llama tokenizer, so API-equivalent costs are estimates.`]};export{e as default};