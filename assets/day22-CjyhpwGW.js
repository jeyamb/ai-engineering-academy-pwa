var e={day:22,phase:3,title:`Build a Document Chatbot`,tagline:`Phase 3 project: a streaming, citation-checked chatbot that answers follow-up questions from supplied documents, with an HTTP API, a client and tests.`,estimatedMinutes:180,objectives:[`Combine Phase 3 components — provider adapters, grounded prompts, retrieval, streaming and chat history — into one working application.`,`Handle follow-up questions by making retrieval aware of the conversation.`,`Expose the chatbot over HTTP with per-session state and Server-Sent Events, and consume it from a client.`,`Test the system without a real model using fakes, covering refusal, citations, history limits and the API contract.`,`Run the complete system on a real local model and judge its answers critically.`],introduction:'Today you assemble everything from Days 15–21 into **DocBot**, an assistant that answers questions from a folder of documents — here, the on-call runbooks — in a multi-turn conversation.\n\nThe project has five parts:\n\n1. **Models** (`models.py`): a streaming interface with Ollama and Claude adapters (Days 15, 19).\n2. **Retrieval** (`ingest.py`, `retrieve.py`): the Day 20 index with a relevance threshold.\n3. **The bot** (`docbot.py`): grounded prompt with excerpt ids, conversation history, follow-up-aware retrieval, citation checking and refusal (Days 16–20).\n4. **The API** (`app.py`): FastAPI with one bot per session and streamed SSE responses (Days 13, 19).\n5. **Tests and a client** (`test_docbot.py`, `chat_client.py`): fakes for the model, real retrieval, and a terminal client that renders the stream.\n\nThe real end-to-end run on llama3.2 at the end of this lesson answers a deployment question with the right rollback command, handles the follow-up "And who should be paged?" correctly from context, and refuses an out-of-scope question — all through a streaming HTTP API.',whyItExists:`"Chat with your documents" is the most common first production use of LLMs in companies: support knowledge bases, internal wikis, policies, runbooks, product manuals. Building one end to end teaches the integration problems that individual techniques hide: follow-up questions that retrieve nothing on their own, state that must survive across requests, streaming through an API, citations that must be checked, and tests that cannot depend on a non-deterministic model.

A complete, tested project is also what you can show in interviews and portfolios (Day 49): a working system with a clear architecture says more than isolated snippets.`,problemItSolves:`- **Grounded answers from your documents**, with sources the user can check.
- **Natural conversation:** follow-ups ("and who should be paged?") work because retrieval and the prompt include context.
- **Responsiveness:** answers stream token by token through the API.
- **Safety and honesty:** out-of-scope questions are refused without calling the model; mismatched citations are flagged.
- **Maintainability:** provider-agnostic adapters, small modules and tests that run in seconds without a model.`,internalWorking:`#### Request flow

1. The client POSTs \`{session_id, question}\` to \`/v1/chat\`.
2. The API finds or creates the session's \`DocBot\` (in memory here; Redis or a database in production).
3. **Retrieval query:** for follow-ups, the bot prepends the previous question ("Checkout is returning 503… And who should be paged?"), because "And who should be paged?" alone has no useful topic. More advanced systems ask the model to **rewrite** the follow-up into a standalone question.
4. **Retrieve** top-k chunks above the threshold. If none, answer with the fixed refusal sentence and skip the model entirely.
5. **Build messages:** the last \`max_turns\` question/answer pairs (bounded history), then a new user message with \`<excerpt id=…>\` blocks and the question.
6. **Stream** the model's answer to the client as SSE \`data:\` frames while collecting it.
7. **Post-check citations** against the retrieved ids; append a warning if any do not match.
8. **Persist the turn** (question, answer, sources) and send a final \`done\` event carrying the sources, so the UI can render links.

#### Design decisions

- **Excerpts only in the latest message.** Older turns keep only questions and answers, not their excerpts — this bounds token growth. The trade-off: the model cannot re-read old excerpts, so the retrieval query for follow-ups must bring relevant chunks back.
- **Refuse before generation.** A threshold check is cheaper and more reliable than hoping the model refuses.
- **Sources in the done event.** The UI shows exactly which chunks were retrieved, independent of what the model chose to cite.
- **Provider selection by configuration** (\`LLM_PROVIDER\`), so development uses a free local model and production can use a hosted one without code changes.

#### Testing strategy

Model output is non-deterministic and costs money, so unit tests use a **FakeModel** that streams a canned reply and records the messages it was sent. Retrieval is real (fast and deterministic with a fixed index). The tests check behaviour that must hold whatever the model says: refusal without a model call, sources recorded, wrong citations flagged, history window bounded, follow-ups retrieving the right documents, and the HTTP/SSE contract including input validation. Quality of real answers is a separate concern — evaluated with labelled questions (Day 44), not unit tests.

#### Known limitations of this version

- Sessions live in process memory: they are lost on restart and not shared between replicas.
- The "previous question" trick for follow-ups is crude; topic changes can pull in irrelevant chunks.
- No authentication or per-user document permissions (add Day 21 metadata filters).
- No evaluation suite or monitoring yet (Days 36, 44, 46).`,architecture:{overview:`DocBot components and the path of one chat request:`,diagram:`
 chat_client.py / browser
     │ POST /v1/chat {session_id, question}            ▲ SSE: data {text} … event: done {sources}
     v                                                 │
 app.py (FastAPI) ── sessions[session_id] ──> DocBot ──┘
                                               │
              ┌────────────────────────────────┼──────────────────────────────┐
              v                                v                              v
   retrieval_query()                    messages()                     model.stream()
   prev question + question            last N turns +                  OllamaStreaming (local)
              │                         <excerpts> + question           ClaudeStreaming (hosted)
              v                                                               │
   Retriever.search ─ top-k ≥ threshold ─ none ─> "The runbooks do not cover this."
   (index/vectors.npy + chunks.json, built by ingest.py from docs/)           │
                                                                              v
                                              citation check ─> history.append(Turn)`,steps:[`Ingest documents into the index (ingest.py) whenever they change.`,`For each request, load the session bot, build a context-aware retrieval query and retrieve chunks.`,`Refuse early if nothing is relevant; otherwise stream a grounded answer with bounded history.`,`Check citations, store the turn and send the sources in the final SSE event.`]},terminology:[{term:`Session`,definition:`Server-side conversation state identified by a session id; here one DocBot instance with its history.`},{term:`Follow-up question`,definition:`A question that depends on earlier turns ("and who should be paged?") and cannot be answered or retrieved for on its own.`},{term:`Query rewriting`,definition:`Turning a follow-up into a standalone question (by concatenation or by asking a model) before retrieval.`},{term:`Fake / test double`,definition:`A stand-in object (FakeModel) with the same interface as a real dependency, returning controlled output for tests.`},{term:`Contract test`,definition:`A test of an interface's observable behaviour — here the HTTP status codes and SSE event sequence.`},{term:`Provider adapter`,definition:`A class implementing the common streaming interface for one model provider.`}],realWorldExamples:[`Internal "ask the runbooks" bots in incident chat channels, answering with links to the exact runbook section.`,`Customer help-centre assistants that cite the help article they used and hand off to a human when retrieval finds nothing.`,`Onboarding assistants answering new employees' questions from HR and IT policy documents.`,`Field-service assistants that answer technicians' questions from equipment manuals, offline on a laptop with a local model.`],cppBridge:"DocBot is a small **layered service**, organised the way you would structure a C++ application:\n\n- `StreamingChat` is an **abstract interface**; `OllamaStreaming` and `ClaudeStreaming` are implementations chosen at runtime — dependency injection via the constructor, like passing a `std::unique_ptr<IModel>`.\n- `ask()` is a **generator** — conceptually a C++20 coroutine (`std::generator<std::string>`) that yields pieces while keeping its local state.\n- The `sessions` dict is an in-process cache (`std::unordered_map<std::string, Bot>`); like any process-local cache it vanishes on restart and is not shared across instances — the classic reason to move state to an external store.\n- `FakeModel` is a **mock object** as in GoogleMock: it records calls (`calls`) and returns scripted output, letting tests assert on interactions.\n- The tests prove behaviour **independent of the model**, the way you test a network client against a fake server rather than the internet.",implementation:"Build and run DocBot:\n\n1. Copy `docs/`, `ingest.py` and `retrieve.py` from Day 20 and run `python ingest.py`.\n2. Write `models.py` (streaming adapters), `docbot.py` (bot logic), `app.py` (API) and `test_docbot.py` (tests).\n3. Run the tests: `python -m pytest -q test_docbot.py` — all pass without any model.\n4. Start the API: `python -m uvicorn app:app --port 8000` (Ollama running with llama3.2; set `LLM_PROVIDER=claude` plus credentials to use Claude).\n5. Run `python chat_client.py` for a three-turn conversation, or open `http://127.0.0.1:8000/docs` to call the endpoint interactively.\n6. Read every answer critically: is it correct, supported by the cited chunk, and is the citation right?",codeExamples:[{id:`models`,title:`models.py — streaming provider adapters`,language:`python`,code:`"""Streaming chat models behind one interface (Day 15 adapters, now with streaming)."""
import json
from collections.abc import Iterator
from typing import Protocol

import httpx


class StreamingChat(Protocol):
    def stream(self, system: str, messages: list[dict]) -> Iterator[str]: ...


class OllamaStreaming:
    def __init__(self, model: str = "llama3.2", url: str = "http://127.0.0.1:11434"):
        self.model, self.url = model, url

    def stream(self, system: str, messages: list[dict]) -> Iterator[str]:
        body = {"model": self.model, "stream": True, "options": {"temperature": 0},
                "messages": [{"role": "system", "content": system}, *messages]}
        with httpx.stream("POST", f"{self.url}/api/chat", json=body, timeout=120) as r:
            r.raise_for_status()
            for line in r.iter_lines():
                if line:
                    yield json.loads(line)["message"]["content"]


class ClaudeStreaming:
    def __init__(self, model: str = "claude-opus-5-5"):
        import anthropic
        self.client, self.model = anthropic.Anthropic(), model

    def stream(self, system: str, messages: list[dict]) -> Iterator[str]:
        with self.client.messages.stream(model=self.model, max_tokens=2048,
                                         system=system, messages=messages) as s:
            yield from s.text_stream`,walkthrough:[{lines:`9-10`,text:`The single interface the bot depends on: stream text pieces for a system prompt and a message list.`},{lines:`13-24`,text:"Ollama adapter: streaming NDJSON from `/api/chat`, with the system prompt as the first message. `raise_for_status` turns HTTP errors into exceptions the API reports as an error event."},{lines:`27-35`,text:"Claude adapter: `messages.stream` with the system prompt in its own field, yielding from `text_stream`. The SDK import is inside the constructor so the module works without the package when only Ollama is used."}]},{id:`docbot`,title:`docbot.py — retrieval, prompt, history and citation checks`,language:`python`,code:`"""DocBot: a document chatbot = retrieval + grounded prompt + streaming model + chat history."""
import re
from collections.abc import Iterator
from dataclasses import dataclass, field

from models import StreamingChat
from retrieve import Retriever

SYSTEM = """You are an on-call assistant. Answer using only the runbook excerpts in the latest
user message and the earlier conversation. Cite excerpt ids in square brackets, e.g. [disk-full#1].
If the excerpts do not contain the answer, reply exactly: "The runbooks do not cover this." """
NOT_COVERED = "The runbooks do not cover this."


@dataclass
class Turn:
    question: str
    answer: str
    sources: list[str]


@dataclass
class DocBot:
    retriever: Retriever
    model: StreamingChat
    max_turns: int = 3                                   # history window sent to the model
    history: list[Turn] = field(default_factory=list)

    def retrieval_query(self, question: str) -> str:
        """Follow-ups like 'and after that?' need context: prepend the previous question."""
        return f"{self.history[-1].question} {question}" if self.history else question

    def messages(self, question: str, hits) -> list[dict]:
        msgs = []
        for t in self.history[-self.max_turns:]:
            msgs += [{"role": "user", "content": t.question}, {"role": "assistant", "content": t.answer}]
        excerpts = "\\n\\n".join(f'<excerpt id="{c["id"]}">\\n{c["text"]}\\n</excerpt>' for _, c in hits)
        msgs.append({"role": "user", "content": f"<excerpts>\\n{excerpts}\\n</excerpts>\\n\\nQuestion: {question}"})
        return msgs

    def ask(self, question: str) -> Iterator[str]:
        hits = self.retriever.search(self.retrieval_query(question))
        if not hits:
            answer = NOT_COVERED
            yield answer
        else:
            parts = []
            for piece in self.model.stream(SYSTEM, self.messages(question, hits)):
                parts.append(piece)
                yield piece
            answer = "".join(parts)
            retrieved = {c["id"] for _, c in hits}
            bad = [cid for cid in re.findall(r"\\[([\\w.-]+#\\d+)\\]", answer) if cid not in retrieved]
            if bad:
                note = f"\\n[warning: citations not in retrieved excerpts: {', '.join(bad)}]"
                answer += note
                yield note
        self.history.append(Turn(question, answer, [c["id"] for _, c in hits]))`,walkthrough:[{lines:`9-12`,text:`Grounding rules and the exact refusal sentence, shared by the model prompt and the early-refusal path.`},{lines:`15-19`,text:`A Turn records question, answer and the retrieved source ids — useful for the UI, logs and later evaluation.`},{lines:`22-27`,text:"The bot holds its dependencies (retriever, model) and history; `max_turns` bounds how much history is sent."},{lines:`29-31`,text:`Follow-up-aware retrieval: prepend the previous question so "And who should be paged?" still retrieves the checkout runbook.`},{lines:`33-39`,text:`Message assembly: bounded history of plain question/answer pairs, then the new question with its excerpts in tagged blocks.`},{lines:`41-45`,text:`No relevant chunks → refuse without calling the model.`},{lines:`46-50`,text:`Stream pieces to the caller while collecting the full answer.`},{lines:`51-57`,text:`After streaming, check citations against the retrieved ids and stream a warning if any are unknown.`},{lines:`58`,text:`Store the turn, including the case of a refusal (empty sources).`}]},{id:`app`,title:`app.py — the HTTP API with sessions and SSE`,language:`python`,code:`"""HTTP API for DocBot: one bot per session id, answers streamed as Server-Sent Events."""
import json
import os

from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from docbot import DocBot
from models import ClaudeStreaming, OllamaStreaming
from retrieve import Retriever

app = FastAPI(title="DocBot")
retriever = Retriever()
sessions: dict[str, DocBot] = {}                         # use Redis for multiple replicas


def make_model():
    return ClaudeStreaming() if os.environ.get("LLM_PROVIDER") == "claude" else OllamaStreaming()


class ChatIn(BaseModel):
    session_id: str = Field(min_length=1, max_length=64)
    question: str = Field(min_length=1, max_length=2000)


@app.post("/v1/chat")
def chat(body: ChatIn) -> StreamingResponse:
    bot = sessions.setdefault(body.session_id, DocBot(retriever, make_model()))

    def events():
        try:
            for piece in bot.ask(body.question):
                yield f"data: {json.dumps({'text': piece})}\\n\\n"
            yield f"event: done\\ndata: {json.dumps({'sources': bot.history[-1].sources})}\\n\\n"
        except Exception:
            yield 'event: error\\ndata: {"message": "generation failed"}\\n\\n'

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})`,walkthrough:[{lines:`13-15`,text:`One retriever for the whole process (loading the model and index is expensive), and an in-memory session map — fine for one process, replaced by Redis or a database with several replicas.`},{lines:`18-19`,text:`Provider chosen by configuration; tests replace this function with one returning a fake.`},{lines:`22-24`,text:`Validated input (Day 13): empty or oversized session ids and questions are rejected with 422 before any work is done.`},{lines:`29`,text:`Get or create the session's bot.`},{lines:`31-37`,text:"Translate the bot's pieces into SSE frames, end with a `done` event carrying the sources, and report failures in-band as an `error` event (the 200 status is already sent)."}]},{id:`tests`,title:`test_docbot.py — testing behaviour without a model`,language:`python`,code:`import json

import pytest
from fastapi.testclient import TestClient

import app as app_module
from docbot import NOT_COVERED, DocBot
from retrieve import Retriever


class FakeModel:
    """Records what it was sent and streams a canned answer."""
    def __init__(self, reply: str):
        self.reply, self.calls = reply, []

    def stream(self, system, messages):
        self.calls.append(messages)
        yield from self.reply.split(" ")


@pytest.fixture(scope="module")
def retriever():
    return Retriever()


def test_unanswerable_question_never_calls_model(retriever):
    model = FakeModel("should not be used")
    bot = DocBot(retriever, model)
    assert "".join(bot.ask("How do I reset a user's password?")) == NOT_COVERED
    assert model.calls == []


def test_answer_streams_and_records_sources(retriever):
    bot = DocBot(retriever, FakeModel("Expand the volume [disk-full#1]"))
    answer = "".join(bot.ask("What should I do when the disk is almost full?"))
    assert answer.startswith("Expand")
    assert "disk-full#1" in bot.history[-1].sources


def test_wrong_citation_is_flagged(retriever):
    bot = DocBot(retriever, FakeModel("Do something [tls-expiry#0]"))
    answer = "".join(bot.ask("What should I do when the disk is almost full?"))
    assert "warning: citations not in retrieved excerpts: tls-expiry#0" in answer


def test_follow_up_uses_history_and_bounded_window(retriever):
    model = FakeModel("ok [tls-expiry#2]")
    bot = DocBot(retriever, model, max_turns=1)
    for q in ["Who should I page if a certificate expires tomorrow?", "And if it expires in 10 days?",
              "What if renewal keeps failing?"]:
        "".join(bot.ask(q))
    last = model.calls[-1]
    assert len(last) == 3                                # 1 previous turn (2 msgs) + new question
    assert "tls-expiry" in last[-1]["content"]           # follow-up still retrieved TLS excerpts


def test_api_streams_sse_with_sources(retriever, monkeypatch):
    monkeypatch.setattr(app_module, "make_model", lambda: FakeModel("Rotate logs [disk-full#1]"))
    client = TestClient(app_module.app)
    with client.stream("POST", "/v1/chat", json={"session_id": "s1", "question": "disk almost full?"}) as r:
        events = [e for e in r.read().decode().split("\\n\\n") if e]
    assert events[-1].startswith("event: done")
    assert "disk-full#1" in json.loads(events[-1].split("data: ", 1)[1])["sources"]
    assert client.post("/v1/chat", json={"session_id": "", "question": "x"}).status_code == 422`,walkthrough:[{lines:`11-18`,text:`FakeModel implements the streaming interface, records every message list it receives, and streams a canned reply word by word.`},{lines:`21-23`,text:`A module-scoped fixture loads the real retriever once for all tests.`},{lines:`26-30`,text:`Out-of-scope question: the refusal text is returned and the model is never called.`},{lines:`33-43`,text:`A normal answer streams and records the retrieved sources; a citation to a chunk that was not retrieved produces the warning.`},{lines:`46-54`,text:"Three turns with `max_turns=1`: the last call contains exactly one previous turn plus the new question, and the vague follow-up still retrieved TLS excerpts."},{lines:`57-64`,text:"API contract: SSE ends with `done` carrying sources; invalid input returns 422. `monkeypatch` swaps the model factory for the test."}],runNote:"`python -m pytest -q test_docbot.py` → `5 passed` (about 13 s, mostly loading the embedding model)."},{id:`client`,title:`chat_client.py — a streaming terminal client`,language:`python`,code:`"""Terminal client: send questions to the DocBot API and print the streamed answers."""
import json
import sys

import httpx

URL = "http://127.0.0.1:8000/v1/chat"


def ask(session_id: str, question: str) -> None:
    print(f"\\n> {question}")
    with httpx.stream("POST", URL, json={"session_id": session_id, "question": question}, timeout=120) as r:
        event = "message"
        for line in r.iter_lines():
            if line.startswith("event: "):
                event = line.removeprefix("event: ")
            elif line.startswith("data: "):
                data = json.loads(line.removeprefix("data: "))
                if event == "done":
                    print(f"\\n  sources: {data['sources']}")
                elif event == "error":
                    print(f"\\n  error: {data['message']}")
                else:
                    print(data["text"], end="", flush=True)


if __name__ == "__main__":
    session = sys.argv[1] if len(sys.argv) > 1 else "demo"
    for q in ["Checkout is returning 503 errors after a deploy. What should I do?",
              "And who should be paged?",
              "How do I reset a user's password?"]:
        ask(session, q)`,walkthrough:[{lines:`12`,text:`Open a streaming POST request to the API.`},{lines:`13-24`,text:"A minimal SSE parser: remember the current `event:` name, decode each `data:` line as JSON, print text as it arrives, and print sources when the `done` event arrives."},{lines:`27-32`,text:`One session id for all three questions, so the second question is a follow-up of the first.`}],runNote:'Real end-to-end run (uvicorn + llama3.2 via Ollama, temperature 0). Q1 "Checkout is returning 503 errors after a deploy. What should I do?" → listed the three runbook steps including `kubectl rollout undo deployment/checkout -n shop`, cited [checkout-5xx#1]; sources [checkout-5xx#0, #1, #2]. Q2 "And who should be paged?" → "According to excerpt [checkout-5xx#2], the checkout on-call should be paged immediately." — correct, using the conversation context. Q3 "How do I reset a user\'s password?" → "The runbooks do not cover this." with sources []. The Claude adapter was checked inside DocBot against a mock Messages API.'}],exercises:[{title:`Your own documents`,level:`beginner`,task:`Replace the runbooks with 5–10 Markdown files of your own (course notes, a product manual) using # titles and ## sections, re-run ingest.py, and ask ten questions.`,solution:`Recalibrate the threshold (Day 20) for the new corpus by printing best scores for answerable and unanswerable questions. Record which answers were wrong and whether the cause was retrieval or generation.`},{title:`Rewrite follow-ups with the model`,level:`intermediate`,task:'Replace `retrieval_query` with a model call that rewrites the latest question into a standalone question given the last two turns (structured output: `{"standalone_question": str}`). Compare retrieval for five follow-ups.',solution:`Rewriting handles topic switches and pronouns better than concatenation at the cost of one extra (small, fast) model call per turn. Measure recall of the expected chunk for both approaches before deciding.`},{title:`Persistent sessions`,level:`intermediate`,task:`Store sessions in SQLite (session_id, turn index, question, answer, sources) instead of the in-memory dict, and rebuild DocBot history on each request.`,solution:"Load the last `max_turns` turns for the session at the start of the request and insert the new turn after a clean finish. The API becomes stateless, so several replicas can serve the same session."},{title:`Evaluation set`,level:`advanced`,task:`Write 15 questions with expected source chunk ids and key facts, including 3 follow-ups and 3 unanswerable ones. Script a run that reports retrieval recall, refusal accuracy and the share of answers containing each key fact.`,solution:`Separate metrics show where to invest: chunking/threshold (recall), prompt/model (facts), and refusal behaviour. Keep the script as a regression test for future changes (Day 44).`}],commonMistakes:[`Retrieving with the raw follow-up question, which finds nothing relevant for "and who should be paged?".`,`Sending every previous excerpt with every turn, so token usage grows quickly with conversation length.`,`Storing sessions only in process memory in a multi-replica deployment, so users lose context when requests hit another replica.`,`Unit tests that call a real model: slow, flaky, costly and unable to assert exact behaviour.`,`Showing only the model's citations instead of the retrieved sources, hiding retrieval problems from users.`,`Shipping without an evaluation set, so nobody knows whether a prompt or model change made answers better or worse.`],industryUseCases:[`Knowledge-base assistants for support, IT and HR, often the first LLM application a company deploys.`,`Incident-response copilots grounded in runbooks and postmortems.`,`Sales and pre-sales assistants answering from product documentation and security questionnaires.`,`Offline assistants on laptops or edge devices with local models for field engineers.`],interviewQuestions:[{question:`Walk me through the architecture of a document chatbot you built.`,answer:`Ingestion chunks and embeds documents into an index. Each request goes to a FastAPI endpoint that loads session history, builds a context-aware retrieval query, retrieves chunks above a threshold or refuses, streams a grounded answer with excerpt ids through SSE, checks citations, stores the turn and returns the sources. Models sit behind an adapter interface, and tests use fakes.`},{question:`How do you handle follow-up questions in RAG?`,answer:`Retrieval must see the context: concatenate the previous question, or ask a model to rewrite the follow-up into a standalone question, then retrieve. The generation prompt includes a bounded window of previous turns so the model resolves references like "it" or "that service".`},{question:`How do you test an LLM application?`,answer:`Unit-test deterministic behaviour with fake models: refusals, citation checks, history limits, API contracts and error handling. Evaluate model quality separately with labelled datasets and metrics, and run both in CI, with model evaluations on a schedule or before releases.`},{question:`What would you change to take this chatbot to production?`,answer:`External session storage, authentication and per-user document permissions as retrieval filters, query rewriting, an evaluation set and regression checks, monitoring of latency, tokens, cost, refusal rate and feedback, rate limiting, and a hosted or properly served model with fallbacks.`}],checkpoint:[`Can you trace a request through app.py, docbot.py, retrieve.py and models.py?`,`Can you explain why the follow-up question retrieves the right runbook?`,`Can you explain what each of the five tests proves and why none of them needs a model?`,`Can you list the production gaps of this version and how to close them?`],summary:[`DocBot combines adapters, retrieval with a threshold, grounded prompts, bounded history, streaming and citation checks.`,`Follow-ups need context in retrieval (concatenation or rewriting) and a bounded history in the prompt.`,`The API keeps one bot per session and streams SSE events ending with sources.`,`Fakes make behaviour tests fast and deterministic; answer quality needs separate evaluation.`,`The real run answered, followed up and refused correctly — and still needs an evaluation set before anyone relies on it.`],resources:[{title:`FastAPI — Testing`,url:`https://fastapi.tiangolo.com/tutorial/testing/`},{title:`Claude docs — Streaming messages`,url:`https://platform.claude.com/docs/en/build-with-claude/streaming`},{title:`Sentence Transformers documentation`,url:`https://sbert.net/`},{title:`Ollama API documentation`,url:`https://github.com/ollama/ollama/blob/main/docs/api.md`}],versionNotes:[`Real outputs were produced with llama3.2 on Ollama (temperature 0) and all-MiniLM-L6-v2; with other models the wording, and sometimes the correctness, will differ.`]};export{e as default};