var e={day:18,phase:3,title:`Function Calling`,tagline:`Let a model request actions through typed tools — definitions, the tool-use loop, validation, permissions and safe execution.`,estimatedMinutes:120,objectives:[`Explain function calling: the model proposes a tool call as structured data and your code decides whether and how to run it.`,`Define tools with names, descriptions and JSON Schemas generated from Pydantic, using strict mode where supported.`,`Implement the tool-use loop: detect tool calls, execute them, return results (including errors) and continue until a final answer.`,`Apply safe integration patterns: allow-lists, argument validation, read-only vs approval-required tools, bounded loops and error results.`,`Run the same tools on Claude and on a local model and compare their behaviour.`],introduction:'So far the model could only produce text. **Function calling** (also called **tool use**) lets it ask your program to do something: check a service\'s health, query a database, look up a runbook, open a ticket. The model never runs anything itself. It returns a **structured request** — "call `get_service_health` with `{"service": "checkout"}`" — and **your code** validates it, decides whether it is allowed, executes it, and sends the result back. The model then continues with real data instead of guessing.\n\nThis is the bridge from chatbots to useful assistants and, from Day 23, to agents. It is also where risk enters: once a model can trigger actions, a wrong or manipulated tool call can change real systems. So today has two halves: the **mechanics** (tool definitions and the tool-use loop, on Claude and on a local model) and the **safety patterns** that every production integration needs. You will see a real local model call tools correctly, get blocked by an approval gate when it tries to restart a service — and then invent a reason for the denial.',whyItExists:`A language model's knowledge is frozen at training time and it has no access to your systems. Without tools, asking "is checkout healthy?" produces a confident guess. Before function calling, developers asked the model to emit special text like "ACTION: check_health(checkout)" and parsed it with regexes — fragile and easy to break.

Providers trained models to emit **tool calls as structured data** against declared schemas, and added a protocol for returning results. This makes it practical to connect models to live data and actions with the same reliability as structured outputs (Day 17), while keeping execution — and therefore control — in your code.`,problemItSolves:`- **Stale or missing knowledge:** tools fetch live facts (metrics, tickets, documents) at answer time.
- **Hallucinated facts:** the answer is grounded in tool results instead of model memory.
- **Fragile text parsing:** tool calls arrive as validated JSON matching a schema.
- **Taking action:** the model can trigger operations, with your code enforcing what is permitted.
- **Separation of concerns:** the model decides *what* to call; deterministic code decides *whether* and *how*.`,internalWorking:'#### The protocol\n\n1. You send the conversation plus a list of **tool definitions**: `name`, `description` and `input_schema` (JSON Schema).\n2. The model either answers in text or returns one or more **tool_use** blocks (`id`, `name`, `input`) and stops with `stop_reason: "tool_use"`.\n3. Your code appends the assistant message (with its tool_use blocks) to the history, executes each call, and appends **one user message** containing a **tool_result** block per call, each referencing its `tool_use_id`. A failed call is still returned, with `is_error: true` and an explanation.\n4. You call the API again with the longer history. Repeat until `stop_reason` is no longer `tool_use`, or until your own turn limit.\n\nThe API is stateless (Day 15), so the full history — including tool calls and results — is resent each round. Tool results cost input tokens: keep them short and relevant.\n\n#### How the model chooses a tool\n\nThe model reads the tool names, descriptions and schemas as part of the prompt. **Descriptions are prompts**: say what the tool does, when to use it, what it returns, and any caveats ("Disruptive"). Clear names and narrow, well-described parameters reduce wrong calls. Several independent calls may be returned at once (**parallel tool use**); return all their results together in one user message.\n\n#### Controlling tool choice\n\nBy default (`tool_choice: auto`) the model decides whether to call a tool. Some models allow forcing a call; current Claude models such as Opus 5.5 reject forced choice (`any`/`tool`) with a 400, so you use `auto`, say in the prompt which tool to use, and check whether a call was actually made. `strict: true` on a tool makes Claude\'s arguments match the schema exactly; strict mode supports a subset of JSON Schema (no `pattern`, `minLength`, `minimum`… — enforce those in your own validation).\n\n#### Safety is your job\n\nThe model\'s output is **untrusted input**, even when it looks well-formed. A prompt-injected document can persuade a model to call tools you did not intend (Days 28 and 45). Production patterns:\n\n- **Allow-list** tools by name; unknown names become error results.\n- **Validate arguments** (Pydantic) before execution — enums and patterns stop injection like `"db-1; rm -rf /"`.\n- **Least privilege:** read-only tools by default; credentials scoped to what each tool needs.\n- **Human approval** for disruptive or irreversible actions, enforced in code, not by asking the model nicely.\n- **Bounded loops** (max rounds), timeouts per tool, and audit logs of every call and result.\n- **Errors as results**: return failures to the model as `is_error` results so it can adapt, instead of crashing the request.',architecture:{overview:`The tool-use loop with a safety layer between the model and your systems:`,diagram:`
 user question
      │
      v
 ┌── messages + tool definitions ──> model ──┐
 │                                           │ stop_reason == "tool_use"?
 │                                           │   no ──> final answer
 │                                           v   yes
 │                              tool_use blocks {id, name, input}
 │                                           │
 │              ┌──────────── safety layer (your code) ────────────┐
 │              │ name in allow-list?          no ─> error result  │
 │              │ args valid (Pydantic)?       no ─> error result  │
 │              │ needs approval? approved?    no ─> error result  │
 │              │ execute with timeout ─ exception ─> error result │
 │              │ audit log: who/what/args/result                  │
 │              └──────────────────────────────────────────────────┘
 │                                           │
 │                 tool_result blocks (one user message, ids matched)
 └─────────────────── append + call again (max N rounds) ────────────`,steps:[`Declare a small set of tools with precise descriptions and schemas.`,`Run the loop: call, detect tool_use, validate and execute, return all results in one message, repeat.`,`Enforce allow-lists, argument validation, approvals, timeouts and round limits in code.`,`Log every tool call and result for audit and debugging.`]},terminology:[{term:`Function calling / tool use`,definition:`A model capability to return structured requests to call developer-defined functions, which the application executes.`},{term:`Tool definition`,definition:`Name, description and JSON Schema of a tool's input, sent with the request so the model knows what it can call.`},{term:`tool_use block`,definition:`Part of an assistant response containing a tool call: an id, the tool name and the input arguments.`},{term:`tool_result block`,definition:`Part of the next user message returning a tool's output (or error) for a specific tool_use_id.`},{term:`tool_choice`,definition:`Request setting controlling whether the model may, must or must not call tools. Current Claude models only accept auto and none.`},{term:`Strict tool use`,definition:`A mode (strict: true) in which the model's tool arguments are guaranteed to match the schema exactly.`},{term:`Parallel tool use`,definition:`The model returning several independent tool calls in one response; all results go back in one message.`},{term:`Human-in-the-loop approval`,definition:`Requiring a person to approve specific tool calls (usually disruptive ones) before they execute.`},{term:`Least privilege`,definition:`Giving each tool only the permissions and data access it strictly needs.`}],realWorldExamples:[`An on-call assistant answers "why is checkout slow?" by calling read-only tools for metrics, recent deploys and error logs, then summarising — it can suggest a rollback but cannot perform one.`,`A customer-support bot looks up order status and can issue refunds up to a small limit automatically; larger refunds create an approval task for a human.`,`A data assistant turns questions into SQL through a tool that only accepts SELECT statements against a read replica with a row limit.`,`An IDE assistant reads files and runs tests via tools; writing to files is allowed only inside the project directory.`],cppBridge:"Function calling is a **remote procedure call where the caller is untrusted**:\n\n- Tool definitions are like an **IDL or a command table** (`std::unordered_map<std::string, Handler>`) — the model can only name entries in your table.\n- The tool_use block is a **serialized request**; validating it with Pydantic is the same discipline as validating a network message before acting on it.\n- The approval gate is like a **capability check** or `sudo`: the code path for privileged operations requires an extra token the model cannot forge.\n- Returning `is_error` results instead of throwing is like returning `std::expected<T, Error>` across a boundary: the caller (the model) gets a value it can reason about.\n- The bounded loop is a **watchdog**: an agent without a turn limit is an unbounded `while(true)` that spends money.",implementation:"Build a safe SRE tool layer and drive it from two models:\n\n1. `tools.py`: three tools (service health, disk usage, restart) with Pydantic argument models, a registry with descriptions and approval flags, a schema converter for Claude's strict mode, and `run_tool` that enforces allow-list, validation, approval and error handling.\n2. `test_tools.py`: unit tests proving every safety path without any model.\n3. `claude_tools.py`: the Claude tool-use loop with a turn limit and an approval callback.\n4. `ollama_tools.py`: the same registry driven by a local model through Ollama's tool-calling API.\n5. Run the tests (`python -m pytest -q`), then the local loop, and read every printed tool call.",codeExamples:[{id:`registry`,title:`tools.py — a safe tool registry`,language:`python`,code:`"""A small, safe tool registry: schemas from Pydantic, validated arguments, permission levels."""
from dataclasses import dataclass
from typing import Callable, Literal

from pydantic import BaseModel, Field, ValidationError

# Fake monitoring data so the example runs anywhere.
HEALTH = {"checkout": {"error_rate": 0.38, "p99_ms": 2400}, "search": {"error_rate": 0.001, "p99_ms": 180}}
DISK = {"db-1": 91, "web-1": 40}


class ServiceArgs(BaseModel):
    service: Literal["checkout", "search"] = Field(description="Service to inspect")


class HostArgs(BaseModel):
    host: str = Field(description="Host name, for example db-1", pattern=r"^[a-z]+-\\d+$")


class RestartArgs(BaseModel):
    service: Literal["checkout", "search"]


def get_service_health(a: ServiceArgs) -> str:
    h = HEALTH[a.service]
    return f"{a.service}: error_rate={h['error_rate']:.1%}, p99={h['p99_ms']}ms"


def get_disk_usage(a: HostArgs) -> str:
    if a.host not in DISK:
        raise LookupError(f"unknown host {a.host}")
    return f"{a.host}: disk {DISK[a.host]}% used"


def restart_service(a: RestartArgs) -> str:
    return f"restart of {a.service} scheduled"


@dataclass
class Tool:
    fn: Callable
    args: type[BaseModel]
    description: str
    needs_approval: bool = False


TOOLS = {
    "get_service_health": Tool(get_service_health, ServiceArgs, "Current error rate and p99 latency of a service."),
    "get_disk_usage": Tool(get_disk_usage, HostArgs, "Disk usage percentage of a host."),
    "restart_service": Tool(restart_service, RestartArgs, "Restart a service. Disruptive.", needs_approval=True),
}


# Constraints strict tool schemas do not accept; run_tool still enforces them with Pydantic.
UNSUPPORTED = {"pattern", "minLength", "maxLength", "minimum", "maximum", "multipleOf"}


def strict_schema(schema: dict) -> dict:
    out = {k: v for k, v in schema.items() if k not in UNSUPPORTED}
    if "properties" in out:
        out["properties"] = {n: strict_schema(p) for n, p in out["properties"].items()}
    if out.get("type") == "object":
        out["additionalProperties"] = False
    return out


def claude_tool_defs() -> list[dict]:
    return [{"name": name, "description": t.description, "strict": True,
             "input_schema": strict_schema(t.args.model_json_schema())}
            for name, t in TOOLS.items()]


def run_tool(name: str, raw_args: dict, approve: Callable[[str, BaseModel], bool]) -> tuple[str, bool]:
    """Execute a tool call safely. Returns (content, is_error)."""
    tool = TOOLS.get(name)
    if tool is None:
        return f"unknown tool {name!r}", True
    try:
        args = tool.args.model_validate(raw_args)
    except ValidationError as e:
        return f"invalid arguments: {e.errors()[0]['msg']}", True
    if tool.needs_approval and not approve(name, args):
        return "not approved by operator; do not retry", True
    try:
        return tool.fn(args), False
    except Exception as e:  # tool failures go back to the model, not up the stack
        return f"tool failed: {e}", True`,walkthrough:[{lines:`7-9`,text:`Fake monitoring data so the example runs offline. In production these functions would call Prometheus, a CMDB or a cloud API.`},{lines:`12-21`,text:"One Pydantic model per tool's arguments. `Literal` restricts services to known names; the regex `pattern` restricts host names so injection strings cannot pass."},{lines:`24-36`,text:"The tool functions receive validated argument objects, never raw dicts. `get_disk_usage` raises for unknown hosts, like a real API would."},{lines:`39-51`,text:"The registry is the allow-list. Each entry has a description the model reads and a `needs_approval` flag; restart is marked disruptive."},{lines:`54-63`,text:"Strict tool schemas support a subset of JSON Schema. `strict_schema` removes unsupported constraints (like `pattern`) from what is sent and sets `additionalProperties: false` on objects; the constraints are still enforced by Pydantic in `run_tool`."},{lines:`66-69`,text:"Claude tool definitions: name, description, `strict: True` and the input schema."},{lines:`72-86`,text:"`run_tool` is the safety layer: unknown tool → error; invalid args → error; approval required and not granted → error; exceptions → error. Every path returns `(content, is_error)` so the loop can send it back to the model."}]},{id:`tests`,title:`test_tools.py — test the safety layer without a model`,language:`python`,code:`from tools import run_tool


def allow(name, args):
    return True


def deny(name, args):
    return False


def test_valid_read_only_call():
    assert run_tool("get_disk_usage", {"host": "db-1"}, deny) == ("db-1: disk 91% used", False)


def test_unknown_tool_is_an_error_result():
    content, is_error = run_tool("drop_database", {}, allow)
    assert is_error and "unknown tool" in content


def test_invalid_arguments_never_reach_the_function():
    content, is_error = run_tool("get_disk_usage", {"host": "db-1; rm -rf /"}, allow)
    assert is_error and content.startswith("invalid arguments")


def test_disruptive_tool_needs_approval():
    assert run_tool("restart_service", {"service": "checkout"}, deny)[1] is True
    assert run_tool("restart_service", {"service": "checkout"}, allow) == ("restart of checkout scheduled", False)


def test_tool_exception_becomes_error_result():
    content, is_error = run_tool("get_disk_usage", {"host": "db-9"}, allow)
    assert is_error and "unknown host db-9" in content`,walkthrough:[{lines:`4-9`,text:`Approval callbacks are injected, so tests can approve or deny deterministically.`},{lines:`12-18`,text:`A normal read-only call works without approval; an unknown tool name becomes an error result instead of an exception.`},{lines:`21-23`,text:`An injection-style argument fails validation, so the function is never called.`},{lines:`26-28`,text:`Restart is blocked when denied and runs only when approved.`},{lines:`31-33`,text:`A tool exception is converted into an error result for the model.`}],runNote:"`python -m pytest -q test_tools.py` → `5 passed`."},{id:`claude-loop`,title:`claude_tools.py — the tool-use loop on Claude`,language:`python`,code:`import anthropic

from tools import claude_tool_defs, run_tool

client = anthropic.Anthropic()
MAX_TURNS = 5


def deny_all(name, args) -> bool:
    print(f"  approval requested for {name}({args.model_dump()}) -> denied")
    return False


def investigate(question: str) -> str:
    messages = [{"role": "user", "content": question}]
    for _ in range(MAX_TURNS):
        response = client.messages.create(
            model="claude-opus-5-5",
            max_tokens=4096,
            system="You are an SRE assistant. Use the tools to check facts before answering.",
            tools=claude_tool_defs(),
            messages=messages,
        )
        if response.stop_reason != "tool_use":
            return "".join(b.text for b in response.content if b.type == "text")

        messages.append({"role": "assistant", "content": response.content})
        results = []
        for block in response.content:
            if block.type == "tool_use":
                content, is_error = run_tool(block.name, block.input, approve=deny_all)
                print(f"  tool {block.name}({block.input}) -> {content}")
                results.append({"type": "tool_result", "tool_use_id": block.id,
                                "content": content, "is_error": is_error})
        messages.append({"role": "user", "content": results})
    return "stopped: too many tool rounds"


print(investigate("Is checkout healthy right now? If not, should we restart it?"))`,walkthrough:[{lines:`6`,text:`A hard limit on model round-trips. Without it, a confused model can loop and spend money indefinitely.`},{lines:`9-11`,text:`The approval callback. Here it always denies and logs; a real system would ask a human (chat button, ticket) and record who approved.`},{lines:`17-23`,text:"A normal Messages call plus `tools`. `tool_choice` is left at its default `auto`; current Claude models reject forced tool choice."},{lines:`24-25`,text:`If the model did not request tools, its text is the final answer.`},{lines:`27`,text:`Append the assistant turn **including** its tool_use blocks — the next request must contain them so tool results can refer to their ids.`},{lines:`28-34`,text:"Execute each tool call through the safety layer and build one tool_result per call with the matching `tool_use_id` and `is_error`."},{lines:`35`,text:`All results go back in a **single** user message, then the loop calls the model again.`}],runNote:`Needs Claude credentials. The loop was checked with anthropic 2.20 against a local mock server: the request carried the three strict tool definitions, the mock returned a tool_use for get_service_health, the loop executed it ("checkout: error_rate=38.0%, p99=2400ms") and sent back [user, assistant, user] with the tool_result. Real Claude answers are not quoted.`},{id:`ollama-loop`,title:`ollama_tools.py — the same tools on a local model`,language:`python`,code:`"""The same tools on a local model through Ollama's tool-calling API."""
import httpx

from tools import TOOLS, run_tool

http = httpx.Client(base_url="http://127.0.0.1:11434", timeout=120)
OLLAMA_TOOLS = [{"type": "function", "function": {
    "name": name, "description": t.description, "parameters": t.args.model_json_schema()}}
    for name, t in TOOLS.items()]


def ask(question: str, max_turns: int = 4) -> str:
    messages = [{"role": "system", "content": "You are an SRE assistant. Use tools to check facts."},
                {"role": "user", "content": question}]
    for _ in range(max_turns):
        msg = http.post("/api/chat", json={"model": "llama3.2", "stream": False, "messages": messages,
                                           "tools": OLLAMA_TOOLS, "options": {"temperature": 0}}).json()["message"]
        messages.append(msg)
        if not msg.get("tool_calls"):
            return msg["content"]
        for call in msg["tool_calls"]:
            name, args = call["function"]["name"], call["function"]["arguments"]
            content, is_error = run_tool(name, args, approve=lambda n, a: False)
            print(f"  tool {name}({args}) -> {'ERROR ' if is_error else ''}{content}")
            messages.append({"role": "tool", "tool_name": name, "content": content})
    return "stopped: too many tool rounds"


print(ask("What is the disk usage on db-1?"))
print(ask("Is checkout healthy right now?"))
print(ask("Restart the checkout service."))`,walkthrough:[{lines:`7-9`,text:"Ollama uses a different tool format (`type: function` with `parameters`), generated from the same Pydantic models. The registry and safety layer are shared — only the adapter differs."},{lines:`16-20`,text:"The model's reply either contains `tool_calls` or a final `content`."},{lines:`21-25`,text:'Each call goes through `run_tool` with an approval callback that always denies; results are returned as `role: "tool"` messages.'},{lines:`29-31`,text:`Three questions: two need read-only tools, one asks for a disruptive action.`}],runNote:`Real run (llama3.2, temperature 0): (1) called get_disk_usage({"host": "db-1"}) → "The current disk usage on db-1 is 91%." (2) called get_service_health({"service": "checkout"}) and explained the 38% error rate and 2400 ms p99. (3) called restart_service, which the approval gate blocked; the model then wrote "…was not approved by the operator. This is likely due to the service being in a critical state…" — an invented reason — and offered to retry despite the "do not retry" result. The gate worked because it is code; the model's explanation was fiction.`}],exercises:[{title:`Add a read-only tool`,level:`beginner`,task:'Add `get_recent_deploys(service)` returning a fake list of deploys with times, register it, and ask "Did anything change on checkout recently?" through the local loop.',solution:`Add an args model with the service Literal, a function returning a short string, and a registry entry without approval. The model should call the new tool when the question matches its description — if it does not, improve the description.`},{title:`Audit log`,level:`intermediate`,task:"Make `run_tool` append a JSON line per call to `audit.jsonl` with timestamp, tool, arguments, approved flag, is_error and a truncated result.",solution:'Write the record in a `finally`-style path so every outcome (unknown, invalid, denied, error, success) is logged; never log secrets. Audit logs are how you answer "what did the assistant do during the incident?"'},{title:`Interactive approval`,level:`intermediate`,task:"Replace the deny-all callback with one that prints the proposed call and asks the operator `y/N` on the console. Restart checkout through the local loop and approve it.",solution:`The callback shows tool name and validated args, reads input, and returns True only for an explicit "y". Default-deny matters: an empty answer or timeout must not approve.`},{title:`Tool-call evaluation`,level:`advanced`,task:`Write 10 questions with the tool (and arguments) you expect, run them through a model, and score correct tool selection and correct arguments separately.`,solution:`Record the first tool call per question and compare name and args to expectations. Separate scores show whether descriptions (selection) or schemas/prompts (arguments) need work, and catch regressions when tools are added.`}],commonMistakes:[`Executing whatever the model asks for without an allow-list, validation and approvals — the model is not a security boundary.`,`Giving tools broad credentials (admin database user, cluster-admin) when read-only access would do.`,`Forgetting to append the assistant message with its tool_use blocks before the tool results, which makes the next request invalid.`,`Splitting parallel tool results across several user messages instead of returning them together.`,`Raising exceptions out of the loop on tool failure instead of returning an error result the model can react to.`,`No turn limit, timeouts or cost cap on the loop.`,`Trusting the model's explanation of tool results — as the local run showed, it may invent reasons.`,`Using tool_choice any/tool on models that reject it; use auto, prompt for the tool, and check whether it was called.`],industryUseCases:[`Operations copilots that query observability stacks and runbooks, with remediation actions behind approvals.`,`Customer service assistants with order, billing and CRM tools scoped per customer.`,`Internal data assistants that call vetted query tools against read replicas.`,`Developer tools that read code, run tests and open pull requests under repository permissions.`],interviewQuestions:[{question:`Walk through the function-calling loop.`,answer:`Send messages with tool definitions; if the response stops with tool_use, append the assistant message, execute each call after validation and permission checks, append one user message with tool_result blocks matched by id (errors flagged), and call again until the model gives a final answer or a turn limit is reached.`},{question:`How do you make tool use safe in production?`,answer:`Treat tool calls as untrusted input: allow-list tools, validate arguments with schemas, least-privilege credentials, human approval for disruptive actions enforced in code, timeouts and turn limits, error results instead of crashes, and audit logging of every call.`},{question:`The model keeps calling the wrong tool. What do you change?`,answer:`Improve names and descriptions (when to use, what it returns), narrow parameters with enums, reduce overlapping tools, add guidance in the system prompt, and measure tool-selection accuracy on a test set before and after.`},{question:`What is the difference between structured outputs and function calling?`,answer:`Structured outputs shape the final answer into a schema for your code to consume. Function calling lets the model request an action mid-conversation; your code executes it and returns results so the model can continue. Both rely on schemas and validation.`}],checkpoint:[`Can you describe the messages exchanged in one tool-use round, including ids?`,`Can you list five safety controls between a tool call and its execution?`,`Can you explain why a failed tool call should be returned as a result rather than raised?`,`Can you run the same tool registry on two providers by changing only the adapter?`],summary:[`The model proposes tool calls as structured data; your code validates, authorises and executes them.`,`The loop: tool definitions → tool_use → execute → tool_result (matched ids, errors flagged) → repeat with a turn limit.`,`Descriptions and schemas are prompts: they decide which tool is chosen and how well arguments are filled.`,`Safety lives in code: allow-list, validation, least privilege, approvals, timeouts, audit logs.`,`Models can misuse tools and misexplain results — gates must not depend on the model's cooperation.`],resources:[{title:`Claude docs — Tool use overview`,url:`https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview`},{title:`Claude docs — Parallel tool use`,url:`https://platform.claude.com/docs/en/agents-and-tools/tool-use/parallel-tool-use`},{title:`Ollama — Tool support`,url:`https://ollama.com/blog/tool-support`},{title:`OWASP Top 10 for LLM Applications (excessive agency)`,url:`https://genai.owasp.org/llm-top-10/`}],versionNotes:["Current Claude models (e.g. Opus 5.5) reject forced tool_choice (`any`/`tool`); older models accept it.",`Strict tool schemas support a subset of JSON Schema; the SDK's tool helpers strip unsupported constraints automatically, plain dict definitions (as here) must do it themselves.`,`Ollama's tool-calling message format (role "tool" with tool_name) is from the Ollama version used here (0.40); check the API docs for your version.`]};export{e as default};