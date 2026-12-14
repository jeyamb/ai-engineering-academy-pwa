var e={day:25,phase:4,title:`Tools and Integrations`,tagline:`Connecting agents to real systems safely: a tool gateway with permissions, rate limits, retries and idempotency, and the Model Context Protocol for sharing tools between applications.`,estimatedMinutes:150,objectives:[`Wrap HTTP APIs as agent tools behind a gateway that enforces permissions, rate limits, timeouts and output size limits.`,`Retry only idempotent operations, and make write operations safe to repeat with idempotency keys.`,`Keep an audit log of every tool call an agent makes.`,`Explain what the Model Context Protocol (MCP) standardises, and build an MCP server and client with the Python SDK.`,`Connect an agent to tools discovered from an MCP server at run time.`],introduction:`Until now our tools were Python functions over fake dictionaries. Real agents call **real systems**: monitoring APIs, ticketing systems, deployment pipelines, databases. That changes the risks. A read can time out or fail transiently. A write can be sent twice — because the network failed after the server acted, or simply because the model asked twice. A model can call a dangerous tool nobody intended it to have.

Today has two parts:

1. **A tool gateway.** All tool calls go through one object that checks permissions (read-only agents cannot write), applies per-tool rate limits, retries reads on transient errors with backoff, attaches an **idempotency key** to writes so duplicates act only once, truncates large outputs and writes an audit record for every call. A small FastAPI "ops API" plays the external system, and five tests prove each behaviour.
2. **The Model Context Protocol (MCP).** Instead of re-implementing the same tools in every application, a team can expose them once as an **MCP server**; any MCP client — an IDE, a desktop assistant, your own agent — can discover and call them. You will build a server with two read-only tools, connect to it from a client, and drive it with a local llama3.2 agent.

The MCP run also repeats yesterday's lesson: the protocol worked perfectly, and the small model still stopped after one tool call.`,whyItExists:`Tool calls are where an agent touches the world, so they are where most real damage and most real failures happen. Networks fail, APIs rate-limit, and models repeat themselves. Without a gateway, each tool re-implements (or forgets) the same protections, and nobody can answer "what did the agent do?".

MCP exists because tool integrations were being rebuilt for every application and every model provider. A standard protocol lets one integration — a GitHub server, a database server, an internal ops server — work with many clients, the way USB lets one device work with many computers.`,problemItSolves:`- **Least privilege:** read-only runs cannot call write tools, enforced in code.
- **Duplicate actions:** idempotency keys make a repeated rollback a no-op instead of a second rollback.
- **Transient failures:** reads are retried with backoff; non-idempotent writes are not blindly retried.
- **Runaway usage:** per-tool rate limits cap how often an agent can act.
- **Integration sprawl:** MCP lets one tool server serve many agents and applications.`,internalWorking:`#### The gateway's checks, in order

1. **Known tool?** Unknown names return an error result, never an exception the agent loop must handle.
2. **Permission:** each tool is tagged \`read\` or \`write\`; the run carries a set of granted permissions.
3. **Rate limit:** a sliding window of call times per tool (here: 2 rollbacks per minute).
4. **Idempotency key for writes:** a hash of (run id, tool, arguments). The same request in the same run always produces the same key, and the server returns the stored result instead of acting again. This is the pattern payment APIs use for safe retries.
5. **Call with a timeout and retries:** reads are retried up to three times on 5xx and network errors, with exponential backoff; 4xx errors are not retried (they will not fix themselves); writes are attempted once.
6. **Truncate and audit:** large responses are cut to \`max_chars\` so they do not flood the context window, and an audit record is written for success and failure alike.

Errors go back to the model as **tool results with an error flag** so it can adapt ("permission denied", "rate limit").

#### Idempotent vs non-idempotent

GET, PUT and DELETE are idempotent by HTTP semantics: repeating them leaves the same state. POST is not, unless the server supports an idempotency key. Retrying a non-idempotent call after a timeout can double an action — the classic "charged twice" bug.

#### Model Context Protocol

MCP is an open protocol based on JSON-RPC. A **server** offers *tools* (callable functions with JSON Schema inputs), *resources* (readable data) and *prompts* (templates). A **client** connects over a transport — **stdio** for a local subprocess, or **Streamable HTTP** for a remote server — then lists and calls what the server offers. Tool **annotations** such as \`readOnlyHint\` describe behaviour; clients may use them in approval decisions, but they are hints from the server, not guarantees, so your gateway still enforces permissions.

The MCP Python SDK used here is version 2.x, where the high-level server class is \`MCPServer\` (it was called \`FastMCP\` in 1.x) and \`Client\` connects to a URL, a stdio command or an in-process server.`,architecture:{overview:`Every tool call passes through the gateway; MCP tools are discovered from a separate server process.`,diagram:`
   agent loop (model proposes calls)
        │ name, args
        v
   ┌──────────── Gateway ────────────┐
   │ known? ─ permission? ─ rate ok? │── no ──> error result (+ audit)
   │ write → Idempotency-Key header  │
   │ read  → retry 5xx with backoff  │
   │ truncate output, audit record   │
   └───────────────┬─────────────────┘
                   v HTTP
            ops API (FastAPI)  — stores results by idempotency key

   agent ── MCP Client ── stdio (JSON-RPC) ── MCP server process
              list_tools() → schemas → model tool definitions
              call_tool(name, args) → content + structured result`,steps:[`The model proposes a tool call; the harness passes it to the gateway.`,`The gateway validates name, permission and rate, then calls the API with a timeout, retries or an idempotency key.`,`The result, or an error, returns to the model and is written to the audit log.`,`For MCP tools, the client discovers schemas at start-up and forwards calls to the server process.`]},terminology:[{term:`Tool gateway`,definition:`A single component through which all agent tool calls pass, enforcing policy and recording an audit trail.`},{term:`Idempotency key`,definition:`A unique key sent with a write request so the server performs the action at most once and returns the stored result for repeats.`},{term:`Least privilege`,definition:`Granting an agent run only the permissions its task needs, such as read-only for investigation.`},{term:`Exponential backoff`,definition:`Waiting progressively longer between retries (0.2 s, 0.4 s, …) to avoid hammering a struggling service.`},{term:`MCP (Model Context Protocol)`,definition:`An open JSON-RPC protocol for exposing tools, resources and prompts to AI applications in a standard way.`},{term:`MCP server / client`,definition:`The server offers capabilities; the client, inside the AI application, discovers and calls them.`},{term:`stdio transport`,definition:`Running an MCP server as a subprocess and exchanging JSON-RPC messages over its standard input and output.`},{term:`Tool annotation`,definition:`Metadata such as readOnlyHint describing a tool's behaviour; a hint for clients, not an enforcement mechanism.`}],realWorldExamples:[`IDE and desktop assistants that connect to MCP servers for GitHub, databases, file systems and internal services.`,`Payment and billing APIs that require idempotency keys so that retried requests never charge twice.`,`Ops agents with read-only access to metrics and logs, and write actions such as restarts gated behind approval.`,`Enterprise platforms that put all agent tool calls behind one gateway for authentication, quotas and audit.`],cppBridge:"The gateway is the **proxy / decorator pattern** you would wrap around any risky subsystem in C++:\n\n- `Gateway::call` checks preconditions before forwarding, like a proxy object guarding access to a device handle.\n- Permissions are a **capability set** passed in at construction — the same idea as handing a component only the file descriptors it needs.\n- The sliding-window rate limiter is a `std::deque<steady_clock::time_point>` per tool; using a **monotonic clock** (`time.monotonic()` ≈ `std::chrono::steady_clock`) avoids bugs when wall time jumps.\n- Idempotency keys are the networking equivalent of a **sequence number** that lets a receiver discard duplicates in a reliable-delivery protocol.\n- MCP over stdio is plain **IPC through pipes** with a JSON-RPC message format — conceptually what you would do with `popen` and a line-delimited protocol.",implementation:"Build the gateway and the MCP integration:\n\n1. Write `ops_api.py`: `GET /health/{service}` with a switch to simulate 503s, and `POST /rollback/{service}` that requires an `Idempotency-Key` header.\n2. Write `gateway.py` with `ToolSpec`, `Gateway` and the two tool definitions.\n3. Write `test_gateway.py` using FastAPI's `TestClient` as the HTTP client, and run `python -m pytest -q test_gateway.py`.\n4. Install the MCP SDK (`pip install mcp`) and write `mcp_server.py` and `mcp_client.py`; run `python mcp_client.py` — it starts the server itself over stdio.\n5. Write `mcp_agent.py`, which converts discovered MCP tools into Ollama tool definitions, and run it with llama3.2.\n6. Read the audit log and the agent's trace, and decide which calls you would allow without approval.",codeExamples:[{id:`ops-api`,title:`ops_api.py — a fake external system with an idempotent write endpoint`,language:`python`,code:`"""A fake operations API: one read endpoint, one write endpoint that requires an idempotency key."""
from fastapi import FastAPI, Header, HTTPException

app = FastAPI()
HEALTH = {"checkout": {"error_rate": 0.38, "p99_ms": 2400}, "search": {"error_rate": 0.001, "p99_ms": 180}}
state = {"rollbacks": [], "by_key": {}, "fail_next_reads": 0}


@app.get("/health/{service}")
def health(service: str):
    if state["fail_next_reads"] > 0:                    # simulate a transient outage
        state["fail_next_reads"] -= 1
        raise HTTPException(503, "temporarily unavailable")
    if service not in HEALTH:
        raise HTTPException(404, f"unknown service {service}")
    return HEALTH[service]


@app.post("/rollback/{service}")
def rollback(service: str, idempotency_key: str = Header(...)):
    if idempotency_key in state["by_key"]:              # same key: return the first result, do nothing
        return state["by_key"][idempotency_key]
    state["rollbacks"].append(service)
    result = {"service": service, "rolled_back_to": "v2.3.0", "rollback_no": len(state["rollbacks"])}
    state["by_key"][idempotency_key] = result
    return result`,walkthrough:[{lines:`5-6`,text:`In-memory data and state: performed rollbacks, results stored by idempotency key, and a counter to simulate transient read failures.`},{lines:`9-16`,text:`The read endpoint can fail with 503 (transient, worth retrying) or 404 (permanent, not worth retrying).`},{lines:`19-22`,text:"The write requires an `Idempotency-Key` header (FastAPI maps the parameter name to the header). A key seen before returns the stored result without acting again."},{lines:`23-26`,text:`A new key performs the rollback once and stores its result under the key.`}]},{id:`gateway`,title:`gateway.py — permissions, rate limits, retries, idempotency and audit`,language:`python`,code:`"""A tool gateway: permissions, rate limits, retries for reads, idempotency for writes, audit log."""
import hashlib
import json
import time
from dataclasses import dataclass, field
from typing import Callable

import httpx


@dataclass
class ToolSpec:
    name: str
    permission: str                                     # "read" or "write"
    call: Callable[[httpx.Client, dict, dict], httpx.Response]
    per_minute: int = 30


@dataclass
class Gateway:
    http: httpx.Client
    tools: dict[str, ToolSpec]
    granted: set[str]                                   # permissions of this agent run
    run_id: str
    max_chars: int = 2000
    audit: list[dict] = field(default_factory=list)
    _calls: dict[str, list[float]] = field(default_factory=dict)

    def _rate_ok(self, name: str, limit: int) -> bool:
        now = time.monotonic()
        recent = [t for t in self._calls.get(name, []) if now - t < 60]
        self._calls[name] = recent
        if len(recent) >= limit:
            return False
        recent.append(now)
        return True

    def call(self, name: str, args: dict) -> tuple[str, bool]:
        spec = self.tools.get(name)
        if spec is None:
            return self._log(name, args, f"unknown tool {name}", True)
        if spec.permission not in self.granted:
            return self._log(name, args, f"permission denied: {name} needs '{spec.permission}'", True)
        if not self._rate_ok(name, spec.per_minute):
            return self._log(name, args, f"rate limit: {name} allows {spec.per_minute} calls/minute", True)

        headers = {}
        if spec.permission == "write":                  # same run + tool + args -> same key
            raw = json.dumps([self.run_id, name, args], sort_keys=True).encode()
            headers["Idempotency-Key"] = hashlib.sha256(raw).hexdigest()[:32]
        attempts = 3 if spec.permission == "read" else 1     # only retry what is safe to repeat
        for attempt in range(1, attempts + 1):
            try:
                r = spec.call(self.http, args, headers)
                if r.status_code < 500 or attempt == attempts:
                    break
            except httpx.TransportError as e:
                if attempt == attempts:
                    return self._log(name, args, f"network error: {e}", True)
            time.sleep(0.2 * 2 ** (attempt - 1))
        text = r.text[: self.max_chars]
        return self._log(name, args, text if r.is_success else f"HTTP {r.status_code}: {text}",
                         not r.is_success, attempts=attempt)

    def _log(self, name, args, content, is_error, attempts=0) -> tuple[str, bool]:
        self.audit.append({"run": self.run_id, "tool": name, "args": args, "error": is_error,
                           "attempts": attempts, "result": content[:120]})
        return content, is_error


TOOLS = {
    "get_health": ToolSpec("get_health", "read",
                           lambda h, a, hd: h.get(f"/health/{a['service']}", timeout=5)),
    "rollback": ToolSpec("rollback", "write",
                         lambda h, a, hd: h.post(f"/rollback/{a['service']}", headers=hd, timeout=30),
                         per_minute=2),
}`,walkthrough:[{lines:`11-16`,text:`A tool specification: name, required permission, how to call the API, and its own rate limit.`},{lines:`19-27`,text:`One gateway per agent run, holding the HTTP client, the granted permissions, the run id, the output limit and the audit log.`},{lines:`29-36`,text:`Sliding-window rate limiting on a monotonic clock: keep the call times of the last 60 seconds and refuse when the limit is reached.`},{lines:`38-45`,text:`Policy checks before any network traffic: unknown tool, missing permission, rate limit. Each returns an error result, which is also audited.`},{lines:`47-50`,text:`For writes, derive the idempotency key from run id, tool name and sorted arguments, so a repeated identical request in the same run reuses the key.`},{lines:`51-60`,text:`Reads get three attempts with backoff on 5xx and network errors; writes get exactly one. A 4xx breaks out immediately.`},{lines:`61-63`,text:`Truncate the body, prefix errors with the status code and return the result with an error flag.`},{lines:`65-68`,text:`Every call — allowed, refused or failed — becomes an audit record.`},{lines:`71-77`,text:`The two tools: a read with a 5-second timeout, and a write with a 30-second timeout limited to 2 calls per minute.`}]},{id:`gateway-tests`,title:`test_gateway.py — proving each protection`,language:`python`,code:`from fastapi.testclient import TestClient

import ops_api
from gateway import TOOLS, Gateway


def make(granted, run_id="run-1"):
    ops_api.state.update(rollbacks=[], by_key={}, fail_next_reads=0)
    return Gateway(TestClient(ops_api.app), TOOLS, granted=granted, run_id=run_id)


def test_read_only_agent_cannot_write():
    gw = make({"read"})
    content, is_error = gw.call("rollback", {"service": "checkout"})
    assert is_error and "permission denied" in content and ops_api.state["rollbacks"] == []


def test_reads_retry_transient_errors():
    gw = make({"read"})
    ops_api.state["fail_next_reads"] = 2
    content, is_error = gw.call("get_health", {"service": "checkout"})
    assert not is_error and '"error_rate":0.38' in content and gw.audit[-1]["attempts"] == 3


def test_duplicate_write_acts_once():
    gw = make({"read", "write"})
    first, _ = gw.call("rollback", {"service": "checkout"})
    second, _ = gw.call("rollback", {"service": "checkout"})   # the model repeats itself
    assert first == second and ops_api.state["rollbacks"] == ["checkout"]


def test_rate_limit_on_writes():
    gw = make({"read", "write"})
    results = [gw.call("rollback", {"service": s}) for s in ("checkout", "search", "checkout")]
    assert results[2][1] and "rate limit" in results[2][0]
    assert ops_api.state["rollbacks"] == ["checkout", "search"]


def test_client_errors_are_not_retried():
    gw = make({"read"})
    content, is_error = gw.call("get_health", {"service": "payments"})
    assert is_error and content.startswith("HTTP 404") and gw.audit[-1]["attempts"] == 1`,walkthrough:[{lines:`7-9`,text:"Reset the fake API and build a gateway whose HTTP client is FastAPI's `TestClient` — real HTTP semantics, no network."},{lines:`12-15`,text:`A read-only run asking for a rollback is refused, and the API records no rollback.`},{lines:`18-22`,text:`Two simulated 503s, then success on the third attempt.`},{lines:`25-29`,text:`The model asks for the same rollback twice; the idempotency key makes the second call return the first result without a second rollback.`},{lines:`32-36`,text:`The third write within a minute is refused by the rate limit.`},{lines:`39-42`,text:`A 404 is not retried: one attempt, an error result with the status code.`}],runNote:"`python -m pytest -q test_gateway.py` → `5 passed` (1.6 s). The 5 warnings come from libraries: Starlette's TestClient advises against per-request `timeout` arguments, and an OpenTelemetry deprecation notice inside FastAPI."},{id:`mcp-server`,title:`mcp_server.py — two read-only tools as an MCP server`,language:`python`,code:`"""An MCP server exposing two read-only SRE tools over stdio (mcp 2.x Python SDK)."""
from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations

server = MCPServer("sre-tools", instructions="Read-only monitoring tools for the shop services.")
HEALTH = {"checkout": "error_rate=38%, p99=2400ms", "search": "error_rate=0.1%, p99=180ms"}
DEPLOYS = {"checkout": ["11:58 checkout v2.3.1 (removed retry on payment client)"]}


@server.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_service_health(service: str) -> str:
    """Current error rate and p99 latency of a service."""
    return HEALTH.get(service, f"unknown service {service}")


@server.tool(annotations=ToolAnnotations(readOnlyHint=True))
def get_recent_deploys(service: str) -> list[str]:
    """Deploys of a service in the last 24 hours, newest first."""
    return DEPLOYS.get(service, [])


if __name__ == "__main__":
    server.run("stdio")`,walkthrough:[{lines:`2-5`,text:"The MCP 2.x Python SDK: `MCPServer` (named `FastMCP` in 1.x) with a name and instructions that clients receive on connection."},{lines:`10-13`,text:"A decorated function becomes a tool. Its name, docstring and type hints become the tool's name, description and JSON Schema. `readOnlyHint` tells clients it changes nothing."},{lines:`16-19`,text:`A tool returning a list also produces structured output that clients can use without parsing text.`},{lines:`22-23`,text:`Serve over stdio: the client starts this script as a subprocess.`}]},{id:`mcp-agent`,title:`mcp_agent.py — an agent using tools discovered over MCP`,language:`python`,code:`"""A local llama3.2 agent whose tools come from an MCP server, discovered at run time."""
import asyncio
import sys

import httpx
from mcp import Client, StdioServerParameters

OLLAMA = "http://127.0.0.1:11434/api/chat"


async def main(question: str, max_steps: int = 5) -> None:
    params = StdioServerParameters(command=sys.executable, args=["mcp_server.py"])
    async with Client(params) as mcp, httpx.AsyncClient(timeout=180) as http:
        listed = (await mcp.list_tools()).tools
        tools = [{"type": "function", "function": {"name": t.name, "description": t.description,
                                                   "parameters": t.input_schema}} for t in listed]
        messages = [{"role": "system", "content": "Use the tools to check facts. Check health and "
                                                  "recent deploys before naming a cause."},
                    {"role": "user", "content": question}]
        for _ in range(max_steps):
            r = await http.post(OLLAMA, json={"model": "llama3.2", "stream": False, "messages": messages,
                                              "tools": tools, "options": {"temperature": 0}})
            msg = r.json()["message"]
            messages.append(msg)
            if not msg.get("tool_calls"):
                print("answer:", msg["content"])
                return
            for call in msg["tool_calls"]:
                fn = call["function"]
                result = await mcp.call_tool(fn["name"], fn["arguments"])
                text = "\\n".join(c.text for c in result.content if c.type == "text")
                print(f"tool {fn['name']}({fn['arguments']}) -> {text}")
                messages.append({"role": "tool", "tool_name": fn["name"], "content": text})
        print("stopped: step limit reached")


asyncio.run(main("Why is checkout failing?"))`,walkthrough:[{lines:`12-13`,text:`Start the MCP server as a subprocess and open an HTTP client for Ollama, both as async context managers that clean up on exit.`},{lines:`14-16`,text:`Discover the tools at run time and translate each MCP tool (name, description, input schema) into Ollama's tool format.`},{lines:`20-27`,text:`The usual bounded agent loop: call the model, finish on plain text.`},{lines:`28-33`,text:"Forward each tool call to the MCP server and return the text content to the model as a `tool` message."}],runNote:"Real runs. `python mcp_client.py`: \"server: sre-tools | instructions: Read-only monitoring tools…\", two tools with generated schemas and `read-only: True`, and `get_recent_deploys` returning `['11:58 checkout v2.3.1 (removed retry on payment client)']` with structured content `{'result': [...]}`. `python mcp_agent.py` (llama3.2, temperature 0): one call, `get_service_health(checkout)`, then an answer describing the 38% error rate and suggesting to check service health — it did not call `get_recent_deploys` despite the instruction."}],exercises:[{title:`Audit report`,level:`beginner`,task:`After running the tests, print the gateway audit log for one test as a table: tool, args, error, attempts, result. Which entries would an on-call engineer care about most?`,solution:`Refused writes and repeated errors are the interesting ones: they show the agent trying to act beyond its permissions or hitting a failing system. In production, ship audit records to your log system with the run id.`},{title:`Circuit breaker`,level:`intermediate`,task:`Add a circuit breaker to the gateway: after 3 consecutive failures of a tool, refuse calls to it for 30 seconds with "circuit open".`,solution:`Track consecutive failures and an "open until" time per tool, check it with the other policy checks, and reset the count on success. This stops an agent hammering a broken dependency.`},{title:`Gateway behind MCP`,level:`intermediate`,task:"Expose `get_health` and `rollback` from `ops_api.py` as MCP tools whose implementations go through the gateway, with `destructiveHint=True` on rollback.",solution:`The MCP server becomes a thin adapter; policy stays in the gateway. Annotations help clients show warnings, but the gateway's permission check is what actually prevents a read-only run from writing.`},{title:`Remote MCP server`,level:`advanced`,task:'Run the MCP server with the Streamable HTTP transport and connect with `Client("http://127.0.0.1:8000/mcp")`. Then add authentication and reflect on what changes when the server is shared by many users.',solution:`Remote servers need authentication and per-user authorisation, rate limiting and audit on the server side, because the client can no longer be trusted. Check the SDK documentation for the exact transport and auth options of your version.`}],commonMistakes:[`Retrying POST requests that have no idempotency key, causing duplicate actions after timeouts.`,`Retrying 4xx errors, which will fail the same way every time.`,`Giving an investigation agent write tools "just in case".`,`Returning huge API responses to the model, filling the context window and raising cost.`,`Treating MCP tool annotations as security controls instead of hints.`,`Following v1 MCP tutorials with the v2 SDK (or the reverse) without checking the installed version.`],industryUseCases:[`Internal agent platforms where a central gateway handles credentials, quotas and audit for all tools.`,`MCP servers published by SaaS vendors so assistants can work with their products.`,`Change-management integrations where agent writes are idempotent and linked to a change ticket.`,`Security reviews of agent integrations based on the audit trail of every tool call.`],interviewQuestions:[{question:`How do you make an agent's write actions safe to retry?`,answer:`Send an idempotency key with each write, derived from the run and the request, and have the server store results by key so repeats return the original result. Only retry automatically when the operation is idempotent or keyed.`},{question:`What belongs in a tool gateway?`,answer:`Tool allow-listing, permission checks per run, rate limits, timeouts, retries for idempotent calls, idempotency keys for writes, output truncation, input validation, credentials handling and an audit record for every call.`},{question:`What is MCP and why does it matter?`,answer:`The Model Context Protocol is an open JSON-RPC protocol for exposing tools, resources and prompts to AI applications. One server can serve many clients and model providers, so integrations are built once instead of per application.`},{question:`Can you rely on an MCP server's readOnlyHint for security?`,answer:`No. Annotations are claims from the server that help clients present and approve calls. Real protection comes from permissions and policy enforced by your gateway and by the server's own authorisation.`}],checkpoint:[`Can you list the gateway's checks in order and explain why each one is there?`,`Can you explain how the idempotency key prevents a double rollback?`,`Can you explain which errors are retried and why?`,`Can you describe the MCP server, client and transport in today's example?`],summary:[`All agent tool calls should pass through a gateway that enforces policy and records an audit trail.`,`Retry only idempotent operations; make writes safe with idempotency keys.`,`Errors return to the model as tool results so it can adapt.`,`MCP standardises how tools are exposed and discovered across applications.`,`The integration worked end to end; the small model still under-investigated, so evidence rules belong in code.`],resources:[{title:`Model Context Protocol — documentation`,url:`https://modelcontextprotocol.io/`},{title:`MCP Python SDK (GitHub)`,url:`https://github.com/modelcontextprotocol/python-sdk`},{title:`Stripe API — Idempotent requests`,url:`https://docs.stripe.com/api/idempotent_requests`},{title:`FastAPI — Header parameters`,url:`https://fastapi.tiangolo.com/tutorial/header-params/`}],versionNotes:["MCP code was written for and run with the `mcp` Python SDK 2.3.0. In 1.x the server class was `FastMCP` and the client API differed.",`Agent output was produced with llama3.2 on Ollama (temperature 0).`]};export{e as default};