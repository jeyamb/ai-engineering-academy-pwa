var e={day:24,phase:4,title:`Agent Architecture`,tagline:`Three ways to structure an agent — the ReAct loop, plan-and-execute and an explicit state machine — and how each one moves control between the model and your code.`,estimatedMinutes:150,objectives:[`Describe the ReAct loop, plan-and-execute and state-machine architectures and the trade-offs between them.`,`Implement plan-and-execute with a structured plan that code validates before running.`,`Implement an agent as an explicit state machine with legal transitions enforced in code.`,`Ground a model decision by checking that its quoted evidence really exists, and escalate when it does not.`,`Test agent control flow deterministically with fake models.`],introduction:`Day 23's agent was a plain loop: ask the model, run what it asks for, repeat. That loop is called **ReAct** (reason + act), and it is the most flexible architecture — and, as we saw, the easiest one for a small model to get wrong.

Today you will build two more structured architectures on the same incident:

1. **Plan-and-execute.** The model writes the whole investigation plan once, as structured data. Code validates the plan (known tools, known services, no duplicates, a step limit), runs it without further model calls, and then asks the model for one grounded report.
2. **State machine.** The workflow is a set of named states — TRIAGE, GATHER, DIAGNOSE, REPORT, ESCALATE — and code decides which transitions are legal. The model works inside one state (DIAGNOSE), and its output decides only between two pre-approved next states.

The real runs on llama3.2 show why structure matters. The first plan used service names like "A1 checkout" (copied from the alert text) and repeated steps — twelve proposed, none valid. Constraining the service field with an \`enum\` fixed it. The state machine then named the real cause, "Payment client issues (evidence: removed retry on payment client)", and its grounding check would have escalated any invented evidence.`,whyItExists:`A single loop puts every decision in the model's hands: which tool, in what order, when to stop. That is fine for capable models on exploratory tasks, but production systems need predictable cost, testable behaviour and clear failure modes.

Agent architectures exist to decide **where control lives**. Plan-and-execute keeps model freedom at planning time but makes execution deterministic and inspectable. State machines keep the process in code and use the model only for the judgement calls. Choosing the right architecture is often the difference between a demo and something an on-call engineer can trust.`,problemItSolves:`- **Unpredictable trajectories:** a validated plan or fixed states make the sequence of actions reviewable before or during execution.
- **Cost control:** plan-and-execute uses two model calls regardless of how many tools run.
- **Testability:** state transitions can be unit-tested with fake models, without any network.
- **Safe failure:** ungrounded or low-confidence decisions route to ESCALATE instead of reaching users as confident answers.`,internalWorking:`#### 1. ReAct loop

Each step the model reasons, picks one action and sees its result. Maximum flexibility, maximum dependence on model judgement; the number of model calls grows with the number of actions. Day 23's agent and most coding agents use this shape, with boundaries around it.

#### 2. Plan-and-execute

1. **Plan:** one model call returns a list of steps in a constrained JSON schema.
2. **Validate:** code treats the plan as untrusted input — drop unknown tools and services, remove duplicates, cap the length. An empty plan stops the run and escalates.
3. **Execute:** code runs the steps; no model calls.
4. **Report:** one model call turns the evidence into an answer.

Variants re-plan after execution if the evidence is insufficient ("plan, execute, re-plan"), with a limit on re-planning rounds.

#### 3. State machine

The process is a graph of states with a table of **legal transitions**. Each state has a handler that does its work and returns the next state; the runner rejects illegal transitions and caps the total. The model is called only inside specific states, and its output is mapped onto pre-approved transitions (DIAGNOSE → REPORT or ESCALATE). Frameworks such as LangGraph build agents as graphs of this kind, with persistence between steps.

#### Grounding check

The DIAGNOSE state asks the model to *copy* the evidence line that supports its answer. Code checks that the line really appears in the collected evidence. A copied line can be verified mechanically; a paraphrase cannot. If the check fails or the model says "low" confidence, the machine escalates.

#### Choosing

| Architecture | Model decides | Code decides | Use when |
|---|---|---|---|
| ReAct loop | Every step | Limits only | Exploratory tasks, capable models |
| Plan-and-execute | The plan | Validation, execution | Steps can be chosen up front |
| State machine | Judgements inside states | Process and transitions | Regulated or repeatable processes |`,architecture:{overview:`The state machine used today; arrows are the only legal transitions.`,diagram:`
   TRIAGE ── no alert for service ──────────────────────────> DONE
     │ alert                                                  ▲
     v                                                        │
   GATHER  (code: health + deploys)                           │
     │                                                        │
     v                                                        │
   DIAGNOSE (model: cause, confidence, copied evidence line)  │
     │ grounded and high ──> REPORT ──────────────────────────┤
     │ otherwise ──────────> ESCALATE (to on-call) ───────────┘

   runner: handler(state) -> next; reject if next ∉ ALLOWED[state];
           at most max_transitions`,steps:[`TRIAGE decides in code whether the service has an active alert.`,`GATHER collects a fixed set of evidence — no model involved.`,`DIAGNOSE asks the model for a structured diagnosis and verifies the quoted evidence.`,`REPORT or ESCALATE produces the output; the runner enforces legal transitions and a transition limit.`]},terminology:[{term:`ReAct`,definition:`An agent pattern that interleaves reasoning and actions: think, call a tool, observe the result, repeat.`},{term:`Plan-and-execute`,definition:`An architecture where the model produces a complete plan first, and code executes it before a final report.`},{term:`State machine`,definition:`A set of named states with explicit, legal transitions between them; here the backbone of the agent.`},{term:`Transition table`,definition:`The mapping from each state to the states it may move to, enforced by the runner.`},{term:`Grounding check`,definition:`Code that verifies a model's cited evidence actually appears in the data it was given.`},{term:`Escalation`,definition:`Handing a case to a human when the agent cannot reach a trustworthy result.`},{term:`Re-planning`,definition:`Asking the model for a new plan after execution reveals the first one was insufficient, within a round limit.`}],realWorldExamples:[`Support ticket pipelines as state machines: classify, gather account data, draft reply, review, send or escalate.`,`Data-analysis assistants that plan a list of queries, run them, then write the summary.`,`Coding agents using a ReAct loop with tests as the feedback signal.`,`Compliance checks where every transition is logged and some states require human sign-off.`],cppBridge:"These architectures map directly onto C++ design patterns:\n\n- The state machine is the classic **enum + transition table** you would write for a protocol parser or device driver: `enum class State { Triage, Gather, Diagnose, Report, Escalate, Done };` with a `std::unordered_map<State, std::set<State>>` of legal transitions and an `assert` (here a `RuntimeError`) on illegal ones.\n- `HANDLERS` is a **dispatch table** of function pointers indexed by state — the table-driven alternative to a giant `switch`.\n- Plan-and-execute is **command pattern** with validation: the model produces a vector of command objects, code validates each against a whitelist, then executes them in order.\n- `max_transitions` is the watchdog on the state machine — like a guard against an infinite loop in an embedded controller.\n- The fake model passed as `llm` is **dependency injection**: the same as passing a mock interface to a class under test.",implementation:"Build both architectures:\n\n1. Copy `sre_tools.py` and extend `llm.py` from Day 23 with a `schema` argument (sent as Ollama's `format`) and a `chat_json` helper that parses the result.\n2. Write `plan_execute.py` and run it. Observe the free-text plan failing validation, then the enum-constrained plan succeeding.\n3. Write `state_machine.py` with the states, the transition table, the handlers and the runner.\n4. Write `test_state_machine.py` with fake models and run `python -m pytest -q test_state_machine.py`.\n5. Run `python state_machine.py` against llama3.2 for an alerting and a healthy service.\n6. Compare the three architectures on model calls, predictability and how they fail.",codeExamples:[{id:`plan-execute`,title:`plan_execute.py — plan once, validate, execute, report`,language:`python`,code:`"""Plan-and-execute: the model writes a plan once, code validates and runs it, the model reports."""
import copy

from llm import chat_json
from sre_tools import TOOLS, list_alerts

PLAN_SCHEMA = {
    "type": "object", "required": ["steps"],
    "properties": {"steps": {"type": "array", "items": {
        "type": "object", "required": ["tool", "service"],
        "properties": {"tool": {"type": "string", "enum": ["get_service_health", "get_recent_deploys"]},
                       "service": {"type": "string"}}}}},
}
MAX_PLAN_STEPS = 6
REPORT_SCHEMA = {"type": "object", "required": ["cause", "evidence"],
                 "properties": {"cause": {"type": "string"}, "evidence": {"type": "string"}}}


def make_plan(goal: str, alerts: str, services: list[str] | None = None) -> list[dict]:
    schema = copy.deepcopy(PLAN_SCHEMA)
    if services:                                         # constrain service names to known ones
        schema["properties"]["steps"]["items"]["properties"]["service"]["enum"] = services
    plan = chat_json(
        f"Goal: {goal}\\nActive alerts:\\n{alerts}\\n\\n"
        "Write an investigation plan. Each step calls get_service_health or get_recent_deploys "
        "for one service. Include every check needed to find the cause.", schema)
    return plan["steps"]


def validate(steps: list[dict], known: set[str]) -> list[dict]:
    valid, seen = [], set()
    for s in steps:                                      # the plan is untrusted input
        key = (s["tool"], s["service"])
        if s["tool"] in TOOLS and s["service"] in known and key not in seen:
            valid.append(s)
            seen.add(key)
    return valid[:MAX_PLAN_STEPS]


def execute(steps: list[dict]) -> list[str]:
    return [f"{s['tool']}({s['service']}): {TOOLS[s['tool']](s['service'])}" for s in steps]


def investigate(goal: str, services: list[str] | None) -> dict:
    alerts = list_alerts()
    raw = make_plan(goal, alerts, services)
    steps = validate(raw, known={"checkout", "search", "db-1"})
    print(f"  plan: {len(raw)} steps proposed, {len(steps)} valid -> {[tuple(s.values()) for s in steps]}")
    if not steps:
        return {"cause": "not determined", "evidence": "no valid investigation steps; escalate to a human"}
    evidence = execute(steps)
    return chat_json(f"Goal: {goal}\\nEvidence:\\n" + "\\n".join(evidence) +
                     "\\n\\nName the most likely cause, citing the evidence line.", REPORT_SCHEMA)


if __name__ == "__main__":
    goal = "Find the most likely cause of the checkout errors."
    print("free-text service names:")
    print(" ", investigate(goal, services=None))
    print("service names constrained by enum:")
    print(" ", investigate(goal, services=["checkout", "search", "db-1"]))`,walkthrough:[{lines:`7-13`,text:`The plan schema: a list of steps, each a tool from an enum and a service name. Constrained output guarantees the shape but not the meaning.`},{lines:`19-27`,text:"One planning call. When a list of known services is passed, it is added to the schema as an `enum`, so the model cannot invent names."},{lines:`30-37`,text:"Validation treats the plan as untrusted: known tools and services only, duplicates removed, capped at `MAX_PLAN_STEPS`."},{lines:`40-41`,text:`Execution is plain code — no model calls, completely reproducible.`},{lines:`44-53`,text:`The full pipeline. An empty plan stops with an explicit escalation instead of asking the model to report on no evidence.`},{lines:`56-61`,text:`Run both variants to compare free-text and enum-constrained service names.`}],runNote:'Real run (llama3.2, temperature 0). Free-text names: 12 steps proposed, 0 valid — services were written as "A1 checkout" and "A2 db-1" and repeated; the run escalated. (An earlier version without the empty-plan check passed no evidence to the report step and the model invented "Insufficient funds".) Enum-constrained: 10 proposed, 4 valid after de-duplication; report: `{"cause": "checkout service health issue", "evidence": "get_service_health(checkout): error_rate=38%, p99=2400ms"}` — grounded but vague: the deploy line was in the evidence and was not chosen.'},{id:`state-machine`,title:`state_machine.py — states, legal transitions and a grounded diagnosis`,language:`python`,code:`"""An incident agent as an explicit state machine: code owns the transitions, the model fills one state."""
from dataclasses import dataclass, field
from enum import Enum

from sre_tools import ALERTS, TOOLS


class S(Enum):
    TRIAGE = "triage"
    GATHER = "gather"
    DIAGNOSE = "diagnose"
    REPORT = "report"
    ESCALATE = "escalate"
    DONE = "done"


ALLOWED = {S.TRIAGE: {S.GATHER, S.DONE}, S.GATHER: {S.DIAGNOSE},
           S.DIAGNOSE: {S.REPORT, S.ESCALATE}, S.REPORT: {S.DONE}, S.ESCALATE: {S.DONE}}

DIAGNOSIS_SCHEMA = {"type": "object", "required": ["cause", "confidence", "evidence_line"],
                    "properties": {"cause": {"type": "string"},
                                   "confidence": {"type": "string", "enum": ["high", "low"]},
                                   "evidence_line": {"type": "string"}}}


@dataclass
class Ctx:
    service: str
    evidence: list[str] = field(default_factory=list)
    diagnosis: dict | None = None
    output: str = ""
    history: list[str] = field(default_factory=list)


def triage(ctx, llm):
    return S.GATHER if any(a["service"] == ctx.service for a in ALERTS) else S.DONE


def gather(ctx, llm):
    for tool in ("get_service_health", "get_recent_deploys"):     # fixed evidence, chosen by code
        ctx.evidence.append(f"{tool}: {TOOLS[tool](ctx.service)}")
    return S.DIAGNOSE


def diagnose(ctx, llm):
    ctx.diagnosis = llm("Evidence:\\n" + "\\n".join(ctx.evidence) +
                        f"\\n\\nWhat is the most likely cause of the {ctx.service} errors? "
                        "Copy the single evidence line that supports it.", DIAGNOSIS_SCHEMA)
    quoted = ctx.diagnosis["evidence_line"].strip()
    grounded = any(quoted and (quoted in line or line in quoted) for line in ctx.evidence)
    return S.REPORT if grounded and ctx.diagnosis["confidence"] == "high" else S.ESCALATE


def report(ctx, llm):
    ctx.output = f"Likely cause: {ctx.diagnosis['cause']} (evidence: {ctx.diagnosis['evidence_line']})"
    return S.DONE


def escalate(ctx, llm):
    ctx.output = f"Escalated to on-call: diagnosis not grounded or low confidence ({ctx.diagnosis})"
    return S.DONE


HANDLERS = {S.TRIAGE: triage, S.GATHER: gather, S.DIAGNOSE: diagnose, S.REPORT: report, S.ESCALATE: escalate}


def run(service: str, llm, max_transitions: int = 10) -> Ctx:
    ctx, state = Ctx(service), S.TRIAGE
    for _ in range(max_transitions):
        if state is S.DONE:
            return ctx
        nxt = HANDLERS[state](ctx, llm)
        if nxt not in ALLOWED[state]:
            raise RuntimeError(f"illegal transition {state} -> {nxt}")
        ctx.history.append(f"{state.value} -> {nxt.value}")
        state = nxt
    raise RuntimeError("too many transitions")


if __name__ == "__main__":
    from llm import chat_json
    for svc in ("checkout", "search"):
        ctx = run(svc, lambda prompt, schema: chat_json(prompt, schema))
        print(f"{svc}: {' | '.join(ctx.history)}\\n  {ctx.output or 'no active alert, nothing to do'}")`,walkthrough:[{lines:`8-14`,text:`The states as an enum, so typos are impossible and every state is listed in one place.`},{lines:`17-18`,text:`The transition table: the only moves the agent can make. DIAGNOSE can lead only to REPORT or ESCALATE.`},{lines:`20-23`,text:`The diagnosis schema asks for a cause, a confidence from an enum and the exact supporting evidence line.`},{lines:`26-32`,text:`The context object carries data between states, including a history of transitions for the trace.`},{lines:`35-42`,text:`TRIAGE and GATHER are pure code: whether to act and which evidence to collect are not left to the model.`},{lines:`45-51`,text:`DIAGNOSE calls the model, then checks that the quoted line really occurs in the evidence. Ungrounded or low-confidence answers escalate.`},{lines:`54-61`,text:`The two terminal actions: a report for a trusted diagnosis, an escalation that includes the model's output for the human.`},{lines:`67-77`,text:`The runner: call the handler, reject illegal transitions, record history and cap the number of transitions.`}],runNote:'Real run (llama3.2, temperature 0): `checkout: triage -> gather | gather -> diagnose | diagnose -> report | report -> done` with "Likely cause: Payment client issues (evidence: removed retry on payment client)" — the correct cause. `search: triage -> done`, without any model call.'},{id:`state-tests`,title:`test_state_machine.py — control flow tests with fake models`,language:`python`,code:`from state_machine import S, run


def fake(answer):
    return lambda prompt, schema: answer


def test_grounded_high_confidence_reports():
    ctx = run("checkout", fake({"cause": "deploy v2.3.1", "confidence": "high",
                                "evidence_line": "11:58 checkout v2.3.1 (removed retry on payment client)"}))
    assert ctx.history == ["triage -> gather", "gather -> diagnose", "diagnose -> report", "report -> done"]


def test_invented_evidence_escalates():
    ctx = run("checkout", fake({"cause": "insufficient funds", "confidence": "high",
                                "evidence_line": "payment declined for customer"}))
    assert "diagnose -> escalate" in ctx.history and ctx.output.startswith("Escalated")


def test_low_confidence_escalates():
    ctx = run("checkout", fake({"cause": "deploy", "confidence": "low",
                                "evidence_line": "error_rate=38%, p99=2400ms"}))
    assert "diagnose -> escalate" in ctx.history


def test_no_alert_never_calls_model():
    def boom(prompt, schema):
        raise AssertionError("model must not be called")
    assert run("search", boom).history == ["triage -> done"]`,walkthrough:[{lines:`4-5`,text:`A fake model returns a fixed diagnosis, making each test deterministic.`},{lines:`8-11`,text:`A grounded, confident diagnosis follows the happy path through REPORT.`},{lines:`14-17`,text:`The plan-and-execute failure from earlier — "insufficient funds" with invented evidence — is caught by the grounding check and escalated.`},{lines:`20-23`,text:`Low confidence escalates even when the quote is real.`},{lines:`26-29`,text:`A healthy service never reaches the model; the fake raises if it is called.`}],runNote:"`python -m pytest -q test_state_machine.py` → `4 passed in 0.04s`."}],exercises:[{title:`Trace the transitions`,level:`beginner`,task:'Add a third service "db-1" to the run loop in `state_machine.py` and predict its transitions before running. Then run it and compare.',solution:`db-1 has an alert, so it goes to GATHER; its health is "unknown service db-1" and there are no deploys, so a grounded high-confidence diagnosis is unlikely and the machine should escalate. Predicting first makes you read the transition table carefully.`},{title:`Re-plan once`,level:`intermediate`,task:"Extend plan-and-execute: after execution, ask the model whether the evidence is sufficient (structured `{sufficient: bool, missing: [...]}`); if not, make one more plan restricted to steps not yet run.",solution:`Keep a set of executed (tool, service) pairs and exclude them in validation. Cap re-planning at one or two rounds, and escalate if evidence is still insufficient.`},{title:`A VERIFY state`,level:`intermediate`,task:`Insert a VERIFY state between DIAGNOSE and REPORT that checks the cause against a rule: if a deploy happened within 10 minutes before the alert, the cause must mention it, otherwise escalate.`,solution:`Parse the times from the evidence, update ALLOWED (DIAGNOSE → VERIFY, VERIFY → REPORT or ESCALATE) and add tests for both outcomes. Deterministic rules like this catch what the model misses.`},{title:`Same task, three architectures`,level:`advanced`,task:`Run the Day 23 ReAct agent, plan-and-execute and the state machine on five incident variations of your own (edit the fake data). Record correctness, model calls and time for each.`,solution:`Expect the state machine to be the most consistent and cheapest, plan-and-execute in the middle, and ReAct the most variable with a small model. With a stronger model the gap narrows, but structure still makes failures easier to detect.`}],commonMistakes:[`Executing a model-generated plan without validating tools, arguments, duplicates and length.`,`Calling the report step with empty evidence, which invites the model to invent an answer.`,`Letting the model output the next state name freely instead of choosing between transitions code allows.`,`Asking for a paraphrased justification, which cannot be verified, instead of a copied evidence line.`,`Using a fully autonomous loop for a process whose steps are fixed and regulated.`,`No transition limit, so a cycle in the graph runs forever.`],industryUseCases:[`Graph-based agent frameworks (state machines with persistence) for long-running business processes.`,`Plan-then-execute data and analytics assistants that show the query plan before running it.`,`Insurance claims and KYC flows where specific states require human review.`,`Incident automation that collects fixed diagnostics in code and uses a model only for the summary.`],interviewQuestions:[{question:`Compare ReAct with plan-and-execute.`,answer:`ReAct decides one action at a time after seeing each result, which is flexible but makes many model calls and depends heavily on model judgement. Plan-and-execute produces a full plan first, which can be validated and run cheaply, but cannot adapt mid-way unless you add re-planning.`},{question:`Why model an agent as a state machine?`,answer:`Because the process becomes explicit: legal transitions are enforced in code, the model is used only for judgements inside specific states, control flow can be unit-tested with fakes, and failures route to defined states such as escalation.`},{question:`How do you stop a model from inventing evidence?`,answer:`Ask it to copy the exact supporting text and check mechanically that the text exists in the provided data. If the check fails, or there is no evidence at all, escalate instead of reporting.`},{question:`How would you validate a plan produced by a model?`,answer:`Constrain its shape with a schema and enums, then check every step against allowed tools and known resources, remove duplicates, cap the length, check permissions, and refuse or escalate an empty or invalid plan.`}],checkpoint:[`Can you explain, for each architecture, which decisions the model makes and which the code makes?`,`Can you explain why the free-text plan produced zero valid steps and how the enum fixed it?`,`Can you add a state and update the transition table and tests correctly?`,`Can you explain how the grounding check turns an invented answer into an escalation?`],summary:[`ReAct, plan-and-execute and state machines differ in where control lives.`,`Model-generated plans are untrusted input: constrain with schemas and enums, validate, de-duplicate and cap.`,`State machines keep the process in code and use the model for bounded judgements.`,`Copied evidence lines can be checked mechanically; failures escalate instead of reaching users.`,`On llama3.2, the state machine found the real cause; the free-form plan initially found nothing valid.`],resources:[{title:`ReAct: Synergizing Reasoning and Acting in Language Models (paper)`,url:`https://arxiv.org/abs/2210.03629`},{title:`Anthropic — Building effective agents`,url:`https://www.anthropic.com/research/building-effective-agents`},{title:`Python docs — enum`,url:`https://docs.python.org/3/library/enum.html`}],versionNotes:["Real outputs were produced with llama3.2 on Ollama (temperature 0) using constrained JSON output via the `format` field."]};export{e as default};