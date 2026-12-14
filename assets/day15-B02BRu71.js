var e={day:15,phase:3,title:`LLM Providers and APIs`,tagline:`Hosted and local model providers, the anatomy of an LLM API request, authentication, errors, tokens, cost and choosing a model.`,estimatedMinutes:120,objectives:[`Describe the main ways to access an LLM: hosted provider APIs, cloud platforms, and self-hosted/local servers such as Ollama.`,`Make a Messages API call with the official Anthropic Python SDK and read every important field of the response.`,`Explain authentication, API versions, request IDs, stop reasons and token usage, and handle API errors by type.`,`Estimate the cost and latency of a call from its token usage, and choose a model by quality, latency, cost and data constraints.`,`Hide providers behind one small interface so a service can switch between a hosted and a local model.`],introduction:`Phase 3 is where you start building with language models. Everything in Phases 1 and 2 — tokens and transformers (Days 5–6), HTTP and retries (Day 12), FastAPI services (Days 13–14) — comes together here: **an LLM application is a normal service that makes HTTP calls to a model**.

There are two broad ways to get a model to call:

- **Hosted APIs.** A provider runs the model on its GPUs and you send requests over HTTPS: Anthropic (Claude), OpenAI, Google (Gemini), Mistral, Cohere and others. Many are also sold through cloud platforms (Amazon Bedrock, Google Cloud Vertex AI, Microsoft Foundry), which add cloud billing, IAM and regional hosting.
- **Self-hosted / local models.** You run an open-weight model (Llama, Mistral, Qwen, Gemma…) yourself with a server such as **Ollama** on a laptop or **vLLM** on a GPU server (Days 31 and 34).

Today you will make real calls to both kinds: the **Claude Messages API** through the official Python SDK, and a local **llama3.2** model through Ollama's HTTP API. You will learn to read a response properly (content blocks, stop reason, usage, request ID), handle the errors every provider returns, estimate cost, and wrap both providers behind one interface so the rest of your code does not care which model answers.`,whyItExists:`Training a frontier model costs enormous amounts of compute and expertise; serving it needs clusters of expensive GPUs with careful batching (Day 30). Very few teams can or should do that themselves, so the capability is offered **as a service**: you pay per token and get a model behind a stable HTTP API.

Provider APIs exist to turn that capability into something software can depend on: versioned request/response formats, authentication, rate limits that protect shared capacity, usage reporting for billing, and SDKs that handle retries and typing. Local servers like Ollama exist for the opposite needs — no data leaves the machine, no per-token bill, offline work and experimentation with open models — at the cost of running hardware yourself and usually using smaller, less capable models.`,problemItSolves:`- **Access without infrastructure:** one HTTPS call gives you a state-of-the-art model; no GPUs, drivers or model weights to manage.
- **A stable contract:** a versioned API (for Claude, the \`anthropic-version\` header) means your integration keeps working while the provider upgrades its systems.
- **Measurable cost:** every response reports input/output tokens, so cost per request, per feature and per customer can be computed exactly.
- **Choice:** a common pattern (messages in, text plus usage out) lets you compare providers and models, and move between them, with little code change.
- **Privacy and offline needs:** local models answer when data may not leave the network or there is no internet.`,internalWorking:'#### What happens on one call\n\n1. Your code builds a request: **model**, **max_tokens**, an optional **system** prompt and a list of **messages** (alternating `user` and `assistant` turns).\n2. The SDK serialises it to JSON and sends `POST /v1/messages` over HTTPS with your credentials and the API version header.\n3. The provider authenticates you, checks rate limits, and queues the request for a GPU replica of the model.\n4. The model **tokenizes** the whole prompt (system + every message) and processes it (the *prefill*), then **generates output tokens one at a time** (the *decode* loop from Day 5) until it decides it is finished, hits `max_tokens`, or hits a stop sequence.\n5. The response comes back with a list of **content blocks**, a **stop_reason** and **usage** (token counts). With streaming (Day 19), tokens arrive as they are generated instead of all at the end.\n\n#### The API is stateless\n\nThe model does not remember previous calls. "Chat" is an illusion your code creates by **sending the whole conversation every time** (Day 19). That is why token usage grows with conversation length, and why long conversations need context management.\n\n#### Tokens are the unit of everything\n\nContext limits, latency and price are all measured in tokens, not characters or words. Input tokens (everything you send) are processed in parallel and are cheaper; output tokens are generated sequentially and cost more — typically around **5× the input price**. Latency is roughly *fixed overhead + time-to-first-token (grows with input size) + output tokens × time per token*. So **the length of the answer usually dominates latency**: asking for "two sentences" is one of the cheapest optimisations there is.\n\n#### Response anatomy (Claude Messages API)\n\n- `content`: a list of typed blocks. Text is a `text` block; tool calls are `tool_use` blocks (Day 18); reasoning can appear as `thinking` blocks. Always check `block.type` instead of assuming `content[0]` is text.\n- `stop_reason`: why generation ended — `end_turn` (finished naturally), `max_tokens` (cut off: your answer is incomplete), `stop_sequence`, `tool_use` (the model wants you to run a tool), `pause_turn`, or `refusal` (the model declined for safety reasons).\n- `usage`: `input_tokens` and `output_tokens` (plus cache counters when prompt caching is used).\n- Request ID (`response._request_id` in the Python SDK, from the `request-id` header): log it — it is what a provider\'s support team needs to investigate a specific call.\n\n#### Errors you must expect\n\nThe SDK raises typed exceptions mapped from HTTP status codes (Day 12): `AuthenticationError` (401), `PermissionDeniedError` (403), `NotFoundError` (404 — wrong model ID), `BadRequestError` (400 — invalid request), `RateLimitError` (429), `APIStatusError` for anything else including 5xx/overloaded, and `APIConnectionError` / `APITimeoutError` when nothing usable came back. The SDK already **retries** connection errors, 408/409/429 and 5xx with backoff (2 retries by default) — don\'t wrap it in your own retry loop as well.',architecture:{overview:`Where the provider sits in an AI application, and the two paths a request can take:`,diagram:`
 Your service (FastAPI, Day 13)
     │  ChatModel interface  (chat(system, user) -> Reply)
     ├──────────────────────────────┬───────────────────────────────┐
     v                              v                               v
 ClaudeChat adapter            OllamaChat adapter               FakeModel (tests)
 (anthropic SDK)               (httpx)                          (no network)
     │ HTTPS                        │ HTTP localhost:11434
     v                              v
 api.anthropic.com/v1/messages   Ollama server ──> llama3.2 weights
  auth (x-api-key)                (your CPU/GPU)
  rate limits / queue
  GPU fleet running Claude
     │
     v
 { content: [blocks], stop_reason, usage: {input_tokens, output_tokens} }
     │
     v
 log: model, tokens, latency, cost, request id  ──> dashboards (Day 36)`,steps:[`Application code depends only on a small interface, never directly on a vendor SDK.`,`An adapter per provider translates the interface into that provider's request format and back into a common Reply.`,`Credentials come from the environment (Day 10); timeouts and retries are configured on the client.`,`Every call records model, token usage, latency, cost and request ID for monitoring and billing.`]},terminology:[{term:`Provider`,definition:`A company or platform that serves models over an API (Anthropic, OpenAI, Google), or a cloud platform reselling them (Bedrock, Vertex AI, Foundry).`},{term:`Open-weight model`,definition:`A model whose trained weights are published so you can run it yourself (e.g. Llama, Mistral, Qwen, Gemma), subject to its licence.`},{term:`Ollama`,definition:`A local model runner that downloads open-weight models and serves them over an HTTP API on port 11434.`},{term:`Messages API`,definition:`Claude's main endpoint (POST /v1/messages): a model, max_tokens, optional system prompt and a list of user/assistant messages in; content blocks, stop reason and usage out.`},{term:`System prompt`,definition:`Instructions that frame the whole conversation (role, rules, output style), sent separately from the user/assistant turns.`},{term:`max_tokens`,definition:`The maximum number of output tokens the model may generate for this response. A hard cut-off: if reached, stop_reason is max_tokens and the answer is incomplete.`},{term:`stop_reason`,definition:`Why generation ended: end_turn, max_tokens, stop_sequence, tool_use, pause_turn or refusal.`},{term:`Usage`,definition:`Token counts reported with each response (input_tokens, output_tokens), the basis for cost.`},{term:`Context window`,definition:`The maximum number of tokens (input plus output) a model can attend to in one request.`},{term:`API version`,definition:`A header (anthropic-version) that pins request/response behaviour so provider changes do not silently break clients. SDKs set it for you.`},{term:`Rate limit`,definition:`A cap on requests and/or tokens per minute per organisation; exceeding it returns 429 with a retry-after hint.`},{term:`Request ID`,definition:`A unique identifier returned with every response (request-id header); include it in logs and support tickets.`}],realWorldExamples:[`A support platform summarises tickets with a hosted frontier model, but routes tickets containing customer health data to a model hosted inside its own cloud account to satisfy data-residency rules.`,`A developer prototypes an internal log-explainer on a laptop with Ollama and llama3.2 (free, offline), then switches the same code to a hosted model for production quality.`,`A bank accesses Claude through its existing cloud provider (e.g. Amazon Bedrock) so that billing, IAM permissions and network controls reuse its approved cloud setup.`,`A team cuts its LLM bill by sending simple classification tasks to a small, cheap model and reserving the most capable model for complex incident analysis.`,`An on-call engineer debugging a failed AI feature finds the provider request ID in the service logs and attaches it to a support ticket.`],cppBridge:'Think of a provider SDK as a **client library for a remote service**, like a gRPC stub or a REST client you would write in C++ with libcurl and nlohmann/json — but with retries, typing and versioning done for you.\n\n- The `ChatModel` Protocol is an **abstract interface** (a pure virtual base class or a C++20 concept); `ClaudeChat` and `OllamaChat` are concrete implementations — the classic **adapter/strategy pattern**, injected rather than hard-coded.\n- Typed exceptions per HTTP status are like an exception hierarchy (`std::runtime_error` → `NetworkError` → `TimeoutError`); catch the most specific first.\n- **max_tokens** is a bounded buffer: the provider will not write beyond it and tells you (`stop_reason == "max_tokens"`) when it truncated — like `snprintf` returning the length it wanted.\n- The **API version header** is ABI stability for a network protocol: you opt into a behaviour version instead of linking against whatever is newest.\n- Day 39 shows the same Messages API called from C++ directly with an HTTP library.',implementation:'Set up and run today\'s code:\n\n1. Activate the venv from Day 10 and install the clients: `python -m pip install anthropic httpx`.\n2. **Hosted (Claude):** create a Claude Console account. Either run `ant auth login` (browser sign-in that the SDK picks up automatically) or create an API key and set it as an environment variable — PowerShell: `$env:ANTHROPIC_API_KEY = "..."`; bash: `export ANTHROPIC_API_KEY=...`. Never put the key in code or git (Day 10).\n3. **Local (Ollama):** install Ollama from ollama.com, then `ollama pull llama3.2` (about 2 GB). The server listens on `http://127.0.0.1:11434`.\n4. Run `first_call.py` and read every printed field; run `safe_call.py` to see error handling; run `providers.py` with `LLM_PROVIDER=ollama` and `LLM_PROVIDER=claude` and compare answer quality, latency and cost.\n5. Keep `providers.py`: Days 16–22 build on the same adapter idea.',codeExamples:[{id:`first-call`,title:`first_call.py — one Messages API call, read properly`,language:`python`,code:`import anthropic

client = anthropic.Anthropic()  # credentials: ANTHROPIC_API_KEY or an \`ant auth login\` profile

response = client.messages.create(
    model="claude-opus-5-5",
    max_tokens=1024,
    system="You are an SRE assistant. Answer in at most two sentences.",
    messages=[
        {"role": "user", "content": "What does HTTP status 429 mean for an API client?"},
    ],
)

for block in response.content:          # content is a list of typed blocks
    if block.type == "text":
        print(block.text)

print("stop_reason:", response.stop_reason)
print("tokens in/out:", response.usage.input_tokens, response.usage.output_tokens)
print("request id:", response._request_id)`,walkthrough:[{lines:`1-3`,text:"Create one client per process and reuse it (it pools connections, Day 12). With no arguments it finds credentials in the environment: `ANTHROPIC_API_KEY`, or a profile created by `ant auth login`. The key never appears in code."},{lines:`5-7`,text:"`messages.create` sends `POST /v1/messages`. `model` is an exact model ID string; `max_tokens` caps the output length — a budget, not a target."},{lines:`8`,text:`The **system** prompt sets role and rules for the whole conversation. "At most two sentences" also cuts latency and cost, because output tokens dominate both.`},{lines:`9-11`,text:"`messages` is the conversation so far. The first message must come from the user; later turns alternate user/assistant (Day 19)."},{lines:`14-16`,text:'`content` is a **list of typed blocks**, not a string. Filter by `block.type == "text"`; other types (tool_use, thinking) appear in later lessons.'},{lines:`18`,text:"Always check `stop_reason`: `end_turn` means complete; `max_tokens` means truncated; `refusal` means the model declined."},{lines:`19-20`,text:"`usage` gives exact token counts for cost tracking; `_request_id` (public despite the underscore) identifies this call for logs and support."}],runNote:"Needs credentials (`ant auth login` or ANTHROPIC_API_KEY) and network access; each run costs a fraction of a cent. The answer text varies between runs. Expected shape: two sentences of text, then `stop_reason: end_turn`, two token counts and a request id starting with `req_`. The code was checked with anthropic 2.20 against a local mock of the Messages API (no real model output is quoted here)."},{id:`safe-call`,title:`safe_call.py — timeouts, retries and typed errors`,language:`python`,code:`import anthropic

client = anthropic.Anthropic(timeout=30.0, max_retries=3)


def ask(question: str, model: str = "claude-opus-5-5") -> str | None:
    try:
        response = client.messages.create(
            model=model,
            max_tokens=512,
            messages=[{"role": "user", "content": question}],
        )
    except anthropic.AuthenticationError:
        print("401: API key missing or invalid - check ANTHROPIC_API_KEY")
    except anthropic.NotFoundError as e:
        print(f"404: unknown model or endpoint ({e.message})")
    except anthropic.RateLimitError:
        print("429: still rate limited after retries - slow down or queue")
    except anthropic.APIStatusError as e:
        print(f"API error {e.status_code}: {e.message}")
    except anthropic.APIConnectionError:
        print("network problem or timeout - nothing reached the API")
    else:
        if response.stop_reason == "refusal":
            print("model declined the request")
            return None
        if response.stop_reason == "max_tokens":
            print("warning: answer was cut off at max_tokens")
        return "".join(b.text for b in response.content if b.type == "text")
    return None


print(ask("Name one cause of Kubernetes CrashLoopBackOff."))
print(ask("hello", model="no-such-model"))`,walkthrough:[{lines:`3`,text:"`timeout` (seconds) bounds each attempt; `max_retries` sets how many times the SDK itself retries connection errors, 408/409/429 and 5xx with exponential backoff (default 2). Do not add a second retry loop around it."},{lines:`6-12`,text:`A small wrapper that every feature uses, so error handling lives in one place. The model ID is a parameter so callers can choose a cheaper or stronger model.`},{lines:`13-18`,text:`Catch the most specific errors first. 401 and 404 are configuration bugs — retrying will not help; a 429 that survives the SDK's retries means you need to slow down or queue work.`},{lines:`19-22`,text:"`APIStatusError` is the base for any non-2xx response (including 5xx/overloaded); `APIConnectionError` (and its subclass `APITimeoutError`) means nothing usable came back."},{lines:`23-29`,text:"The `else` branch runs only if no exception occurred (Day 11). A successful HTTP 200 can still be a **refusal** or a **truncated** answer — check `stop_reason` before trusting the text."},{lines:`33-34`,text:"The second call uses a model ID that does not exist, to show the 404 path. Running against a mock server, this printed `404: unknown model or endpoint (...)` followed by `None`."}],runNote:"Run with credentials as above. A real call prints a one-line answer, then the 404 message for the invalid model and `None`. The error branches were exercised against a local mock server; with a real key the 404 text is the provider's own message."},{id:`providers`,title:`providers.py — one interface, hosted and local providers, with cost`,language:`python`,code:`"""One interface, two providers: a hosted model (Claude) and a local one (Ollama)."""
import os
import time
from dataclasses import dataclass
from typing import Protocol

import anthropic
import httpx

# USD per million tokens (input, output). Prices change: check the provider's pricing page.
PRICES = {"claude-opus-5-5": (4.00, 20.00), "claude-haiku-5-5": (0.10, 0.50), "llama3.2": (0.0, 0.0)}


@dataclass
class Reply:
    text: str
    model: str
    input_tokens: int
    output_tokens: int
    seconds: float

    @property
    def cost_usd(self) -> float:
        p_in, p_out = PRICES.get(self.model, (0.0, 0.0))
        return (self.input_tokens * p_in + self.output_tokens * p_out) / 1_000_000


class ChatModel(Protocol):
    def chat(self, system: str, user: str) -> Reply: ...


class ClaudeChat:
    def __init__(self, model: str = "claude-opus-5-5"):
        self.model = model
        self.client = anthropic.Anthropic(timeout=60.0)

    def chat(self, system: str, user: str) -> Reply:
        t0 = time.perf_counter()
        r = self.client.messages.create(
            model=self.model, max_tokens=1024, system=system,
            messages=[{"role": "user", "content": user}],
        )
        text = "".join(b.text for b in r.content if b.type == "text")
        return Reply(text, self.model, r.usage.input_tokens, r.usage.output_tokens, time.perf_counter() - t0)


class OllamaChat:
    def __init__(self, model: str = "llama3.2", base_url: str = "http://127.0.0.1:11434"):
        self.model = model
        self.http = httpx.Client(base_url=base_url, timeout=120.0)

    def chat(self, system: str, user: str) -> Reply:
        t0 = time.perf_counter()
        r = self.http.post("/api/chat", json={
            "model": self.model, "stream": False,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        })
        r.raise_for_status()
        data = r.json()
        return Reply(data["message"]["content"], self.model, data.get("prompt_eval_count", 0),
                     data.get("eval_count", 0), time.perf_counter() - t0)


def make_model(provider: str) -> ChatModel:
    return {"claude": ClaudeChat, "ollama": OllamaChat}[provider]()


if __name__ == "__main__":
    model = make_model(os.environ.get("LLM_PROVIDER", "ollama"))
    reply = model.chat("Answer in one sentence.", "What is a Kubernetes liveness probe?")
    print(reply.text)
    print(f"{reply.model}: {reply.input_tokens} in / {reply.output_tokens} out, "
          f"{reply.seconds:.1f}s, \${reply.cost_usd:.6f}")`,walkthrough:[{lines:`10-11`,text:`A price table in USD per **million** tokens (input, output). Prices change and differ by model — keep them in configuration and check the provider's pricing page. Local models have no per-token price, but they do cost hardware and electricity.`},{lines:`14-25`,text:"`Reply` is the provider-neutral result. `cost_usd` multiplies tokens by the per-million price: for 1,000 input and 500 output tokens on a $4/$20 model, cost = (1000×4 + 500×20)/1e6 = $0.014."},{lines:`28-29`,text:"The `ChatModel` Protocol (Day 9) is the only thing application code depends on — any object with a matching `chat` method qualifies, including a fake for tests."},{lines:`32-44`,text:"The Claude adapter: the same `messages.create` call as before, joined text blocks, and token usage copied into `Reply`. Latency is measured with `time.perf_counter()` around the call."},{lines:`47-61`,text:"The Ollama adapter talks to the local server's `/api/chat` with plain httpx. Ollama accepts the system prompt as a message with role `system`, and reports tokens as `prompt_eval_count` and `eval_count`."},{lines:`64-73`,text:"A factory selects the provider from configuration (`LLM_PROVIDER`), so switching providers is an environment change, not a code change."}],runNote:`Real run on a laptop (GTX 1650, Ollama, llama3.2): first run printed "…a liveness probe is a mechanism that allows a container to signal its readiness for traffic…" — 38 in / 50 out, 1.7 s. That answer is **wrong**: it describes a readiness probe. A second, identical run answered correctly ("…checks if the container is alive and running, allowing for the container to be restarted if it becomes unresponsive…", 38 in / 38 out, 1.1 s). Same model, same prompt, different answers — small local models are cheaper but less reliable, and outputs are not deterministic. The very first call after starting Ollama took 26.7 s, of which 24.3 s was loading the model into memory.`},{id:`raw-http`,title:`raw_http.sh — the same calls without an SDK`,language:`bash`,code:`# Hosted: the Claude Messages API (bash; in PowerShell call curl.exe and use $env:ANTHROPIC_API_KEY)
curl https://api.anthropic.com/v1/messages \\
  -H "x-api-key: $ANTHROPIC_API_KEY" \\
  -H "anthropic-version: 2026-10-21" \\
  -H "content-type: application/json" \\
  -d '{"model": "claude-opus-5-5", "max_tokens": 256,
       "messages": [{"role": "user", "content": "Hello"}]}'

# Local: the Ollama chat API (no key; the server listens on port 11434)
curl http://127.0.0.1:11434/api/chat \\
  -d '{"model": "llama3.2", "stream": false,
       "messages": [{"role": "user", "content": "Hello"}]}'`,walkthrough:[{lines:`2-5`,text:"What the SDK sends for you: the endpoint, your key in `x-api-key`, the API version header that pins behaviour, and a JSON content type."},{lines:`6-7`,text:"The JSON body has the same fields as the Python call. The response is the JSON form of the objects you read in `first_call.py`."},{lines:`10-12`,text:"Ollama's native API is similar in spirit but not identical: no key, a different path, `stream: false` to get one JSON object instead of a stream of lines. Each provider has its own request format, which is why adapters exist."}],runNote:'In Windows PowerShell, `curl` can be an alias for Invoke-WebRequest; call `curl.exe` explicitly and put the JSON in single quotes or a file. The Ollama call was run locally and returned a JSON object with `message.content`, `done_reason: "stop"`, `prompt_eval_count` and `eval_count`.'}],exercises:[{title:`Read the response`,level:`beginner`,task:'Run `first_call.py` (or the Ollama adapter) three times with the same prompt. Record the answer text, output tokens and latency each time. Then change the system prompt to "Answer in one word" and repeat.',hint:"Use `time.perf_counter()` around the call if you are not using providers.py.",solution:`Answers differ in wording between runs (generation samples tokens), so output token counts and latency vary too. The one-word instruction cuts output tokens sharply and latency with them — evidence that output length dominates latency and cost.`},{title:`Force a truncation`,level:`beginner`,task:'Set `max_tokens=20` and ask for "a detailed explanation of TCP slow start". Print `stop_reason` and the text.',solution:"stop_reason is `max_tokens` and the text stops mid-sentence. Production code must detect this and either retry with a larger budget, ask for a shorter answer, or mark the result as incomplete — never show a truncated answer as complete."},{title:`Cost calculator`,level:`intermediate`,task:"Write `estimate_monthly_cost(requests_per_day, avg_in, avg_out, price_in, price_out)` and compute the monthly cost for 20,000 requests/day at 1,500 input and 300 output tokens on a $4/$20 per-million model and on a $0.10/$0.50 model.",solution:`Per request on $4/$20: (1500×4 + 300×20)/1e6 = $0.012. ×20,000×30 = $7,200/month. On $0.10/$0.50: (1500×0.10 + 300×0.50)/1e6 = $0.0003 → $180/month. A 40× difference is why model routing matters — if the small model is good enough for the task, which you must measure (Day 44).`},{title:`Add a third adapter`,level:`advanced`,task:"Add a `FakeChat` that returns a canned Reply without any network call, and a `FallbackChat(primary, secondary)` that calls the secondary only when the primary raises a connection/5xx error. Unit-test both with pytest.",hint:`FallbackChat should itself satisfy the ChatModel protocol; inject failing fakes to test it.`,solution:"`FallbackChat.chat` wraps `primary.chat` in try/except for `anthropic.APIConnectionError`, `anthropic.InternalServerError` (or `httpx.HTTPError` for Ollama) and calls `secondary.chat` on failure, logging which provider answered. Do not fall back on 400/401/404 — those are bugs that the secondary would hide."}],commonMistakes:[`Hard-coding an API key in source code or a notebook that gets committed — keys leak and get abused within minutes. Use environment variables or a secret manager.`,"Reading `response.content[0].text` blindly. The first block may not be text (thinking or tool_use), and a `max_tokens` or `refusal` stop means the text is incomplete or absent.",`Inventing or guessing model ID strings. Use the exact IDs from the provider's models page; a typo returns 404.`,"Wrapping the SDK in your own retry loop on top of its built-in retries, multiplying load during an outage. Configure `max_retries` instead.",`Ignoring token usage until the first invoice. Log tokens and cost per request from day one.`,`Assuming a local model is "the same but free": small models are noticeably less accurate (see the wrong liveness-probe answer above), and the first request pays a model-load delay.`,"Sending `temperature`, `top_p` or `top_k` to the Claude API out of habit: on API version 2026-10-21 (sent by current SDKs) they are rejected with a 400. Steer output with the prompt (and the `effort` setting) instead."],industryUseCases:[`Platform teams build an internal "LLM gateway" — one service that holds provider keys, enforces quotas, logs usage per team and routes to approved models.`,`Regulated companies use cloud-platform access (Bedrock, Vertex AI, Foundry) or self-hosted open models to keep data inside approved boundaries.`,`Edge and offline products (factory floors, ships, air-gapped networks) run local models with Ollama or llama.cpp.`,`FinOps dashboards attribute LLM spend per feature and per customer using the usage fields from every response.`],interviewQuestions:[{question:`How would you choose between a hosted API and a self-hosted model?`,answer:`Compare quality on my own evaluation set, latency, cost at expected volume, and data constraints. Hosted APIs give the strongest models with no infrastructure but data leaves my network and cost scales per token; self-hosted gives control, privacy and predictable cost at high volume, but needs GPUs, operations work and usually smaller models.`},{question:`Why does a long conversation get slower and more expensive?`,answer:`The API is stateless, so every turn resends the whole history. Input tokens grow each turn, which raises cost and time-to-first-token. Mitigations are trimming or summarising old turns, prompt caching of the stable prefix and keeping outputs short.`},{question:`A response came back with HTTP 200 but the feature shows half an answer. What happened?`,answer:"Most likely `stop_reason` was `max_tokens`: generation hit the output budget and was truncated. Fix by checking stop_reason, raising max_tokens or asking for shorter output, and never presenting truncated output as complete. Refusals are another 200-status case to check."},{question:`How do you make LLM calls robust in production?`,answer:`Set timeouts, rely on the SDK's bounded retries with backoff for 429/5xx/connection errors, catch typed errors and treat 4xx configuration errors as bugs, check stop_reason, log model/tokens/latency/request id, and put a fallback model or graceful degradation behind an interface.`},{question:`How do you estimate the monthly cost of an LLM feature?`,answer:`Measure average input and output tokens per request on realistic traffic, multiply by the per-million-token prices for the chosen model, then by requests per month. Output tokens cost several times more than input, so answer length matters; caching and smaller models reduce it.`}],checkpoint:[`Can you name the four main fields of a Messages API request and the three most important fields of the response?`,`Can you explain what each stop_reason means and which ones indicate an incomplete answer?`,`Can you compute the cost of a request from its usage and a price table?`,`Can you explain why output length affects latency more than input length?`,`Can you switch providers.py between Ollama and Claude without changing application code?`],summary:[`LLMs are consumed as hosted APIs (Anthropic, OpenAI, Google, also via cloud platforms) or run locally/self-hosted (Ollama, vLLM).`,`A Messages API call sends model, max_tokens, system and messages; the response has typed content blocks, a stop_reason and token usage.`,`The API is stateless; tokens drive context limits, latency and cost; output tokens are slower and pricier than input.`,`Use the official SDK: it handles auth, versioning, typed errors and bounded retries. Check stop_reason and log the request ID.`,`Hide providers behind a small interface with adapters, so you can switch, test with fakes and fall back.`,`Local models are private and free per token but smaller and less reliable — measure quality before switching.`],resources:[{title:`Claude API — Messages API reference`,url:`https://platform.claude.com/docs/en/api/messages/create`},{title:`Claude — Models overview`,url:`https://platform.claude.com/docs/en/models/overview`},{title:`Claude — Pricing`,url:`https://platform.claude.com/docs/en/about-claude/pricing`},{title:`Claude API — Errors`,url:`https://platform.claude.com/docs/en/api/errors`},{title:`Claude API — Rate limits`,url:`https://platform.claude.com/docs/en/api/rate-limits`},{title:`Anthropic Python SDK (GitHub)`,url:`https://github.com/anthropics/anthropic-sdk-python`},{title:`Ollama API documentation`,url:`https://github.com/ollama/ollama/blob/main/docs/api.md`}],versionNotes:["Written against anthropic (Python SDK) 2.20, which sends `anthropic-version: 2026-10-21`. On that version `temperature`, `top_p` and `top_k` are rejected; older tutorials that set temperature target the earlier 2023-06-01 version.",`Model IDs and prices used here (claude-opus-5-5 at $4/$20, claude-haiku-5-5 at $0.10/$0.50 per million tokens) are as of late 2026. Always check the models and pricing pages.`,`Ollama outputs and timings were measured with llama3.2 on a GTX 1650 laptop; your numbers will differ.`]};export{e as default};