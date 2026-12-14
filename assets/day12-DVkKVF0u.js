var e={day:12,phase:2,title:`HTTP and REST APIs`,tagline:`HTTP methods, status codes, headers and REST design — and a robust Python HTTP client with timeouts, retries and backoff, as used for every LLM API.`,estimatedMinutes:120,objectives:[`Describe an HTTP request/response exchange: method, URL, headers, body, status code.`,`Use the right method and status code semantics (GET/POST/PUT/PATCH/DELETE; 2xx/4xx/5xx; idempotency).`,`Design clean REST resources, error responses, pagination and versioning.`,`Write a robust client with httpx: timeouts, retries with exponential backoff, handling 429 and Retry-After.`,`Explain authentication with API keys/bearer tokens and why TLS matters.`],introduction:`Every LLM provider, vector database, model server (Ollama, vLLM), monitoring system and Kubernetes API you will touch is an **HTTP API**. An LLM call is, at the wire level, just:

\`\`\`http
POST /v1/messages HTTP/1.1
Host: api.example.com
Authorization: Bearer <key>
Content-Type: application/json

{"model": "some-model", "max_tokens": 256, "messages": [{"role": "user", "content": "Hi"}]}
\`\`\`

followed by a JSON response (or a stream of server-sent events). Understanding HTTP precisely — and building clients that handle timeouts, rate limits and transient failures — is a core AI-platform skill, because model APIs are slow, rate-limited, occasionally overloaded and billed per call.

Today covers HTTP methods and status codes, headers, REST resource design, and a reusable Python client built on \`httpx\` with timeouts, retries with exponential backoff and jitter, and clear handling of 4xx versus 5xx errors.`,whyItExists:"HTTP began as the protocol for fetching web pages, but its simple, text-based, stateless request/response model, universal tooling (browsers, curl, proxies, load balancers, caches) and firewall friendliness made it the default transport for machine-to-machine APIs.\n\n**REST** (Representational State Transfer, Roy Fielding, 2000) is an architectural style that applies web principles to APIs: model your domain as **resources** identified by URLs, manipulate them with a small set of standard **methods**, and communicate outcomes with standard **status codes**. The payoff is predictability: any developer can guess that `GET /incidents/42` fetches incident 42 and `DELETE /incidents/42` removes it.",problemItSolves:`- **Interoperability:** a Python service, a C++ client and a browser can all talk to the same API.
- **Uniform failure semantics:** status codes tell clients whether to retry (503), fix their request (400/422), re-authenticate (401) or slow down (429).
- **Scalability:** statelessness lets load balancers send each request to any replica.
- **Tooling:** caching, proxies, API gateways, tracing and documentation (OpenAPI) all build on HTTP conventions.`,internalWorking:`#### Anatomy of an exchange

1. Client resolves the host (DNS), opens a TCP connection, negotiates **TLS** for HTTPS (encryption + server identity verification).
2. Client sends: **method**, **path + query string**, **headers**, optional **body**.
3. Server replies: **status code**, **headers**, optional **body**.
4. Connections are reused (keep-alive, HTTP/2 multiplexing) — so reuse a client object rather than opening a new connection per request.

#### Methods and their semantics

| Method | Use | Safe | Idempotent |
|---|---|---|---|
| GET | read a resource | yes | yes |
| POST | create / trigger an action (e.g. "generate") | no | no |
| PUT | replace a resource entirely | no | yes |
| PATCH | partially update a resource | no | not necessarily |
| DELETE | remove a resource | no | yes |

**Idempotent** = repeating the request has the same effect as doing it once. This decides whether a client may safely retry after a timeout. LLM generation endpoints are POST: retrying them is usually acceptable (you pay twice) but retrying a POST that *sends an email* or *charges money* is not — use **idempotency keys** for those.

#### Status codes

- **2xx success:** 200 OK, 201 Created (+ \`Location\` header), 202 Accepted (async job), 204 No Content.
- **3xx redirection:** 301/308 moved permanently, 304 Not Modified.
- **4xx client error — do not retry unchanged:** 400 Bad Request, 401 Unauthorized (missing/invalid credentials), 403 Forbidden (authenticated but not allowed), 404 Not Found, 409 Conflict, 413 Payload Too Large, 422 Unprocessable Content (validation failed — FastAPI uses it), **429 Too Many Requests (rate limited — retry after waiting)**.
- **5xx server error — often transient, retry with backoff:** 500 Internal Server Error, 502 Bad Gateway, 503 Service Unavailable, 504 Gateway Timeout. Some LLM providers also use custom codes (for example 529 for "overloaded").

#### Headers you will use constantly

\`Content-Type: application/json\`, \`Accept\`, \`Authorization: Bearer <token>\` (or provider-specific headers such as \`x-api-key\`), \`Retry-After\`, \`X-Request-ID\` (correlation IDs for tracing), \`User-Agent\`, rate-limit headers (\`*-ratelimit-remaining-*\`), and caching headers (\`ETag\`, \`Cache-Control\`).

#### Timeouts, retries and backoff

- **Always set timeouts.** Without them a hung server hangs your worker forever. Distinguish connect timeout (seconds) from read timeout (LLM responses can legitimately take a minute; streaming helps).
- **Retry only what is retryable:** connection errors, timeouts (for idempotent or acceptable operations), 429 and 5xx. Never retry 400/401/403/404/422 unchanged.
- **Exponential backoff with jitter:** wait base × 2^attempt plus randomness, capped; respect \`Retry-After\` when the server sends it.
- **Bound total attempts and total time**, and surface a clear error afterwards.

#### REST design guidelines

- Nouns for resources, plural collections: \`/incidents\`, \`/incidents/{id}\`, \`/incidents/{id}/summaries\`.
- Actions that do not map to CRUD can be POST sub-resources: \`POST /incidents/{id}/summarise\`.
- Consistent error body: \`{"error": {"type": "validation_error", "message": "...", "request_id": "..."}}\`.
- Pagination for lists (\`?limit=50&cursor=...\`), filtering via query parameters.
- Versioning (\`/v1/...\` or a header) so you can evolve without breaking clients.
- Describe the API with **OpenAPI** — FastAPI generates it automatically (Day 13).`,architecture:{overview:`Where HTTP sits in an AI feature: your service is both a **server** (to its clients) and a **client** (to the model API and other dependencies). Each hop needs timeouts, retries and observability.`,diagram:`
 browser / C++ app / CLI
        │  HTTPS  POST /v1/incidents/42/summarise   (Authorization, X-Request-ID)
        v
 [ API gateway / load balancer ]  TLS termination, auth, rate limiting
        │
        v
 [ your FastAPI service ] ── validates input (422 on bad data) ── logs request_id
        │  httpx.Client (connection pool, timeouts, retries w/ backoff, Retry-After)
        ├──────────────> POST https://llm-provider/v1/...   (429/5xx -> retry; 4xx -> fail fast)
        └──────────────> GET  http://vector-db:6333/...      (internal, short timeouts)
        │
        v
 200 {"summary": "...", "model": "...", "usage": {...}, "request_id": "..."}
`,steps:[`Client sends a request with credentials and a correlation ID.`,`Gateway authenticates, rate-limits and routes it.`,`Service validates input and calls dependencies through pooled clients with timeouts.`,`Transient upstream failures are retried with backoff; permanent ones are mapped to clear errors.`,`Service returns a consistent JSON body and status code, and logs the outcome.`]},terminology:[{term:`HTTP method`,definition:`The verb of a request (GET, POST, PUT, PATCH, DELETE) defining its semantics.`},{term:`Status code`,definition:`Three-digit response code: 2xx success, 3xx redirect, 4xx client error, 5xx server error.`},{term:`Header`,definition:`Key-value metadata on requests and responses (Content-Type, Authorization, Retry-After…).`},{term:`Idempotent`,definition:`Repeating the request has the same effect as sending it once; determines whether retries are safe.`},{term:`REST`,definition:`Architectural style modelling APIs as resources manipulated with standard HTTP methods.`},{term:`Resource`,definition:`A domain object addressed by a URL, e.g. /incidents/42.`},{term:`Bearer token`,definition:"A credential sent as `Authorization: Bearer <token>`; whoever holds it is authorised."},{term:`TLS`,definition:`Transport Layer Security: encrypts HTTPS traffic and verifies the server's identity via certificates.`},{term:`Rate limiting`,definition:`Restricting requests or tokens per time window; signalled with 429 and Retry-After.`},{term:`Exponential backoff`,definition:`Retry waits that grow exponentially (with random jitter) to avoid overwhelming a recovering server.`},{term:`Idempotency key`,definition:`A client-generated unique key letting the server deduplicate retried non-idempotent requests.`},{term:`OpenAPI`,definition:`A standard machine-readable description of an HTTP API used for docs, clients and testing.`}],realWorldExamples:["LLM providers return **429** when you exceed requests- or tokens-per-minute limits; well-behaved clients back off and respect `Retry-After`.","Ollama exposes a local REST API on port 11434 (`POST /api/chat`, `POST /api/embed`).","vLLM exposes an OpenAI-compatible HTTP API (`/v1/chat/completions`), so many clients work unchanged.","Kubernetes is entirely an HTTP/JSON API — `kubectl` is a REST client.","Prometheus scrapes metrics with HTTP GET on `/metrics`."],cppBridge:"In C++ you might have used libcurl, cpp-httplib, Boost.Beast or a gRPC stack. The same concerns apply; Python libraries just make the defaults shorter:\n\n| Concern | libcurl (C/C++) | httpx (Python) |\n|---|---|---|\n| connection reuse | reuse a CURL handle / multi handle | reuse one `httpx.Client` |\n| timeouts | `CURLOPT_CONNECTTIMEOUT`, `CURLOPT_TIMEOUT` | `httpx.Timeout(connect=5, read=60, ...)` |\n| TLS verification | `CURLOPT_SSL_VERIFYPEER` | `verify=True` (default — keep it) |\n| headers | `curl_slist_append` | `headers={...}` |\n| JSON | nlohmann::json | `response.json()` / `json=` parameter |\n| async | multi interface / Asio | `httpx.AsyncClient` with asyncio |\n\nOn Day 39 you will write the C++ version of today's client: the retry/backoff policy and status-code handling you design today carry over line for line.\n\n**Mental model:** an HTTP client call is an RPC that can fail in *more* ways than a function call — DNS, TCP, TLS, timeouts, partial reads, rate limits, server errors — and every one of them needs an explicit policy.",implementation:"You will write `http_client.py`: a reusable function `get_json(url)` / `post_json(url, payload)` built on **httpx** with:\n\n1. One pooled client with explicit connect/read timeouts.\n2. Retries for connection errors, timeouts, 429 and 5xx — with exponential backoff, jitter and `Retry-After` support.\n3. Fail-fast for other 4xx responses with a clear error including the response body snippet.\n4. A correlation `X-Request-ID` header.\n\n```bash\npip install httpx\n```\n\nYou will test it against the public GitHub REST API (no key needed for a few requests) and observe a 200 and a 404. You can also inspect raw HTTP with curl:\n\n```bash\ncurl -i https://api.github.com/repos/python/cpython\n```",codeExamples:[{id:`http-client`,title:`http_client.py — timeouts, retries, backoff and Retry-After`,language:`python`,code:`import random
import time
import uuid
import httpx

RETRYABLE_STATUS = {429, 500, 502, 503, 504, 529}

class ApiError(RuntimeError):
    def __init__(self, status: int, message: str):
        super().__init__(f"HTTP {status}: {message}")
        self.status = status

client = httpx.Client(
    timeout=httpx.Timeout(connect=5.0, read=60.0, write=10.0, pool=5.0),
    headers={"User-Agent": "ai-academy-demo/1.0", "Accept": "application/json"},
)

def _wait(attempt: int, response: httpx.Response | None) -> float:
    if response is not None and (ra := response.headers.get("Retry-After")):
        try:
            return min(float(ra), 60.0)                      # seconds form
        except ValueError:
            pass                                             # HTTP-date form: fall back
    return min(30.0, 0.5 * 2 ** attempt) * random.uniform(0.8, 1.2)

def request_json(method: str, url: str, *, json=None, max_attempts: int = 4) -> dict:
    request_id = str(uuid.uuid4())
    for attempt in range(max_attempts):
        response = None
        try:
            response = client.request(method, url, json=json, headers={"X-Request-ID": request_id})
        except (httpx.ConnectError, httpx.TimeoutException) as exc:
            error = f"{type(exc).__name__}: {exc}"
        else:
            if response.status_code < 400:
                return response.json()
            if response.status_code not in RETRYABLE_STATUS:
                raise ApiError(response.status_code, response.text[:200])
            error = f"HTTP {response.status_code}"
        if attempt == max_attempts - 1:
            raise ApiError(getattr(response, "status_code", 0), f"gave up after {max_attempts} attempts: {error}")
        delay = _wait(attempt, response)
        print(f"[{request_id[:8]}] attempt {attempt + 1} failed ({error}); retrying in {delay:.1f}s")
        time.sleep(delay)
    raise AssertionError("unreachable")

if __name__ == "__main__":
    repo = request_json("GET", "https://api.github.com/repos/python/cpython")
    print(repo["full_name"], "stars:", repo["stargazers_count"])
    try:
        request_json("GET", "https://api.github.com/repos/python/does-not-exist-xyz")
    except ApiError as e:
        print("expected failure:", e.status)`,walkthrough:[{lines:`1-4`,text:`httpx is a modern HTTP client with a requests-like API, HTTP/2 support and an async variant.`},{lines:`6`,text:`Status codes worth retrying: rate limiting (429), transient server errors (5xx) and 529, which some LLM providers use for "overloaded".`},{lines:`8-11`,text:`A custom exception carrying the status code, so callers can map it (e.g. 404 → "not found" for the user).`},{lines:`13-16`,text:`One shared client = connection pooling and keep-alive. Separate timeouts: connect quickly or fail; allow long reads for slow model responses.`},{lines:`18-24`,text:"Wait time: honour the server's `Retry-After` (capped) when present; otherwise exponential backoff 0.5, 1, 2, 4 s… capped at 30 s with ±20% jitter. The walrus operator `:=` assigns inside the condition."},{lines:`26-27`,text:`One request ID for all attempts of a logical call, so logs on both sides can be correlated.`},{lines:`29-33`,text:`Network-level failures (cannot connect, timeouts) are retryable; capture a description.`},{lines:`34-38`,text:`Success returns parsed JSON. Non-retryable 4xx fails immediately with a snippet of the body — retrying a bad request would just fail again and waste quota.`},{lines:`39-40`,text:`After the last attempt raise a clear error instead of looping forever.`},{lines:`41-43`,text:`Log and sleep before the next attempt.`},{lines:`46-52`,text:`Demo against GitHub's public API: a 200 with JSON, then a 404 that fails fast without retries.`}],runNote:'`pip install httpx`, then `python http_client.py`. Expected: "python/cpython stars: <number>" then "expected failure: 404". Unauthenticated GitHub API calls are limited to 60 per hour per IP.'},{id:`raw-http`,title:`An LLM-style request and response on the wire`,language:`http`,code:`POST /v1/incidents/42/summarise HTTP/1.1
Host: api.internal.example
Authorization: Bearer eyJhbGciOi...
Content-Type: application/json
X-Request-ID: 7f3c2a9e-1b44-4c55-9a0e-2d1f6b8e9c10

{"max_lines": 200, "style": "short"}

HTTP/1.1 429 Too Many Requests
Content-Type: application/json
Retry-After: 12

{"error": {"type": "rate_limit_error", "message": "Token rate limit exceeded", "request_id": "7f3c2a9e-1b44-4c55-9a0e-2d1f6b8e9c10"}}`,walkthrough:[{lines:`1`,text:`Request line: method, path (an action on a sub-resource), protocol version.`},{lines:`2-5`,text:`Headers: target host, bearer credentials (never log these), JSON body type, and a correlation ID generated by the client.`},{lines:`7`,text:`JSON body with the action's parameters.`},{lines:`9-11`,text:'Response: 429 means "slow down", and `Retry-After: 12` tells the client exactly how long to wait.'},{lines:`13`,text:`A consistent, machine-readable error body echoing the request ID — what your own APIs should return too.`}]}],exercises:[{title:`Status code quiz from real APIs`,level:`beginner`,task:"Using curl or httpx, trigger and record: a 200, a 301/302 redirect (try `http://github.com`), a 404, and a 401 (call `https://api.github.com/user` without credentials). For each, note which headers were returned and whether a client should retry.",solution:"200: success, no retry. Redirects: follow (httpx needs `follow_redirects=True`). 404: do not retry. 401: do not retry until credentials are fixed. None of them are transient failures."},{title:`Local fault injection`,level:`intermediate`,task:"Write a tiny FastAPI or `http.server` endpoint that returns 503 for the first two calls and then 200, and one that returns 429 with `Retry-After: 2`. Point `request_json` at them and verify the retry log and timing.",hint:"Keep a module-level counter in the server. Measure elapsed time with `time.perf_counter()`.",solution:`The 503 endpoint succeeds on attempt 3 after ~0.5 s + ~1 s backoff; the 429 endpoint waits ~2 s per Retry-After. This is the same technique used to test resilience before connecting to a real LLM provider.`},{title:`Design a REST API`,level:`advanced`,task:`Design (on paper or as an OpenAPI sketch) a REST API for an "incident summariser": resources, methods, request/response bodies, status codes for success and each error, pagination for listing summaries, and how a client safely retries a summarise request.`,solution:"Example: `POST /v1/incidents` (201 + Location), `GET /v1/incidents/{id}` (200/404), `POST /v1/incidents/{id}/summaries` (202 Accepted with a job id, or 200 if synchronous; Idempotency-Key header to deduplicate retries), `GET /v1/incidents/{id}/summaries?limit=20&cursor=…` (200 with next_cursor). Errors: 400/422 validation, 401/403 auth, 404 missing, 409 conflicting state, 429 rate limit, 503 model unavailable. One error body schema everywhere."}],commonMistakes:[`No timeout at all — the default in some libraries is to wait forever.`,`Retrying every error, including 400/401/422, wasting quota and hiding bugs; or retrying without backoff, amplifying outages.`,"Ignoring `Retry-After` and hammering a rate-limited API.",`Creating a new client per request, losing connection pooling and adding TLS handshakes to every call.`,'Disabling TLS verification (`verify=False`) "to make it work".',`Logging Authorization headers or full request bodies containing secrets or personal data.`,`Returning 200 with an error message in the body — clients and monitoring then cannot detect failures.`],industryUseCases:[`API gateways for LLM traffic that enforce per-team rate limits and translate provider errors into consistent responses.`,`Resilient SDK wrappers with retry budgets and circuit breakers for model providers.`,`Internal REST platforms exposing inference, embeddings and evaluation as services.`,`Observability: correlating X-Request-ID across gateway, service and provider logs.`],interviewQuestions:[{question:`Which HTTP errors should a client retry, and how?`,answer:`Retry transient failures: connection errors, timeouts (when the operation is idempotent or a duplicate is acceptable), 429 and 5xx such as 502/503/504. Use exponential backoff with jitter, respect Retry-After, cap attempts and total time. Do not retry 4xx client errors like 400, 401, 403, 404 or 422 without changing the request.`},{question:`What does idempotent mean and why does it matter for retries?`,answer:`An idempotent request has the same effect whether executed once or many times (GET, PUT, DELETE). If a timeout leaves it unclear whether the server processed a request, idempotent requests can be safely retried; non-idempotent ones (POST that charges or sends) need idempotency keys or server-side deduplication.`},{question:`What is the difference between 401 and 403?`,answer:`401 Unauthorized means the request lacks valid authentication credentials; the client should authenticate. 403 Forbidden means the server knows who the client is but the client is not allowed to perform the action; re-sending the same credentials will not help.`},{question:`How would you design error responses for a REST API?`,answer:`Use correct status codes plus a consistent JSON error body with a machine-readable type/code, a human-readable message, optional field-level details for validation errors, and the request ID for correlation. Never leak stack traces or secrets.`}],checkpoint:[`List the parts of an HTTP request and response.`,`Which methods are idempotent? Which are safe?`,"What should a client do on 429 with `Retry-After: 30`?",`Why should you reuse an HTTP client object?`,`Design the URL and method for "summarise incident 42".`],summary:[`HTTP = method + URL + headers + body → status + headers + body, over TLS for HTTPS.`,`Methods have semantics; idempotency determines safe retries.`,`4xx = fix the request (except 429 = wait); 5xx = transient, retry with backoff.`,`Robust clients: pooled connections, explicit timeouts, bounded retries with jitter, Retry-After, correlation IDs.`,`REST: plural resource nouns, consistent errors, pagination, versioning, OpenAPI documentation.`],resources:[{title:`MDN — An overview of HTTP`,url:`https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview`},{title:`MDN — HTTP response status codes`,url:`https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status`},{title:`HTTPX documentation`,url:`https://www.python-httpx.org/`},{title:`RFC 9110 — HTTP Semantics`,url:`https://www.rfc-editor.org/rfc/rfc9110.html`},{title:`OpenAPI Specification`,url:`https://spec.openapis.org/oas/latest.html`}],versionNotes:[`Provider-specific error codes (e.g. 529 "overloaded") and rate-limit header names differ between LLM providers; check each provider's error documentation.`]};export{e as default};