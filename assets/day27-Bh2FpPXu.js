var e={day:27,phase:4,title:`Multi-Step Workflows`,tagline:`A durable workflow engine with branching, parallel steps, retries, a human approval gate that survives process restarts, and an event log of everything that happened.`,estimatedMinutes:160,objectives:[`Model a multi-step AI process as named steps with explicit branching.`,`Run independent steps in parallel and retry flaky steps with backoff.`,`Implement a human approval gate that pauses a run, persists it, and resumes in another process.`,`Record an event log that explains every transition, error, approval and rejection.`,`Test the workflow's branches and failure paths with fake models.`],introduction:`Days 23–26 built the pieces: agent loops, structured architectures, safe tools and durable state. Today they come together in the shape most production AI systems actually use: a **multi-step workflow** in which code owns the process and the model makes bounded decisions inside it.

The example is incident remediation for the checkout service:

**gather** (health and deploys, in parallel) → **diagnose** (llama3.2, structured output, grounding check) → branch: a grounded, high-confidence *deploy* cause goes to **rollback**, anything else to **escalate** → rollback requires **human approval** → **verify** (retried while metrics lag) → **report**.

The engine behind it is about 75 lines: named steps, retries with exponential backoff, an approval flag and an on-reject branch, a step limit, and SQLite tables for run state and events. The key property is that a run waiting for approval is just a row in a database: the process that started it can exit, and a different process — a web handler, a chat bot command, a CLI — can approve it hours later.

In the real run, llama3.2 classified the cause as a high-confidence deploy problem and quoted the exact deploy line. The run paused for approval; an approval in a new process performed the rollback; the first verification saw stale metrics (38%), the retry saw 0.2%, and the run finished. A second run was rejected and escalated without touching the system.`,whyItExists:`Real processes involve several systems, slow and flaky dependencies, and decisions that a person must own. A single agent loop cannot wait two hours for a manager's approval, cannot explain afterwards why it took a branch, and loses everything if its process restarts.

Workflow engines exist to make long, multi-step processes **durable, observable and controllable**. Adding an LLM does not change that need; it increases it, because one step is now non-deterministic. Putting the model inside a workflow gives you its judgement where it helps and deterministic control everywhere else.`,problemItSolves:`- **Human control of consequential actions:** a rollback runs only after an identified person approves it.
- **Long waits:** approvals and external events can take hours; the run survives process restarts.
- **Flaky dependencies:** retries with backoff handle transient errors and lagging metrics.
- **Latency:** independent steps run in parallel.
- **Accountability:** the event log answers "what happened, when, and who decided?".`,internalWorking:`#### The engine

- A **step** is a function that takes the run context (a JSON-serialisable dict) and returns the name of the next step, or \`None\` to finish. Branching is just returning different names.
- \`drive(run)\` loads the run, checks its status, and executes steps until the run finishes, fails, pauses or hits \`max_steps\`. **State and an event are saved in one transaction after every step**, so the database is always consistent.
- **Retries:** each step has its own retry count. Every failed attempt is logged; after the last one the run is marked \`failed\`. Backoff doubles each time (0.5 s, 1 s, 2 s).
- **Approval gate:** a step with \`needs_approval\` is not executed until an approval for it is recorded. The engine saves status \`waiting_approval\` and returns. \`decide(run, approve, who, reason)\` records the decision and continues: approval runs the step; rejection jumps to \`on_reject\` (here: escalate).
- **Guard rails:** decisions are accepted only for runs that are actually waiting; the step limit stops accidental cycles.

#### The incident workflow

- **gather** reads health and deploys concurrently with a thread pool — the two calls are independent and I/O-bound.
- **diagnose** asks for a cause type from an enum, a confidence and a copied evidence line, and checks grounding (Day 24). Only "deploy + high + grounded" leads to the rollback branch.
- **rollback** is the only write and sits behind the approval gate.
- **verify** raises while the error rate is above 1%; the engine retries it. Real metrics lag behind changes, so verification must expect a few stale readings.

#### What this engine does not do

Production engines (durable-execution platforms, workflow orchestrators, graph-based agent frameworks) add: timers and approval timeouts, authorisation of approvers, concurrency control so two workers cannot drive the same run, workflow versioning, idempotent activities and compensation steps (undo actions when a later step fails). The design principles are the same.`,architecture:{overview:`The incident workflow; dashed lines are the pause between processes.`,diagram:`
   start(run) ──> gather ═══ health ║ deploys (parallel)
                    │
                    v
                 diagnose (LLM, enum + copied evidence line, grounding check)
                    │ deploy & high & grounded          │ otherwise
                    v                                   v
             [ rollback needs approval ]            escalate ──> done
                    │ status = waiting_approval, process exits
                    ┆
   decide(run, approve/reject, who) — any process, any time later
                    │ approve                       │ reject
                    v                               v
                 rollback ──> verify (retry ×3) ──> report ──> done
                                     └─ all attempts fail ──> failed

   SQLite: runs(id, status, current, ctx)   events(run, ts, kind, detail)`,steps:[`start() creates the run and drives it until it pauses, finishes or fails.`,`Each step returns the next step name; state and an event are saved after every step.`,`A step needing approval pauses the run; decide() records the decision and drives it on.`,`Retries, the step limit and the event log make failures visible and bounded.`]},terminology:[{term:`Workflow engine`,definition:`Software that runs multi-step processes durably, tracking state, retries, waits and transitions.`},{term:`Approval gate`,definition:`A step that pauses the run until an identified human approves or rejects it.`},{term:`Human-in-the-loop (HITL)`,definition:`A design in which people review or approve specific decisions of an automated system.`},{term:`Event log`,definition:`An append-only record of what happened in a run: steps, errors, approvals and rejections.`},{term:`Fan-out / fan-in`,definition:`Running independent steps in parallel and joining their results before continuing.`},{term:`Compensation`,definition:`An action that undoes the effect of an earlier step when a later step fails.`},{term:`Durable execution`,definition:`Execution whose progress is persisted so that it continues correctly across crashes and restarts.`}],realWorldExamples:[`Change-management bots that propose a rollback or scale-up in chat and wait for an on-call engineer to approve it.`,`Expense and refund processing where an LLM extracts and checks data, and amounts above a limit need a manager.`,`Contract review pipelines: extraction, risk classification by a model, legal approval, then signature.`,`Data pipelines where an LLM classifies records and a reviewer approves low-confidence batches.`],cppBridge:"The engine is a **persistent finite-state machine with a work queue** — a pattern you know from embedded controllers and servers:\n\n- Steps are entries in a dispatch table (`std::unordered_map<std::string, Step>`); returning the next state's name is like returning the next enum value from a state handler.\n- Saving state and event in one transaction is the **write-ahead log** discipline: the durable record is updated atomically before you report progress.\n- The approval pause is a **suspended coroutine whose frame lives on disk**: `drive` returns, the process may exit, and `decide` later resumes from the saved state — like serialising a coroutine's state instead of keeping it on the stack.\n- `ThreadPoolExecutor` with `submit`/`result` is `std::async` with `std::future::get`: fan-out to threads, then join.\n- Retry with exponential backoff is the same loop you write around a flaky socket `connect`, with a bounded attempt count.",implementation:"Build the engine and the workflow:\n\n1. Write `engine.py` (Step, Engine with start, decide, drive, load and events).\n2. Write `incident_workflow.py` with the six step functions and `build()`; copy `llm.py` from Day 24 for `chat_json`.\n3. Write `run_demo.py` and run `python run_demo.py start inc-1`. The run stops at `waiting_approval`; read the diagnosis.\n4. In a new terminal, run `python run_demo.py approve inc-1` and read the event log.\n5. Start `inc-2` and reject it with `python run_demo.py reject inc-2`.\n6. Try approving `inc-1` again (it must be refused), then run `python -m pytest -q test_workflow.py`.",codeExamples:[{id:`engine`,title:`engine.py — durable steps, retries, approvals and events`,language:`python`,code:`"""A tiny durable workflow engine: named steps, branching, retries, approval gates, event log."""
import json
import sqlite3
import time
from dataclasses import dataclass
from typing import Callable


@dataclass
class Step:
    fn: Callable[[dict], str | None]                    # returns the next step's name, or None to finish
    retries: int = 0
    needs_approval: bool = False
    on_reject: str | None = None


class Engine:
    def __init__(self, path: str, steps: dict[str, Step], first: str, max_steps: int = 20):
        self.steps, self.first, self.max_steps = steps, first, max_steps
        self.db = sqlite3.connect(path)
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, status TEXT, current TEXT, ctx TEXT);
            CREATE TABLE IF NOT EXISTS events (run TEXT, ts REAL, kind TEXT, detail TEXT);""")

    def _save(self, run, status, current, ctx, kind, detail=""):
        with self.db:                                   # state and event in one transaction
            self.db.execute("INSERT OR REPLACE INTO runs VALUES (?, ?, ?, ?)", (run, status, current, json.dumps(ctx)))
            self.db.execute("INSERT INTO events VALUES (?, ?, ?, ?)", (run, time.time(), kind, detail))

    def load(self, run) -> tuple[str, str, dict]:
        status, current, ctx = self.db.execute("SELECT status, current, ctx FROM runs WHERE id = ?", (run,)).fetchone()
        return status, current, json.loads(ctx)

    def events(self, run) -> list[tuple[str, str]]:
        return self.db.execute("SELECT kind, detail FROM events WHERE run = ? ORDER BY ts", (run,)).fetchall()

    def start(self, run: str, ctx: dict) -> str:
        self._save(run, "running", self.first, {**ctx, "approvals": {}}, "started")
        return self.drive(run)

    def decide(self, run: str, approve: bool, who: str, reason: str = "") -> str:
        status, current, ctx = self.load(run)
        if status != "waiting_approval":
            raise ValueError(f"run {run} is {status}, not waiting for approval")
        if approve:
            ctx["approvals"][current] = who
            self._save(run, "running", current, ctx, "approved", f"{current} by {who}")
        else:
            nxt = self.steps[current].on_reject
            self._save(run, "running" if nxt else "rejected", nxt, ctx, "rejected", f"{current} by {who}: {reason}")
        return self.drive(run)

    def drive(self, run: str) -> str:
        for _ in range(self.max_steps):
            status, current, ctx = self.load(run)
            if status != "running":
                return status
            if current is None:
                self._save(run, "done", None, ctx, "finished")
                return "done"
            step = self.steps[current]
            if step.needs_approval and current not in ctx["approvals"]:
                self._save(run, "waiting_approval", current, ctx, "waiting", current)
                return "waiting_approval"               # the process may exit; state is on disk
            for attempt in range(step.retries + 1):
                try:
                    nxt = step.fn(ctx)
                    break
                except Exception as e:              # noqa: BLE001 - recorded, then retried or failed
                    self._save(run, "running", current, ctx, "error", f"{current} attempt {attempt + 1}: {e}")
                    if attempt == step.retries:
                        self._save(run, "failed", current, ctx, "failed", current)
                        return "failed"
                    time.sleep(0.5 * 2 ** attempt)
            self._save(run, "running", nxt, ctx, "step", f"{current} -> {nxt}")
        self._save(run, "failed", current, ctx, "failed", "step limit")
        return "failed"`,walkthrough:[{lines:`9-14`,text:`A step: its function, retry count, whether it needs approval, and where to go if the approval is rejected.`},{lines:`17-23`,text:`Two tables: the current state of each run, and an append-only event log.`},{lines:`25-28`,text:`Every change writes the run row and an event in the same transaction.`},{lines:`37-39`,text:`Starting a run stores the initial context with an empty approvals map, then drives it.`},{lines:`41-51`,text:"A decision is accepted only for a waiting run. Approval records who approved the step; rejection moves to `on_reject` (or ends the run as rejected). Then the run continues."},{lines:`53-60`,text:`The drive loop reloads state each iteration, stops for any non-running status and finishes when there is no next step.`},{lines:`61-64`,text:`The gate: an unapproved step pauses the run and returns. Nothing stays in memory — the process may exit.`},{lines:`65-74`,text:`Run the step with retries: log every failed attempt, mark the run failed after the last one, back off exponentially between attempts.`},{lines:`75-77`,text:`Record the transition; the loop bound turns an accidental cycle into a clear failure.`}]},{id:`incident-workflow`,title:`incident_workflow.py — the remediation process`,language:`python`,code:`"""Incident remediation as a workflow: gather -> diagnose -> branch -> approval -> rollback -> verify."""
from concurrent.futures import ThreadPoolExecutor

from engine import Engine, Step

OPS = {"error_rate": {"checkout": 0.38}, "stale_reads": 0, "rollbacks": []}   # stand-in for real APIs
DEPLOYS = {"checkout": "11:58 checkout v2.3.1 (removed retry on payment client)"}
DIAG_SCHEMA = {"type": "object", "required": ["cause_type", "confidence", "summary", "evidence_line"],
               "properties": {"cause_type": {"type": "string", "enum": ["deploy", "capacity", "dependency", "unknown"]},
                              "confidence": {"type": "string", "enum": ["high", "low"]},
                              "summary": {"type": "string"}, "evidence_line": {"type": "string"}}}


def health(service):
    if OPS["stale_reads"] > 0:                          # metrics lag behind a change
        OPS["stale_reads"] -= 1
        return "error_rate=38.0%"
    return f"error_rate={OPS['error_rate'].get(service, 0):.1%}"


def build(llm, path="workflows.db") -> Engine:
    def gather(ctx):
        svc = ctx["service"]
        with ThreadPoolExecutor() as pool:              # independent reads run in parallel
            h, d = pool.submit(health, svc), pool.submit(DEPLOYS.get, svc, "no recent deploys")
            ctx["evidence"] = [f"health: {h.result()}", f"deploys: {d.result()}"]
        return "diagnose"

    def diagnose(ctx):
        ctx["diagnosis"] = dx = llm("Evidence:\\n" + "\\n".join(ctx["evidence"]) +
                                    f"\\n\\nClassify the most likely cause of the {ctx['service']} errors and "
                                    "copy the supporting evidence line.", DIAG_SCHEMA)
        grounded = any(dx["evidence_line"].strip() and dx["evidence_line"].strip() in e for e in ctx["evidence"])
        return "rollback" if dx["cause_type"] == "deploy" and dx["confidence"] == "high" and grounded else "escalate"

    def rollback(ctx):                                  # runs only after a human approved it
        OPS["rollbacks"].append(ctx["service"])
        OPS["error_rate"][ctx["service"]] = 0.002
        OPS["stale_reads"] = 1
        return "verify"

    def verify(ctx):
        rate = health(ctx["service"])
        if float(rate.split("=")[1].rstrip("%")) > 1.0:
            raise RuntimeError(f"still unhealthy: {rate}")      # retried by the engine
        ctx["verified"] = rate
        return "report"

    def report(ctx):
        ctx["report"] = f"Rolled back {ctx['service']}: {ctx['diagnosis']['summary']} Now {ctx['verified']}."
        return None

    def escalate(ctx):
        ctx["report"] = f"Escalated {ctx['service']} to on-call with evidence: {ctx['evidence']}"
        return None

    return Engine(path, {
        "gather": Step(gather, retries=2),
        "diagnose": Step(diagnose, retries=1),
        "rollback": Step(rollback, needs_approval=True, on_reject="escalate"),
        "verify": Step(verify, retries=3),
        "report": Step(report), "escalate": Step(escalate),
    }, first="gather")`,walkthrough:[{lines:`6-11`,text:`Stand-ins for external systems, and the diagnosis schema with enums for cause type and confidence.`},{lines:`14-18`,text:`The health read can return a stale value right after a change, as real metrics pipelines do.`},{lines:`22-27`,text:`Fan-out: health and deploys are read in parallel threads, then joined into the evidence list.`},{lines:`29-34`,text:`The model's only job: a structured diagnosis. Code checks grounding and chooses the branch.`},{lines:`36-40`,text:`The single write action. It is reachable only through the approval gate.`},{lines:`42-47`,text:`Verification raises while the service is unhealthy; the engine's retries give metrics time to catch up.`},{lines:`49-55`,text:`Two terminal steps, each writing a human-readable report into the context.`},{lines:`57-63`,text:`The workflow definition: steps, retries, the approval gate with its rejection branch, and the first step.`}]},{id:`run-demo`,title:`run_demo.py — start in one process, decide in another`,language:`python`,code:`import sys

from incident_workflow import OPS, build
from llm import chat_json

engine = build(lambda prompt, schema: chat_json(prompt, schema))
cmd, run = sys.argv[1], sys.argv[2]
if cmd == "start":
    print("status:", engine.start(run, {"service": "checkout"}))
    status, current, ctx = engine.load(run)
    print("pending step:", current, "| diagnosis:", ctx.get("diagnosis"))
elif cmd in ("approve", "reject"):
    print("status:", engine.decide(run, cmd == "approve", who="priya", reason="freeze window"))
    print("report:", engine.load(run)[2].get("report"))
    print("rollbacks performed in this process:", OPS["rollbacks"])
for kind, detail in engine.events(run):
    print(f"  {kind:9} {detail}")`,walkthrough:[{lines:`6-7`,text:`Every invocation builds the engine against the same SQLite file; the run id ties invocations together.`},{lines:`8-11`,text:"`start` drives the run until it pauses and shows the pending step and diagnosis for the approver."},{lines:`12-15`,text:'`approve` or `reject` records the decision as "priya" and drives the run to its end.'},{lines:`16-17`,text:`Print the event log — the audit trail of the run.`}],runNote:'Real run (llama3.2, temperature 0). `start inc-1` → `waiting_approval`, diagnosis `{"cause_type": "deploy", "confidence": "high", "evidence_line": "11:58 checkout v2.3.1 (removed retry on payment client)", …}`. `approve inc-1` (new process) → `done`; events: started, gather -> diagnose, diagnose -> rollback, waiting rollback, approved rollback by priya, rollback -> verify, error "verify attempt 1: still unhealthy: error_rate=38.0%", verify -> report, report -> None, finished; report "Rolled back checkout: … Now error_rate=0.2%." `reject inc-2` → escalated with the evidence and no rollback. Approving `inc-1` again → `ValueError: run inc-1 is done, not waiting for approval`.'},{id:`workflow-tests`,title:`test_workflow.py — every branch without a model`,language:`python`,code:`import pytest

import engine
import incident_workflow as wf

DEPLOY = {"cause_type": "deploy", "confidence": "high", "summary": "bad deploy.",
          "evidence_line": "11:58 checkout v2.3.1 (removed retry on payment client)"}


@pytest.fixture(autouse=True)
def reset(monkeypatch):
    wf.OPS.update(error_rate={"checkout": 0.38}, stale_reads=0, rollbacks=[])
    monkeypatch.setattr(engine.time, "sleep", lambda s: None)     # no real backoff in tests


def make(tmp_path, answer):
    return wf.build(lambda prompt, schema: answer, path=str(tmp_path / "wf.db"))


def test_rollback_waits_for_approval_then_completes(tmp_path):
    eng = make(tmp_path, DEPLOY)
    assert eng.start("r", {"service": "checkout"}) == "waiting_approval"
    assert wf.OPS["rollbacks"] == []                              # nothing happened before approval
    assert eng.decide("r", True, who="priya") == "done"
    assert wf.OPS["rollbacks"] == ["checkout"] and "Rolled back" in eng.load("r")[2]["report"]


def test_rejection_escalates_without_action(tmp_path):
    eng = make(tmp_path, DEPLOY)
    eng.start("r", {"service": "checkout"})
    assert eng.decide("r", False, who="priya", reason="freeze") == "done"
    assert wf.OPS["rollbacks"] == [] and eng.load("r")[2]["report"].startswith("Escalated")


def test_ungrounded_diagnosis_never_reaches_the_gate(tmp_path):
    eng = make(tmp_path, {**DEPLOY, "evidence_line": "payment provider outage"})
    assert eng.start("r", {"service": "checkout"}) == "done"
    assert ("waiting", "rollback") not in eng.events("r")


def test_verify_fails_after_retries(tmp_path, monkeypatch):
    eng = make(tmp_path, DEPLOY)
    eng.start("r", {"service": "checkout"})
    monkeypatch.setattr(wf, "health", lambda svc: "error_rate=38.0%")   # never recovers
    assert eng.decide("r", True, who="priya") == "failed"
    errors = [d for k, d in eng.events("r") if k == "error"]
    assert len(errors) == 4                                        # 1 attempt + 3 retries


def test_cannot_approve_a_run_that_is_not_waiting(tmp_path):
    eng = make(tmp_path, {**DEPLOY, "confidence": "low"})
    eng.start("r", {"service": "checkout"})
    with pytest.raises(ValueError):
        eng.decide("r", True, who="mallory")`,walkthrough:[{lines:`10-13`,text:`Reset the fake systems before each test and disable real backoff sleeps.`},{lines:`20-25`,text:`Nothing is rolled back before approval; after approval the run completes and reports.`},{lines:`28-32`,text:`Rejection escalates and performs no write.`},{lines:`35-38`,text:`An invented evidence line fails grounding, so the run escalates without ever reaching the gate.`},{lines:`41-47`,text:`If the service never recovers, verification fails after 1 attempt plus 3 retries and the run is marked failed.`},{lines:`50-54`,text:`A low-confidence diagnosis escalates directly; a later approval attempt is refused.`}],runNote:"`python -m pytest -q test_workflow.py` → `5 passed` (2.8 s). A first version of the failure test set the fake to stay stale, but the rollback step reset it — the test failed and was corrected to replace the health function itself."}],exercises:[{title:`Read the event log`,level:`beginner`,task:"Run the demo, then query `workflows.db` directly (`SELECT * FROM events`) and reconstruct the timeline of `inc-1` with timestamps and durations between steps.",solution:`The longest gap is between "waiting" and "approved" — human time. Event logs like this are the raw material for metrics such as time-to-approval and time-to-mitigate.`},{title:`Authorised approvers`,level:`intermediate`,task:"Add an `approvers` set to each gated step and reject decisions from anyone else. Also forbid the person who started the run from approving it.",solution:"Check `who` in `decide` before recording anything and log refused attempts as events. Separation of duties (the requester cannot approve) is a standard control for production changes."},{title:`Approval timeout`,level:`intermediate`,task:"Add `approval_timeout_s` to Step and a `sweep()` method that escalates runs that have waited longer than the timeout.",solution:"Store the time the wait started in the context, and have a scheduled job call `sweep()`. Timeouts must route to a safe branch (escalate), never to automatic approval."},{title:`Compensation`,level:`advanced`,task:"Add a `compensate` function to Step. If verify fails permanently after a rollback, run the compensation (roll forward or page a human) and record it.",solution:`Keep a list of completed steps with compensations in the context and run them in reverse order on failure — the saga pattern. Compensations must be idempotent, because they may also be retried.`}],commonMistakes:[`Keeping a waiting run in memory, so a deploy or crash loses every pending approval.`,`Letting the model trigger write actions directly instead of routing them through an approval gate.`,`Retrying non-idempotent steps without idempotency keys.`,`Accepting decisions for runs that are not waiting, or from people who are not authorised.`,`Verifying a change once, immediately, and declaring failure because metrics have not caught up.`,`No event log, so nobody can say afterwards who approved what and when.`],industryUseCases:[`Durable-execution and workflow platforms orchestrating LLM steps alongside ordinary service calls.`,`ChatOps remediation with approval buttons in team chat tools.`,`Finance and procurement automation with limits that require human sign-off.`,`Regulated document processing with auditable review steps.`],interviewQuestions:[{question:`How would you add human approval to an AI workflow?`,answer:`Mark consequential steps as gated. When the run reaches one, persist status waiting_approval with the proposed action and context, notify approvers, and return. A separate endpoint records an authorised decision and resumes the run, with a timeout that escalates.`},{question:`Why should workflow state be persisted after every step?`,answer:`So that crashes, deploys and long waits do not lose progress, completed steps are not repeated, and the system can always say what state a run is in. Saving the event in the same transaction keeps the audit log consistent with the state.`},{question:`Where does the LLM fit in a workflow like this?`,answer:`Inside specific steps that need judgement, with structured outputs and validation such as grounding checks. Code owns branching, retries, permissions and approvals, so the model's output can only select among pre-approved paths.`},{question:`How do you handle a step that fails intermittently?`,answer:`Retry it with exponential backoff and a bounded attempt count, log each failure, make the step idempotent, and route to a failed or escalation state when retries are exhausted. Distinguish transient from permanent errors.`}],checkpoint:[`Can you trace inc-1 through the engine and explain each event in its log?`,`Can you explain how a run waits for approval without any process running?`,`Can you explain why verify needed a retry in the real run?`,`Can you list what a production workflow engine adds beyond this one?`],summary:[`Multi-step AI processes work best as workflows: code owns the process, the model makes bounded decisions.`,`Durable state and an event log after every step make runs restartable and auditable.`,`Approval gates pause runs on disk; any process can record the decision and continue.`,`Retries with backoff, parallel reads and a step limit handle the realities of external systems.`,`In the real run, the model diagnosed correctly, a human approved, and verification succeeded on the retry.`],resources:[{title:`Python docs — concurrent.futures`,url:`https://docs.python.org/3/library/concurrent.futures.html`},{title:`Anthropic — Building effective agents`,url:`https://www.anthropic.com/research/building-effective-agents`},{title:`Python docs — sqlite3`,url:`https://docs.python.org/3/library/sqlite3.html`}],versionNotes:[`Diagnosis output was produced with llama3.2 on Ollama (temperature 0) using constrained JSON output.`]};export{e as default};