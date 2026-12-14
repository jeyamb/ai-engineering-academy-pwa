var e={day:23,phase:4,title:`Introduction to Agents`,tagline:`What makes a program an agent, when a fixed workflow is the better choice, and how to put hard boundaries around a model that chooses its own actions.`,estimatedMinutes:120,objectives:[`Define an agent precisely: a model choosing its next action in a loop, using tool results, until it decides it is done.`,`Distinguish a single LLM call, a workflow (code decides the steps) and an agent (the model decides the steps).`,`Build a minimal agent loop with explicit boundaries: allowed tools, a step limit, a tool-call budget and a token budget.`,`Compare a workflow and an agent on the same task and explain the measured difference in correctness, calls and time.`,`Decide when an agent is justified, using complexity, value, model capability and the cost of errors.`],introduction:`Phase 3 gave the model **knowledge** (retrieval). Phase 4 gives it **agency**: the ability to decide what to do next.

On Day 18 you wrote a tool-calling loop. That loop is already the core of an agent. The difference today is a change of viewpoint: instead of asking "which tool should this one question use?", we give the model a **goal**, a set of tools and a budget, and let it decide the sequence of actions — list the alerts, check a service, look at its deploys, then answer.

That freedom is powerful and risky. A model that chooses its own steps can explore problems nobody scripted. It can also stop too early, call the wrong tool, loop forever or take an action nobody approved. So today has two equally important halves:

1. **What an agent is** and how it differs from a workflow, with a side-by-side run on the same incident.
2. **Autonomy boundaries**: the limits that keep an agent safe and affordable — an allow-list of tools, a maximum number of steps, a tool-call budget and a token budget.

The measured result on llama3.2 is a useful surprise: the fixed **workflow** found the real cause of the incident (a deploy that removed a retry), while the **agent** — free to choose — stopped after one tool call and blamed the wrong system. Understanding why is the main lesson of the day.`,whyItExists:`Many real tasks cannot be scripted in advance. Investigating an incident, fixing a failing test, researching a question or reconciling records all need a different sequence of steps each time, chosen based on what the previous step revealed. Writing a branch in code for every possible path is impossible.

Agents exist to handle that open-endedness: the model reads intermediate results and picks the next action. The cost is predictability — and that is why the industry's practical advice is "start with the simplest thing that works": a single call, then a workflow, and an agent only when the task really needs model-driven decisions.`,problemItSolves:`- **Open-ended tasks:** the path depends on what is discovered along the way, so it cannot be hard-coded.
- **Long-tail situations:** one agent with good tools covers many cases a workflow designer did not foresee.
- **Less glue code:** the model sequences the tools instead of a growing tree of if/else branches.
- **Safety, through boundaries:** explicit limits turn an open-ended loop into something bounded, observable and affordable.`,internalWorking:`#### The agent loop

Every agent, from a 40-line script to a commercial coding agent, runs the same loop:

1. Send the **goal**, the conversation so far and the **tool definitions** to the model.
2. If the model returns **tool calls**, the harness checks each one against the boundaries, executes the allowed ones and appends the results to the conversation.
3. If the model returns **plain text**, that is the final answer — the model has decided it is done.
4. If a **limit** is hit first (steps, tool calls, tokens, time), the harness stops the loop and reports why.

The model never executes anything itself. It only *proposes* actions; your code (the **harness**) decides whether to run them. That is the control point for every safety measure in this phase.

#### Single call, workflow, agent

| | Who decides the steps? | Predictability | Typical use |
|---|---|---|---|
| Single call | Nobody — one step | Highest | Classify, summarise, extract |
| Workflow | Your code | High | Known pipelines: triage, RAG, report generation |
| Agent | The model | Lower | Open-ended investigation, coding, research |

The workflow in today's code always collects alerts, health **and** deploys, then asks the model one question. The agent receives the same tools and decides for itself — which is exactly where a small model went wrong.

#### Autonomy boundaries

- **Tool allow-list:** the agent only sees, and can only run, the tools for its job. Read-only tools first; write actions need approval (Day 27).
- **Step limit:** a maximum number of model calls, so a confused model cannot loop forever.
- **Tool-call budget:** limits fan-out within each step.
- **Token or cost budget:** stops runaway spend; long loops resend the growing conversation each step.
- **Wall-clock timeout** and **human approval** for consequential actions (Days 25 and 27).

A limit that stops the loop must produce a clear, honest result ("stopped: step limit reached before an answer"), never an invented answer.`,architecture:{overview:`The harness owns the loop and the boundaries; the model only proposes the next action.`,diagram:`
              goal + tool definitions
                        │
                        v
   ┌──────────────── harness (your code) ────────────────┐
   │  step ≤ max_steps?  tokens ≤ budget?                │
   │        │ yes                                         │
   │        v                                             │
   │   model call ──> text? ──────────────> final answer  │
   │        │ tool calls                                  │
   │        v                                             │
   │   allowed? within tool budget? ── no ─> error result │
   │        │ yes                                         │
   │        v                                             │
   │   run tool ──> append result ──> next step           │
   └──────────────────────────────────────────────────────┘
        limit hit ──> "stopped: <reason>" (never a guess)`,steps:[`Give the model a goal, a filtered set of tool definitions and a system prompt.`,`Loop: call the model; if it returns text, finish; if it returns tool calls, check them against the boundaries.`,`Run allowed calls, return refusals as tool errors, append results and continue.`,`Stop with an explicit reason when any limit is reached, and keep a trace of every step.`]},terminology:[{term:`Agent`,definition:`A system in which a model decides its next action in a loop, based on tool results, until it chooses to stop.`},{term:`Workflow`,definition:`A system in which code defines the sequence of steps and the model is called at fixed points.`},{term:`Harness`,definition:`The code around the model that runs the loop, executes tools, enforces limits and records the trace.`},{term:`Autonomy boundary`,definition:`A hard limit on what an agent may do: allowed tools, steps, budgets, time and approval requirements.`},{term:`Trajectory / trace`,definition:`The recorded sequence of model decisions, tool calls and results in one agent run.`},{term:`Tool allow-list`,definition:`The explicit set of tools an agent may see and call; anything else is refused.`},{term:`Early stopping`,definition:`An agent answering before it has gathered enough evidence — a common failure of small models.`}],realWorldExamples:[`Coding agents that read files, run tests and edit code in a loop until the tests pass.`,`Incident-investigation assistants that query metrics, logs and deploy history before proposing a cause.`,`Research agents that search, read sources and decide whether they have enough evidence to answer.`,`Customer-support agents that look up orders and policies, and hand off to a human for refunds above a limit.`],cppBridge:"An agent loop is an **event loop with a bounded iteration count**, and the boundaries are the same defensive habits you use in C++:\n\n- `max_steps` is the loop guard you put on any retry or polling loop: `for (int i = 0; i < kMaxSteps; ++i)` instead of `while (true)`.\n- The tool allow-list is a **dispatch table** (`std::unordered_map<std::string, std::function<std::string(const Args&)>>`) built from a whitelist; an unknown key returns an error instead of calling anything.\n- The model's tool call is **untrusted input**, like bytes from a socket: validate the name and arguments before dispatching.\n- The workflow is a fixed **pipeline** of function calls; the agent is closer to an **interpreter** whose next instruction is computed at run time — more flexible, harder to reason about statically.\n- The trace is your **structured log**: without it, debugging an agent is like debugging a crash without a core dump.",implementation:"Build and compare a workflow and an agent:\n\n1. In a new folder, write `sre_tools.py` (three read-only tools over fake data) and `llm.py` (a small Ollama `/api/chat` helper with temperature 0, as on Day 15).\n2. Write `workflow.py`: code collects alerts, health and deploys, then makes one model call. Run it and note the answer, calls and time.\n3. Write `agent.py` with a `Boundaries` dataclass and the loop. Run it with all three tools allowed.\n4. Run the variations: remove a tool from the allow-list, and set `max_steps=1`. Confirm the limits produce honest stop messages.\n5. Write `claude_agent.py` with the same loop on the Claude Messages API plus a token budget, and run it (with credentials, or against a local mock by setting `ANTHROPIC_BASE_URL`).\n6. Compare the traces: which run gathered enough evidence before answering?",codeExamples:[{id:`sre-tools`,title:`sre_tools.py — three read-only tools over fake monitoring data`,language:`python`,code:`"""Read-only SRE tools over fake data, shared by the workflow and the agent."""
ALERTS = [
    {"id": "A1", "service": "checkout", "summary": "error rate 38% (threshold 5%)", "since": "12:01"},
    {"id": "A2", "service": "db-1", "summary": "disk usage 91%", "since": "09:30"},
]
HEALTH = {"checkout": "error_rate=38%, p99=2400ms", "search": "error_rate=0.1%, p99=180ms"}
DEPLOYS = {"checkout": ["11:58 checkout v2.3.1 (removed retry on payment client)"], "search": []}


def list_alerts() -> str:
    return "\\n".join(f"{a['id']} {a['service']}: {a['summary']} since {a['since']}" for a in ALERTS)


def get_service_health(service: str) -> str:
    return HEALTH.get(service, f"unknown service {service}")


def get_recent_deploys(service: str) -> str:
    return "\\n".join(DEPLOYS.get(service, [])) or f"no deploys for {service} in the last 24h"


TOOLS = {"list_alerts": list_alerts, "get_service_health": get_service_health,
         "get_recent_deploys": get_recent_deploys}

SCHEMAS = [
    {"type": "function", "function": {"name": "list_alerts", "description": "List active alerts.",
                                      "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {"name": "get_service_health",
                                      "description": "Current error rate and latency of a service.",
                                      "parameters": {"type": "object", "required": ["service"],
                                                     "properties": {"service": {"type": "string"}}}}},
    {"type": "function", "function": {"name": "get_recent_deploys",
                                      "description": "Deploys of a service in the last 24 hours.",
                                      "parameters": {"type": "object", "required": ["service"],
                                                     "properties": {"service": {"type": "string"}}}}},
]`,walkthrough:[{lines:`2-7`,text:`Fake data that contains a trap: two alerts, but the real cause of the checkout errors is the 11:58 deploy that removed a retry, three minutes before the error spike.`},{lines:`10-19`,text:`Three read-only tools returning short strings. Read-only tools are the safe starting point for any agent; they cannot change the system.`},{lines:`22-23`,text:`The dispatch table: name → function. The harness only ever calls functions from this table.`},{lines:`25-36`,text:"Tool definitions in the Ollama (OpenAI-style) format, reused and converted for Claude in `claude_agent.py`."}]},{id:`workflow`,title:`workflow.py — code chooses the steps, the model summarises`,language:`python`,code:`"""A workflow: the code decides every step; the model is called once, to summarise."""
import time

from llm import chat
from sre_tools import ALERTS, get_recent_deploys, get_service_health, list_alerts

t0 = time.perf_counter()
facts = [list_alerts()]
for alert in ALERTS:                                   # fixed, predictable steps
    if alert["service"] in ("checkout", "search"):
        facts.append(get_service_health(alert["service"]))
        facts.append(get_recent_deploys(alert["service"]))

summary = chat([{"role": "user", "content":
                 "Facts from monitoring:\\n" + "\\n".join(facts) +
                 "\\n\\nIn two sentences: what is the most likely cause of the checkout errors?"}])
print(summary["content"])
print(f"[workflow] tool calls: {len(facts)}, model calls: 1, {time.perf_counter() - t0:.1f}s")`,walkthrough:[{lines:`8-12`,text:`The steps are fixed in code: list alerts, then health and deploys for application services. Nothing depends on the model's judgement.`},{lines:`14-16`,text:`One model call with all the facts and a narrow question.`},{lines:`17-18`,text:`Print the answer and the cost of the run: 3 tool calls and 1 model call.`}],runNote:`Real run (llama3.2, temperature 0, 6.3 s): "…the most likely cause of the checkout errors is a high error rate of 38% since 12:01… The removal of retry on payment client at 11:58, which occurred shortly before the error rate spike, may be a contributing factor." — the deploy was identified because the workflow always fetched it.`},{id:`agent`,title:`agent.py — a minimal agent loop with boundaries`,language:`python`,code:`"""A minimal agent: the model chooses tools in a loop, inside explicit boundaries."""
import json
import time
from dataclasses import dataclass, field

from llm import chat
from sre_tools import SCHEMAS, TOOLS


@dataclass
class Boundaries:
    allowed_tools: set[str]
    max_steps: int = 6                                  # model calls
    max_tool_calls: int = 8


@dataclass
class Trace:
    steps: list[str] = field(default_factory=list)


def run_agent(goal: str, limits: Boundaries) -> tuple[str, Trace]:
    trace = Trace()
    tools = [s for s in SCHEMAS if s["function"]["name"] in limits.allowed_tools]
    messages = [{"role": "system", "content": "You are an SRE agent. Investigate with the tools, "
                                              "then answer. Only use facts returned by tools."},
                {"role": "user", "content": goal}]
    tool_calls = 0
    for step in range(1, limits.max_steps + 1):
        msg = chat(messages, tools)
        messages.append(msg)
        if not msg.get("tool_calls"):
            return msg["content"], trace
        for call in msg["tool_calls"]:
            name, args = call["function"]["name"], call["function"]["arguments"]
            tool_calls += 1
            if name not in limits.allowed_tools or tool_calls > limits.max_tool_calls:
                result = f"refused: {name} is not permitted or the tool budget is used up"
            else:
                result = TOOLS[name](**args)
            trace.steps.append(f"step {step}: {name}({json.dumps(args)}) -> {result.splitlines()[0]}")
            messages.append({"role": "tool", "tool_name": name, "content": result})
    return "stopped: step limit reached before an answer", trace


if __name__ == "__main__":
    t0 = time.perf_counter()
    answer, trace = run_agent(
        "Investigate the active alerts. What is the most likely cause of the checkout errors?",
        Boundaries(allowed_tools={"list_alerts", "get_service_health", "get_recent_deploys"}))
    print("\\n".join(trace.steps))
    print(answer)
    print(f"[agent] tool calls: {len(trace.steps)}, {time.perf_counter() - t0:.1f}s")`,walkthrough:[{lines:`10-14`,text:`The boundaries as data: which tools, how many model calls and how many tool calls. Making them explicit means they can be logged, tested and changed per task.`},{lines:`17-19`,text:`A trace of every step — the agent's audit log and your main debugging tool.`},{lines:`24`,text:`The model only sees allowed tools. Hiding a tool is the first line of defence; refusing it at execution time (line 37) is the second.`},{lines:`29-33`,text:`The loop: call the model; plain text means the agent decided it is done.`},{lines:`34-40`,text:`Every proposed call is checked against the allow-list and the tool budget before it runs. A refusal is returned to the model as a tool result, so it can adapt.`},{lines:`41-42`,text:"Record the step and append the result in Ollama's `tool` role format."},{lines:`43`,text:`If the step limit is reached, say so plainly instead of inventing an answer.`}],runNote:'Real run (llama3.2, temperature 0, 9.5 s): one tool call, `list_alerts`, then the answer "the most likely cause of the checkout errors is the high disk usage on database server db-1" — wrong: the agent stopped early and never checked health or deploys. With a sharper system prompt ("check the health AND the recent deploys…") it called `get_service_health` once and answered "a bottleneck or a performance issue", recommending to check deploys itself. Removing the deploy tool gave the identical trace. With `max_steps=1` the run ended "stopped: step limit reached before an answer" after 0.9 s.'},{id:`claude-agent`,title:`claude_agent.py — the same loop on Claude, with a token budget`,language:`python`,code:`"""The same bounded agent loop on Claude, with a token budget as a third limit."""
import anthropic

from sre_tools import SCHEMAS, TOOLS

client = anthropic.Anthropic()

CLAUDE_TOOLS = [{"name": s["function"]["name"], "description": s["function"]["description"],
                 "input_schema": {**s["function"]["parameters"], "additionalProperties": False},
                 "strict": True} for s in SCHEMAS]


def run_agent(goal: str, allowed: set[str], max_steps: int = 6, max_tokens_total: int = 50_000) -> str:
    tools = [t for t in CLAUDE_TOOLS if t["name"] in allowed]
    messages = [{"role": "user", "content": goal}]
    used = 0
    for step in range(1, max_steps + 1):
        response = client.messages.create(
            model="claude-opus-5-5", max_tokens=4096, tools=tools, messages=messages,
            system="You are an SRE agent. Investigate with the tools, then answer. "
                   "Check recent deploys of an affected service before naming a cause.")
        used += response.usage.input_tokens + response.usage.output_tokens
        if response.stop_reason != "tool_use":
            return "".join(b.text for b in response.content if b.type == "text")
        if used > max_tokens_total:
            return f"stopped: token budget used up ({used} tokens) after step {step}"

        messages.append({"role": "assistant", "content": response.content})
        results = []
        for block in response.content:
            if block.type != "tool_use":
                continue
            if block.name in allowed:
                content, is_error = TOOLS[block.name](**block.input), False
            else:
                content, is_error = f"{block.name} is not permitted for this agent", True
            print(f"  step {step}: {block.name}({block.input}) -> {content.splitlines()[0]}")
            results.append({"type": "tool_result", "tool_use_id": block.id,
                            "content": content, "is_error": is_error})
        messages.append({"role": "user", "content": results})
    return "stopped: step limit reached before an answer"


if __name__ == "__main__":
    print(run_agent("What is the most likely cause of the checkout errors?",
                    allowed={"list_alerts", "get_service_health", "get_recent_deploys"}))`,walkthrough:[{lines:`8-10`,text:"Convert the shared definitions to Claude's tool format: `input_schema`, `additionalProperties: false` and `strict: true`, so tool inputs always match the schema (Day 18)."},{lines:`13-16`,text:`Three limits as parameters: steps, the allowed tool set and a total token budget across the run.`},{lines:`18-21`,text:`One Messages API call per step. The system prompt states the investigation rule that the small local model ignored.`},{lines:`22-26`,text:"Count input plus output tokens every step — each step resends the whole conversation, so cost grows faster than the number of steps. Any stop reason other than `tool_use` ends the loop; production code should also handle `max_tokens` and `refusal` explicitly."},{lines:`28-40`,text:"Append the assistant content unchanged, run allowed tools, return disallowed ones as `is_error` results, and send all results in one user message."},{lines:`41`,text:`The honest stop message when the step limit is reached.`}],runNote:"Checked against a local mock of the Messages API (no real Claude output is claimed here): the request carried the three strict tool definitions, the loop executed `list_alerts`, sent the `tool_result` back and returned the final text. Run it with real credentials (`ant auth login` or `ANTHROPIC_API_KEY`) to compare its trace with the llama3.2 agent."}],exercises:[{title:`Read the traces`,level:`beginner`,task:"Run `workflow.py` and `agent.py` and write down, for each, the tool calls made, the model calls, the time and whether the answer named the 11:58 deploy.",solution:`The workflow always gathers all the evidence, so its answer can only be as wrong as the summarisation. The agent's answer depends on which tools it chose; with llama3.2 it stopped after one or two calls.`},{title:`Add a wall-clock limit`,level:`intermediate`,task:'Add `max_seconds` to `Boundaries` and stop the loop with "stopped: time limit" when it is exceeded. Test it with a tool that sleeps for two seconds.',solution:"Record `time.monotonic()` at the start and check it before every model call and every tool call. Use a monotonic clock, not wall time, so clock changes cannot extend or cut the budget."},{title:`Evidence check before answering`,level:`intermediate`,task:'Make the harness reject a final answer that comes before both `get_service_health` and `get_recent_deploys` were called for the service, by appending a user message "You have not checked X yet" and continuing.',solution:`This moves a rule from the prompt (which the model may ignore) into code (which it cannot). Keep the step limit, or a stubborn model can loop between answering and being told to continue.`},{title:`Workflow or agent?`,level:`advanced`,task:`For five tasks from your own work, decide single call, workflow or agent, scoring complexity, value, model capability and cost of errors. Implement the one you scored as an agent with explicit boundaries.`,solution:`Most tasks end up as workflows: the steps are known even if the content varies. Choose an agent only when the next step genuinely depends on what was found, and when errors can be caught (tests, review, rollback).`}],commonMistakes:[`Building an agent for a task whose steps are known — a workflow is cheaper, faster, easier to test and, as today's run showed, can be more correct.`,"Writing `while True` around the model call with no step, token or time limit.",`Giving the agent every available tool instead of the minimum set its job needs.`,`Trusting the model to follow procedural instructions ("always check deploys") instead of enforcing them in the harness.`,`Returning a guessed answer when a limit is hit instead of an explicit "stopped" result.`,`Running agents without a trace, so a wrong answer cannot be explained or reproduced.`],industryUseCases:[`Software engineering agents that edit code and run tests in a sandbox with step and time limits.`,`Operations agents restricted to read-only diagnostics, with write actions behind human approval.`,`Back-office agents reconciling invoices and orders, escalating exceptions instead of acting on them.`,`Research and analyst assistants that gather sources iteratively and cite them.`],interviewQuestions:[{question:`What is the difference between a workflow and an agent?`,answer:`In a workflow, code defines the sequence of steps and calls the model at fixed points. In an agent, the model chooses the next action in a loop based on tool results and decides when it is done. Workflows are more predictable and testable; agents handle open-ended tasks.`},{question:`When would you not use an agent?`,answer:`When the steps are known in advance, when errors are costly and hard to detect, when latency or cost budgets are tight, or when the model is not reliable at the task. A single call or a workflow is then cheaper and more predictable.`},{question:`What boundaries do you put on an agent?`,answer:`A minimal tool allow-list, read-only tools by default, a step limit, tool-call and token budgets, a wall-clock timeout, approval for consequential actions, validation of every tool call, and a full trace of the run.`},{question:`Why might an agent give a worse answer than a simple pipeline?`,answer:`Because it can stop early or choose the wrong tools; correctness then depends on the model's decisions. A workflow always gathers the same evidence. Smaller models in particular under-investigate, which is why procedural rules belong in the harness, not only in the prompt.`}],checkpoint:[`Can you draw the agent loop and mark where the harness enforces each boundary?`,`Can you explain why the workflow found the deploy and the agent did not?`,`Can you add a new boundary (time, cost) to the loop and test that it stops honestly?`,`Can you justify, for a given task, whether it should be a single call, a workflow or an agent?`],summary:[`An agent is a model choosing its next action in a loop until it decides it is done; the harness runs everything.`,`Workflows fix the steps in code; agents let the model decide — more flexible, less predictable.`,`Boundaries (allowed tools, steps, budgets, time, approval) are enforced in code, and limits stop with an honest message.`,`On the same incident, the llama3.2 workflow named the real cause while the agent stopped early and blamed the wrong system.`,`Choose the simplest tier that works; use an agent only when the task needs model-driven decisions and errors can be caught.`],resources:[{title:`Anthropic — Building effective agents`,url:`https://www.anthropic.com/research/building-effective-agents`},{title:`Claude docs — Tool use overview`,url:`https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview`},{title:`Ollama — Tool support`,url:`https://ollama.com/blog/tool-support`}],versionNotes:[`Real outputs were produced with llama3.2 on Ollama (temperature 0). Larger models usually investigate more thoroughly; the boundaries matter either way.`,`The Claude loop was checked only against a local mock of the Messages API; its behaviour on a real model is not claimed here.`]};export{e as default};