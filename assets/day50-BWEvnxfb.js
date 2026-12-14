var e={day:50,phase:7,title:`Revision and Interviews`,tagline:`Review 49 days with tools built from the course data itself, practise system-design discussions with an estimator grounded in your own measurements, prepare project stories with real numbers, and plan the next 90 days.`,estimatedMinutes:180,objectives:[`Revise efficiently: active recall, spacing and interleaving, using the app's Revision page and a concept map generated from the lessons.`,`Answer a system-design question in a fixed structure: clarify, numbers, design, deep dive, failure modes, trade-offs.`,`Make estimates from measured numbers and label every assumption.`,`Tell four or five project stories with a situation, an action and a measured result, including what went wrong.`,`Write a concrete 30/60/90-day plan that closes the gaps the course itself identified.`],introduction:`The last day is about turning 49 days of material into something you can recall under pressure and explain to someone else.

Three tools, all run on the real course data:

- **course_map.mjs** reads every lesson and found 49 lessons, 432 glossary terms, 176 code examples and 205 interview questions. It builds a revision map with concept threads, such as batching (29 days), Docker (21), RAG (19) and quantization (9), and an interview bank with every question and its model answer.
- **dup_terms.mjs** lists the 30 terms defined on more than one day. A review found 27 consistent restatements and no contradictions. The other 3 are **homonyms**, words with two meanings in this course: *layer* (neural network vs Docker), *checkpoint* (model weights vs workflow state) and *prefill* (starting the assistant's reply vs the inference pass over the prompt). Interviewers like exactly these ambiguities.
- **estimate.py** sizes a design problem from numbers measured in Days 40–48. It first reproduces Day 47's result: 4 replicas and p95 6.64 s at 60 incidents/min. For 200,000 log lines/s it then gives:
  - 0.29–0.34 busy cores with batched C++, against 6.0 in Python;
  - 40 MB/s of ingest;
  - 4 self-hosted LLM replicas at peak (5 with N+1), or $1.06/day on Claude Haiku 5.5 through the API.

The rest of the lesson is practice: a worked design answer, project stories with numbers, and a plan for what comes next.`,whyItExists:`Knowing material and retrieving it under interview pressure are different skills. Re-reading feels productive but builds little recall. Testing yourself, spacing the tests over days and mixing topics builds the memory you can use in an interview.

Interviews for AI engineering roles also test judgement more than facts. Can you size a system before drawing it? Do you know where the LLM should not be? Can you say what your own numbers do not show? Fifty days of measured projects only help if you can tell them as short, specific stories and use their numbers to reason about new problems. This lesson turns the course into that form, and the plan at the end keeps learning going after the course ends.`,problemItSolves:`- **Passive review:** questions, flashcards and an interview bank replace re-reading.
- **Lost connections between days:** concept threads show where each idea reappears, such as ONNX on 14 days from Day 1 to Day 49.
- **Inconsistent vocabulary:** duplicated terms are checked, and the 3 homonyms are named.
- **Design answers without numbers:** an estimator built on measured costs gives defensible sizes in minutes.
- **Vague project stories:** each story has a measured before and after.
- **No direction after the course:** a 90-day plan aimed at the gaps the course found, such as testing on real logs.`,internalWorking:`#### 1. How to revise

Use three techniques together:

- **Active recall:** answer before looking.
- **Spacing:** come back after a day, then after a few days.
- **Interleaving:** mix phases instead of studying one block at a time.

The app supports all three. The **Revision** page has completed-topic summaries, flashcards of key terms, the quiz questions you answered wrongly, bookmarks and notes. Every lesson has a quiz with explanations.

Generated from the lessons by \`course_map.mjs\`:

| Phase | Days | Terms | Code examples | Interview questions |
|---|---|---|---|---|
| 1 | 1–7 | 81 | 15 | 33 |
| 2 | 8–14 | 82 | 17 | 29 |
| 3 | 15–22 | 75 | 31 | 35 |
| 4 | 23–29 | 49 | 29 | 28 |
| 5 | 30–36 | 49 | 21 | 28 |
| 6 | 37–43 | 50 | 30 | 28 |
| 7 | 44–49 | 46 | 33 | 24 |

A suggested two weeks:

| Days | Activity |
|---|---|
| 1–7 | One phase per day: take its quizzes without notes, then re-read only the summaries of lessons where you missed questions. Answer 15 interview questions aloud from \`INTERVIEW_BANK.md\`. |
| 8–10 | Interleaved: the app's "Incorrect answers" tab, plus one concept thread per day, explaining it from its first day to its last. |
| 11–13 | One system-design question per day in the structure below, timed at 35 minutes, then compare with the worked answer. |
| 14 | Project stories aloud, twice each, and one full mock interview with a friend. |

#### 2. Concept threads

A thread is the list of days whose text mentions a concept. A mention is not the same as a lesson on the concept, but the list shows where to look.

| Concept | Days | Count |
|---|---|---|
| Batching | 1–7, 11, 15, 20–21, 27, 30–31, 33–35, 37–44, 46–49 | 29 |
| Docker / containers | 6–8, 10, 14–15, 19, 32, 34–35, 37, 39–46, 48–49 | 21 |
| RAG / retrieval | 4–7, 10, 14, 16, 19–23, 26, 30, 32–33, 35–36, 45 | 19 |
| Embeddings and vector search | 2–4, 6–7, 9, 11–12, 20–22, 26, 32–33, 35, 38, 40–41 | 18 |
| Tail latency (p95/p99) | 6, 16–18, 23–25, 28–30, 36–37, 42, 44, 46–47, 49 | 17 |
| Prompt injection | 9, 12–14, 16, 18, 22, 24, 26, 28–29, 39, 43, 45, 47, 49 | 16 |
| Degraded mode / fallbacks | 1, 5, 15–17, 32, 36–39, 43–44, 47–49 | 15 |
| ONNX / ONNX Runtime | 1–2, 8, 37–38, 40–45, 47–49 | 14 |
| Quantization | 2, 4–7, 21, 41–43 | 9 |

A good exercise: pick a thread and explain how the idea changed. Batching, for example, first appears in Day 1's serving diagram. It becomes a batch of inputs stacked as matrix rows in Day 2, then ONNX batch sizes in Day 40 (3.37 µs per line at batch 34 against 12.4 µs at batch 1), becomes continuous batching in LLM servers in Days 30 and 34, and becomes reading the log in batches of 64 in Day 48.

#### 3. The system-design structure

| Step | Time | What to say |
|---|---|---|
| 1. Clarify | 2–3 min | Inputs, outputs, scale, latency targets, data policy, budget |
| 2. Numbers | 5 min | Throughput per tier, storage, replicas and cost, each from a measured or labelled assumption |
| 3. Design | 10 min | Components and data flow; where the LLM is and is not |
| 4. Deep dive | 10 min | One part in depth, such as detection delay, the eval gate or groundedness |
| 5. Failure modes | 5 min | What happens when each dependency fails; what alerts fire |
| 6. Trade-offs | 3 min | The decisions you would revisit, and what would change them |

Numbers come early because they decide the design. In the worked example, 200,000 lines/s is under one busy core in batched C++. That makes classifying every line locally an easy choice, and storing raw logs (3.46 TB/day at an assumed 200 bytes per line) clearly the job of another system.

#### 4. Project stories

Prepare four or five stories, each with a situation, an action and a measured result. These come from this course:

| Story | Situation | Action | Result |
|---|---|---|---|
| Invented components | The first LLM summaries named "payment_gateway" and "Elasticsearch", which were not in the logs (Day 48) | A groundedness check and alert caught it; I took the component from code, and the model only wrote the sentence | 3/3 grounded on the rerun; the release gate passed |
| The 2-second mystery | LLM latency measured 2,636 ms p50, while Ollama reported about 0.45 s (Day 44) | Compared client and server timings; \`localhost\` tried IPv6 first | 437 ms p50 using 127.0.0.1 |
| Tests that never ran | A Docker test stage was silently skipped by BuildKit (Day 48) | Made the runtime stage depend on a marker file from the test stage | A planted bug now stops the build |
| The silent alert | A budget alert did not fire although a request was refused (Day 46) | A counter that first appears at 1 has an \`increase()\` of 0; I created every label combination at 0 | The alert fired and named the tenant |
| Works on my machine | A fresh clone failed: an ignored model file and CRLF scripts (Day 49) | A clean-clone test in a container, \`.gitignore\` exceptions and \`.gitattributes\` | 9/9 tests pass from a fresh clone |

Stories where something went wrong and you found it with measurement are the strongest. They show the habits interviewers are hiring for.

#### 5. Honest gaps, and the next 90 days

The course found its own limits. Plan around them:

- **Days 1–30:**
  - Publish two repositories: logwatch and one more, with a licence chosen.
  - Run the GitHub Actions workflow for real.
  - Drill the 205 interview questions at about 15 a day.
- **Days 31–60:** evaluate the classifier on **real logs**, not template-generated ones. Loghub is a public collection of system log datasets. Day 44 measured 0.20 accuracy on unseen line types, so expect to retrain, and report the before and after.
- **Days 61–90:** go deep in one direction:
  - inference serving (vLLM, continuous batching, GPU capacity);
  - C++ performance (profiling, SIMD, ONNX Runtime internals);
  - LLM applications (evals, agents, the Claude API with tool use).

  Make one contribution to an open-source project in that area.`,architecture:{overview:`How the revision tools and practice fit together.`,diagram:`
  lessons day01.ts … day49.ts ──> course_map.mjs ──> REVISION_MAP.md   (phases, concept threads, summaries)
              │                                 └─> INTERVIEW_BANK.md  (205 questions, model answers hidden)
              └──────────────> dup_terms.mjs ──> 30 shared terms: 27 consistent, 3 homonyms

  measured numbers (Days 40, 43, 46, 47, 48) ──> estimate.py ──> sizes, replicas, cost
                                                                   │
                                                                   v
                                         DESIGN_ANSWER.md: clarify → numbers → design → deep dive → failures → trade-offs

  app: Revision page (summaries · flashcards · incorrect answers · bookmarks · notes) + quizzes`,steps:[`Generate the revision map and interview bank from the lessons.`,`Revise with quizzes and flashcards first; read summaries only where you missed questions.`,`Practise design questions with the six-step structure and the estimator.`,`Rehearse project stories with their measured results.`,`Commit to a 90-day plan aimed at the gaps the course identified.`]},terminology:[{term:`Active recall`,definition:`Retrieving an answer from memory before checking it, rather than re-reading.`},{term:`Spaced repetition`,definition:`Reviewing material at increasing intervals, so each review happens just before it would be forgotten.`},{term:`Interleaving`,definition:`Mixing topics within one study session instead of studying one topic at a time.`},{term:`Back-of-envelope estimate`,definition:`A quick calculation of throughput, storage, replicas or cost from a few labelled numbers, used to choose a design.`},{term:`Homonym (in a glossary)`,definition:`One word with two meanings in different contexts, such as a neural-network layer and a Docker image layer.`},{term:`STAR story`,definition:`An interview answer structured as situation, task, action and result, ideally with a measured result.`},{term:`Concept thread`,definition:`The sequence of lessons in which one idea reappears, used to revise how it develops.`}],realWorldExamples:[`System-design interviews at AI companies: sizing an inference service, a RAG system or a log pipeline.`,`Project deep-dive interviews, where the interviewer asks for numbers, failures and trade-offs.`,`Capacity reviews at work that use the same estimate, design, failure and trade-off structure.`,`Onboarding new team members with concept maps generated from internal documentation.`],cppBridge:`C++ interview questions in AI roles usually test the performance work from Phases 2 and 6. Have a measured answer for each of these:

- **Why batch?** Day 40: 12.4 µs per call at batch 1 against 3.37 µs per line at batch 34 for the same ONNX model, because per-call overhead is spread across lines.
- **Threads or processes?** One ONNX Runtime session shared by threads gave 78–81k, 134–136k and 178–184k classifications/s with 1, 2 and 4 threads on 4 vCPUs. That is sub-linear, so measure before adding threads.
- **Why C++ at all?** For the same model, the Day 43 C++ path took 1.4–1.7 µs per line and the Day 48 Python path 30 µs. At 200,000 lines/s that is 0.34 cores against 6.
- **Memory safety:** sanitizers in CI (Day 13), RAII for sessions and buffers, and bounded queues for backpressure.
- **Interfaces:** how the C++ classifier and the Python services agree on the preprocessing contract (Days 37–40), and how a parity test catches training-serving skew.`,implementation:"Run the revision tools and start practising:\n\n1. Run `node course_map.mjs <app folder> .` to write `REVISION_MAP.md` and `INTERVIEW_BANK.md` and print the thread counts.\n2. Run `node dup_terms.mjs <app folder>` and explain each homonym in one sentence.\n3. Run `python estimate.py`, then change ASSUMED to 1,000,000 lines/s and 300 incidents/min, and redo the design.\n4. Answer three design questions in the six-step structure, timed: an incident assistant, a RAG system over internal docs, and an LLM gateway for 40 teams.\n5. Write your five project stories as a table like the one above, and say each one aloud in under 2 minutes.\n6. Write your 90-day plan with dates, and put the first item in your calendar.",codeExamples:[{id:`course-map`,title:`course_map.mjs — revision material generated from the lessons`,language:`typescript`,code:"// Build revision material from the course data itself: concept threads across days, a glossary count and\n// an interview-question bank. Usage: node course_map.mjs <app root> <out dir>   (Node 22.18+ strips TS types)\nimport { existsSync, writeFileSync } from 'node:fs';\nimport path from 'node:path';\nimport { pathToFileURL } from 'node:url';\n\nconst [root, out] = process.argv.slice(2);\nconst pad = (n) => String(n).padStart(2, '0');\nconst lessons = [];\nfor (let d = 1; d <= 50; d++) {\n  const f = path.join(root, `src/data/curriculum/lessons/day${pad(d)}.ts`);\n  if (existsSync(f)) lessons.push((await import(pathToFileURL(f).href)).default);\n}\n\n// Concepts that recur across phases; each regex is matched against a lesson's whole text, case-insensitive.\nconst THREADS = {\n  'Batching': /\\bbatch(ing|es|ed)?\\b/i,\n  'Quantization': /\\bquantiz/i,\n  'ONNX / ONNX Runtime': /\\bonnx/i,\n  'Embeddings and vector search': /\\bembedding/i,\n  'RAG / retrieval': /\\b(rag|retrieval)\\b/i,\n  'Tail latency (p95/p99)': /\\bp9[59]\\b/i,\n  'Tokens and cost': /\\$\\d|\\bper (m|million )?tok/i,\n  'Prompt injection': /prompt injection|\\binjection\\b/i,\n  'Evaluation and test sets': /\\b(eval set|test set|held[- ]out|confidence interval)/i,\n  'Degraded mode / fallbacks': /\\b(degraded|fallback)\\b/i,\n  'Threads and concurrency': /\\b(std::thread|thread pool|concurren)/i,\n  'Docker / containers': /\\b(docker|container)\\b/i,\n};\n\nconst text = (l) => JSON.stringify(l);\nconst threads = Object.fromEntries(Object.entries(THREADS).map(([k, re]) => [k, lessons.filter((l) => re.test(text(l))).map((l) => l.day)]));\nconst terms = lessons.flatMap((l) => (l.terminology ?? []).map((t) => ({ ...t, day: l.day })));\nconst interviews = lessons.flatMap((l) => (l.interviewQuestions ?? []).map((q) => ({ ...q, day: l.day, title: l.title })));\nconst byPhase = {};\nfor (const l of lessons) {\n  const p = (byPhase[l.phase] ??= { days: [], terms: 0, interviews: 0, examples: 0 });\n  p.days.push(l.day);\n  p.terms += l.terminology?.length ?? 0;\n  p.interviews += l.interviewQuestions?.length ?? 0;\n  p.examples += l.codeExamples?.length ?? 0;\n}\n\nconst span = (ds) => ds.reduce((acc, d) => {                 // [1,2,3,7,8] -> \"1–3, 7–8\"\n  const last = acc[acc.length - 1];\n  if (last && d === last[1] + 1) last[1] = d; else acc.push([d, d]);\n  return acc;\n}, []).map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ');\n\nlet map = `# Revision map (days ${lessons[0].day}–${lessons.at(-1).day})\\n\\n| Phase | Days | Terms | Code examples | Interview questions |\\n|---|---|---|---|---|\\n`;\nfor (const [p, v] of Object.entries(byPhase)) map += `| ${p} | ${span(v.days)} | ${v.terms} | ${v.examples} | ${v.interviews} |\\n`;\nmap += `\\n## Concept threads\\n\\nFollow a concept through the course: the days whose text mentions it.\\n\\n| Concept | Days | Count |\\n|---|---|---|\\n`;\nfor (const [k, ds] of Object.entries(threads).sort((a, b) => b[1].length - a[1].length)) map += `| ${k} | ${span(ds)} | ${ds.length} |\\n`;\nmap += `\\n## Lesson summaries\\n\\n`;\nfor (const l of lessons) map += `### Day ${l.day}: ${l.title}\\n\\n${(l.summary ?? []).map((s) => `- ${s}`).join('\\n')}\\n\\n`;\nwriteFileSync(path.join(out, 'REVISION_MAP.md'), map);\n\nlet bank = `# Interview question bank (${interviews.length} questions)\\n\\nAnswer aloud first, then compare.\\n\\n`;\nfor (const q of interviews) bank += `### Day ${q.day} (${q.title}): ${q.question}\\n\\n<details><summary>Model answer</summary>\\n\\n${q.answer}\\n\\n</details>\\n\\n`;\nwriteFileSync(path.join(out, 'INTERVIEW_BANK.md'), bank);\n\nconsole.log(`lessons ${lessons.length}, terms ${terms.length}, interview questions ${interviews.length}, ` +\n  `code examples ${lessons.reduce((n, l) => n + (l.codeExamples?.length ?? 0), 0)}`);\nfor (const [k, ds] of Object.entries(threads).sort((a, b) => b[1].length - a[1].length)) console.log(`  ${k.padEnd(30)} ${String(ds.length).padStart(2)} days: ${span(ds)}`);\nconst dup = Object.entries(terms.reduce((m, t) => ((m[t.term.toLowerCase()] ??= []).push(t.day), m), {})).filter(([, ds]) => ds.length > 1);\nconsole.log(`terms defined on more than one day: ${dup.length}${dup.length ? ' e.g. ' + dup.slice(0, 4).map(([t, ds]) => `${t} (${ds.join(', ')})`).join('; ') : ''}`);",walkthrough:[{lines:`7-13`,text:`Import every lesson file directly; Node 22.18 and later strips TypeScript types natively.`},{lines:`15-29`,text:`Concept threads as regular expressions over each lesson's full text. Coarse but transparent: a match is a mention, not a lesson.`},{lines:`31-42`,text:`Collect threads, glossary terms, interview questions and per-phase counts.`},{lines:`44-48`,text:`Compress day lists into ranges, so 1,2,3,7,8 prints as "1–3, 7–8".`},{lines:`50-60`,text:`Write the revision map (phase table, threads, summaries) and the interview bank with collapsible model answers.`},{lines:`62-66`,text:`Print the counts, the threads, and the terms defined on more than one day.`}],runNote:`Real output: lessons 49, terms 432, interview questions 205, code examples 176. Batching 29 days, Docker 21, RAG 19, embeddings 18, tail latency 17, tokens and cost 16, prompt injection 16, threads 16, degraded mode 15, ONNX 14, evaluation 13, quantization 9. Terms defined on more than one day: 30. Files: REVISION_MAP.md 28,891 bytes, INTERVIEW_BANK.md 87,080 bytes.`},{id:`dup-terms`,title:`dup_terms.mjs — check that repeated definitions agree`,language:`typescript`,code:`// List terms defined on more than one day, with each definition, to check that they agree.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = process.argv[2], m = {};
for (let d = 1; d <= 50; d++) {
  const f = path.join(root, \`src/data/curriculum/lessons/day\${String(d).padStart(2, '0')}.ts\`);
  if (!existsSync(f)) continue;
  for (const t of (await import(pathToFileURL(f).href)).default.terminology ?? []) (m[t.term.toLowerCase()] ??= []).push([d, t.definition]);
}
for (const [term, defs] of Object.entries(m).filter(([, v]) => v.length > 1)) {
  console.log(\`## \${term}\`);
  for (const [d, def] of defs) console.log(\`  Day \${d}: \${def}\`);
}`,walkthrough:[{lines:`1-5`,text:`The same direct TypeScript import as course_map.mjs.`},{lines:`6-10`,text:`Group every glossary entry by its lower-cased term, keeping the day and definition.`},{lines:`11-14`,text:`Print each term that appears on more than one day, with all its definitions, for a human to compare.`}],runNote:`Real output: 30 terms. Review: 27 consistent restatements, such as context window on Days 4, 15 and 19, and TTFT on Days 7, 19 and 30. 3 homonyms: layer (Day 2 neural network, Day 32 Docker), checkpoint (Day 5 model weights, Day 26 workflow state), prefill (Day 16 assistant-reply prefill, Day 30 the prompt pass that builds the KV cache). No contradictions found.`},{id:`estimate`,title:`estimate.py — design numbers from course measurements`,language:`python`,code:`"""Back-of-envelope sizing for a system-design interview, from numbers measured in this course.
Prompt: an incident assistant for 300 services: 200,000 log lines/s at peak, 10 incidents/min on average and
60/min at peak, p95 summary latency <= 10 s. Every input is labelled MEASURED (with its day) or ASSUMED."""
import heapq
import math
import random

MEASURED = {
    "cpp_us_per_line_batched": (1.44, 1.72),   # Day 43: 5,000 lines in 7.2-8.6 ms at batch 64
    "cpp_lines_per_s_1_thread": (78_000, 81_000),  # Day 40: one thread, one line per Run() call
    "python_us_per_line": 30.2,                # Day 48: features 23.2 us + ONNX 4.2 us, batch 64
    "llm_s_per_summary": 3.01,                 # Day 47: llama3.2 3B, 237 in / 100 out tokens, GTX 1650
    "tokens_in_out": (237, 100),               # Day 47 benchmark prompt
    "price_per_mtok": {"Haiku 5.5": (0.10, 0.50), "Sonnet 5.5": (2.00, 10.00)},  # Day 46 list prices
}
ASSUMED = {"peak_lines_per_s": 200_000, "bytes_per_line": 200, "incidents_avg_per_min": 10,
           "incidents_peak_per_min": 60, "p95_target_s": 10.0, "headroom": 2.0}


def p95_constant_service(rate_per_min, servers, s, n=200_000, seed=47):
    """Day 47's FIFO queue simulation: Poisson arrivals, constant service time s, \`servers\` replicas."""
    rng, free, t, resp = random.Random(seed), [0.0] * servers, 0.0, []
    for _ in range(n):
        t += rng.expovariate(rate_per_min / 60)
        done = max(t, heapq.heappop(free)) + s
        heapq.heappush(free, done)
        resp.append(done - t)
    resp.sort()
    return resp[int(0.95 * n)]


def replicas(rate_per_min, s, target):
    c = max(1, math.ceil(rate_per_min * s / 60))
    while rate_per_min * s / 60 / c >= 1 or p95_constant_service(rate_per_min, c, s) > target:
        c += 1
    return c


A, M = ASSUMED, MEASURED
S = M["llm_s_per_summary"]
print(f"check against Day 47: 60/min -> {replicas(60, S, 10.0)} replicas, p95 {p95_constant_service(60, 4, S):.2f} s "
      "(Day 47: 4 replicas, p95 6.64 s)\\n")

lines = A["peak_lines_per_s"]
rows = [("C++, batched (Day 43)", [lines * us / 1e6 for us in M["cpp_us_per_line_batched"]]),
        ("C++, line at a time (Day 40)", [lines / r for r in reversed(M["cpp_lines_per_s_1_thread"])]),
        ("Python, batched (Day 48)", [lines * M["python_us_per_line"] / 1e6] * 2)]
print(f"classification at {lines:,} lines/s (cores busy -> cores to provision with {A['headroom']:.0f}x headroom):")
for name, (lo, hi) in rows:
    print(f"  {name:30} {lo:5.2f}-{hi:5.2f} cores busy -> {math.ceil(hi * A['headroom']):3d} cores")

mb_s = lines * A["bytes_per_line"] / 1e6
print(f"\\ningest: {mb_s:.0f} MB/s = {mb_s * 86_400 / 1e6:.2f} TB/day of raw logs (ASSUMED {A['bytes_per_line']} B/line)"
      " -> keep raw logs in the log platform; store only labels and incidents here")

peak = A["incidents_peak_per_min"]
c = replicas(peak, S, A["p95_target_s"])
print(f"\\nself-hosted LLM at {peak}/min peak, p95 <= {A['p95_target_s']:.0f} s: {c} replicas "
      f"(utilisation {peak * S / 60 / c:.0%}), {c + 1} with N+1")

tin, tout = M["tokens_in_out"]
per_day = A["incidents_avg_per_min"] * 60 * 24
print(f"API alternative at {A['incidents_avg_per_min']}/min average = {per_day:,} summaries/day:")
for model, (pin, pout) in M["price_per_mtok"].items():
    cost = (tin * pin + tout * pout) / 1e6
    print(f"  {model:11} \${cost:.6f} per summary -> \${cost * per_day:8.2f}/day, \${cost * per_day * 30:9.2f}/month")`,walkthrough:[{lines:`8-17`,text:`Every input is labelled: MEASURED with the day it came from, or ASSUMED. In an interview, say which is which.`},{lines:`20-36`,text:`Day 47's queue simulation and the smallest replica count that meets the p95 target.`},{lines:`39-42`,text:`Check first: the function must reproduce Day 47's published result before it is trusted.`},{lines:`44-50`,text:`Classification cores for three implementations, with 2× headroom.`},{lines:`52-54`,text:`Ingest volume, which decides that raw logs belong in another system.`},{lines:`56-66`,text:`Self-hosted replicas at peak, and API cost at the average rate.`}],runNote:`Real output: check 4 replicas, p95 6.64 s (Day 47: 4, 6.64 s). Classification at 200,000 lines/s: C++ batched 0.29–0.34 cores busy → 1 core; C++ line at a time 2.47–2.56 → 6; Python 6.04 → 13. Ingest 40 MB/s = 3.46 TB/day. LLM: 4 replicas at 75% (5 with N+1). API at 14,400 summaries/day: Haiku 5.5 $1.06/day ($31.84/month), Sonnet 5.5 $21.23/day ($636.77/month). Run time 1.2 s.`},{id:`design-answer`,title:`DESIGN_ANSWER.md — a worked system-design answer`,language:`text`,code:`# Worked answer: "Design an incident assistant for 300 services"

## 1. Clarify (2-3 minutes)
- Inputs: 300 services, 200,000 log lines/s at peak, 10 incidents/min average, 60/min peak.
- Outputs: incidents within seconds; a one-sentence summary each, p95 <= 10 s.
- Constraints: may logs leave the company? Budget? Who reads the summaries?

## 2. Numbers first (estimate.py)
- Classification: C++ batched 0.29-0.34 cores busy (1 core with 2x headroom);
  line at a time 2.5 cores (6); Python 6.0 cores (13). Choose C++ with batching.
- Ingest: 40 MB/s, 3.46 TB/day raw (assumed 200 B/line): do not store raw logs here.
- LLM self-hosted: 4 replicas at 75% utilisation for p95 <= 10 s; 5 with N+1.
- LLM by API: Haiku 5.5 $1.06/day, Sonnet 5.5 $21.23/day at 10/min average.

## 3. Design
- Log bus -> stateless C++ classifier workers (batches of 64) -> incident tracker per source.
- Opened incidents page immediately; closed incidents go to a bounded queue.
- Summary workers call a model gateway (credentials, redaction, budgets, timeouts).
- Results store + metrics + alerts; the report never waits for the LLM (degraded mode).

## 4. Deep dive (pick one, go deep)
- Detection delay: opens at the 3rd critical line; 0.3 s expected at 10 incident lines/s.
- Groundedness: identifiers in a summary must appear in the incident's lines; alert on misses.

## 5. Failure modes
- LLM down -> degraded records + ticket alert. Queue full -> shed oldest summaries, keep incidents.
- Classifier lag > 10 s -> alert; add workers (stateless, so scale by count).
- Bad model release -> eval gate in CI (Day 44) and canary before full rollout.

## 6. Trade-offs to state out loud
- API vs self-hosted: cost and data policy vs operating GPUs.
- Bigger model vs groundedness: take facts from code, let the model write prose only.
- One tracker vs per-source trackers: simpler vs overlapping incidents merging.`,walkthrough:[{lines:`3-6`,text:`Clarify scale, outputs and constraints before designing anything.`},{lines:`8-13`,text:`The numbers from estimate.py, each of which rules a design in or out.`},{lines:`15-19`,text:`The design: local classification, incidents first, summaries asynchronous behind a gateway.`},{lines:`21-23`,text:`One deep dive, with a number to anchor it.`},{lines:`25-28`,text:`Failure modes with the behaviour and alert for each.`},{lines:`30-33`,text:`Trade-offs stated as decisions, with what would change them.`}],runNote:`A worked answer, not program output. Its numbers are the estimate.py output above and the Day 48 measurements.`}],exercises:[{title:`Explain a thread`,level:`beginner`,task:`Pick the quantization thread (Days 2, 4–7, 21, 41–43) and explain in five minutes how the idea develops, with one number from Day 41.`,solution:`Start from number formats (Day 2), move to model size and memory for local models (Days 4–7), then the Day 41 measurements of the llama3.2 1B variants (fp16, q4_K_M, q2_K) and the speed, memory and quality trade-offs. Finish with when you would choose each.`},{title:`Resize the design`,level:`intermediate`,task:`Change ASSUMED in estimate.py to 1,000,000 lines/s and 300 incidents/min, and redo the six-step answer.`,solution:`Classification becomes about 1.7 busy cores in batched C++ (4 with headroom), against 30 in Python. Peak LLM load of 300/min needs many more replicas; compare the result with an API, whose cost scales with the average rate. Batching summaries or sampling low-severity incidents become trade-offs worth discussing.`},{title:`Answer from the bank`,level:`intermediate`,task:`Take 10 random questions from INTERVIEW_BANK.md, answer each aloud in under 2 minutes, then compare with the model answer and note missing numbers.`,solution:`Score yourself on three things: structure, a specific measured number, and a limitation or trade-off. Re-drill the questions where you missed the number; that is usually the weakest part.`},{title:`Mock interview`,level:`advanced`,task:`With a partner, run a 45-minute mock: a 5-minute project story, a 35-minute design question, and 5 minutes of questions for the interviewer. Swap roles.`,solution:`The interviewer should push on numbers ("where does 3 s per summary come from?") and failures ("the LLM is down for an hour"). Afterwards, write down which answers lacked a number or a trade-off and add them to your drill list.`}],commonMistakes:[`Re-reading lessons instead of testing yourself.`,`Drawing boxes before estimating throughput, storage and cost.`,`Quoting numbers without saying whether they were measured or assumed, and on what hardware.`,`Project stories with no result, or only successes and no problems found and fixed.`,`Using a word like "prefill" or "checkpoint" without saying which meaning you intend.`,`Ending the course without a dated plan for what comes next.`],industryUseCases:[`Preparing for AI engineer, ML platform and inference engineer interviews.`,`Design reviews at work, using the same estimate-first structure.`,`Mentoring: turning your own projects into teaching material.`,`Career planning: choosing a specialisation based on what you enjoyed measuring most.`],interviewQuestions:[{question:`How would you size an LLM-backed service before building it?`,answer:`Measure or look up per-request service time and tokens, then estimate replicas with a queueing model for the latency target, and compare with API cost at the average rate. For example, 3.01 s per summary on one GPU replica means 4 replicas at 75% utilisation for 60/min at p95 ≤ 10 s, or about $1.06/day for 10/min on Claude Haiku 5.5 through the API.`},{question:`Tell me about a time measurement changed your conclusion.`,answer:`In an eval run, LLM latency was 2,636 ms per line while the server reported about 0.45 s. Comparing client and server timings showed that "localhost" tried IPv6 first and waited about 2 s per request. Switching to 127.0.0.1 gave 437 ms. Without comparing the two I would have concluded the model was too slow.`},{question:`What is the difference between prefill in LLM serving and assistant prefill?`,answer:`In serving, prefill is the parallel pass over the prompt that builds the KV cache and produces the first token; it dominates time to first token for long prompts. Assistant prefill means starting the model's reply with your own text to force a format. Current Claude models do not support it, so you use instructions or structured outputs instead.`},{question:`What would you do in your first 90 days after this course?`,answer:`Publish two repositories with working CI. Evaluate my log classifier on real public logs, because my own results were on template-generated data and unseen line types scored 0.20. Then go deep in one area, such as inference serving, with a measured project and an open-source contribution.`}],checkpoint:[`Can you explain three concept threads from their first day to their last?`,`Can you answer a design question in the six-step structure in 35 minutes, with numbers first?`,`Can you say which of your numbers were measured, on what hardware, and which were assumed?`,`Can you tell five project stories, each with a measured result, in under 2 minutes each?`,`Do you have a dated 90-day plan whose first step is in your calendar?`],summary:[`The course in numbers: 50 lessons in 7 phases, 439 glossary terms, 180 code examples (all run), 209 interview questions and 389 quiz questions.`,`Revise by testing: quizzes, flashcards, incorrect answers and the interview bank, spaced and mixed.`,`In design interviews, estimate first; measured numbers make the design defensible.`,`The best stories are problems found by measurement and fixed, with a before and after.`,`Next: real logs, published repositories, and depth in one area.`],resources:[{title:`Google SRE Workbook`,url:`https://sre.google/workbook/table-of-contents/`},{title:`Google — Rules of Machine Learning`,url:`https://developers.google.com/machine-learning/guides/rules-of-ml`},{title:`Designing Data-Intensive Applications (book site)`,url:`https://dataintensive.net/`},{title:`The System Design Primer`,url:`https://github.com/donnemartin/system-design-primer`},{title:`Loghub — public system log datasets`,url:`https://github.com/logpai/loghub`},{title:`Hugging Face LLM Course`,url:`https://huggingface.co/learn/llm-course/chapter1/1`},{title:`vLLM documentation`,url:`https://docs.vllm.ai/en/latest/`},{title:`ONNX Runtime documentation`,url:`https://onnxruntime.ai/docs/`},{title:`Claude Developer Platform documentation`,url:`https://platform.claude.com/docs/en/home`}],versionNotes:[`course_map.mjs and dup_terms.mjs run on Node 26.13.1 (any Node 22.18 or later imports .ts files directly); counts are for Days 1–49, before this lesson existed.`,`estimate.py uses Python 3.10 standard library only; measured inputs come from Days 40, 43, 46, 47 and 48 on Windows 11, i5-10300H, GTX 1650 4 GB.`,`API prices are Claude list prices checked on 14 December 2026; check the current pricing page before quoting them.`]};export{e as default};