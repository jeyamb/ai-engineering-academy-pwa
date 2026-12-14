var e={day:39,phase:6,title:`C++ Calling AI Services`,tagline:`A robust C++ client for an LLM HTTP API: libcurl with RAII, JSON with nlohmann/json, connect and total timeouts, retries with backoff and jitter, Retry-After, error classification, and validation of model output.`,estimatedMinutes:140,objectives:[`Call an LLM HTTP API from C++ with libcurl and build and parse JSON safely with nlohmann/json.`,`Set connect and total timeouts and explain what a client timeout does and does not cancel.`,`Classify failures and retry only retryable ones, with exponential backoff, jitter and Retry-After.`,`Validate every layer of a response: HTTP status, envelope JSON, model content and schema.`,`Test error handling deterministically with a fault-injection server.`],introduction:`Most C++ systems that "use AI" do it over HTTP: a monitoring agent, a trading tool or a desktop application sends text to a model server and gets structured output back. The call itself is a few lines. Making it **reliable** is the real work, because model servers are slow, overloaded, rate-limited and sometimes return output that is not what you asked for.

Today's \`llm_client\` is about 160 lines of C++20 using libcurl 8.14 and nlohmann/json 3.11. It was built with GCC 14 in the Phase 6 container and run against two kinds of target:

- **The real Ollama server on the host**, with llama3.2. "All replicas of the orders database are down" returned \`severity=critical\` in 13.2 s, including the model load. An unknown model name returned Ollama's real \`HTTP 404 {"error":"model 'no-such-model' not found"}\`, which was **not retried**.
- **A fault-injection server** that returns canned replies in Ollama's format. 503, 503, 200 succeeded on the third attempt (0.42 s). A 429 with \`Retry-After: 1\` waited one second and succeeded (1.01 s). An HTML body behind a 200 was reported as \`bad_response\`, not as success.

One run teaches a lesson every client needs. With a 2-second timeout against a server that takes 5 seconds, the client gave up after **3 attempts and 6.5 s**, but the server log shows it **completed all three requests anyway**. A client timeout stops the client from waiting; it does not stop the server's work. Careless retries multiply load exactly when a server is struggling.`,whyItExists:`Remote AI calls fail in more ways than local function calls: DNS and connection errors, slow generation, overloaded servers (503), rate limits (429), gateways returning HTML error pages, malformed JSON, and well-formed JSON with invalid content. A naive client either hangs forever, gives up on the first hiccup, or retries so aggressively that it turns a brief overload into an outage.

The patterns used here (timeouts, bounded retries, exponential backoff with jitter, honouring Retry-After, and classifying errors) come from decades of distributed-systems practice. They matter even more for LLM APIs, where each request is expensive and providers enforce rate limits.`,problemItSolves:`- **No hanging:** connect and total timeouts bound how long a call can block.
- **Resilience:** transient failures (connection, 5xx, 429, timeout) recover automatically, as the 503, 503, 200 test showed.
- **No pointless retries:** client errors such as 400 and 404 fail fast in milliseconds.
- **Correctness:** HTML error pages and invalid model output are detected instead of being treated as answers.
- **Safe serialisation:** user text with quotes and newlines is escaped by the JSON library, not by string concatenation.`,internalWorking:`#### libcurl in C++

libcurl's "easy" interface uses a \`CURL*\` handle configured with \`curl_easy_setopt\` and executed with \`curl_easy_perform\`. Key points:

- **RAII:** wrap handles in \`std::unique_ptr\` with \`curl_easy_cleanup\` and \`curl_slist_free_all\` as deleters, so every path releases them.
- **Reuse:** one handle per thread, reset between requests, keeps connections alive and avoids repeated TCP setup. Handles must not be shared between threads at the same time.
- **Global init:** call \`curl_global_init\` once at start-up, before other threads exist, and \`curl_global_cleanup\` at exit.
- **Write callback:** libcurl delivers the body in chunks to a callback that appends to a \`std::string\`. A capture-less lambda converts to the required C function pointer with unary \`+\`.
- **Timeouts:** \`CURLOPT_CONNECTTIMEOUT_MS\` limits connection setup; \`CURLOPT_TIMEOUT_MS\` limits the whole transfer, including the model's generation time. \`CURLOPT_NOSIGNAL\` is required for timeouts in multithreaded programs.

#### Classify, then decide

| Failure | Example | Retry? |
|---|---|---|
| Connect / DNS | nothing listening on port 9 | yes, with backoff |
| Timeout | 5 s server, 2 s limit | yes, carefully: the server may still be working |
| 429 rate limited | Retry-After: 1 | yes, after the server's delay |
| 5xx server error | 503 overloaded | yes, with backoff |
| 4xx client error | 400 bad request, 404 unknown model | **no**: fix the request |
| Bad response | HTML body, invalid JSON, unknown label | usually no; log and alert |

#### Backoff with jitter

After failure *n*, wait a random time between 0 and *base × 2ⁿ⁻¹* (here a base of 250 ms). Exponential growth gives the server time to recover; **full jitter** stops thousands of clients from retrying in synchronised waves. Cap the attempts (3 here), and in a real service also cap the **total deadline**, so retries never exceed the caller's own timeout. When the server sends \`Retry-After\`, use it.

#### Validate every layer

1. Transport succeeded (\`CURLE_OK\`).
2. HTTP status is 2xx.
3. The body parses as JSON (a 200 from a proxy can still be HTML).
4. The envelope has the expected fields (\`message.content\`).
5. The model's content parses and matches the schema (severity in the allowed set).

Ollama's \`format\` option constrains generation to a JSON schema, but the client still validates: servers change, proxies interfere, and other providers behave differently.

#### Idempotency and cost

Retrying a classification is safe: it has no side effects. Retrying a request that **acts** (creates a ticket, sends an email) can duplicate the action, so such calls need idempotency keys (Phase 4's agent gateway). Every retried LLM call also costs tokens or GPU time, so retries must be bounded and visible in metrics (Day 36).`,architecture:{overview:`One call through the client, with its decision points.`,diagram:`
  triage("...")                                            server (Ollama / gateway / mock)
     │ json body (model, schema format, messages) -> dump() (escaping done by the library)
     v
  ┌─ attempt n ─────────────────────────────────────────┐
  │ curl_easy_perform  connect<=2 s  total<=60 s ────────┼──> POST /api/chat
  │  CURLE_OPERATION_TIMEDOUT -> timeout                 │      (keeps working after a client timeout!)
  │  CURLE_COULDNT_CONNECT    -> connect                 │
  │  HTTP 429 -> rate_limited (read Retry-After)         │<── 429 / 5xx / 4xx / 200
  │  HTTP 5xx -> server_error   HTTP 4xx -> client_error │
  │  200: parse envelope -> parse content -> check enum  │
  └──────────────┬───────────────────────────────────────┘
       ok / client_error / bad_response -> return
       retryable and n < 3 -> sleep(Retry-After or random(0, 250ms*2^(n-1))) -> attempt n+1`,steps:[`Build the request with a JSON library, including a schema for the model output.`,`Perform the request with connect and total timeouts on a reused curl handle.`,`Classify the outcome: transport error, HTTP status class, or response validation failure.`,`Retry only retryable failures, waiting Retry-After or a jittered exponential backoff, up to a limit.`,`Return a typed result with the error kind, attempts and elapsed time, so callers and metrics can see what happened.`]},terminology:[{term:`libcurl`,definition:`A widely used C library for HTTP and other protocols, with an "easy" blocking interface and a "multi" non-blocking one.`},{term:`Connect timeout`,definition:`The maximum time allowed to establish a connection.`},{term:`Total timeout`,definition:`The maximum time for the whole request, including the server's processing and the response transfer.`},{term:`Exponential backoff`,definition:`Waiting progressively longer between retries, usually doubling each time.`},{term:`Jitter`,definition:`Randomising retry delays so many clients do not retry at the same moment.`},{term:`Retry-After`,definition:`An HTTP header telling the client how long to wait before retrying, common with 429 and 503.`},{term:`Idempotent request`,definition:`A request that can be repeated without changing the result or causing extra side effects.`}],realWorldExamples:[`C++ monitoring agents sending log excerpts to an internal LLM gateway for summaries.`,`Trading and telecom systems calling model services with strict deadlines and fallbacks.`,`Desktop applications calling cloud AI APIs with retry and offline handling.`,`Game servers calling moderation models with fast failure so gameplay never blocks.`],cppBridge:'This lesson is C++ throughout; the main design choices are:\n\n- **RAII for C resources:** `std::unique_ptr<CURL, decltype(&curl_easy_cleanup)>` and the same for `curl_slist` mean early returns and exceptions never leak handles.\n- **Errors as values:** the client returns a `Result` with an `ErrorKind` enum and `std::optional<Triage>` instead of throwing for expected failures. Exceptions stay for programming errors. In C++23 this maps naturally to `std::expected<Triage, Error>`.\n- **JSON safety:** `nlohmann::json::dump()` escapes quotes, backslashes and control characters. The test with `said "stop"` and a newline passed because no string was concatenated into JSON by hand. Parsing uses `at()`, which throws on missing keys, inside one `try` block that turns every malformed layer into `bad_response`.\n- **Threads:** call `curl_global_init` before starting threads, use one easy handle per thread (or a pool), and set `CURLOPT_NOSIGNAL`. For many concurrent calls, the multi interface or an async library (Boost.Beast, cpr, or gRPC for internal services) avoids one thread per request.\n- **Testing:** the fault-injection server makes each failure reproducible, like a mock object in GoogleTest, but at the network boundary where real bugs hide.',implementation:"Build the client and break it on purpose:\n\n1. In the Phase 6 container (or any Linux machine with libcurl and nlohmann/json development packages): `cmake -S . -B build -G Ninja && cmake --build build`.\n2. Call the real model: `./build/llm_client http://host.docker.internal:11434/api/chat \"all replicas of the orders database are down\"` (use `http://127.0.0.1:11434` outside Docker).\n3. Try an unknown model (third argument) and a port with nothing listening.\n4. Start `python flaky_server.py` on the host and call each failure path: `/fail-twice/api/chat`, `/rate-limit/api/chat`, `/slow/api/chat` with a timeout of 2000 ms, `/bad-json/api/chat` and `/bad-request/api/chat`.\n5. Compare the client's attempt log with the server's log, especially for `/slow`.\n6. Stop the fault-injection server when you are done.",codeExamples:[{id:`llm-client`,title:`llm_client.cpp — timeouts, retries, classification and validation`,language:`cpp`,code:`// A production-style C++ client for an LLM HTTP API (Ollama /api/chat): timeouts, retries with backoff,
// error classification and structured output. Build: libcurl + nlohmann/json, C++20.
#include <chrono>
#include <iostream>
#include <memory>
#include <optional>
#include <random>
#include <string>
#include <thread>

#include <curl/curl.h>
#include <nlohmann/json.hpp>

using json = nlohmann::json;
using namespace std::chrono;

enum class ErrorKind { None, Timeout, Connect, RateLimited, Server, Client, BadResponse };

static const char* name(ErrorKind k) {
    switch (k) {
        case ErrorKind::None: return "ok";
        case ErrorKind::Timeout: return "timeout";
        case ErrorKind::Connect: return "connect";
        case ErrorKind::RateLimited: return "rate_limited";
        case ErrorKind::Server: return "server_error";
        case ErrorKind::Client: return "client_error";
        case ErrorKind::BadResponse: return "bad_response";
    }
    return "?";
}

static bool retryable(ErrorKind k) {
    return k == ErrorKind::Timeout || k == ErrorKind::Connect || k == ErrorKind::RateLimited || k == ErrorKind::Server;
}

struct Triage { std::string severity, reason; int prompt_tokens = 0, completion_tokens = 0; };

struct Result {
    ErrorKind error = ErrorKind::None;
    std::string detail;
    std::optional<Triage> value;
    int attempts = 0;
    double seconds = 0;
};

struct Options {
    std::string url;                       // e.g. http://host.docker.internal:11434/api/chat
    std::string model = "llama3.2";
    long connect_timeout_ms = 2000;
    long total_timeout_ms = 60000;         // whole request, including generation
    int max_attempts = 3;
    milliseconds base_backoff{250};
};

class LlmClient {
public:
    explicit LlmClient(Options o) : opt_(std::move(o)), curl_(curl_easy_init(), &curl_easy_cleanup) {
        if (!curl_) throw std::runtime_error("curl_easy_init failed");
    }

    Result triage(const std::string& incident) {
        json body = {{"model", opt_.model}, {"stream", false},
                     {"options", {{"temperature", 0}, {"num_predict", 120}}},
                     {"format", {{"type", "object"}, {"required", {"severity", "reason"}},
                                 {"properties", {{"severity", {{"type", "string"}, {"enum", {"info", "warning", "critical"}}}},
                                                 {"reason", {{"type", "string"}}}}}}},
                     {"messages", {{{"role", "user"}, {"content", "Classify the severity of this incident: " + incident}}}}};
        const std::string payload = body.dump();         // nlohmann escapes quotes and control characters for us
        Result r;
        auto start = steady_clock::now();
        for (r.attempts = 1; r.attempts <= opt_.max_attempts; ++r.attempts) {
            long retry_after_s = 0;
            auto [kind, detail] = post_once(payload, r, retry_after_s);
            r.error = kind;
            r.detail = detail;
            std::cerr << "  attempt " << r.attempts << ": " << name(kind) << (detail.empty() ? "" : " (" + detail + ")") << "\\n";
            if (kind == ErrorKind::None || !retryable(kind) || r.attempts == opt_.max_attempts) break;
            auto wait = retry_after_s > 0 ? milliseconds(retry_after_s * 1000) : backoff(r.attempts);
            std::this_thread::sleep_for(wait);
        }
        r.seconds = duration<double>(steady_clock::now() - start).count();
        return r;
    }

private:
    std::pair<ErrorKind, std::string> post_once(const std::string& payload, Result& r, long& retry_after_s) {
        std::string response;
        std::unique_ptr<curl_slist, decltype(&curl_slist_free_all)> headers(
            curl_slist_append(nullptr, "Content-Type: application/json"), &curl_slist_free_all);
        CURL* c = curl_.get();
        curl_easy_reset(c);
        curl_easy_setopt(c, CURLOPT_URL, opt_.url.c_str());
        curl_easy_setopt(c, CURLOPT_HTTPHEADER, headers.get());
        curl_easy_setopt(c, CURLOPT_POSTFIELDS, payload.c_str());
        curl_easy_setopt(c, CURLOPT_POSTFIELDSIZE, static_cast<long>(payload.size()));
        curl_easy_setopt(c, CURLOPT_CONNECTTIMEOUT_MS, opt_.connect_timeout_ms);
        curl_easy_setopt(c, CURLOPT_TIMEOUT_MS, opt_.total_timeout_ms);
        curl_easy_setopt(c, CURLOPT_NOSIGNAL, 1L);               // required for timeouts in multithreaded programs
        curl_easy_setopt(c, CURLOPT_WRITEFUNCTION, +[](char* p, size_t s, size_t n, void* out) {
            static_cast<std::string*>(out)->append(p, s * n);
            return s * n;
        });
        curl_easy_setopt(c, CURLOPT_WRITEDATA, &response);

        CURLcode rc = curl_easy_perform(c);
        if (rc == CURLE_OPERATION_TIMEDOUT) return {ErrorKind::Timeout, curl_easy_strerror(rc)};
        if (rc == CURLE_COULDNT_CONNECT || rc == CURLE_COULDNT_RESOLVE_HOST) return {ErrorKind::Connect, curl_easy_strerror(rc)};
        if (rc != CURLE_OK) return {ErrorKind::Connect, curl_easy_strerror(rc)};

        long status = 0;
        curl_easy_getinfo(c, CURLINFO_RESPONSE_CODE, &status);
        curl_off_t ra = 0;
        if (curl_easy_getinfo(c, CURLINFO_RETRY_AFTER, &ra) == CURLE_OK) retry_after_s = static_cast<long>(ra);
        if (status == 429) return {ErrorKind::RateLimited, "HTTP 429"};
        if (status >= 500) return {ErrorKind::Server, "HTTP " + std::to_string(status)};
        if (status >= 400) return {ErrorKind::Client, "HTTP " + std::to_string(status) + " " + response.substr(0, 80)};

        try {                                                     // validate every layer: envelope, content, schema
            json env = json::parse(response);
            json out = json::parse(env.at("message").at("content").get<std::string>());
            std::string sev = out.at("severity");
            if (sev != "info" && sev != "warning" && sev != "critical") return {ErrorKind::BadResponse, "unknown severity " + sev};
            r.value = Triage{sev, out.value("reason", ""), env.value("prompt_eval_count", 0), env.value("eval_count", 0)};
            return {ErrorKind::None, ""};
        } catch (const json::exception& e) {
            return {ErrorKind::BadResponse, std::string("invalid JSON: ") + e.what()};
        }
    }

    milliseconds backoff(int attempt) {                           // exponential backoff with full jitter
        auto cap = opt_.base_backoff * (1 << (attempt - 1));
        std::uniform_int_distribution<long> d(0, cap.count());
        return milliseconds(d(rng_));
    }

    Options opt_;
    std::unique_ptr<CURL, decltype(&curl_easy_cleanup)> curl_;
    std::mt19937 rng_{std::random_device{}()};
};

int main(int argc, char** argv) {
    if (argc < 3) { std::cerr << "usage: llm_client <url> <incident text> [model] [timeout_ms]\\n"; return 2; }
    curl_global_init(CURL_GLOBAL_DEFAULT);                        // once per process, before any thread uses curl
    Options o{argv[1]};
    if (argc > 3) o.model = argv[3];
    if (argc > 4) o.total_timeout_ms = std::stol(argv[4]);
    int code = 0;
    {
        LlmClient client(o);
        Result r = client.triage(argv[2]);
        std::cout << "result: " << name(r.error) << " after " << r.attempts << " attempt(s), " << r.seconds << " s";
        if (r.value) std::cout << " | severity=" << r.value->severity << " | tokens " << r.value->prompt_tokens << "+"
                               << r.value->completion_tokens << " | reason: " << r.value->reason;
        else std::cout << " | " << r.detail;
        std::cout << "\\n";
        code = r.value ? 0 : 1;
    }
    curl_global_cleanup();
    return code;
}`,walkthrough:[{lines:`17-34`,text:`Error kinds as an enum, with one function deciding which are retryable: timeout, connect, rate limited and server errors.`},{lines:`36-53`,text:`Typed result and options: connect and total timeouts, attempt limit and base backoff.`},{lines:`55-59`,text:`The client owns one curl handle through unique_ptr with curl_easy_cleanup as its deleter.`},{lines:`61-83`,text:`Build the request with nlohmann/json (schema-constrained output), then loop: attempt, log, stop on success or non-retryable errors, otherwise wait Retry-After or a backoff.`},{lines:`86-104`,text:`Configure one attempt: URL, headers, body, both timeouts, NOSIGNAL and a lambda write callback.`},{lines:`105-116`,text:`Map curl errors and HTTP status codes to error kinds, and read Retry-After when present.`},{lines:`118-128`,text:`Validate the envelope, the model's JSON content and the allowed severity values; any failure becomes bad_response.`},{lines:`130-134`,text:`Exponential backoff with full jitter: a random delay between 0 and 250 ms × 2^(attempt-1).`},{lines:`141-160`,text:`Global curl init and cleanup around the client's lifetime; exit code 0 only when a valid result was obtained.`}],runNote:`Real runs (GCC 14.4, libcurl 8.14.1, nlohmann/json 3.11.3, from the container to the Windows host). Real Ollama: ok after 1 attempt, 13.23 s, severity=critical, tokens 41+19, reason "Incident Severity" (a weak reason from the 3B model). Unknown model: client_error HTTP 404 {"error":"model 'no-such-model' not found"} after 1 attempt, 0.017 s. Port 9: connect ×3, 0.57 s. Fault server: 503, 503 then ok after 3 attempts, 0.42 s; 429 then ok after 2 attempts, 1.01 s (Retry-After honoured); /slow with 2,000 ms timeout: timeout ×3, 6.51 s; HTML body: bad_response "parse error at line 1, column 1 … last read: '<'"; 400: client_error after 1 attempt, 0.033 s; input with quotes and a newline: ok.`},{id:`flaky-server`,title:`flaky_server.py — reproducible failures for testing clients`,language:`python`,code:`"""Fault-injection server for testing a client's error handling. It imitates Ollama's /api/chat response shape;
every reply here is canned test data, not model output. Paths choose the failure:
  /ok  /fail-twice (503, 503, 200)  /rate-limit (429 + Retry-After: 1, then 200)  /slow (5 s delay)
  /bad-json (200 with a non-JSON body)  /bad-request (400)  /reset (clear counters)"""
import json
import time
from collections import defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

calls = defaultdict(int)
CANNED = {"model": "mock", "done": True, "prompt_eval_count": 40, "eval_count": 12,
          "message": {"role": "assistant", "content": json.dumps({"severity": "critical", "reason": "canned test reply"})}}


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body, headers=()):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        for k, v in headers:
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length", 0)))
        mode = self.path.split("/")[1]
        calls[mode] += 1
        n = calls[mode]
        if mode == "reset":
            calls.clear()
            return self.reply(200, {"reset": True})
        if mode == "fail-twice" and n <= 2:
            return self.reply(503, {"error": "model server overloaded"})
        if mode == "rate-limit" and n == 1:
            return self.reply(429, {"error": "rate limited"}, [("Retry-After", "1")])
        if mode == "slow":
            time.sleep(5)
        if mode == "bad-json":
            return self.reply(200, b"<html>proxy error</html>")
        if mode == "bad-request":
            return self.reply(400, {"error": "invalid request: missing messages"})
        return self.reply(200, CANNED)

    def log_message(self, fmt, *args):
        print(f"{time.strftime('%H:%M:%S')} {self.path} -> {args[1]}", flush=True)


ThreadingHTTPServer(("127.0.0.1", 8199), Handler).serve_forever()`,walkthrough:[{lines:`1-4`,text:`Each URL prefix selects one failure mode; replies are canned test data in Ollama's response shape.`},{lines:`10-12`,text:`Per-path call counters make sequences such as 503, 503, 200 deterministic.`},{lines:`16-24`,text:`A helper sends a status, JSON or raw bytes, and optional headers such as Retry-After.`},{lines:`26-44`,text:`Choose the behaviour from the path and the call count: server errors, rate limiting, delay, an HTML body or a 400.`},{lines:`46-50`,text:`Log each request with its status, so the server's view can be compared with the client's.`}],runNote:`Real server log from the test run: /fail-twice → 503, 503, 200; /rate-limit → 429 at 23:41:30, then 200 at 23:41:31; /slow → 200 at 23:41:36, 23:41:38 and 23:41:41. The client had already timed out each of those three /slow attempts after 2 s, so the server did all the work for nothing.`}],exercises:[{title:`Total deadline`,level:`beginner`,task:`Add a deadline to Options (for example 5 s) and stop retrying when the next attempt could not finish before it. Rerun the /slow test.`,solution:`Track the time left before each attempt and set CURLOPT_TIMEOUT_MS to the smaller of the per-attempt timeout and the remaining budget. The /slow case then ends within 5 s instead of 6.5 s, and callers get a predictable worst case.`},{title:`Circuit breaker`,level:`intermediate`,task:`Add a circuit breaker: after 5 consecutive failures, fail immediately for 30 s, then allow one trial request.`,solution:`Keep a state machine (closed, open, half-open) with a failure counter and an "open until" time. While open, return an error without calling the server. This protects an overloaded model server from retry storms and gives callers fast failures they can handle with a fallback.`},{title:`Streaming`,level:`intermediate`,task:`Set "stream": true and process Ollama's newline-delimited JSON chunks in the write callback, printing tokens as they arrive and measuring time to first token.`,solution:`Buffer bytes until a newline, parse each complete line, and append message.content. Time to first token is the time of the first non-empty content chunk. Timeouts now need care: use a low-speed limit (CURLOPT_LOW_SPEED_LIMIT and CURLOPT_LOW_SPEED_TIME) rather than only a total timeout.`},{title:`Concurrent requests`,level:`advanced`,task:`Classify 100 log lines with 8 worker threads, each with its own LlmClient, and compare throughput with one thread. Then point the same program at a 4-slot server (Day 34).`,solution:`Throughput rises until the server's parallel slots are full; beyond that requests queue and latency grows. Each thread needs its own curl handle; curl_global_init must run before the threads start. Record attempts and error kinds per request to see retries under load.`}],commonMistakes:[`No timeouts at all, so one slow model call blocks a thread forever.`,`Retrying 4xx errors, which can never succeed without changing the request.`,`Retrying immediately and in lockstep, without backoff or jitter.`,`Ignoring Retry-After on 429 and getting rate-limited longer.`,`Building JSON by string concatenation and breaking on quotes or newlines in user text.`,`Treating any HTTP 200 as success without parsing and validating the body.`,`Retrying non-idempotent actions without idempotency keys.`],industryUseCases:[`SDKs for AI APIs, which implement exactly these retry, timeout and error policies.`,`Service meshes and gateways that apply retries and circuit breaking between services.`,`Embedded and desktop C++ products adding cloud AI features with offline fallbacks.`,`Batch pipelines that classify millions of items while respecting provider rate limits.`],interviewQuestions:[{question:`Which errors should an LLM client retry?`,answer:`Transient ones: connection failures, timeouts, 429 rate limits (after Retry-After) and 5xx server errors, with a bounded number of attempts, exponential backoff and jitter. Not 4xx client errors such as 400 or 404, and usually not invalid content, which should be logged and handled.`},{question:`What does a client-side timeout actually do?`,answer:`It stops the client from waiting. The server usually keeps processing: in the test, a 5-second server finished all three requests after the client had timed out each one at 2 seconds. So retries after timeouts can multiply server load, and deadlines should be propagated to the server when possible.`},{question:`Why add jitter to backoff?`,answer:`Without jitter, many clients that failed together retry together, producing synchronised spikes that keep an overloaded service down. Random delays spread retries over time.`},{question:`How do you make a C++ HTTP client safe with libcurl?`,answer:`RAII wrappers for handles and header lists, curl_global_init before threads, one easy handle per thread, CURLOPT_NOSIGNAL, connect and total timeouts, checking both CURLcode and HTTP status, and a JSON library for building and parsing bodies.`}],checkpoint:[`Can you set connect and total timeouts with libcurl and explain their limits?`,`Can you classify HTTP and transport failures and decide which to retry?`,`Can you implement backoff with jitter and honour Retry-After?`,`Can you validate every layer of an LLM response in C++?`],summary:[`A reliable AI client needs timeouts, bounded retries with backoff and jitter, Retry-After handling and error classification.`,`Measured: 503, 503 → ok on the 3rd attempt; 429 → ok after 1 s; 404 and 400 failed fast without retries.`,`A 200 can hide an HTML error page: parse and validate the envelope, the content and the schema.`,`Client timeouts do not cancel server work; the slow server finished all three abandoned requests.`,`Use RAII for libcurl handles and a JSON library for serialisation; test failures with a fault-injection server.`],resources:[{title:`libcurl — Programming tutorial`,url:`https://curl.se/libcurl/c/libcurl-tutorial.html`},{title:`libcurl — CURLOPT_TIMEOUT_MS`,url:`https://curl.se/libcurl/c/CURLOPT_TIMEOUT_MS.html`},{title:`libcurl — CURLINFO_RETRY_AFTER`,url:`https://curl.se/libcurl/c/CURLINFO_RETRY_AFTER.html`},{title:`libcurl — Thread safety`,url:`https://curl.se/libcurl/c/threadsafe.html`},{title:`AWS Builders' Library — Timeouts, retries and backoff with jitter`,url:`https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter`},{title:`Ollama — Chat API`,url:`https://docs.ollama.com/api/chat`}],versionNotes:[`Built with GCC 14.4.0, CMake 3.31.6, libcurl 8.14.1 and nlohmann/json 3.11.3 in a Debian 13 container, calling Ollama 0.40.22 (llama3.2) on the Windows host through host.docker.internal. CURLINFO_RETRY_AFTER needs libcurl 7.66 or later.`]};export{e as default};