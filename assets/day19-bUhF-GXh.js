var e={day:19,phase:3,title:`Streaming and Chat History`,tagline:`Stream tokens as they are generated, relay them to browsers with SSE, and manage conversation state and context limits for a stateless API.`,estimatedMinutes:120,objectives:[`Explain how token streaming works and why it improves perceived latency but not total generation time.`,"Consume a stream with the Anthropic SDK (`messages.stream`, `text_stream`, `get_final_message`) and handle mid-stream errors.",`Relay a model stream to clients with Server-Sent Events from FastAPI, and test it.`,`Keep conversation history for a stateless API and trim it to a token budget without breaking turn order.`,`Choose context-management strategies: sliding window, summarisation, retrieval and prompt caching.`],introduction:`Two things make an LLM feature feel like a conversation instead of a slow form submission.

**Streaming**: models generate one token at a time (Day 5). Without streaming, the user stares at a spinner until the very last token exists. With streaming, text appears as soon as the first tokens are generated — typically within a fraction of a second — and keeps flowing. On a real local model today you will measure the first text arriving after **0.06 s with streaming versus 2.55 s without**, for the same 115-token answer that takes about 2.5 s either way.

**Chat history**: the API is stateless (Day 15). The model remembers nothing between calls; your application stores the conversation and sends the relevant part of it every time. That raises practical questions: where history is stored, how much of it to send, what to do when it exceeds the context window or the budget, and how to keep the message sequence valid (user and assistant turns, tool calls with their results).

By the end of the day you will have the three building blocks of every chat backend: a streaming model call, an SSE endpoint that forwards tokens to a browser, and a session object that manages history within a token budget.`,whyItExists:`Generation is sequential: a 500-token answer at 30 tokens/second takes over 15 seconds. Users abandon interfaces that show nothing for that long, and HTTP intermediaries time out idle connections. Streaming exists so that output can be delivered incrementally, the same way video streams instead of downloading the whole file first.

Chat history management exists because models are stateless functions of their input and have a finite **context window**. Keeping conversation state, deciding what to include, and staying within token and cost budgets are application responsibilities that every chat product has to solve.`,problemItSolves:`- **Perceived latency:** first words in well under a second instead of a long blank wait.
- **Timeouts:** long generations keep the connection active, and SDKs require streaming for very large \`max_tokens\`.
- **Responsiveness controls:** users can stop a generation early (saving output tokens) when they see it going wrong.
- **Coherent conversations:** follow-up questions work because previous turns are sent with each request.
- **Bounded cost and context:** trimming and summarising keep requests within the context window and the budget.`,internalWorking:`#### How streaming works

The provider keeps the HTTP response open and sends **events** as generation proceeds. Claude uses Server-Sent Events: \`message_start\` (metadata), \`content_block_start\`, many \`content_block_delta\` events (each carrying a few characters of text, or partial JSON for tool inputs), \`content_block_stop\`, \`message_delta\` (stop_reason and final usage) and \`message_stop\`. Ollama streams one JSON object per line. The SDK parses events for you: \`stream.text_stream\` yields text pieces, and \`stream.get_final_message()\` assembles the complete Message — the same object \`messages.create\` returns.

Key latency terms:

- **TTFT (time to first token):** queueing + prefill of the whole prompt. Grows with prompt length.
- **Inter-token latency / throughput:** speed of the decode loop (tokens per second).
- **Total time ≈ TTFT + output tokens × time per token.** Streaming changes when the user *sees* output, not how long generation takes.

#### Errors mid-stream

A stream can fail after it has started: the connection drops, or the server sends an error event (e.g. overloaded) with HTTP status 200 already sent. The SDK raises an exception during iteration. Decide what the user sees: keep the partial text, mark it incomplete, offer a retry. Retrying a stream re-generates from the start.

#### Relaying to browsers

Your backend sits between provider and browser. With **SSE**, the server responds with \`Content-Type: text/event-stream\` and writes \`data: ...\\n\\n\` frames; browsers read them with \`EventSource\` (GET only) or \`fetch\` with a stream reader (works with POST). Send an explicit **done** event and an **error** event so the client knows how the stream ended, disable proxy buffering for the route, and set \`Cache-Control: no-cache\`. WebSockets are the alternative when you need two-way messaging (e.g. interrupting or sending while receiving).

#### Conversation state

Each request sends: system prompt + selected history + the new user message. Rules for a valid history:

- It starts with a **user** message; roles alternate (consecutive same-role messages are merged by the Claude API).
- An assistant turn containing **tool_use** must be followed by the user turn with its **tool_result** — never drop one without the other.
- With tools, thinking or compaction, append the assistant's full \`response.content\` (all blocks), not only its text.

#### Context management strategies

1. **Sliding window:** keep the most recent turns that fit a token budget (today's code). Simple; forgets old facts.
2. **Summarisation:** replace old turns with a model-written summary ("Earlier: user is debugging checkout 503s; DB pool exhausted"). Some providers offer server-side **compaction** that does this automatically.
3. **Retrieval:** store old turns or facts and fetch only relevant ones (Days 20–21, 26).
4. **Prompt caching:** history that is resent unchanged is a stable prefix; caching it reduces cost and TTFT for long conversations.

Token counting: a characters÷4 estimate is fine for budgets; use the provider's token counter (Claude: \`messages.count_tokens\`) when you need exact numbers.`,architecture:{overview:`A streaming chat backend with server-side session storage:`,diagram:`
 Browser (fetch stream / EventSource)
     │  POST /v1/ask/stream {session_id, question}
     v
 FastAPI endpoint
     │ load session history (Redis / DB)
     │ window = system + trimmed history + new question   (token budget)
     v
 Provider stream  ── message_start ─ delta ─ delta ─ ... ─ message_stop ──┐
     │                                                                    │
     │ for each text delta:                                               │
     │    yield "data: {\\"text\\": \\"...\\"}\\n\\n"  ──────> browser renders │
     │                                                                    │
     │ on completion: final message (stop_reason, usage)  <───────────────┘
     │    save user + assistant turns to session store
     │    yield "event: done"      (or "event: error" on failure)
     v
 metrics: TTFT, total time, tokens, cost per session`,steps:[`Load the session's stored messages and build a window that fits the token budget.`,`Start a streaming model call and forward each text delta to the client as an SSE frame.`,`On completion, read the final message (stop_reason, usage) and persist both turns.`,`Send a terminal done or error event; record TTFT and total latency.`]},terminology:[{term:`Streaming`,definition:`Delivering model output incrementally as it is generated, instead of one response at the end.`},{term:`Server-Sent Events (SSE)`,definition:`A simple HTTP standard for a server to push a stream of text events (data: ... lines) to a client over one long-lived response.`},{term:`TTFT`,definition:`Time to first token: delay between sending a request and receiving the first generated token; dominated by queueing and prompt prefill.`},{term:`Delta`,definition:`A small incremental piece of output in a stream (text_delta for text, input_json_delta for tool arguments).`},{term:`Context window`,definition:`The maximum number of tokens a model can consider in one request, including history and output.`},{term:`Sliding window`,definition:`Context strategy that sends only the most recent turns that fit within a token budget.`},{term:`Summarisation / compaction`,definition:`Replacing older conversation turns with a condensed summary to save context space.`},{term:`Session store`,definition:`Server-side storage (Redis, a database) for conversation history keyed by session or user.`}],realWorldExamples:[`Chat assistants stream every answer token by token and show a stop button that cancels generation on the server.`,`An IDE assistant streams code suggestions; the editor renders partial output and discards it if the user keeps typing.`,`A support bot keeps the last N turns plus a running summary of the case, so a 2-hour conversation stays within budget.`,`An incident chat channel stores history in Redis with a TTL, so conversations survive backend restarts and scale across replicas.`],cppBridge:"- Streaming is **incremental I/O**: like reading a socket with `recv` in a loop and processing chunks as they arrive instead of waiting for EOF — or a producer/consumer queue where the model produces tokens and the UI consumes them.\n- `text_stream` is an **input iterator / generator**: it yields values lazily; `get_final_message()` is like collecting the range into a container after the fact.\n- SSE framing (`data: ...\\n\\n`) is a **length-free, delimiter-based protocol**, like line-oriented logs; the blank line is the message terminator.\n- The sliding window is a **ring buffer** with a byte budget: newest entries in, oldest out — with an extra invariant that the first element must be a user turn and tool calls must keep their results.\n- The stateless API is like a **pure function**: `answer = f(system, history, question)`. All state lives in your program, so you control persistence, scaling and privacy.",implementation:"Build the streaming and history pieces of a chat backend:\n\n1. `stream_claude.py`: stream a Claude answer, print deltas, read the final message, handle mid-stream errors.\n2. `stream_local.py`: measure TTFT and total time with and without streaming on Ollama.\n3. `chat_session.py`: a session object that stores turns and returns a window within a token budget, always starting with a user message.\n4. `sse_api.py` + `test_sse_api.py`: a FastAPI endpoint that relays a token stream as SSE with done/error events, tested with TestClient.\n5. Combine them (exercise 3): stream a real model through the SSE endpoint and persist the turns into the session.",codeExamples:[{id:`stream-claude`,title:`stream_claude.py — streaming with the Anthropic SDK`,language:`python`,code:`import anthropic

client = anthropic.Anthropic()

try:
    with client.messages.stream(
        model="claude-opus-5-5",
        max_tokens=2048,
        system="You are an SRE assistant.",
        messages=[{"role": "user", "content": "Explain what a readiness probe does, in three sentences."}],
    ) as stream:
        for text in stream.text_stream:          # text deltas as they are generated
            print(text, end="", flush=True)
        final = stream.get_final_message()       # the complete Message, as messages.create returns
except anthropic.APIConnectionError:
    print("\\n[connection lost mid-stream - show what arrived and offer a retry]")
except anthropic.APIStatusError as e:            # includes an error event sent mid-stream
    print(f"\\n[API error: {e.status_code}]")
else:
    print(f"\\n\\nstop_reason={final.stop_reason} output_tokens={final.usage.output_tokens}")`,walkthrough:[{lines:`6-11`,text:"`messages.stream` takes the same arguments as `messages.create` and is used as a context manager, which guarantees the HTTP connection is closed even if you stop early."},{lines:`12-13`,text:"`text_stream` yields text pieces as they arrive. `flush=True` makes each piece appear immediately in the terminal."},{lines:`14`,text:"`get_final_message()` returns the complete Message (content blocks, stop_reason, usage) — use it for logging, history and cost tracking."},{lines:`15-18`,text:"Errors can happen before or during streaming. An error event sent mid-stream surfaces as `APIStatusError` even though the HTTP status was 200; decide whether to keep the partial text."},{lines:`19-20`,text:`Only after a clean finish do we trust stop_reason and usage.`}],runNote:"Needs Claude credentials. Verified with anthropic 2.20 against a local mock server that emits the real SSE event sequence (message_start … content_block_delta … message_stop): text printed incrementally, then `stop_reason=end_turn output_tokens=12`."},{id:`stream-local`,title:`stream_local.py — measuring TTFT with and without streaming`,language:`python`,code:`"""Measure time-to-first-token (TTFT) vs total time on a local model with streaming."""
import json
import time

import httpx

QUESTION = "Explain what a Kubernetes readiness probe does, in about 120 words."


def run(stream: bool) -> None:
    body = {"model": "llama3.2", "stream": stream, "options": {"temperature": 0},
            "messages": [{"role": "user", "content": QUESTION}]}
    t0 = time.perf_counter()
    first = None
    chunks = 0
    with httpx.stream("POST", "http://127.0.0.1:11434/api/chat", json=body, timeout=120) as r:
        for line in r.iter_lines():               # Ollama streams one JSON object per line
            if not line:
                continue
            part = json.loads(line)
            if part["message"]["content"] and first is None:
                first = time.perf_counter() - t0
            chunks += 1
            if part.get("done"):
                tokens = part["eval_count"]
    total = time.perf_counter() - t0
    print(f"stream={stream!s:5} first text after {first:.2f}s, complete after {total:.2f}s, "
          f"{tokens} tokens, {chunks} chunk(s)")


run(stream=False)
run(stream=True)`,walkthrough:[{lines:`11-12`,text:"Same request both times; only the `stream` flag changes."},{lines:`16-17`,text:"`httpx.stream` reads the response incrementally. Ollama sends one JSON object per line (NDJSON) when streaming, and a single object when not."},{lines:`21-22`,text:`TTFT is measured when the first non-empty text arrives.`},{lines:`24-25`,text:"The last object has `done: true` and the token count."}],runNote:"Real runs on a GTX 1650 laptop (llama3.2, model already loaded), identical across two runs: `stream=False first text after 2.55s, complete after 2.56s, 115 tokens, 1 chunk(s)` and `stream=True first text after 0.06s, complete after 2.49s, 115 tokens, 115 chunk(s)`. The first non-streaming run was slower (3.39 s) — warm-up effects are why you measure more than once."},{id:`chat-session`,title:`chat_session.py — history within a token budget`,language:`python`,code:`"""Conversation state for a stateless API: keep history, trim it to a token budget."""
from dataclasses import dataclass, field


def estimate_tokens(text: str) -> int:
    return max(1, len(text) // 4)       # rough rule of thumb; use the provider's counter for billing


@dataclass
class ChatSession:
    system: str
    budget_tokens: int = 2000            # what we allow for history, not the model's full window
    messages: list[dict] = field(default_factory=list)

    def add(self, role: str, content: str) -> None:
        self.messages.append({"role": role, "content": content})

    def window(self) -> list[dict]:
        """Most recent turns that fit the budget, always starting with a user message."""
        kept, used = [], estimate_tokens(self.system)
        for msg in reversed(self.messages):
            cost = estimate_tokens(msg["content"])
            if used + cost > self.budget_tokens:
                break
            kept.append(msg)
            used += cost
        kept.reverse()
        while kept and kept[0]["role"] != "user":   # never start with an orphan assistant turn
            kept.pop(0)
        return kept


if __name__ == "__main__":
    s = ChatSession(system="You are an SRE assistant.", budget_tokens=60)
    for i in range(1, 6):
        s.add("user", f"Question {i}: " + "details " * 10)
        s.add("assistant", f"Answer {i}: " + "explanation " * 8)
    w = s.window()
    print(len(s.messages), "stored,", len(w), "sent:", [m["content"].split(":")[0] for m in w])`,walkthrough:[{lines:`5-6`,text:`A cheap estimate (about 4 characters per token for English). Good enough for budgeting; use the provider's counter for exact numbers.`},{lines:`9-13`,text:"The session stores the full history; `budget_tokens` limits how much is sent, which is usually far less than the model's context window — cost and latency grow with every token resent."},{lines:`18-26`,text:`Walk backwards from the newest message, keeping turns while they fit the budget (the system prompt counts too).`},{lines:`27-30`,text:`Restore chronological order and drop leading assistant turns, so the window always starts with a user message. With tools you would also keep each tool_use together with its tool_result.`},{lines:`33-39`,text:`Five question/answer pairs with a 60-token budget: system ≈6, Answer 5 ≈26, Question 5 ≈23 tokens fit; the next would exceed the budget.`}],runNote:"Output: `10 stored, 2 sent: ['Question 5', 'Answer 5']`."},{id:`sse-api`,title:`sse_api.py — relaying a stream to browsers with SSE`,language:`python`,code:`"""Stream model output to a browser with Server-Sent Events (SSE) from FastAPI."""
import json
from collections.abc import Iterator

from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

app = FastAPI()


class Ask(BaseModel):
    question: str


def fake_model_stream(question: str) -> Iterator[str]:
    """Stand-in for stream.text_stream; replace with a real provider call."""
    for word in f"You asked: {question}".split():
        yield word + " "


def sse(question: str) -> Iterator[str]:
    try:
        for text in fake_model_stream(question):
            yield f"data: {json.dumps({'text': text})}\\n\\n"
        yield "event: done\\ndata: {}\\n\\n"
    except Exception:
        yield "event: error\\ndata: {\\"message\\": \\"generation failed\\"}\\n\\n"


@app.post("/v1/ask/stream")
def ask_stream(body: Ask) -> StreamingResponse:
    return StreamingResponse(sse(body.question), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache"})`,walkthrough:[{lines:`16-19`,text:"A fake token generator so the endpoint can be tested offline. In production, iterate `stream.text_stream` from a provider instead."},{lines:`22-26`,text:"Each piece becomes an SSE frame: `data: <json>` followed by a blank line. JSON-encoding the text keeps newlines and quotes safe inside the frame. A final `done` event tells the client the answer is complete."},{lines:`27-28`,text:`Once streaming has started the HTTP status (200) is already sent, so failures must be reported **in-band** as an error event.`},{lines:`31-34`,text:"`StreamingResponse` sends whatever the generator yields as it yields it. `Cache-Control: no-cache` discourages intermediaries from buffering or caching the stream."}]},{id:`sse-test`,title:`test_sse_api.py — testing a streaming endpoint`,language:`python`,code:`import json

from fastapi.testclient import TestClient

from sse_api import app


def test_stream_sends_text_events_then_done():
    with TestClient(app).stream("POST", "/v1/ask/stream", json={"question": "is db up?"}) as r:
        assert r.headers["content-type"].startswith("text/event-stream")
        events = [e for e in r.read().decode().split("\\n\\n") if e]
    texts = [json.loads(e.removeprefix("data: "))["text"] for e in events if e.startswith("data: ")]
    assert "".join(texts).strip() == "You asked: is db up?"
    assert events[-1].startswith("event: done")`,walkthrough:[{lines:`9-11`,text:"`TestClient.stream` opens the streaming response; we check the content type and split the body into SSE events on blank lines."},{lines:`12-13`,text:`Reassemble the text from the data events and compare it with the expected answer.`},{lines:`14`,text:"The last event must be the explicit `done` marker."}],runNote:"`python -m pytest -q test_sse_api.py` → 1 passed."}],exercises:[{title:`Feel the difference`,level:`beginner`,task:`Run stream_local.py three times and record TTFT and total time. Then ask for about 400 words instead of 120 and run again.`,solution:`TTFT with streaming stays tiny; total time grows roughly in proportion to output tokens; without streaming the first text arrives only at the end. Longer answers make streaming more valuable.`},{title:`Exact token counts`,level:`intermediate`,task:"Replace `estimate_tokens` with a call to `client.messages.count_tokens(model=..., system=..., messages=...)` when an API key is available, and compare its result with the estimate on a few messages.",solution:`Wrap the counter in a function that falls back to the estimate when no key is configured. Expect the 4-characters-per-token rule to be off by tens of percent for code, non-English text and numbers; use exact counts for billing and hard limits.`},{title:`Real streaming chat endpoint`,level:`intermediate`,task:"Replace `fake_model_stream` with a provider stream (Ollama streaming or Claude `messages.stream`), keep a dict of ChatSession objects by `session_id`, and save the user and assistant turns after each completed stream.",solution:`Accumulate the yielded text while streaming and append it to the session only after a clean finish (or mark it incomplete on error). For multiple replicas, move the session dict to Redis.`},{title:`Summarising window`,level:`advanced`,task:`Extend ChatSession so that when trimming drops turns, it asks the model for a 3-sentence summary of the dropped turns and prepends it (as part of the system prompt or first user message).`,hint:`Cache the summary and only refresh it when more turns are dropped.`,solution:`Track the index of the oldest kept message; when it advances, summarise the newly dropped segment together with the previous summary. Evaluate on long conversations: facts from early turns should survive in the summary.`}],commonMistakes:[`Thinking streaming makes generation faster — it improves when the user sees output, not the total time.`,`Buffering the whole stream in a proxy or framework (nginx, middleware), which silently turns streaming back into a single delayed response.`,`No terminal done/error event, so the client cannot tell a finished answer from a dropped connection.`,`Sending the entire unbounded history every turn, until requests fail at the context limit and costs explode.`,`Trimming history in a way that leaves an assistant turn first or separates a tool_use from its tool_result, producing invalid requests.`,`Saving partial output from a failed stream as if it were a complete assistant message.`],industryUseCases:[`Every major chat product streams responses and supports stopping generation.`,`Customer-support and sales assistants keep per-customer session state with summaries of long histories.`,`Voice assistants stream text into text-to-speech so speech starts before the answer is complete.`,`Platform teams track TTFT and tokens per second as core LLM service-level indicators (Day 36).`],interviewQuestions:[{question:`What does streaming improve and what does it not?`,answer:`It reduces time to first visible output and keeps long connections active, improving perceived latency and UX. It does not reduce total generation time or cost; total time is still roughly TTFT plus output tokens times the per-token decode time.`},{question:`How would you implement chat memory for a stateless LLM API?`,answer:`Store history server-side per session, and for each request send the system prompt plus a window of recent turns within a token budget, keeping the sequence valid. For long conversations add summaries of older turns or retrieval of relevant facts, and use prompt caching for the stable prefix.`},{question:`How do you handle an error that happens halfway through a stream?`,answer:`The HTTP status is already 200, so signal it in-band with an error event, keep or discard the partial text deliberately (never store it as a complete answer), log the request id, and let the user retry, which regenerates from the start.`},{question:`Why might a streaming endpoint behave like a non-streaming one in production?`,answer:`Something between server and client buffers the response: a reverse proxy, a gzip middleware, a load balancer or the framework. Disable buffering for the route, avoid compressing event streams, and test through the real network path.`}],checkpoint:[`Can you name the Claude stream event types and what each carries?`,`Can you explain TTFT and why it grows with prompt length?`,`Can you write an SSE frame and say how a client knows the stream ended?`,`Can you trim history to a budget without producing an invalid message sequence?`],summary:[`Streaming sends tokens as they are generated: first text in ~0.06 s instead of ~2.5 s in our local test, same total time.`,"Anthropic SDK: `messages.stream` → `text_stream` for deltas, `get_final_message()` for the complete Message; handle mid-stream errors.",`Relay to browsers with SSE frames plus explicit done/error events; avoid buffering proxies.`,`The API is stateless: store history yourself and send a valid, budgeted window each turn.`,`Context strategies: sliding window, summaries/compaction, retrieval and prompt caching.`],resources:[{title:`Claude docs — Streaming messages`,url:`https://platform.claude.com/docs/en/build-with-claude/streaming`},{title:`Claude docs — Context windows`,url:`https://platform.claude.com/docs/en/build-with-claude/context-windows`},{title:`Claude docs — Token counting`,url:`https://platform.claude.com/docs/en/build-with-claude/token-counting`},{title:`MDN — Using server-sent events`,url:`https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events`},{title:`FastAPI — Custom responses (StreamingResponse)`,url:`https://fastapi.tiangolo.com/advanced/custom-response/`}],versionNotes:[`Timings were measured with llama3.2 on a GTX 1650 laptop via Ollama; hosted models have different TTFT and throughput.`,`Server-side compaction for long conversations is a beta Claude API feature at the time of writing; check the docs before relying on it.`]};export{e as default};