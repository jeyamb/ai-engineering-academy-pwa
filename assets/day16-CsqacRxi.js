var e={day:16,phase:3,title:`Prompt Engineering`,tagline:`Write prompts as specifications: clear instructions, context, examples and output constraints, improved by measuring them on a test set.`,estimatedMinutes:120,objectives:[`Structure a prompt into role, task, context, constraints and output format, and separate system and user content.`,`Use delimiters (XML-style tags) to separate instructions from untrusted data such as logs or documents.`,`Explain when few-shot examples help and how to choose them without overfitting to your test cases.`,`Evaluate prompt versions on a labelled test set and a held-out set, and recognise when prompting has plateaued.`,`Treat prompts as versioned, tested code that lives in the repository.`],introduction:`A model only knows what is in its weights and in the prompt you send. **Prompt engineering** is the practice of writing that input so the model reliably does what you need — the right task, using the right information, in a format your code can use.

It is less about magic phrases and more about **writing a clear specification**, the same skill you use when writing a ticket for a colleague who is brilliant but has zero context about your system. Most prompt failures are specification failures: the task was ambiguous, the labels were undefined, the context was missing, or the output format was left to chance.

The second half of the skill is **measurement**. A prompt change that looks better on the one example you tried may be worse on average. Today you will build a tiny evaluation harness, run four prompt versions against a labelled set of production log lines on a real local model, and see three honest results: a vague prompt scoring 0/10, a clear prompt jumping to 8/10, and two further "improvements" that change nothing — the point at which you stop editing prompts and change something else.`,whyItExists:`LLMs are general-purpose: the same model can write poetry, classify logs or draft SQL. The prompt is the only thing that turns that general capability into a specific function. Unlike a normal API, there is no schema forcing you to say what you want — so underspecified requests get a plausible-looking guess.

Prompt engineering exists because small, cheap changes to the input produce large changes in output quality, format compliance and safety, often without any training. It is the first lever to pull before reaching for bigger tools such as structured outputs (Day 17), retrieval (Day 20), larger models or fine-tuning.`,problemItSolves:`- **Ambiguity:** defining labels, audience and success criteria turns a vague request into a checkable task.
- **Unparseable output:** an explicit output format (and, on Day 17, schemas) lets code consume the answer.
- **Hallucination from missing context:** supplying the relevant data and telling the model to use only that data reduces invented answers.
- **Prompt injection risk:** delimiting untrusted text marks it as data rather than instructions (a mitigation, not a guarantee — Day 45).
- **Regressions:** a test set and versioned prompts show when a change makes things worse before users see it.`,internalWorking:`#### Why wording matters

The model predicts the next token given everything before it. Your prompt shifts the probability of every possible continuation: "Classify this log line" makes a chatty explanation likely (it resembles countless forum answers); "Reply with only the label in lowercase" plus a fixed label list makes the single word overwhelmingly likely. Instruction-tuned models were trained to follow instructions, so clear, specific instructions are the strongest signal you have.

#### The anatomy of a good prompt

1. **Role and audience** (usually in the system prompt): who the model is acting as and who reads the answer. It sets vocabulary and level of detail.
2. **Task:** one clear statement of what to do.
3. **Definitions and criteria:** what each label means, what "good" looks like, edge-case rules ("judge the impact, not the log-level word").
4. **Context/data**, clearly delimited: \`<logs>…</logs>\`, \`<document>…</document>\`. Delimiters tell the model where data starts and stops, and make it harder for text inside the data to pass as instructions.
5. **Constraints:** length, tone, what not to do, what to say when information is missing ("say 'cause not visible in logs' instead of guessing").
6. **Output format:** an exact template or schema.
7. **Examples (few-shot):** a few input→output pairs demonstrating the pattern, especially for tricky edge cases.

Explaining **why** a rule exists ("the reader is an on-call engineer at 3 a.m., so be brief") helps modern models generalise the rule to cases you did not list.

#### System vs user content

The system prompt holds stable instructions (role, policy, format rules); the user message holds the per-request task and data. Keeping the stable part identical across requests also makes **prompt caching** effective, because caching works on an unchanged prefix.

#### Few-shot examples

Examples are powerful for format and style, and for showing a borderline decision. They also have costs: more input tokens, and a model may copy surface features of the examples. Choose examples that are **diverse**, cover the **edge cases you care about**, and are **not copies of your test cases** — otherwise your evaluation measures memorisation.

#### Determinism and sampling

Generation samples from a probability distribution, so the same prompt can give different answers (Day 15 showed one wrong and one correct answer to an identical prompt). Local servers such as Ollama expose sampling options like \`temperature\`; setting it to 0 makes runs close to repeatable, which is useful when comparing prompts. The current Claude API (version 2026-10-21) does not accept sampling parameters at all — consistency comes from clear prompts, structured outputs and evaluation over many cases, not from a knob. Either way, **measure on a set of cases, never on one run**.

#### Prompt iteration is an experiment

Treat each prompt change as a hypothesis: write it, run the whole test set, compare the numbers, inspect the failures, repeat. Keep a **held-out set** you never look at while editing, so you can check that improvements generalise. When several reasonable changes stop moving the score, prompting has **plateaued** for that model — the next step is a stronger model, structured output, extra context, or deterministic rules around the model.`,architecture:{overview:`The prompt-iteration loop used in industry, and how a prompt is assembled at runtime:`,diagram:`
 Prompt iteration (offline)                 Prompt assembly (runtime)
 ─────────────────────────                  ────────────────────────
 define task + success metric               system prompt (versioned file)
        │                                     role · rules · format
        v                                          +
 labelled test set  +  held-out set         user prompt template
        │                                     <context> service, env </context>
        v                                     <logs> last N lines  </logs>   <- untrusted data
 prompt vN ──run all cases──> scores          output template
        │                         │                │
        v                         v                v
 read failures ──> hypothesis ──> vN+1        provider adapter (Day 15)
        │                                          │
 plateau?  yes ──> stronger model /                v
                  structured output /       response ──> parse/validate (Day 17)
                  rules / more context            ──> log prompt version + scores`,steps:[`Write the success criterion and a labelled test set before tuning any wording.`,`Run every prompt version against the full set and record accuracy and format compliance.`,`Inspect each failure, form one hypothesis, change one thing, re-run.`,`Confirm on a held-out set; ship the prompt with its version id and keep the test set as a regression test.`]},terminology:[{term:`Prompt`,definition:`Everything sent to the model for one request: system prompt, conversation messages, data and instructions.`},{term:`System prompt`,definition:`Stable instructions that frame the conversation (role, rules, output conventions), sent separately from user turns.`},{term:`Zero-shot`,definition:`Asking the model to perform a task with instructions only and no worked examples.`},{term:`Few-shot`,definition:`Including a few input→output examples in the prompt to demonstrate the expected behaviour and format.`},{term:`Delimiters`,definition:`Markers such as XML-style tags (<logs>…</logs>) that separate instructions from data and structure long prompts.`},{term:`Prompt template`,definition:`A prompt with slots filled at runtime (service, logs, question), stored and versioned like code.`},{term:`Hallucination`,definition:`Fluent output that is not supported by the input or by facts — for example, an invented root cause.`},{term:`Prompt evaluation`,definition:`Scoring a prompt version on a labelled set of cases with defined metrics (accuracy, format compliance), instead of judging by a single example.`},{term:`Held-out set`,definition:`Test cases not used while editing the prompt, used only to check that improvements generalise.`},{term:`Prefill`,definition:`Starting the assistant's reply for it to force a format. Not supported on current Claude models (it returns an error); use instructions or structured outputs instead.`}],realWorldExamples:[`An on-call tool classifies alerts into page/ticket/ignore with a prompt containing explicit definitions and a few examples of past borderline alerts.`,`A legal-tech company wraps each contract in <contract> tags and instructs the model to quote the clause it relied on, so reviewers can verify every answer.`,`A customer-support assistant has a versioned system prompt in git; every change runs a regression suite of 300 past tickets in CI before it can be merged.`,`A team discovers its summariser invents root causes; adding "if the cause is not in the logs, say so" and supplying more log context reduces the inventions — and an evaluation shows the trade-off that it now sometimes misses visible causes.`],cppBridge:`Writing a prompt is like writing a **function specification** for someone else to implement:

- Role, task and definitions are the **contract**: preconditions, postconditions and invariants. Vague contracts produce implementations that "work" but not the way you meant.
- The output format is the **return type**. Free text is like returning \`void*\`; an exact template or schema (Day 17) is a typed struct your caller can rely on.
- Delimited data is like **separating code from data**: you would never build SQL by concatenating user input into a command string; tags plus "use only the data inside <logs>" apply the same principle (imperfectly — models have no hard boundary, see Day 45).
- A prompt evaluation set is a **unit-test suite** (GoogleTest), and the held-out set is like a hidden acceptance test: passing your own tests after tweaking against them proves less than passing tests you never saw.
- Store prompts as versioned files, review them like code, and treat any change as a behaviour change.`,implementation:"Build a prompt evaluation harness and a prompt template:\n\n1. Make sure Ollama is running with llama3.2 (Day 15). Install httpx in your venv.\n2. Create `prompt_eval.py`: a labelled list of log lines, four prompt versions and an `evaluate` function that prints accuracy and format compliance plus every failure.\n3. Run it. Read every failing line, not just the score, and write down a hypothesis for each failure.\n4. Create `prompt_builder.py`: a versioned system prompt and a function that assembles the user prompt from structured inputs, with simple asserts as tests (required sections present, log lines capped).\n5. Run `run_summary.py` to send the assembled prompt to the model and judge the answer against the output template.\n6. Optional: point the harness at Claude through the Day 15 adapter (remove the Ollama-only `temperature` option) and compare scores between models.",codeExamples:[{id:`prompt-eval`,title:`prompt_eval.py — four prompt versions measured on a labelled set`,language:`python`,code:`"""Compare prompt versions on a labelled test set (a tiny prompt evaluation)."""
import httpx

CASES = [  # (log line, expected label)
    ("ERROR db: connection pool exhausted, 0 of 50 connections free", "critical"),
    ("WARN api: p99 latency 870ms above 800ms target", "warning"),
    ("INFO deploy: rollout of payments v2.3.1 completed", "info"),
    ("ERROR auth: token signature invalid for 1 request", "warning"),
    ("FATAL kernel: out of memory, killed process 4121 (postgres)", "critical"),
    ("INFO cron: nightly backup finished in 12m", "info"),
    ("WARN disk: /var at 91% capacity", "warning"),
    ("ERROR checkout: 38% of requests failing with HTTP 503", "critical"),
    ("DEBUG cache: hit ratio 0.93", "info"),
    ("WARN tls: certificate for api.example.com expires in 6 days", "warning"),
]
LABELS = {"critical", "warning", "info"}

V1 = "Classify this log line: {line}"

V2 = """You are triaging production log lines for an on-call engineer.
Classify the log line into exactly one label:
- critical: customer-facing outage or data at risk; page someone now
- warning: degraded or trending toward failure; fix during working hours
- info: normal operation, no action needed
Judge the impact, not the log level word.
Reply with only the label in lowercase, nothing else.

<log_line>{line}</log_line>"""

V3 = V2.replace("<log_line>", """Examples:
<log_line>ERROR worker: 1 job retried successfully</log_line> -> warning
<log_line>ERROR api: all replicas down, 100% of requests failing</log_line> -> critical

<log_line>""", 1)

V4 = V2.replace(
    "- critical: customer-facing outage or data at risk; page someone now",
    "- critical: users or core systems are failing right now (requests failing, a shared resource\\n"
    "  exhausted, a core process crashed) or data is at risk; page someone now")

HELD_OUT = [  # new lines, never used while editing the prompts
    ("ERROR search: 100% of queries timing out after 30s", "critical"),
    ("WARN queue: consumer lag 12k messages and rising", "warning"),
    ("INFO auth: 1,204 logins in the last hour", "info"),
    ("ERROR payments: card processor unreachable, all charges failing", "critical"),
    ("WARN jvm: GC pause 1.2s on node-7", "warning"),
    ("INFO scaler: added 2 replicas to web tier", "info"),
]

http = httpx.Client(base_url="http://127.0.0.1:11434", timeout=120)


def complete(prompt: str) -> str:
    r = http.post("/api/chat", json={
        "model": "llama3.2", "stream": False,
        "options": {"temperature": 0},  # Ollama option; repeatable runs for comparison
        "messages": [{"role": "user", "content": prompt}],
    })
    r.raise_for_status()
    return r.json()["message"]["content"].strip()


def evaluate(name: str, template: str, cases=CASES) -> None:
    correct = well_formed = 0
    for line, expected in cases:
        answer = complete(template.format(line=line)).lower()
        well_formed += answer in LABELS
        correct += answer == expected
        if answer != expected:
            print(f"  [{name}] {line[:44]!r}: expected {expected}, got {answer[:40]!r}")
    print(f"{name}: accuracy {correct}/{len(cases)}, well-formed {well_formed}/{len(cases)}")


for name, template in [("v1 vague", V1), ("v2 instructions", V2), ("v3 + examples", V3), ("v4 sharper labels", V4)]:
    evaluate(name, template)

print("held-out set:")
for name, template in [("v2 instructions", V2), ("v4 sharper labels", V4)]:
    evaluate(name, template, HELD_OUT)`,walkthrough:[{lines:`4-16`,text:`The test set: ten realistic log lines with the label an experienced on-call engineer would choose. Note line 8 — an ERROR that is only a warning — and line 5 — impact matters more than the log level word. Writing this set first forces you to define success.`},{lines:`18`,text:`v1: the prompt most people write first. No labels, no format, no audience.`},{lines:`20-28`,text:"v2: role and audience, exact label set with definitions, an explicit judging rule, a strict output format, and the data inside `<log_line>` tags."},{lines:`30-34`,text:`v3 adds two few-shot examples. They are deliberately different from the test lines, so the evaluation does not reward memorisation.`},{lines:`36-39`,text:`v4 sharpens the definition of critical after reading v2's failures — a targeted hypothesis, not a random rewording.`},{lines:`41-48`,text:`A held-out set written separately and never used while editing prompts, to check whether a change generalises.`},{lines:`53-60`,text:"One call per case. `temperature: 0` is an **Ollama** sampling option used here so reruns give near-identical results; it is not part of the current Claude API."},{lines:`63-71`,text:"`evaluate` measures two things separately: well-formed (did it answer with a valid label at all?) and accuracy. It prints every failure, because the failures tell you what to change next."},{lines:`74-79`,text:`Run all versions on the test set, then the two main candidates on the held-out set.`}],runNote:`Measured with llama3.2 via Ollama (temperature 0), two complete runs with identical results: v1 0/10 accurate, 0/10 well-formed (every answer was a paragraph; lowercased by the script, a typical one began "this log line can be classified as: * **error log**…"); v2 8/10 accurate, 10/10 well-formed; v3 8/10; v4 8/10. Held-out: v2 5/6, v4 5/6. All remaining errors were the same kind: customer-facing failures ("connection pool exhausted", "38% of requests failing", "100% of queries timing out") labelled warning. Instructions fixed the format completely; examples and sharper definitions did not move this 3B model — a plateau. Your numbers may differ with other models or versions.`},{id:`prompt-builder`,title:`prompt_builder.py — prompts as versioned, testable code`,language:`python`,code:`"""Prompts as code: a versioned, testable template for incident summaries."""
from dataclasses import dataclass

PROMPT_VERSION = "incident-summary/v3"

SYSTEM = """You are an SRE assistant that writes incident summaries for on-call engineers.
Use only the information inside <logs> and <context>. If the logs do not show the cause,
say "cause not visible in logs" instead of guessing."""


@dataclass
class IncidentRequest:
    service: str
    environment: str
    log_lines: list[str]
    audience: str = "on-call engineer"


def build_user_prompt(req: IncidentRequest, max_lines: int = 200) -> str:
    lines = req.log_lines[-max_lines:]          # keep the most recent lines within budget
    logs = "\\n".join(lines)
    return f"""<context>
service: {req.service}
environment: {req.environment}
audience: {req.audience}
</context>

<logs>
{logs}
</logs>

Write the summary in this exact format:
Impact: <one sentence: who is affected and how>
Likely cause: <one sentence, or "cause not visible in logs">
Next step: <one concrete action>"""


if __name__ == "__main__":
    req = IncidentRequest("checkout", "prod", [
        "12:01:07 ERROR db: connection pool exhausted, 0 of 50 connections free",
        "12:01:09 ERROR checkout: 38% of requests failing with HTTP 503",
    ])
    prompt = build_user_prompt(req)
    assert "<logs>" in prompt and "Next step:" in prompt
    assert len(build_user_prompt(IncidentRequest("x", "dev", ["l"] * 1000)).splitlines()) < 220
    print(PROMPT_VERSION)
    print(prompt)`,walkthrough:[{lines:`4`,text:`A version id stored with the prompt. Log it with every request so you can tell which prompt produced which output when quality changes.`},{lines:`6-8`,text:`The system prompt holds stable rules: role, "use only the supplied information", and an explicit fallback phrase instead of guessing. Stable text also makes prompt caching effective.`},{lines:`11-16`,text:`Structured inputs instead of string concatenation scattered through the code base. The audience field changes tone without changing the template.`},{lines:`19-21`,text:"Context budget: only the most recent `max_lines` lines are sent. Real systems cap by tokens; lines are a simple stand-in here."},{lines:`22-30`,text:"Data goes inside `<context>` and `<logs>` tags, clearly separated from the instructions that follow."},{lines:`32-35`,text:`An exact output template with one line per field makes the answer easy to read and to parse, and makes "missing field" easy to detect.`},{lines:`43-45`,text:`Prompts get tests like any other code: required sections exist and the log cap holds (1,000 lines in, fewer than 220 prompt lines out).`}],runNote:"Runs without a model: prints `incident-summary/v3` and the assembled prompt with the two log lines inside <logs>."},{id:`run-summary`,title:`run_summary.py — run the template and judge the answer`,language:`python`,code:`import httpx

from prompt_builder import SYSTEM, IncidentRequest, build_user_prompt

req = IncidentRequest("checkout", "prod", [
    "12:01:07 ERROR db: connection pool exhausted, 0 of 50 connections free",
    "12:01:09 ERROR checkout: 38% of requests failing with HTTP 503",
])
r = httpx.post("http://127.0.0.1:11434/api/chat", timeout=120, json={
    "model": "llama3.2", "stream": False, "options": {"temperature": 0},
    "messages": [{"role": "system", "content": SYSTEM},
                 {"role": "user", "content": build_user_prompt(req)}],
})
print(r.json()["message"]["content"])`,walkthrough:[{lines:`3`,text:`The prompt is imported from its module rather than written inline, so the evaluation and the production code use exactly the same text.`},{lines:`5-8`,text:`A small incident: the database pool is exhausted and checkout requests are failing.`},{lines:`9-13`,text:`System and user content are sent as separate messages. Swap this call for the Day 15 adapter to run the same prompt on Claude.`}],runNote:`Real llama3.2 output (temperature 0): "Impact: The checkout service is unavailable, affecting users who attempt to complete purchases or checkout on the website. / Likely cause: Cause not visible in logs. / Next step: Investigate the connection pool exhaustion error and check the database connection status…". The format was followed exactly, but the "Likely cause" is too cautious: the exhausted connection pool is visible in the logs. The anti-guessing rule over-corrected — evaluate summaries on several incidents before deciding how strongly to word such rules.`}],exercises:[{title:`Read the failures`,level:`beginner`,task:`Run prompt_eval.py and, for each failing case, write one sentence explaining why the model might have chosen its label. Which words in the log line might mislead it?`,solution:`In the run above, every miss was a line with ERROR plus an impact statement (pool exhausted, % of requests failing). A plausible hypothesis: the small model weighs the log-level word and "ERROR" maps to warning in its training data more than critical, while the impact phrasing is not weighted enough. The point of the exercise is the habit: look at failures before changing the prompt.`},{title:`Grow the test set`,level:`beginner`,task:`Add ten new log lines to CASES covering cases you think are hard (security events, partial outages, noisy debug lines). Label them before running anything.`,hint:`Ask a colleague to label them independently; disagreement shows where your definitions are ambiguous.`,solution:`Any thoughtful set is valid. If you and a colleague disagree on labels, the prompt's definitions are ambiguous — fix the definitions (for both humans and the model) before tuning wording.`},{title:`Break the plateau`,level:`intermediate`,task:`Try two non-prompt changes and measure each: (a) a deterministic pre-rule that labels lines containing "% of requests failing" or "all … failing" as critical before calling the model; (b) the same prompt on a larger model (a bigger Ollama model, or Claude through the Day 15 adapter).`,solution:`A rule fixes known patterns cheaply and predictably but only those patterns; a stronger model usually generalises better at higher cost. Combine them: rules for clear-cut cases, the model for the rest, and keep measuring both test and held-out scores.`},{title:`Prompt regression test in CI`,level:`advanced`,task:"Turn the evaluation into a pytest test that fails if accuracy drops below a threshold or format compliance is not 100%. Mark it so it runs only when a model is available (e.g. `@pytest.mark.skipif` on an environment variable).",solution:"Collect results in a fixture, assert `well_formed == len(cases)` and `accuracy >= 0.8`, and skip when `OLLAMA_URL`/API key is unset. Store the score per prompt version in the test output so changes are visible in review."}],commonMistakes:[`Judging a prompt by one or two manual tries. Outputs vary; only scores over a set of cases are evidence.`,`Leaving labels or criteria undefined ("classify severity") and then blaming the model for choosing different categories than you had in mind.`,`Pasting untrusted data (logs, emails, web pages) into the prompt without delimiters, so text inside the data can read like instructions.`,`Copying test cases into the few-shot examples, which inflates scores without improving real behaviour.`,`Endless rewording after the score has plateaued instead of changing the approach (model, structure, context or rules).`,`Adding a strong rule ("never guess") without checking its side effects — it can make answers uselessly cautious, as the summary example showed.`,`Keeping prompts as string literals scattered across the code base with no version id or tests.`],industryUseCases:[`Prompt libraries in git with code review, version ids logged per request, and evaluation suites run in CI.`,`Alert triage, ticket routing and log classification with defined labels and measured accuracy.`,`Customer-facing assistants with layered system prompts: company policy, product facts, tone and escalation rules.`,`Prompt A/B tests in production, comparing versions on user feedback and automatic quality metrics.`],interviewQuestions:[{question:`What makes a prompt production-ready?`,answer:`A clear role and task, defined criteria and edge-case rules, delimited input data, an explicit output format, a version id, and an evaluation set with measured accuracy and format compliance — plus a regression test so changes cannot silently degrade it.`},{question:`When do few-shot examples help, and what are the risks?`,answer:`They help with format, style and borderline decisions the instructions describe poorly. Risks are extra tokens and cost, the model copying surface features, and overfitting if examples resemble the test set. Pick diverse examples aimed at real edge cases and measure their effect.`},{question:`How do you know a prompt change was an improvement?`,answer:`Run old and new versions on the same labelled test set, compare metrics and inspect the failures, then confirm on a held-out set that was not used while editing. One better-looking example is not evidence.`},{question:`Your prompt score stopped improving. What next?`,answer:`Check the failures for a pattern, then change the approach rather than the wording: add missing context, use structured outputs, add deterministic rules for clear-cut cases, try a stronger model, or split the task into steps.`},{question:`Why separate the system prompt from the user prompt?`,answer:`The system prompt carries stable policy and format rules with more weight across the conversation, the user message carries per-request task and data. Keeping the stable part identical also enables prompt caching and makes versioning and testing simpler.`}],checkpoint:[`Can you list the parts of a well-structured prompt and say which belong in the system prompt?`,`Can you explain why delimiters matter for untrusted data?`,`Can you build a labelled test set and report accuracy and format compliance for a prompt?`,`Can you explain what a held-out set protects against?`,`Can you recognise a plateau and name three changes beyond rewording?`],summary:[`A prompt is a specification: role, task, definitions, delimited context, constraints and an exact output format.`,`Clear instructions fixed format compliance completely in our test (0/10 → 10/10 well-formed) and lifted accuracy from 0/10 to 8/10.`,`Examples and sharper definitions are hypotheses to test; in our run they did not help a small model — measure, don't assume.`,`Evaluate on a labelled set plus a held-out set, read every failure, change one thing at a time.`,`Version prompts, test them like code, and log the version with every request.`,`When prompting plateaus, change the approach: model, structure, context or deterministic rules.`],resources:[{title:`Claude docs — Prompt engineering overview`,url:`https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/overview`},{title:`Claude docs — Build with Claude overview`,url:`https://platform.claude.com/docs/en/build-with-claude/overview`},{title:`Ollama API documentation (options such as temperature)`,url:`https://github.com/ollama/ollama/blob/main/docs/api.md`},{title:`OWASP Top 10 for LLM Applications (prompt injection)`,url:`https://genai.owasp.org/llm-top-10/`}],versionNotes:[`Evaluation numbers were measured with llama3.2 (3B) on Ollama with temperature 0; other models and versions will score differently.`,"On the Claude API version 2026-10-21 (sent by current SDKs), sampling parameters (`temperature`, `top_p`, `top_k`) and assistant prefill are not accepted; older guides that rely on them target earlier versions."]};export{e as default};