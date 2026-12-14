var e={day:26,phase:4,title:`Memory and State`,tagline:`Short-term memory that fits the context window, long-term memory that survives across sessions, and durable checkpoints that let an agent resume after a crash without repeating work.`,estimatedMinutes:150,objectives:[`Distinguish short-term (in-context) memory, long-term (persistent) memory and run state (checkpoints).`,`Bound a conversation with a token budget and a rolling summary, and recognise what summaries lose.`,`Store and recall long-term facts in SQLite with embeddings, behind an explicit write policy.`,`Checkpoint an agent run after every step and resume it in a new process after a crash.`,`Explain the interaction between checkpoints and side effects, and why idempotency still matters.`],introduction:`A model has no memory of its own: each API call sees only what you send. Everything an agent "remembers" is something your code stored and chose to send again. Today you build the three kinds of memory a production agent needs:

1. **Short-term memory** — the working conversation. It must fit the context window and a cost budget, so older turns are folded into a **rolling summary** once a token limit is exceeded, while the latest turns stay verbatim.
2. **Long-term memory** — facts that outlive a session: what changed in a service, who owns it, a user's preferences. They are stored in SQLite with an embedding per fact, recalled by similarity in a later session, and protected by a **write policy**: only facts that came from tools or the user are stored, never the model's guesses.
3. **Run state** — where a multi-step job is. After every step the agent saves a **checkpoint**; if the process dies, a new process resumes from the last checkpoint instead of starting again.

The real runs are instructive. Long-term recall in a new process found the deploy and the owner for "Checkout errors are back" (scores 0.579 and 0.437) and nothing for a weather question. The rolling summary written by llama3.2 kept the error rate, the rollback and the incident commander — but **dropped the root cause** (the v2.3.1 deploy that removed the retry). And a run killed after step 2 resumed at step 3 in a new process, executing each tool exactly once.`,whyItExists:`Agents work across many steps, sessions and sometimes days. Without short-term memory management, long conversations overflow the context window or become slow and expensive. Without long-term memory, every session starts from zero and users repeat themselves. Without checkpoints, a crash, deploy or timeout in step 9 of 10 throws away all the work — and re-running it may repeat side effects.

Memory and state are therefore infrastructure, not prompt tricks: they decide what the model sees, what survives restarts and what can be audited later.`,problemItSolves:`- **Context limits and cost:** bounded short-term memory keeps each request small.
- **Continuity across sessions:** long-term facts are recalled when relevant, not pasted in every time.
- **Memory pollution:** a write policy keeps speculation out of the store.
- **Crash recovery:** checkpoints let long runs resume where they stopped.
- **Auditability:** stored facts and checkpoints show what the agent knew and did at each step.`,internalWorking:`#### Short-term memory

The buffer keeps turns verbatim until their approximate size exceeds \`max_tokens\`. Then everything except the last \`keep_last\` turns is passed, with the previous summary, to a summariser, and the result is placed in the system prompt. Costs: one extra model call per fold, and **lossy compression** — the summariser decides what matters, and small models drop details. Mitigations: tell the summariser what to keep (names, versions, decisions, causes), store key facts separately in long-term memory, and keep more recent turns verbatim. Hosted APIs also offer server-side context management (for example compaction on the Claude API), which follows the same idea.

#### Long-term memory

Each fact is a row: text, source, timestamp and an embedding stored as a BLOB. Recall embeds the query, computes cosine similarity (a dot product of normalised vectors) against all facts and returns the top-k above a threshold — the Day 20 retrieval pattern applied to memories. With thousands of facts you would use a vector index (Day 21). Important properties:

- **Write policy:** decide what may be stored. Here only sources starting with \`tool:\` or \`user:\` are accepted; model speculation is refused.
- **Provenance:** keep the source with every fact, so answers can say where a memory came from.
- **Forgetting:** facts go stale (a version, an owner) and users may ask for deletion — provide \`forget\` and expiry.
- **Scope:** in multi-user systems memories must be partitioned per user or tenant, exactly like retrieval permissions.

#### Checkpoints

The run's state (plan, results so far, report) is serialised to JSON and written in one transaction after every step, keyed by \`(run_id, step)\`. On start, the runner loads the latest checkpoint: \`done\` returns the stored result; \`running\` continues from the next step. This is the same idea as durable-execution engines and graph frameworks that persist agent state between nodes.

**The gap:** if the process dies *after* a tool acted but *before* the checkpoint is written, that step runs again on resume. Checkpoints give at-least-once execution, so write tools still need idempotency keys (Day 25) to make the effect happen once.`,architecture:{overview:`Three stores with different lifetimes feed each model call.`,diagram:`
              ┌─────────────── one model request ───────────────┐
              │ system prompt + summary + recalled facts         │
              │ + last N turns + new user message                │
              └───────▲───────────────▲──────────────▲───────────┘
                      │               │              │
   short-term  ───────┘               │              │
   (in memory: turns, rolling summary; lifetime = session)
                                      │              │
   long-term   SQLite facts(text, source, created, vec)
   (recall by similarity ≥ threshold; write policy; lifetime = months)
                                                     │
   run state   SQLite checkpoints(run_id, step, status, state JSON)
   (save after every step; resume from latest; lifetime = one job)`,steps:[`Before each model call, assemble the system prompt, summary, relevant long-term facts and recent turns.`,`After each turn, add it to short-term memory, folding old turns into the summary if over budget.`,`Store confirmed facts from tools or users in long-term memory with their source.`,`After each agent step, write a checkpoint; on start, resume from the latest one.`]},terminology:[{term:`Short-term memory`,definition:`The conversation context sent with each request, bounded by a token budget.`},{term:`Rolling summary`,definition:`A model-written summary that replaces older turns once the buffer exceeds its budget; lossy by nature.`},{term:`Long-term memory`,definition:`Facts persisted outside the model and recalled in later sessions, usually by similarity search.`},{term:`Write policy`,definition:`Rules for what may be stored in long-term memory, such as only tool results and user statements.`},{term:`Provenance`,definition:`The recorded source of a memory, used for trust decisions and citations.`},{term:`Checkpoint`,definition:`A durable snapshot of a run's state after a step, used to resume after failure.`},{term:`At-least-once execution`,definition:`A guarantee that each step runs one or more times; repeats are possible after a crash, so effects must be idempotent.`}],realWorldExamples:[`Assistants that remember user preferences and project facts across chats, with controls to view and delete memories.`,`Support agents that recall a customer's previous tickets before answering a new one.`,`Long-running research or data-migration agents that checkpoint progress and resume after deploys.`,`Coding agents that summarise earlier parts of a long session to stay within the context window.`],cppBridge:"These are familiar persistence problems:\n\n- Short-term memory is a **bounded buffer with compaction**, like a log that rolls older entries into a summary record — except that the compaction here is lossy and done by a model.\n- Long-term facts store the embedding as a BLOB: `vec.tobytes()` is the same as writing a `float[384]` with `memcpy`, and `np.frombuffer` is the cast back. The byte order and dtype must match, exactly as with any binary serialisation.\n- A checkpoint is **write-ahead state persistence**: commit the state after each step inside a transaction (`with self.db:`), like fsync-ing a journal record before acknowledging.\n- `os._exit(1)` simulates a hard kill: no destructors, no `atexit`, no buffered output flushed — which is why the demo prints with `flush=True`. In C++ terms it is `_exit` rather than `exit`.\n- Resume logic is **crash-recovery replay**: load the last committed state and continue, accepting that the last uncommitted step may run again.",implementation:"Build the three memories:\n\n1. Copy `llm.py` (Day 24) and `sre_tools.py` (Day 23) into a new folder.\n2. Write `memory.py` with `ShortTermMemory` and `LongTermMemory`.\n3. Run `python demo_memory.py store`, then `python demo_memory.py recall` — a separate process — and check which facts are recalled for each question.\n4. Run `python demo_memory.py short` and read the summary critically: which facts survived?\n5. Write `checkpoint.py` and `demo_checkpoint.py`. Run `start` (it crashes after step 2), then `resume` twice, and inspect `executions.log`.\n6. Run the tests: `python -m pytest -q test_state.py`.",codeExamples:[{id:`memory`,title:`memory.py — short-term buffer with summary, long-term facts in SQLite`,language:`python`,code:`"""Short-term memory (bounded buffer + rolling summary) and long-term memory (SQLite + embeddings)."""
import sqlite3
import time
from dataclasses import dataclass, field
from typing import Callable

import numpy as np


def approx_tokens(text: str) -> int:
    return max(1, len(text) // 4)                       # rough: ~4 characters per token


@dataclass
class ShortTermMemory:
    summarize: Callable[[str, list[dict]], str]         # (old summary, old turns) -> new summary
    max_tokens: int = 300
    keep_last: int = 4
    summary: str = ""
    turns: list[dict] = field(default_factory=list)

    def add(self, role: str, content: str) -> None:
        self.turns.append({"role": role, "content": content})
        size = sum(approx_tokens(t["content"]) for t in self.turns)
        if size > self.max_tokens and len(self.turns) > self.keep_last:
            old, self.turns = self.turns[:-self.keep_last], self.turns[-self.keep_last:]
            self.summary = self.summarize(self.summary, old)

    def messages(self, system: str) -> list[dict]:
        if self.summary:
            system += f"\\n\\nSummary of the earlier conversation:\\n{self.summary}"
        return [{"role": "system", "content": system}, *self.turns]


class LongTermMemory:
    def __init__(self, path: str, embed: Callable[[str], np.ndarray]):
        self.db, self.embed = sqlite3.connect(path), embed
        self.db.execute("CREATE TABLE IF NOT EXISTS facts (id INTEGER PRIMARY KEY, text TEXT UNIQUE, "
                        "source TEXT NOT NULL, created REAL NOT NULL, vec BLOB NOT NULL)")

    def remember(self, text: str, source: str) -> None:
        if not source.startswith(("tool:", "user:")):    # write policy: no model speculation
            raise ValueError(f"refusing to store a fact from '{source}'")
        vec = self.embed(text).astype(np.float32)
        self.db.execute("INSERT OR IGNORE INTO facts (text, source, created, vec) VALUES (?, ?, ?, ?)",
                        (text, source, time.time(), vec.tobytes()))
        self.db.commit()

    def recall(self, query: str, k: int = 3, min_score: float = 0.3) -> list[tuple[float, str, str]]:
        q = self.embed(query).astype(np.float32)
        rows = self.db.execute("SELECT text, source, vec FROM facts").fetchall()
        scored = sorted(((float(np.frombuffer(v, dtype=np.float32) @ q), t, s) for t, s, v in rows),
                        reverse=True)
        return [r for r in scored[:k] if r[0] >= min_score]

    def forget(self, text: str) -> None:
        self.db.execute("DELETE FROM facts WHERE text = ?", (text,))
        self.db.commit()`,walkthrough:[{lines:`10-11`,text:`A rough token estimate (about four characters per token) is enough for budgeting; use the provider's token counter when you need precision.`},{lines:`14-20`,text:`Short-term memory holds the summariser function, the budget, how many recent turns stay verbatim, the summary and the turns.`},{lines:`22-27`,text:"After adding a turn, fold all but the last `keep_last` turns into the summary when the budget is exceeded."},{lines:`29-32`,text:`Build the messages for the next request: the summary goes into the system prompt, recent turns follow verbatim.`},{lines:`35-39`,text:`Long-term memory is one SQLite table: text (unique), source, creation time and the embedding as a BLOB.`},{lines:`41-47`,text:`The write policy refuses anything not from a tool or the user; accepted facts are embedded and inserted once.`},{lines:`49-54`,text:"Recall: embed the query, score every fact by dot product (cosine for normalised vectors), return the top-k above `min_score`."},{lines:`56-58`,text:`Forgetting is a first-class operation for stale facts and deletion requests.`}]},{id:`demo-memory`,title:`demo_memory.py — store in one process, recall in another, summarise a conversation`,language:`python`,code:`"""Session 1 stores facts; session 2 (a new process) recalls them; then short-term summarisation."""
import os
import sys

from llm import chat
from memory import LongTermMemory, ShortTermMemory


def open_ltm() -> LongTermMemory:
    os.environ.setdefault("HF_HUB_OFFLINE", "1")        # use the cached embedding model
    from sentence_transformers import SentenceTransformer
    model = SentenceTransformer("all-MiniLM-L6-v2")
    return LongTermMemory("memory.db", lambda t: model.encode(t, normalize_embeddings=True))


if sys.argv[1] == "store":
    ltm = open_ltm()
    ltm.remember("checkout v2.3.1 deployed 11:58 removed the retry on the payment client", "tool:get_recent_deploys")
    ltm.remember("checkout is owned by team-payments; page them for checkout incidents", "tool:get_owner")
    ltm.remember("db-1 disk usage reached 91% on 2026-12-13", "tool:list_alerts")
    ltm.remember("the user prefers short answers with bullet points", "user:settings")
    try:
        ltm.remember("checkout probably fails because of network issues", "model:guess")
    except ValueError as e:
        print("write policy:", e)

elif sys.argv[1] == "recall":
    ltm = open_ltm()
    for q in ("Checkout errors are back. Anything I should know from before?", "What is the weather in Chennai?"):
        hits = ltm.recall(q)
        print(f"Q: {q}")
        for score, text, source in hits:
            print(f"  {score:.3f} [{source}] {text}")
        if not hits:
            print("  (no memory above threshold)")
    q = "Checkout errors are back. Anything I should know from before?"
    facts = "\\n".join(f"- {t} ({s})" for _, t, s in ltm.recall(q))
    print("answer:", chat([{"role": "system", "content": "Known facts from earlier sessions:\\n" + facts},
                           {"role": "user", "content": q}])["content"])

elif sys.argv[1] == "short":
    calls = []

    def summarize(old: str, turns: list[dict]) -> str:
        calls.append(len(turns))
        text = "\\n".join(f"{t['role']}: {t['content']}" for t in turns)
        return chat([{"role": "user", "content": f"Previous summary: {old or 'none'}\\nNew turns:\\n{text}\\n\\n"
                      "Update the summary in at most 3 short bullet points. Keep names, versions and decisions."}])["content"]

    stm = ShortTermMemory(summarize, max_tokens=60, keep_last=2)
    for role, content in [
        ("user", "Checkout is failing for about 38% of requests since 12:01."),
        ("assistant", "A deploy of checkout v2.3.1 happened at 11:58 and removed the payment client retry."),
        ("user", "OK. We decided to roll back to v2.3.0. I am the incident commander, Priya."),
        ("assistant", "Understood. Rollback to v2.3.0 is the plan; team-payments should be paged."),
        ("user", "Rollback finished at 12:20 and the error rate is back to 0.2%."),
        ("assistant", "Good. Next step is a postmortem and restoring the retry with a test."),
    ]:
        stm.add(role, content)
    msgs = stm.messages("You are the incident assistant.")
    print(f"summaries made: {len(calls)} (turns folded each time: {calls})")
    print(f"turns kept: {len(stm.turns)}; system prompt:\\n{msgs[0]['content']}")`,walkthrough:[{lines:`9-13`,text:`Load the cached embedding model only for the long-term commands, and open the memory database.`},{lines:`16-25`,text:`Session 1 stores four facts with their sources; a model guess is refused by the write policy.`},{lines:`27-39`,text:`Session 2, a new process: recall for two questions, then answer the first one with recalled facts in the system prompt.`},{lines:`41-48`,text:`The summariser asks llama3.2 to update the summary and explicitly to keep names, versions and decisions.`},{lines:`50-62`,text:`Six turns with a tight 60-token budget, keeping the last two verbatim; print how many folds happened and the resulting system prompt.`}],runNote:`Real runs (all-MiniLM-L6-v2, llama3.2, temperature 0). store: "write policy: refusing to store a fact from 'model:guess'". recall: for "Checkout errors are back…" → 0.579 deploy fact, 0.437 owner fact; for "What is the weather in Chennai?" → no memory above threshold. The answer listed the v2.3.1 deploy, the removed retry and team-payments. short: 2 folds of 2 turns each; summary "• Checkout is failing for approximately 38% of requests since 12:01. • Rolled back to v2.3.0 to address issue; team-payments should be paged. • Issue is currently being monitored by Priya, incident commander." — the root cause (v2.3.1 removed the retry) was lost despite the instruction.`},{id:`checkpoint`,title:`checkpoint.py — save after every step, resume after a crash`,language:`python`,code:`"""Durable agent runs: save state after every step in SQLite, resume after a crash."""
import json
import os
import sqlite3
import time
from typing import Callable


class CheckpointStore:
    def __init__(self, path: str):
        self.db = sqlite3.connect(path)
        self.db.execute("CREATE TABLE IF NOT EXISTS checkpoints (run_id TEXT, step INTEGER, status TEXT, "
                        "state TEXT, saved REAL, PRIMARY KEY (run_id, step))")

    def save(self, run_id: str, step: int, status: str, state: dict) -> None:
        with self.db:                                   # one transaction: all or nothing
            self.db.execute("INSERT OR REPLACE INTO checkpoints VALUES (?, ?, ?, ?, ?)",
                            (run_id, step, status, json.dumps(state), time.time()))

    def latest(self, run_id: str) -> tuple[int, str, dict] | None:
        row = self.db.execute("SELECT step, status, state FROM checkpoints WHERE run_id = ? "
                              "ORDER BY step DESC LIMIT 1", (run_id,)).fetchone()
        return None if row is None else (row[0], row[1], json.loads(row[2]))


def run(run_id: str, store: CheckpointStore, plan: list[list[str]], tools: dict,
        report: Callable[[list[str]], str], crash_after: int | None = None) -> str:
    cp = store.latest(run_id)
    if cp and cp[1] == "done":
        return cp[2]["report"]                          # finished earlier: no work repeated
    step, state = (cp[0], cp[2]) if cp else (0, {"plan": plan, "results": [], "report": None})
    if cp:
        print(f"[{run_id}] resuming after step {step}")
    while step < len(state["plan"]):
        tool, arg = state["plan"][step]
        state["results"].append(f"{tool}({arg}): {tools[tool](arg)}")
        step += 1
        store.save(run_id, step, "running", state)
        print(f"[{run_id}] step {step} saved: {tool}({arg})", flush=True)
        if step == crash_after:
            print(f"[{run_id}] simulated crash", flush=True)
            os._exit(1)                                 # die without cleanup, like a killed pod
    state["report"] = report(state["results"])
    store.save(run_id, step + 1, "done", state)
    return state["report"]`,walkthrough:[{lines:`9-13`,text:`One table keyed by run id and step; the state is stored as JSON so any serialisable agent state fits.`},{lines:`15-18`,text:`Each save is one transaction: either the whole checkpoint is written or none of it.`},{lines:`20-23`,text:`Load the latest checkpoint of a run, or None for a new run.`},{lines:`28-30`,text:`A finished run returns its stored report — no tool or model call is repeated.`},{lines:`31-33`,text:`Otherwise continue from the saved step and state, or start fresh.`},{lines:`34-42`,text:"Run one step, save immediately, and optionally simulate a hard crash with `os._exit`, which skips all cleanup and buffered output."},{lines:`43-45`,text:`After the last step, write the report and mark the run done.`}]},{id:`demo-checkpoint`,title:`demo_checkpoint.py — crash and resume across processes`,language:`python`,code:`"""python demo_checkpoint.py start   -> crashes after step 2
python demo_checkpoint.py resume  -> continues from step 3 in a new process"""
import sys

from checkpoint import CheckpointStore, run
from llm import chat
from sre_tools import TOOLS


def counted(name):
    def call(arg):
        with open("executions.log", "a") as f:          # count real executions across processes
            f.write(f"{name}({arg})\\n")
        return TOOLS[name](arg) if arg else TOOLS[name]()
    return call


tools = {name: counted(name) for name in TOOLS}
plan = [["list_alerts", ""], ["get_service_health", "checkout"],
        ["get_recent_deploys", "checkout"], ["get_service_health", "search"]]


def report(results: list[str]) -> str:
    return chat([{"role": "user", "content": "Evidence:\\n" + "\\n".join(results) +
                  "\\n\\nIn one sentence, what is the most likely cause of the checkout errors?"}])["content"]


crash = 2 if sys.argv[1] == "start" else None
print("report:", run("incident-42", CheckpointStore("runs.db"), plan, tools, report, crash_after=crash))`,walkthrough:[{lines:`10-15`,text:`Wrap each tool so every real execution is appended to a file — a counter that survives process death.`},{lines:`18-20`,text:`A fixed four-step plan over the Day 23 tools.`},{lines:`23-25`,text:`The final report is one llama3.2 call over the collected evidence.`},{lines:`28-29`,text:"`start` crashes after step 2; `resume` runs to the end, or returns the stored report if the run is already done."}],runNote:'Real run: `start` printed steps 1–2 saved and "simulated crash" (exit code 1). `resume` printed "resuming after step 2", ran steps 3–4 and produced the report. A second `resume` returned the same report immediately. `executions.log` lists exactly four executions: list_alerts, get_service_health(checkout), get_recent_deploys(checkout), get_service_health(search). The llama3.2 report itself was weak: "the most likely cause… is a high error rate of 38%", restating the symptom although the deploy evidence was present. (A first version without `flush=True` lost the crash run\'s printed lines because `os._exit` skips flushing.)'},{id:`state-tests`,title:`test_state.py — memory and resume behaviour without models`,language:`python`,code:`import numpy as np
import pytest

from checkpoint import CheckpointStore, run
from memory import LongTermMemory, ShortTermMemory

VOCAB = ["checkout", "deploy", "retry", "owner", "weather", "disk"]


def fake_embed(text: str) -> np.ndarray:                # bag of words over a tiny vocabulary
    v = np.array([float(w in text.lower()) for w in VOCAB]) + 1e-6
    return v / np.linalg.norm(v)


def test_write_policy_and_recall(tmp_path):
    ltm = LongTermMemory(str(tmp_path / "m.db"), fake_embed)
    ltm.remember("checkout deploy removed retry", "tool:deploys")
    with pytest.raises(ValueError):
        ltm.remember("checkout is probably fine", "model:guess")
    assert ltm.recall("checkout deploy?")[0][1] == "checkout deploy removed retry"
    assert ltm.recall("weather today") == []             # below threshold -> nothing


def test_short_term_folds_old_turns_into_summary():
    stm = ShortTermMemory(lambda old, turns: f"{old}+{len(turns)}", max_tokens=10, keep_last=2)
    for i in range(5):
        stm.add("user", f"message number {i} with some words")
    assert len(stm.turns) == 2 and stm.summary.endswith("+1")
    assert "Summary of the earlier conversation" in stm.messages("sys")[0]["content"]


def test_resume_skips_completed_steps(tmp_path):
    store, calls = CheckpointStore(str(tmp_path / "r.db")), []
    tools = {"t": lambda a: calls.append(a) or a}
    plan = [["t", "a"], ["t", "b"], ["t", "c"]]
    store.save("r1", 2, "running", {"plan": plan, "results": ["t(a): a", "t(b): b"], "report": None})
    assert run("r1", store, plan, tools, report=lambda r: f"{len(r)} results") == "3 results"
    assert calls == ["c"]                                # only the missing step ran
    assert run("r1", store, plan, tools, report=lambda r: "never called") == "3 results"`,walkthrough:[{lines:`7-12`,text:`A fake embedding over a six-word vocabulary makes recall deterministic and fast.`},{lines:`15-21`,text:`The write policy refuses model guesses; recall finds the related fact and returns nothing below the threshold.`},{lines:`24-29`,text:"A fake summariser shows that old turns are folded and only `keep_last` remain."},{lines:`32-39`,text:"Given a checkpoint after step 2, the run executes only step 3; a second run returns the stored report without calling `report`."}],runNote:"`python -m pytest -q test_state.py` → `3 passed` (3.1 s)."}],exercises:[{title:`Memory inspector`,level:`beginner`,task:"Add a `list()` method returning all facts with source and age, and a command `python demo_memory.py list`. Delete the db-1 fact with `forget`.",solution:`Users and operators need to see and delete memories; this is also a privacy requirement in many jurisdictions. Showing the source makes it clear which facts came from tools and which from the user.`},{title:`Keep the cause`,level:`intermediate`,task:'Change the short-term design so that key facts are never lost: before folding, extract facts with structured output (`{"facts": [str]}`) and store them in long-term memory; recall them for each turn.',solution:`Summaries are for flow, facts are for correctness. Extracted facts must still pass the write policy — store only facts stated by the user or tools in the folded turns, with their source.`},{title:`Expiry`,level:`intermediate`,task:"Add an optional `expires` column and ignore expired facts in `recall`. Give deploy facts a 7-day lifetime and preferences none.",solution:"Filter in SQL (`WHERE expires IS NULL OR expires > ?`) before scoring. Stale facts are a common cause of confidently wrong agents."},{title:`Exactly-once effects`,level:`advanced`,task:`Make one plan step a write through the Day 25 gateway. Crash between the tool call and the checkpoint save, resume, and verify that the effect happened once.`,solution:`Derive the idempotency key from run id and step number, not a random value, so the resumed attempt sends the same key and the server returns the stored result. Checkpoints plus idempotent writes give effectively-once behaviour.`}],commonMistakes:[`Sending the entire conversation forever, until requests fail on the context limit or cost explodes.`,`Trusting a model summary to keep every important fact.`,`Storing the model's own guesses as long-term facts, which later come back as "memories".`,`Mixing memories of different users or tenants in one unfiltered store.`,`Checkpointing only at the end of a run, so a crash loses everything.`,`Assuming checkpoints make side effects exactly-once without idempotent tools.`],industryUseCases:[`Personal assistants with user-visible, editable memory.`,`Customer-service platforms that carry case history across channels and sessions.`,`Durable execution platforms running long agent workflows with persisted state.`,`Incident tooling that records facts and decisions during an incident for the postmortem.`],interviewQuestions:[{question:`How do you manage memory for a long-running conversation?`,answer:`Keep recent turns verbatim within a token budget, fold older turns into a rolling summary, extract important facts into a persistent store, and recall relevant facts per turn. Measure what summaries lose and prefer structured fact extraction for anything critical.`},{question:`What risks come with long-term memory in agents?`,answer:`Storing wrong or speculative information, stale facts, privacy and deletion obligations, cross-user leakage and prompt injection persisted into memory. Mitigate with a write policy, provenance, expiry, per-user scoping and user-visible controls.`},{question:`How would you make an agent resumable after a crash?`,answer:`Persist the run state after every step in a transactional store keyed by run id, load the latest checkpoint on start, skip completed steps, and return stored results for finished runs. Make side-effecting tools idempotent because the last step may repeat.`},{question:`Why isn't a checkpoint enough for exactly-once actions?`,answer:`A crash can happen after a tool acted but before the checkpoint was saved, so the step runs again on resume. Idempotency keys derived from the run and step let the external system recognise and ignore the repeat.`}],checkpoint:[`Can you explain the difference between short-term memory, long-term memory and run state, with their lifetimes?`,`Can you explain why the rolling summary lost the root cause and how to prevent it?`,`Can you trace the crash-and-resume run and explain why each tool ran exactly once?`,`Can you describe a write policy and scoping rules for a multi-user memory store?`],summary:[`Models remember nothing; your code decides what is stored and resent.`,`Short-term memory is bounded with a rolling summary, which is lossy — the llama3.2 summary dropped the root cause.`,`Long-term facts live in a store with embeddings, provenance and a write policy, recalled by similarity.`,`Checkpoints after every step let runs resume in a new process without repeating completed work.`,`Checkpoints give at-least-once execution; idempotent tools complete the picture.`],resources:[{title:`Python docs — sqlite3`,url:`https://docs.python.org/3/library/sqlite3.html`},{title:`Claude docs — Context windows`,url:`https://platform.claude.com/docs/en/build-with-claude/context-windows`},{title:`SQLite — Write-Ahead Logging`,url:`https://www.sqlite.org/wal.html`}],versionNotes:[`Outputs were produced with llama3.2 on Ollama (temperature 0) and all-MiniLM-L6-v2 embeddings; similarity scores depend on the embedding model.`]};export{e as default};