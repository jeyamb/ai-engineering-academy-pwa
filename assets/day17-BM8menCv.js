var e={day:17,phase:3,title:`Structured Outputs`,tagline:`Make model output machine-readable: system prompts, JSON Schema, constrained decoding and Pydantic validation, with a fallback for providers that cannot enforce a schema.`,estimatedMinutes:120,objectives:[`Explain why free-text model output breaks programs, and the difference between asking for JSON and enforcing a schema.`,"Define an output schema with Pydantic and get validated objects from Claude with `messages.parse`, or raw JSON with `output_config.format`.","Use schema-constrained decoding on a local model (Ollama `format`) and measure the difference against prompt-only JSON.",`Build an extract → validate → retry-with-feedback fallback for providers without schema enforcement.`,`Distinguish structurally valid output from correct output, and add semantic checks.`],introduction:`Yesterday's prompts produced text for humans. Most AI features, though, feed model output into **code**: a severity drives paging, an extracted service name is looked up in a CMDB, a list of actions becomes tickets. Code needs a predictable structure — and a paragraph that *contains* JSON is not JSON.

**Structured outputs** are the techniques that make model output machine-readable and safe to consume:

1. **A system prompt** that defines role and rules, plus a clear description of the fields.
2. **A schema** (JSON Schema, usually generated from a Pydantic model) that defines exactly which fields and types are allowed.
3. **Enforcement**: providers that support it constrain generation so the output must match the schema (Claude's structured outputs; Ollama's \`format\`).
4. **Validation** in your code with Pydantic (Day 13) — always, even when the provider enforces the schema.

You will measure this on a real local model: asked politely for JSON, llama3.2 produced **0 out of 10** parseable objects; with a schema enforced, **10 out of 10**. Then you will see the catch: a perfectly valid object can still contain a wrong answer.`,whyItExists:`Language models generate text token by token; nothing in a plain request forces those tokens to form valid JSON with the fields you need. Asking nicely works most of the time on strong models, and fails in many small ways: Markdown code fences around the JSON, an introductory sentence, a missing field, a label outside the allowed set, a trailing comma. Each failure becomes an exception or, worse, silently wrong data downstream.

Providers added schema enforcement — **constrained decoding** — because "most of the time" is not good enough for software. Validation libraries like Pydantic exist so that whatever arrives from any source is checked against types and rules before your program trusts it.`,problemItSolves:`- **Parsing failures:** no more regex-scraping JSON out of prose.
- **Schema drift:** missing fields, extra fields, wrong types and invented labels are prevented or caught.
- **Type safety:** your code works with \`Triage.severity\` as a validated enum, not \`dict["sev"]\` that might be absent.
- **Integration:** structured results flow straight into databases, tickets, metrics and APIs (and into tool calls, Day 18).
- **Measurability:** structured fields can be scored automatically (accuracy per field), which free text cannot.`,internalWorking:'#### Level 1 — ask for JSON in the prompt\n\nYou describe the keys and say "return JSON". Strong models usually comply; small models often wrap the JSON in an explanation or code fences. You must extract and validate, and handle failures.\n\n#### Level 2 — constrained decoding against a schema\n\nAt each generation step the model produces a probability for every token in its vocabulary. With **constrained decoding**, the server compiles the JSON Schema into a grammar and, at each step, **masks out every token that would make the output invalid** — so the model can only choose among tokens that keep the text a valid prefix of a schema-conforming document. The output is guaranteed to parse and match the schema\'s structure (types, required fields, enums, no extra properties).\n\n- **Claude:** `client.messages.parse(..., output_format=PydanticModel)` converts the model to a JSON Schema, sends it as `output_config.format`, and returns `response.parsed_output` as a validated object. Without Pydantic, pass `output_config={"format": {"type": "json_schema", "schema": {...}}}` to `messages.create` and `json.loads` the text block.\n- **Ollama:** pass a JSON Schema in the `format` field of `/api/chat`.\n- Schemas for strict modes generally need every property listed in `required` and `additionalProperties: false`; providers support most, not all, JSON Schema features (check the docs for limits).\n\n#### Level 3 — validate in your code anyway\n\nEven with enforcement, call `model_validate` / rely on `parsed_output`, and check `stop_reason`: a `max_tokens` cut-off or a `refusal` means there is no complete object. Pydantic also enforces rules a schema cannot express well (cross-field checks, custom validators).\n\n#### Valid is not correct\n\nConstrained decoding guarantees **shape**, not **truth**. In today\'s run the model returned a perfectly valid object saying `customer_impact: false` for "38% of requests failing". Correctness still needs good prompts (Day 16), good context, semantic checks (e.g. "if severity is critical, customer_impact should usually be true — flag for review"), and evaluation (Day 44).\n\n#### Field design matters\n\nField names and `description`s become part of what the model reads — they are prompt text. Use enums (`Literal[...]`) for categories, booleans for yes/no, and put a short `reason` field **after** the decision fields only if you need an explanation for humans; keep schemas small — every field costs output tokens and adds a chance of error.',architecture:{overview:`Structured output pipeline with enforcement and a fallback path:`,diagram:`
 Pydantic model  Triage(severity: Literal[...], service, customer_impact, reason)
      │ model_json_schema()
      v
 request: system prompt + user prompt (+ <log_line> data) + schema
      │
      ├── provider enforces schema? ── yes ──> constrained decoding
      │                                          (invalid tokens masked)
      │                                                │
      └── no ──> prompt-only JSON ──> extract_json() ──┤
                                                       v
                                  Pydantic validate ──x──> retry with error message (max N)
                                          │                     │ still invalid
                                          v                     v
                         check stop_reason, semantic rules    fail safely / human review
                                          │
                                          v
                         typed object -> database / ticket / tool call`,steps:[`Define the output once as a Pydantic model; generate the JSON Schema from it.`,`Use provider-side enforcement whenever it is available.`,`Validate every response in code; on failure, extract, retry with the validation error, then fail safely.`,`Apply semantic checks and measure field-level accuracy on a test set.`]},terminology:[{term:`Structured output`,definition:`Model output that follows a defined machine-readable structure (usually JSON matching a schema) instead of free text.`},{term:`JSON Schema`,definition:`A standard vocabulary for describing JSON documents: types, required properties, enums, nested objects and arrays.`},{term:`Constrained decoding`,definition:`Generation in which tokens that would violate a grammar or schema are masked out at every step, guaranteeing schema-conforming output.`},{term:`messages.parse`,definition:"Anthropic Python SDK helper that sends a Pydantic model as the output schema and returns a validated `parsed_output` object."},{term:`output_config.format`,definition:`The Claude Messages API request field that carries a JSON Schema for structured output (replacing the deprecated output_format request parameter).`},{term:`Validation`,definition:"Checking data against types and rules (Pydantic `model_validate_json`) and rejecting it with precise errors if it does not conform."},{term:`Repair / retry loop`,definition:`On invalid output, sending the validation error back to the model and asking for a corrected object, with a bounded number of attempts.`},{term:`Semantic check`,definition:`A rule about meaning rather than shape (e.g. critical severity should imply customer impact) used to flag suspicious but valid outputs.`}],realWorldExamples:["An alerting pipeline turns each alert into `{severity, service, owner_team, runbook_url}` and pages only when severity is critical — a free-text answer could not drive that decision safely.",`An invoice-processing system extracts supplier, totals and line items into a schema, and rejects documents where line items do not sum to the total (a semantic check).`,`A recruiting tool extracts skills and years of experience from CVs into typed fields that feed search filters.`,`A support system classifies tickets into product area and urgency enums, then routes them automatically, with low-confidence cases sent to a human queue.`],cppBridge:'Structured outputs are **deserialisation into a typed struct with validation** — the same problem as parsing untrusted JSON in C++:\n\n- A Pydantic model is like a C++ `struct` plus a `from_json` that throws on missing fields or bad enum values (nlohmann/json with `get<T>()`), or a Protocol Buffers message with a generated parser.\n- JSON Schema is the **IDL** (like a .proto file): one definition, used for documentation, generation and validation.\n- Constrained decoding is like a **parser-driven generator**: the output can only follow transitions the grammar allows, so it can never produce a syntax error — the way a typed builder API can never produce malformed protobuf.\n- "Valid is not correct" is the familiar gap between **type checking and testing**: the compiler accepts `int timeout_ms = -5`; only domain checks and tests catch it.\n- Never `reinterpret_cast` untrusted bytes into a struct; never trust model output without validation.',implementation:"Build a log-line triage extractor with three levels of robustness:\n\n1. Create `triage_schema.py` with the `Triage` Pydantic model (enum severity, service, customer impact, reason).\n2. Hosted path: `claude_structured.py` uses `messages.parse` to get a validated `Triage`; `json_schema_raw.py` shows the raw JSON Schema form with `output_config`.\n3. Local path: `local_structured.py` sends the same prompt to llama3.2 with and without `format` and counts valid objects.\n4. Fallback: `repair.py` extracts JSON from wrapped answers, validates it, and retries once with the validation error.\n5. Add a semantic check of your own (exercise 3) and measure field-level accuracy against the labels from Day 16.",codeExamples:[{id:`schema`,title:`triage_schema.py — the output contract as a Pydantic model`,language:`python`,code:`from typing import Literal

from pydantic import BaseModel, Field


class Triage(BaseModel):
    severity: Literal["critical", "warning", "info"]
    service: str = Field(description="Service name taken from the log line")
    customer_impact: bool
    reason: str = Field(description="One short sentence explaining the label")`,walkthrough:[{lines:`6`,text:`One model is the single source of truth: it generates the JSON Schema sent to the provider and validates what comes back.`},{lines:`7`,text:"`Literal[...]` becomes a JSON Schema `enum`. With enforcement the model cannot invent a fourth label; without it, Pydantic rejects one."},{lines:`8`,text:"`Field(description=...)` text is included in the schema the model sees — descriptions are part of the prompt."},{lines:`9-10`,text:`A boolean for a yes/no fact, and a short human-readable reason after the decision fields.`}]},{id:`claude-parse`,title:`claude_structured.py — validated objects from Claude`,language:`python`,code:`import anthropic

from triage_schema import Triage

client = anthropic.Anthropic()

LINE = "ERROR checkout: 38% of requests failing with HTTP 503"

response = client.messages.parse(
    model="claude-opus-5-5",
    max_tokens=1024,
    system="You triage production log lines for on-call engineers.",
    messages=[{"role": "user", "content": f"Triage this log line:\\n<log_line>{LINE}</log_line>"}],
    output_format=Triage,
)

if response.stop_reason in ("refusal", "max_tokens"):
    raise RuntimeError(f"no usable output: stop_reason={response.stop_reason}")

triage: Triage = response.parsed_output      # already validated against the schema
print(triage.severity, triage.service, triage.customer_impact)
print(triage.model_dump_json())`,walkthrough:[{lines:`9-15`,text:"`messages.parse` takes the same arguments as `messages.create` plus `output_format=Triage`. The SDK converts the model to a JSON Schema and sends it in `output_config.format`, so the API enforces it."},{lines:`12-13`,text:`The system prompt sets the role; the log line is delimited as data, exactly as on Day 16.`},{lines:`17-18`,text:"Enforcement cannot help if generation stopped early: a `max_tokens` cut-off or a refusal means there is no complete object. Check before reading."},{lines:`20-22`,text:"`parsed_output` is a `Triage` instance — typed attribute access, ready for `model_dump_json()` into a database or queue."}],runNote:"Needs Claude credentials. Checked with anthropic 2.20 against a local mock server: the SDK sent `output_config.format` containing the generated schema (enum severity, all fields required, additionalProperties false) and returned a validated Triage. Real field values come from the model and are not quoted here."},{id:`raw-schema`,title:`json_schema_raw.py — a raw JSON Schema without Pydantic`,language:`python`,code:`import json

import anthropic

client = anthropic.Anthropic()

schema = {
    "type": "object",
    "properties": {
        "services": {"type": "array", "items": {"type": "string"}},
        "first_error_time": {"type": "string"},
        "summary": {"type": "string"},
    },
    "required": ["services", "first_error_time", "summary"],
    "additionalProperties": False,
}

logs = """12:01:07 ERROR db: connection pool exhausted, 0 of 50 connections free
12:01:09 ERROR checkout: 38% of requests failing with HTTP 503"""

response = client.messages.create(
    model="claude-opus-5-5",
    max_tokens=1024,
    messages=[{"role": "user", "content": f"Extract incident facts from these logs:\\n<logs>\\n{logs}\\n</logs>"}],
    output_config={"format": {"type": "json_schema", "schema": schema}},
)

text = next(b.text for b in response.content if b.type == "text")
facts = json.loads(text)                       # valid JSON matching the schema
print(facts["services"], facts["first_error_time"])`,walkthrough:[{lines:`7-16`,text:"A hand-written JSON Schema: an array of service names, the first error time and a summary. Every property is `required` and `additionalProperties` is false — the shape strict schema modes expect."},{lines:`21-26`,text:'Plain `messages.create` with `output_config={"format": {"type": "json_schema", "schema": ...}}`. Note `output_config` — the older top-level `output_format` request parameter is deprecated.'},{lines:`28-30`,text:"With a format set, the text block is a JSON document matching the schema, so `json.loads` is safe. In production, still validate (e.g. with jsonschema or a Pydantic model)."}],runNote:`Needs Claude credentials. Request and parsing verified against a mock server with anthropic 2.20.`},{id:`local-structured`,title:`local_structured.py — prompt-only JSON vs constrained decoding (measured)`,language:`python`,code:`"""Prompt-only JSON vs schema-constrained JSON on a local model, validated with Pydantic."""
import json

import httpx
from pydantic import ValidationError

from triage_schema import Triage

LINES = [
    "ERROR db: connection pool exhausted, 0 of 50 connections free",
    "WARN api: p99 latency 870ms above 800ms target",
    "INFO deploy: rollout of payments v2.3.1 completed",
    "ERROR auth: token signature invalid for 1 request",
    "FATAL kernel: out of memory, killed process 4121 (postgres)",
    "INFO cron: nightly backup finished in 12m",
    "WARN disk: /var at 91% capacity",
    "ERROR checkout: 38% of requests failing with HTTP 503",
    "DEBUG cache: hit ratio 0.93",
    "WARN tls: certificate for api.example.com expires in 6 days",
]
PROMPT = """Triage the log line for an on-call engineer.
Return JSON with keys: severity (critical, warning or info), service, customer_impact (true/false), reason.
<log_line>{line}</log_line>"""

http = httpx.Client(base_url="http://127.0.0.1:11434", timeout=120)


def ask(line: str, constrained: bool) -> str:
    body = {"model": "llama3.2", "stream": False, "options": {"temperature": 0},
            "messages": [{"role": "user", "content": PROMPT.format(line=line)}]}
    if constrained:
        body["format"] = Triage.model_json_schema()   # Ollama constrains decoding to this schema
    return http.post("/api/chat", json=body).json()["message"]["content"]


def parse(raw: str) -> Triage | None:
    try:
        return Triage.model_validate_json(raw)
    except ValidationError as e:
        print("   invalid:", e.errors()[0]["type"], "|", raw[:70].replace("\\n", " "))
        return None


if __name__ == "__main__":
    for constrained in (False, True):
        results = [parse(ask(line, constrained)) for line in LINES]
        ok = sum(r is not None for r in results)
        print(f"constrained={constrained}: {ok}/{len(LINES)} valid Triage objects")

    print(json.dumps(parse(ask(LINES[7], True)).model_dump()))`,walkthrough:[{lines:`21-23`,text:`The prompt describes the keys in words — the "level 1" approach.`},{lines:`28-33`,text:"The only difference between the two modes: `format` set to the Pydantic-generated JSON Schema, which makes Ollama constrain decoding to that schema."},{lines:`36-41`,text:`Every answer goes through Pydantic either way. On failure we print the error type and the start of the raw text to see *how* it failed.`},{lines:`44-50`,text:`Count valid objects in both modes, then print one constrained result.`}],runNote:'Real run (llama3.2 via Ollama, temperature 0): prompt-only 0/10 valid — every answer began "Here is the triaged log line in JSON format:" followed by a Markdown code fence, so Pydantic reported `json_invalid`. Constrained: 10/10 valid. The printed object for "ERROR checkout: 38% of requests failing with HTTP 503" was {"severity": "warning", "service": "checkout", "customer_impact": false, "reason": "high traffic causing 38% of requests to fail with HTTP 503"} — valid, and wrong on two fields.'},{id:`repair`,title:`repair.py — extract, validate, retry with feedback`,language:`python`,code:`"""Fallback when a provider cannot enforce a schema: extract, validate, retry with the error."""
import re

import httpx
from pydantic import ValidationError

from local_structured import LINES, PROMPT
from triage_schema import Triage

http = httpx.Client(base_url="http://127.0.0.1:11434", timeout=120)
FENCE = re.compile(r"\`\`\`(?:json)?\\s*(\\{.*?\\})\\s*\`\`\`", re.DOTALL)


def extract_json(text: str) -> str:
    """Return the JSON object inside a \`\`\` fence, or from the first { to the last }."""
    if m := FENCE.search(text):
        return m.group(1)
    start, end = text.find("{"), text.rfind("}")
    return text[start:end + 1] if start != -1 and end > start else text


def triage(line: str, max_attempts: int = 2) -> tuple[Triage | None, int]:
    messages = [{"role": "user", "content": PROMPT.format(line=line)}]
    for attempt in range(1, max_attempts + 1):
        reply = http.post("/api/chat", json={"model": "llama3.2", "stream": False,
                                             "options": {"temperature": 0},
                                             "messages": messages}).json()["message"]["content"]
        try:
            return Triage.model_validate_json(extract_json(reply)), attempt
        except ValidationError as e:
            messages += [{"role": "assistant", "content": reply},
                         {"role": "user", "content": f"That was not valid: {e.errors()[0]['msg']}. "
                                                     "Reply with only the corrected JSON object."}]
    return None, max_attempts


if __name__ == "__main__":
    results = [triage(line) for line in LINES]
    print("valid:", sum(t is not None for t, _ in results), "of", len(LINES))
    print("needed a retry:", sum(n > 1 for t, n in results if t is not None))`,walkthrough:[{lines:`11-19`,text:"`extract_json` handles the two most common wrappings: a fenced code block, or prose before and after the object. If nothing looks like JSON it returns the text unchanged and validation reports the error."},{lines:`22-27`,text:"A bounded loop (`max_attempts`) — never retry forever; each attempt costs tokens and time."},{lines:`28-29`,text:`Validate the extracted JSON; on success return the object and how many attempts it took (log that number — rising retries signal a prompt or model problem).`},{lines:`30-33`,text:`On failure, append the model's answer and a message quoting the **specific** validation error, so the retry has something concrete to fix.`},{lines:`34`,text:"After the last attempt return `None` so the caller can fail safely (skip, default, or human review) instead of crashing."}],runNote:`Real run on the ten prompt-only answers: extraction alone recovered 10/10, so no retry was needed. The retry branch was tested separately with a stubbed client: an invalid "urgent" severity produced the follow-up message "That was not valid: Input should be 'critical', 'warning' or 'info'. Reply with only the corrected JSON object." and the second answer validated.`}],exercises:[{title:`Extend the schema`,level:`beginner`,task:'Add `suggested_owner: Literal["db", "platform", "app", "security"]` to Triage and rerun local_structured.py in constrained mode. Check every output still validates.',solution:`All outputs stay valid because the enum is enforced; whether the owner is *right* must be checked against your own labels, as with severity.`},{title:`Field-level accuracy`,level:`intermediate`,task:"Using the Day 16 labels, compute accuracy for `severity` and for `customer_impact` separately in constrained mode.",hint:`Label customer_impact yourself for each line first.`,solution:`Store expected values per line, compare per field and report each accuracy. Field-level metrics show which part of the output is weak (here: customer impact on failing-request lines), which a single overall pass/fail would hide.`},{title:`Semantic guardrail`,level:`intermediate`,task:'Add a Pydantic `model_validator(mode="after")` or a separate check that flags outputs where the reason mentions "failing" or "down" but customer_impact is false. Count flags on the ten lines.',solution:'A check like `if not self.customer_impact and re.search(r"fail|down|unavailable", self.reason, re.I): flag` catches the 38%-failing example above. Use it to route to review rather than to reject, since keyword rules have false positives.'},{title:`Provider-agnostic extractor`,level:`advanced`,task:"Write `extract(model_cls, prompt, provider)` that uses native schema enforcement when the provider supports it (Claude `messages.parse`, Ollama `format`) and the repair loop otherwise, returning `(obj | None, attempts, provider)`.",solution:"Dispatch on a capability flag per adapter (`supports_schema`), share the Pydantic class, and log attempts and validation failures per provider. Tests use fakes that return valid, wrapped and invalid outputs to exercise every path."}],commonMistakes:["Parsing model output with `json.loads` and no validation, then failing deep inside business logic on a missing key.",`Trusting schema-valid output as correct. Enforcement guarantees shape, not truth.`,`Unbounded retry loops on invalid output, which multiply cost during a model or prompt regression.`,`Huge schemas with dozens of optional fields: more tokens, more errors, harder evaluation. Ask only for what the code uses.`,"Ignoring `stop_reason`: a `max_tokens` cut-off cannot produce a complete object even with enforcement.",`Using free-text fields where an enum or boolean would do, then string-matching the free text later.`,`Relying on assistant prefill (starting the reply with "{") on current Claude models — it is rejected; use structured outputs instead.`],industryUseCases:[`Document intelligence: invoices, contracts, insurance claims and medical forms extracted into typed records with validation and review queues.`,`Operations: alert and log triage that drives paging, ticket creation and dashboards.`,`Data pipelines: LLM-based enrichment (categories, entities, sentiment) written to warehouses with schema checks.`,`Agents: tool arguments (Day 18) are structured outputs validated before any action runs.`],interviewQuestions:[{question:`How do you get reliable JSON from an LLM?`,answer:`Define the output as a schema (Pydantic → JSON Schema), use provider-side structured outputs or constrained decoding when available, validate every response in code, check stop_reason, and for providers without enforcement use extraction plus a bounded retry with the validation error.`},{question:`What does constrained decoding guarantee and what does it not?`,answer:`It guarantees the output parses and matches the schema structure — required fields, types, enums. It does not guarantee the values are correct; that needs good prompts and context, semantic checks and evaluation.`},{question:`Why validate even when the provider enforces the schema?`,answer:`Defense in depth: generation can stop early (max_tokens, refusal), schemas cannot express every business rule, providers and SDK versions change, and the same code may later run against a provider without enforcement.`},{question:`How would you design a schema for an extraction task?`,answer:`Only the fields the consumer needs; enums for categories, booleans for yes/no, explicit nullability for unknowns, short descriptions that explain each field, and an optional reason field for human review — then measure accuracy per field.`}],checkpoint:[`Can you explain the three levels: prompt-only JSON, constrained decoding, and validation in code?`,`Can you produce a validated Pydantic object from Claude with messages.parse?`,`Can you write an extract-validate-retry loop with a bounded number of attempts?`,`Can you give an example of output that is schema-valid but wrong, and a check that catches it?`],summary:[`Code needs structure; asking for JSON is not the same as getting valid JSON (0/10 vs 10/10 in our local test).`,`Define outputs with Pydantic; send the schema (Claude: messages.parse / output_config.format; Ollama: format).`,`Constrained decoding masks invalid tokens, guaranteeing shape — not correctness.`,`Always validate, check stop_reason, and use bounded repair loops where enforcement is unavailable.`,`Add semantic checks and measure accuracy per field.`],resources:[{title:`Claude docs — Structured outputs`,url:`https://platform.claude.com/docs/en/build-with-claude/structured-outputs`},{title:`Ollama — Structured outputs`,url:`https://ollama.com/blog/structured-outputs`},{title:`Pydantic — JSON Schema`,url:`https://pydantic.dev/docs/validation/latest/concepts/json_schema/`},{title:`JSON Schema — Getting started`,url:`https://json-schema.org/learn/getting-started-step-by-step`}],versionNotes:["Uses anthropic 2.20 (`messages.parse` with `output_format=`, `output_config.format` on `messages.create`). The top-level `output_format` request parameter on `messages.create` is deprecated.",`Measured with llama3.2 on Ollama; prompt-only compliance varies a lot between models and versions — measure your own.`]};export{e as default};