var e={day:36,phase:5,title:`Monitoring and LLMOps`,tagline:`Operating LLM features in production: metrics, structured logs and alerts for latency, errors, tokens and output quality, plus versioned prompts and an evaluation gate that stops a worse prompt before it ships.`,estimatedMinutes:140,objectives:[`Instrument an LLM service with Prometheus metrics for latency, time to first token, tokens, outcomes and predicted labels.`,`Write structured, privacy-aware request logs that connect a response to its model, prompt version and cost drivers.`,`Define alert rules for latency, backend errors, invalid outputs and output drift, and check them against the real metrics.`,`Run a labelled evaluation as a release gate and compare prompt versions with measurements instead of intuition.`,`Explain the LLMOps lifecycle: versioning, evaluation, rollout, monitoring and feedback.`],introduction:`Phase 5 has covered how models run, how to package them and how to serve them. The last step is operating them: knowing whether the system is fast, available, affordable and still **correct** after every change.

Traditional services fail loudly with errors and timeouts. LLM features also fail **quietly**: an answer that is well-formed but wrong returns HTTP 200. So LLM monitoring adds quality signals to the usual ones.

Today's service is the triage API from Day 32, instrumented with Prometheus metrics and JSON logs, and run with two **prompt versions**:

- **v1:** a one-line instruction.
- **v2:** the same instruction plus written definitions of critical, warning and info, the kind of "improvement" people make without testing.

On a labelled set of 12 incidents with llama3.2, **v1 scored 12/12 and v2 scored 8/12**. v2 called three critical incidents "warning" and used **70% more prompt tokens** (1,018 versus 598). The evaluation gate (at least 75%) passed v1 and **failed v2 with exit code 1**, so in a CI pipeline v2 would never have been deployed. The metrics also showed the shift: v2 predicted only 1 critical in 12, compared with 4 for v1.

You will also see why monitoring needs care. With the chosen histogram buckets, the estimated p95 latency was 0.70 s, while the exact p95 from the logs was 0.44–0.45 s.`,whyItExists:`LLM features change in more ways than ordinary code. Prompts are edited, models are upgraded by providers, retrieval data changes, and users send inputs nobody anticipated. Any of these can make answers worse without an error. Costs also scale with tokens, so a longer prompt or a chatty model can double the bill silently.

LLMOps extends DevOps and MLOps practice to this reality. Prompts, models and settings are treated as **versioned artifacts**. Changes pass **evaluations** before release. Production is **observed** with metrics, logs and traces that include quality signals, and **feedback** from users and reviewers flows back into the evaluation sets.`,problemItSolves:`- **Silent quality regressions:** an evaluation gate caught a prompt that dropped accuracy from 100% to 67%.
- **Latency and availability:** histograms and outcome counters show slowdowns and backend failures within minutes.
- **Cost control:** token counters per model and prompt version reveal expensive changes (+70% prompt tokens here).
- **Debuggability:** request IDs and structured logs connect a user complaint to the exact model, prompt version and timing.
- **Drift detection:** the distribution of predicted labels shows behaviour changes that no error rate reveals.`,internalWorking:`#### What to measure for an LLM call

| Signal | Metric type | Why |
|---|---|---|
| End-to-end latency | Histogram \`llm_request_seconds\` | p50/p95 user experience, SLOs |
| Time to first token | Histogram \`llm_time_to_first_token_seconds\` | perceived speed when streaming |
| Tokens in and out | Counter \`llm_tokens_total{kind}\` | cost and capacity |
| Outcome | Counter \`llm_requests_total{outcome}\` | ok, backend_error, invalid_output |
| Requests in flight | Gauge | saturation and queueing |
| Predicted labels | Counter \`llm_predicted_severity_total{severity}\` | drift in behaviour |

Label every metric with the **model** and **prompt version** so you can compare versions side by side. Never put unbounded values such as user IDs or prompt text in labels: each label combination creates a new time series.

#### How Prometheus works

Prometheus **scrapes** each service's \`/metrics\` endpoint on an interval, stores time series, and evaluates **alert rules** written in PromQL. Histograms store cumulative bucket counts. \`histogram_quantile()\` estimates quantiles by linear interpolation inside the bucket that contains the quantile, so the estimate is only as fine as the bucket edges. Here most requests took about 0.4 s and the slowest 0.77 s, and the buckets were too wide for that range: the estimated p95 was 0.70 s, while the exact value from the logs was 0.44 s. Choose bucket edges around your SLO thresholds.

#### Structured logs

One JSON line per request, with request ID, model, prompt version, outcome, latency, time to first token and token counts. Log a **hash and the length** of the input, not the text, unless you have a lawful basis and retention policy for storing prompts. Logs answer "what happened to this request?"; metrics answer "how is the system doing?". Traces (OpenTelemetry) connect the steps of multi-call agents (Phase 4).

#### Alerts that matter

- **Symptoms, not causes:** page on user-visible problems (p95 latency, error rate) and open tickets for slower signals (invalid outputs, drift).
- **Rates over windows** with a \`for:\` duration avoid paging on a single slow request.
- **Quality and drift alerts** compare the current share of an output (for example "critical") with a baseline.
- **Test alerts against reality:** check_alerts.py confirmed every metric used in the rules is exported. A renamed metric otherwise makes an alert silently never fire.

#### The LLMOps loop

1. **Version** prompts, models, parameters and retrieval indexes together (prompt v1/v2 here).
2. **Evaluate** each change on labelled sets and safety tests (Days 28–29), and gate releases on the results.
3. **Roll out** gradually (canary or shadow traffic), comparing metrics by version label.
4. **Monitor** latency, errors, tokens, invalid outputs and drift.
5. **Feed back** production failures and user ratings into the evaluation set.`,architecture:{overview:`Observability and release flow for an LLM feature.`,diagram:`
  change (prompt v2, new model, new index)
     │
     v
  CI: unit tests ─> eval_and_metrics.py golden set ─> gate (v1 12/12 pass, v2 8/12 FAIL)
     │ pass only
     v
  deploy (canary, label prompt_version)              users
                                                       │
  ┌───────────────── triage service ─────────────────┐ │
  │ /v1/triage ──> model server (Ollama / vLLM)      │<┘
  │ metrics: latency, TTFT, tokens, outcomes, labels │──/metrics──> Prometheus ──> alert rules
  │ JSON log: request_id, version, outcome, tokens   │──> log store          └─> pager / ticket
  └──────────────────────────────────────────────────┘
     ^                                                 dashboards (Grafana)
     └──────── feedback: failures and ratings become new golden-set cases`,steps:[`Every change to a prompt, model or index is versioned and evaluated on a labelled set in CI.`,`Only changes that pass the gate are deployed, gradually, with the version as a metric label.`,`The service exports metrics and writes one structured log line per request.`,`Prometheus scrapes the metrics and evaluates alert rules for latency, errors, invalid outputs and drift.`,`Production failures and feedback are added to the evaluation set, so the next change is tested against them.`]},terminology:[{term:`LLMOps`,definition:`Practices for versioning, evaluating, deploying and monitoring LLM-based features.`},{term:`Histogram`,definition:`A metric that counts observations in buckets, so quantiles can be estimated over time windows.`},{term:`Evaluation gate`,definition:`A CI step that blocks a release when a model or prompt scores below a threshold on a labelled set.`},{term:`Drift`,definition:`A change in input data or model outputs over time compared with a baseline.`},{term:`SLO`,definition:`A service level objective, such as "95% of requests answer within 4 seconds".`},{term:`Cardinality`,definition:`The number of distinct label combinations of a metric; high cardinality overloads monitoring systems.`},{term:`Canary release`,definition:`Sending a small share of traffic to a new version and comparing its metrics before a full rollout.`}],realWorldExamples:[`An assistant team blocking a prompt change because its evaluation score fell, even though it read better.`,`A dashboard per model version showing p95 latency, tokens per request and the invalid-output rate.`,`An alert on a falling share of "escalate to human" decisions that revealed a broken retrieval index.`,`Weekly reviews of thumbs-down conversations that are added to the regression set.`],cppBridge:`Observability in a C++ service follows the same patterns:

- **Metrics libraries:** prometheus-cpp provides counters, gauges and histograms with the same exposition format. Updates must be cheap and thread-safe, so they use atomics, not locks on the request path.
- **Histograms versus exact percentiles:** buckets are a fixed-memory summary, like a fixed-size array of counters instead of storing every sample. You trade precision for constant memory and mergeable data, exactly as measured here (0.70 s estimate versus 0.44 s exact).
- **Structured logging:** libraries such as spdlog can write JSON lines. Keep logging off the hot path with asynchronous sinks, and never log secrets or full user input.
- **RAII for measurement:** a scope guard that starts a timer in its constructor and records the duration and outcome in its destructor guarantees an observation on every path, including exceptions. It is the C++ equivalent of the \`finally\` block in llm_service.py.
- **Release gates in CI:** the same CTest or GoogleTest pipeline that runs unit tests can run an evaluation binary that returns a non-zero exit code when quality drops.`,implementation:'Instrument, evaluate and monitor:\n\n1. `pip install prometheus-client` (0.26.0 was used here), and make sure Ollama is running with llama3.2.\n2. Start two instances: `PROMPT_VERSION=v1 uvicorn llm_service:app --port 8101` and `PROMPT_VERSION=v2 ... --port 8102`.\n3. Run `python eval_and_metrics.py http://127.0.0.1:8101 0.75` and the same for port 8102. Compare accuracy, mistakes, tokens and the exit code.\n4. Open `http://127.0.0.1:8101/metrics/` and read the raw exposition format, including the histogram buckets.\n5. Start a third instance with `OLLAMA_URL=http://127.0.0.1:9` (nothing listens there), send requests and watch `llm_requests_total{outcome="backend_error"}` rise.\n6. Run `python check_alerts.py http://127.0.0.1:8101` to confirm every metric in alerts.yaml exists.\n7. Stop all instances.',codeExamples:[{id:`llm-service`,title:`llm_service.py — metrics, logs and output validation around an LLM call`,language:`python`,code:`"""Triage API with LLM observability: Prometheus metrics, structured logs and output validation."""
import hashlib
import json
import logging
import os
import time
import uuid

import httpx
from fastapi import FastAPI, HTTPException
from prometheus_client import Counter, Gauge, Histogram, make_asgi_app
from pydantic import BaseModel, Field

MODEL = os.environ.get("LLM_MODEL", "llama3.2")
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
PROMPT_VERSION = os.environ.get("PROMPT_VERSION", "v2")
PROMPTS = {
    "v1": "Classify the severity of this incident as info, warning or critical: {text}",
    "v2": ("Classify the severity of this incident.\\n"
           "critical = users cannot use a core function, data loss, or security breach.\\n"
           "warning = degraded or at risk, but users can still work.\\n"
           "info = routine event, no user impact.\\nIncident: {text}"),
}
SCHEMA = {"type": "object", "required": ["severity"],
          "properties": {"severity": {"type": "string", "enum": ["info", "warning", "critical"]}}}

LATENCY = Histogram("llm_request_seconds", "End-to-end LLM call latency", ["model", "prompt_version"],
                    buckets=(0.25, 0.5, 1, 2, 4, 8, 16, 32))
TTFT = Histogram("llm_time_to_first_token_seconds", "Time to first streamed token", ["model"],
                 buckets=(0.1, 0.25, 0.5, 1, 2, 4, 8))
TOKENS = Counter("llm_tokens_total", "Tokens processed", ["model", "kind"])
OUTCOMES = Counter("llm_requests_total", "LLM calls by outcome", ["model", "prompt_version", "outcome"])
IN_FLIGHT = Gauge("llm_in_flight_requests", "LLM calls currently running")
SEVERITY = Counter("llm_predicted_severity_total", "Predicted labels (watch for drift)", ["severity"])

log = logging.getLogger("triage")
logging.basicConfig(level=logging.INFO, format="%(message)s")
app = FastAPI()
app.mount("/metrics", make_asgi_app())


class TriageIn(BaseModel):
    text: str = Field(min_length=3, max_length=2000)


@app.post("/v1/triage")
def triage(body: TriageIn):
    rid, start, ttft, outcome, result, usage = uuid.uuid4().hex[:12], time.perf_counter(), None, "ok", None, {}
    IN_FLIGHT.inc()
    try:
        req = {"model": MODEL, "stream": True, "format": SCHEMA, "options": {"temperature": 0, "num_predict": 60},
               "messages": [{"role": "user", "content": PROMPTS[PROMPT_VERSION].format(text=body.text)}]}
        parts = []
        with httpx.stream("POST", f"{OLLAMA_URL}/api/chat", json=req, timeout=120) as r:
            r.raise_for_status()
            for line in r.iter_lines():
                chunk = json.loads(line)
                if ttft is None and chunk.get("message", {}).get("content"):
                    ttft = time.perf_counter() - start
                parts.append(chunk.get("message", {}).get("content", ""))
                if chunk.get("done"):
                    usage = chunk
        try:
            result = json.loads("".join(parts))
            if result.get("severity") not in ("info", "warning", "critical"):
                raise ValueError(result)
        except ValueError:
            outcome = "invalid_output"
    except httpx.HTTPError:
        outcome = "backend_error"
    finally:
        IN_FLIGHT.dec()
        elapsed = time.perf_counter() - start
        LATENCY.labels(MODEL, PROMPT_VERSION).observe(elapsed)
        OUTCOMES.labels(MODEL, PROMPT_VERSION, outcome).inc()
        if ttft is not None:
            TTFT.labels(MODEL).observe(ttft)
        TOKENS.labels(MODEL, "prompt").inc(usage.get("prompt_eval_count", 0))
        TOKENS.labels(MODEL, "completion").inc(usage.get("eval_count", 0))
        log.info(json.dumps({"request_id": rid, "model": MODEL, "prompt_version": PROMPT_VERSION,
                             "input_sha256": hashlib.sha256(body.text.encode()).hexdigest()[:16],
                             "input_chars": len(body.text), "outcome": outcome, "latency_s": round(elapsed, 3),
                             "ttft_s": round(ttft, 3) if ttft else None,
                             "prompt_tokens": usage.get("prompt_eval_count"),
                             "completion_tokens": usage.get("eval_count")}))
    if outcome != "ok":
        raise HTTPException(502, f"{outcome} (request {rid})")
    SEVERITY.labels(result["severity"]).inc()
    return {"request_id": rid, "prompt_version": PROMPT_VERSION, **result}`,walkthrough:[{lines:`14-25`,text:`Model, backend and prompt version come from the environment; both prompt versions live in code, so each is reviewable and versioned.`},{lines:`27-34`,text:`Metrics with low-cardinality labels: latency and TTFT histograms, token and outcome counters, an in-flight gauge and a counter of predicted labels for drift.`},{lines:`36-39`,text:`Plain-message logging (each line is already JSON) and the Prometheus endpoint mounted at /metrics.`},{lines:`48-62`,text:`Stream the model response, record the time of the first content token, and keep the final chunk with token counts.`},{lines:`63-70`,text:`Validate the output against the allowed labels; an unparsable or unexpected answer counts as invalid_output, and connection failures as backend_error.`},{lines:`71-85`,text:`In finally, so it runs on every path: update metrics and write one JSON log line with a hash and length of the input instead of the text.`},{lines:`86-89`,text:`Failures return 502 with the request ID for support; successes update the label counter and return the result with its prompt version.`}],runNote:`Real log line (v2): {"request_id": "6a190d630ae0", "model": "llama3.2", "prompt_version": "v2", "input_sha256": "a569afd37d8884e1", "input_chars": 45, "outcome": "ok", "latency_s": 0.531, "ttft_s": 0.308, "prompt_tokens": 85, "completion_tokens": 10}. Outage test (OLLAMA_URL pointing at a closed port): three requests → HTTP 502 {"detail":"backend_error (request …)"}; /metrics showed llm_requests_total{outcome="backend_error"} 3.0 and llm_in_flight_requests 0.0; each failure took about 2.05 s before the connection was refused.`},{id:`eval-gate`,title:`eval_and_metrics.py — golden-set evaluation gate and metric readout`,language:`python`,code:`"""Send a labelled golden set to a running service, gate on accuracy, then read its /metrics like Prometheus would.
Usage: python eval_and_metrics.py http://127.0.0.1:8101 [min_accuracy]"""
import sys
from collections import Counter

import httpx
from prometheus_client.parser import text_string_to_metric_families

BASE = sys.argv[1]
MIN_ACCURACY = float(sys.argv[2]) if len(sys.argv) > 2 else 0.75
GOLDEN = [
    ("Checkout returns HTTP 500 for 40% of payments", "critical"),
    ("All replicas of the orders database are down", "critical"),
    ("Customer passwords were found in a public bucket", "critical"),
    ("Login page fails for every user after the deploy", "critical"),
    ("p95 latency of search rose from 200 ms to 900 ms, requests still succeed", "warning"),
    ("Disk on db-1 is 85% full and growing 2% per day", "warning"),
    ("One of three API replicas is restarting, traffic served by the others", "warning"),
    ("TLS certificate for api.example.com expires in 6 days", "warning"),
    ("Nightly backup completed successfully in 42 minutes", "info"),
    ("Deployment of version 2.3.1 to staging finished", "info"),
    ("User alice changed her notification settings", "info"),
    ("Scheduled log rotation ran on web-3", "info"),
]

http = httpx.Client(base_url=BASE, timeout=180)
correct, confusion, errors = 0, Counter(), 0
for text, label in GOLDEN:
    r = http.post("/v1/triage", json={"text": text})
    if r.status_code != 200:
        errors += 1
        continue
    got = r.json()["severity"]
    correct += got == label
    confusion[(label, got)] += 1
accuracy = correct / len(GOLDEN)
print(f"{BASE}: accuracy {correct}/{len(GOLDEN)} = {accuracy:.0%}, errors {errors}")
print("  mistakes:", {f"{k[0]}->{k[1]}": v for k, v in confusion.items() if k[0] != k[1]} or "none")

families = {f.name: f for f in text_string_to_metric_families(http.get("/metrics/").text)}


def quantile(q, family):
    """Estimate a quantile from cumulative histogram buckets, as PromQL histogram_quantile() does."""
    buckets = sorted((float(s.labels["le"]), s.value) for s in family.samples if s.name.endswith("_bucket"))
    total = buckets[-1][1]
    prev_le, prev_count = 0.0, 0.0
    for le, count in buckets:
        if count >= q * total:
            if le == float("inf"):
                return prev_le
            return prev_le + (le - prev_le) * (q * total - prev_count) / max(count - prev_count, 1e-9)
        prev_le, prev_count = le, count


lat = families["llm_request_seconds"]
print(f"  latency p50 ~{quantile(0.5, lat):.2f} s, p95 ~{quantile(0.95, lat):.2f} s (from buckets)")
print(f"  TTFT p50 ~{quantile(0.5, families['llm_time_to_first_token_seconds']):.2f} s")
outcomes = {s.labels["outcome"]: s.value for s in families["llm_requests"].samples if s.name == "llm_requests_total"}
tokens = {s.labels["kind"]: s.value for s in families["llm_tokens"].samples if s.name == "llm_tokens_total"}
print(f"  outcomes {outcomes} | tokens {tokens}")
print(f"  predicted labels {dict((s.labels['severity'], int(s.value)) for s in families['llm_predicted_severity'].samples if s.name.endswith('_total'))}")
if accuracy < MIN_ACCURACY:
    print(f"  EVAL GATE FAILED: {accuracy:.0%} < {MIN_ACCURACY:.0%}")
    sys.exit(1)
print(f"  eval gate passed (>= {MIN_ACCURACY:.0%})")`,walkthrough:[{lines:`11-24`,text:`Twelve labelled incidents, four per class, including cases where users are affected but requests partly succeed.`},{lines:`26-38`,text:`Send each case to the running service and record accuracy, errors and a confusion count of label → prediction.`},{lines:`40-53`,text:`Parse the Prometheus text format and estimate quantiles from cumulative buckets, as PromQL's histogram_quantile does.`},{lines:`56-62`,text:`Print latency and TTFT estimates, outcomes, token totals and the distribution of predicted labels.`},{lines:`63-66`,text:`Exit with code 1 below the threshold, so a CI pipeline stops the release.`}],runNote:`Real runs (llama3.2 3B, temperature 0, fresh service instances). v1: accuracy 12/12 = 100%, no errors; latency p50 ~0.39 s, p95 ~0.70 s from buckets; TTFT p50 ~0.18 s; tokens prompt 598, completion 120; predicted critical 4, warning 4, info 4; gate passed (exit 0). v2: 8/12 = 67%; mistakes critical→warning ×3, warning→info ×1; tokens prompt 1,018, completion 113; predicted warning 6, critical 1, info 5; "EVAL GATE FAILED: 67% < 75%" (exit 1). Exact latencies from the JSON logs: v1 p50 0.415 s, p95 0.435 s; v2 p50 0.418 s, p95 0.45 s, so the bucket estimate of p95 was too high.`},{id:`alerts`,title:`alerts.yaml — Prometheus alert rules for an LLM service`,language:`yaml`,code:`groups:
  - name: llm-triage
    rules:
      - alert: LLMHighLatencyP95
        expr: histogram_quantile(0.95, sum by (le) (rate(llm_request_seconds_bucket[5m]))) > 4
        for: 10m
        labels: {severity: page}
        annotations:
          summary: "p95 LLM latency above 4 s for 10 minutes"
      - alert: LLMBackendErrors
        expr: |
          sum(rate(llm_requests_total{outcome="backend_error"}[5m]))
            / sum(rate(llm_requests_total[5m])) > 0.05
        for: 5m
        labels: {severity: page}
        annotations:
          summary: "More than 5% of LLM calls fail to reach the model server"
      - alert: LLMInvalidOutputs
        expr: |
          sum(rate(llm_requests_total{outcome="invalid_output"}[30m]))
            / sum(rate(llm_requests_total[30m])) > 0.02
        for: 30m
        labels: {severity: ticket}
        annotations:
          summary: "More than 2% of model outputs fail validation"
      - alert: LLMLabelDrift
        expr: |
          sum(rate(llm_predicted_severity_total{severity="critical"}[1h]))
            / sum(rate(llm_predicted_severity_total[1h])) < 0.5
            * sum(rate(llm_predicted_severity_total{severity="critical"}[7d] offset 1h))
            / sum(rate(llm_predicted_severity_total[7d] offset 1h))
        for: 2h
        labels: {severity: ticket}
        annotations:
          summary: "Share of 'critical' predictions fell below half of its 7-day baseline"`,walkthrough:[{lines:`4-9`,text:`Page when estimated p95 latency over 5-minute rates stays above 4 s for 10 minutes.`},{lines:`10-17`,text:`Page when more than 5% of calls cannot reach the model server.`},{lines:`18-25`,text:`Open a ticket when more than 2% of outputs fail validation for 30 minutes.`},{lines:`26-35`,text:`Drift: open a ticket when the share of critical predictions falls below half of its 7-day baseline for 2 hours. This is the kind of shift prompt v2 caused (4 → 1 critical in 12).`}],runNote:"Real run: `python check_alerts.py http://127.0.0.1:8101` → LLMHighLatencyP95 uses llm_request_seconds_bucket OK; LLMBackendErrors uses llm_requests_total OK; LLMInvalidOutputs uses llm_requests_total OK; LLMLabelDrift uses llm_predicted_severity_total OK (exit 0). The PromQL was not evaluated by a Prometheus server or promtool, which are not installed on the course machine. Load the file into Prometheus and run `promtool check rules alerts.yaml` before relying on it."}],exercises:[{title:`Read the exposition format`,level:`beginner`,task:`Open /metrics/ on a running instance and find the bucket lines for llm_request_seconds. How many requests took at most 0.5 s?`,solution:`Buckets are cumulative: the line with le="0.5" counts all requests that took 0.5 s or less, and le="+Inf" equals the total count. Subtract neighbouring buckets to get the count in each range.`},{title:`Better buckets`,level:`intermediate`,task:`Change the latency buckets to (0.3, 0.4, 0.45, 0.5, 0.75, 1, 2, 4, 8) and rerun the v1 evaluation. Compare the estimated p95 with the exact p95 from the logs.`,solution:`Narrower buckets around the typical latency make the estimate close to the exact 0.44 s. Put bucket edges near your SLO threshold and typical values; too many buckets increase storage, so keep the number modest.`},{title:`Fix prompt v2 with evidence`,level:`intermediate`,task:`Write a v3 prompt that keeps useful definitions but scores at least 12/12, and check that it does not use many more tokens than v1.`,solution:`First print which texts v2 got wrong (three critical incidents became warning, one warning became info), then adjust the definitions that misled the model, for example by saying that failures blocking payments or logins for many users are critical. Rerun the gate. Twelve cases are a small sample, so add more cases before trusting a small difference.`},{title:`Canary by version label`,level:`advanced`,task:`Design a canary rollout where 10% of traffic uses a new prompt version. Write the PromQL that compares invalid-output rate and p95 latency between versions, and the rule that decides promotion or rollback.`,solution:`Group rates by prompt_version, for example sum by (prompt_version) (rate(llm_requests_total{outcome="invalid_output"}[15m])) / sum by (prompt_version) (rate(llm_requests_total[15m])). Promote only if the canary is no worse than the baseline within a tolerance for a set period and its evaluation score passed. Otherwise roll back automatically. Tools such as Argo Rollouts can automate this analysis.`}],commonMistakes:[`Monitoring only HTTP errors, while wrong answers return 200.`,`Changing prompts without a versioned evaluation, trusting that the new wording "reads better".`,`Putting user IDs or prompt text into metric labels and exploding cardinality.`,`Logging full prompts and responses containing personal data without consent or a retention policy.`,`Trusting histogram quantiles without checking whether the bucket edges fit the latency range.`,`Alert rules referring to metric names that no longer exist, so they never fire.`,`No token or cost metrics, so a longer prompt silently increases the bill.`],industryUseCases:[`Prompt and model registries with evaluation results attached to each version.`,`LLM observability platforms that trace agent steps, tokens and costs with OpenTelemetry.`,`Release pipelines that run golden sets and safety suites before each deployment.`,`Drift and quality dashboards reviewed alongside traditional SRE dashboards.`],interviewQuestions:[{question:`What would you monitor for an LLM feature beyond the usual service metrics?`,answer:`Time to first token, tokens per request (cost), output validity (schema or label failures), the distribution of outputs for drift, safety filter hits, and user feedback, all labelled by model and prompt version. Plus a periodic evaluation on a labelled set, because wrong answers return HTTP 200.`},{question:`How do you stop a prompt change from degrading quality?`,answer:`Version the prompt and run a labelled evaluation in CI with a threshold that blocks the release. Here a prompt with "helpful" definitions dropped from 12/12 to 8/12 and used 70% more prompt tokens; the gate exited 1. Then roll out gradually and compare production metrics by version.`},{question:`Why might a p95 from Prometheus differ from the true p95?`,answer:`histogram_quantile interpolates linearly inside the bucket that contains the quantile, so wide buckets give coarse estimates. Here it estimated 0.70 s against an exact 0.44 s. Choose bucket edges around expected values and SLO thresholds, or use native histograms.`},{question:`What should and should not go into LLM request logs?`,answer:`Request ID, model, prompt version, outcome, latency, token counts and safe metadata such as an input hash and length. Avoid raw prompts, outputs, secrets and personal data unless there is a clear legal basis, access control and retention policy.`}],checkpoint:[`Can you list the metrics an LLM service needs and why each one matters?`,`Can you write a structured log line that helps debugging without exposing user data?`,`Can you write and verify alert rules for latency, errors, invalid outputs and drift?`,`Can you run an evaluation gate and explain the v1 versus v2 result?`],summary:[`LLM features fail quietly, so monitoring adds output validity, label distribution and evaluation scores to latency and errors.`,`Label metrics by model and prompt version, and keep label cardinality low.`,`A labelled evaluation gate blocked a prompt that dropped accuracy from 12/12 to 8/12 while using 70% more prompt tokens.`,`Histogram quantiles are estimates: here 0.70 s against an exact 0.44 s, so choose buckets carefully.`,`LLMOps is a loop: version, evaluate, roll out, monitor and feed failures back into the evaluation set.`],resources:[{title:`Prometheus — Overview`,url:`https://prometheus.io/docs/introduction/overview/`},{title:`Prometheus — Histograms and summaries`,url:`https://prometheus.io/docs/practices/histograms/`},{title:`Prometheus — Alerting rules`,url:`https://prometheus.io/docs/prometheus/latest/configuration/alerting_rules/`},{title:`prometheus_client for Python`,url:`https://prometheus.github.io/client_python/`},{title:`OpenTelemetry — Semantic conventions for generative AI`,url:`https://opentelemetry.io/docs/specs/semconv/gen-ai/`},{title:`Google SRE Book — Monitoring distributed systems`,url:`https://sre.google/sre-book/monitoring-distributed-systems/`}],versionNotes:[`Measured with prometheus-client 0.26.0, FastAPI 0.162.5, uvicorn 0.54.0 and Ollama 0.40.22 (llama3.2 3B, temperature 0) on Windows. The prompt comparison uses only 12 cases: enough to show the method and a clear regression, not to rank prompts precisely.`]};export{e as default};