var e={day:7,phase:1,title:`Revision and Assessment`,tagline:`Consolidate Phase 1: one connected mental model from neurons to LLM serving, a 15-question assessment and a small Python exercise.`,estimatedMinutes:120,objectives:[`Connect the Phase 1 concepts into one end-to-end picture: data → training → model → tokens → attention → sampling → embeddings.`,`Explain each concept at two levels: an intuitive one-liner and an engineering-level detail (shapes, memory, cost).`,`Pass the 15-question Phase 1 assessment with at least 80%.`,`Build a small Python tool that combines tokenization, embeddings and similarity search.`,`Identify your weak topics and schedule targeted revision before Phase 2.`],introduction:`Today has no new theory. The goal is **consolidation**: turning six separate lessons into one connected model you can explain in an interview or a design review.

Suggested plan for the two hours:

1. **30 min** — read the concept map below and the summary table; for each row, say the "engineering detail" out loud without looking.
2. **30 min** — re-open any lesson where you hesitated, and redo its knowledge checkpoint.
3. **40 min** — build the mini-project: a semantic "runbook finder" CLI.
4. **20 min** — take the 15-question assessment at the end of this page, then review every explanation, including the ones you got right.

If you score below 80%, note the topics in **My Notes** and revisit them; your incorrect answers also appear automatically in **Revision → Incorrect answers**.`,whyItExists:`Spaced review and retrieval practice are among the most reliable ways to make knowledge stick: actively recalling an answer strengthens memory far more than re-reading. A dedicated revision day also catches misunderstandings early — Phase 3 (LLM applications) and Phase 5 (inference infrastructure) build directly on tokens, context windows, attention cost and embeddings. A shaky foundation becomes expensive later, the same way an unclear interface contract becomes expensive in a large C++ codebase. Finally, the assessment gives you an honest, recorded baseline: your quiz history and incorrect answers are saved, so you can see whether your understanding actually improves when you revisit this day.`,problemItSolves:`It solves the "I read it but cannot explain it" problem. After today you should be able to answer, without notes, the questions an interviewer or architect will actually ask: *Why is long context expensive? How much GPU memory does this model need? Why did the model invent a config flag? When would you fine-tune versus use retrieval? How does semantic search find a document with different words?*`,internalWorking:`#### Phase 1 concept map

\`\`\`text
DATA ──> TRAINING (loss + gradient descent + backprop) ──> PARAMETERS (weights file)
                                                                   │
                     ┌─────────────────────────────────────────────┘
                     v
 text ─tokenizer─> token IDs ─embedding table─> vectors
                     │
                     v
        [ transformer blocks: self-attention (QKᵀ/√d · V) + MLP, residuals, norm ] × N
                     │                                   │
         decoder: logits over vocab                encoder: pooled vector
                     │                                   │
     softmax/temperature/top-p -> next token      embedding for search (cosine)
                     │
         loop (prefill once, decode per token, KV cache) -> generated text
\`\`\`

#### One-liners and engineering details

| Concept | One-liner | Engineering detail |
|---|---|---|
| ML vs rules | data + answers → rules | evaluate on held-out data; behaviour is statistical |
| Neuron / layer | weighted sum + bias + non-linearity | a layer is a GEMM: (B,in)@(in,out) |
| Backprop | chain rule from the loss backwards | training memory ≫ inference memory |
| Attention | weighted mix of all tokens' values | O(n²) in sequence length |
| Positional encoding | tells attention about order | RoPE in most modern LLMs |
| Token | the unit models read and write | cost, limits and latency are per token |
| Context window | max tokens per request | includes prompt, history, documents and output |
| Temperature / top-p | control randomness | low for factual/structured tasks |
| Weight memory | parameters × bytes per parameter | 7B FP16 ≈ 14 GB; 4-bit ≈ 4 GB |
| Prefill / decode | parallel prompt pass, then per-token loop | TTFT vs tokens/s; decode is bandwidth-bound |
| SFT / RLHF / DPO | learn format, then preferences | loss masking; KL penalty keeps behaviour stable |
| LoRA | small trainable low-rank adapters | adapters are MBs; base weights frozen |
| Embedding | meaning as a vector | normalise, then dot product = cosine |
| Vector search | nearest neighbours by similarity | exact = GEMV; ANN (HNSW/IVF) at scale |
| Hallucination | plausible but unsupported output | ground, validate, allow "I don't know", evaluate |

#### Typical exam traps

- "Temperature 0 guarantees identical output" — not strictly; model and infrastructure changes and floating-point effects can still alter outputs.
- "Bigger context is always better" — cost and latency grow and recall of mid-context details can degrade.
- "Fine-tuning is how you add company knowledge" — usually retrieval is the better tool.
- "Cosine 0.8 means a match" — thresholds are model- and data-specific.`,architecture:{overview:`Today's mini-project — a **semantic runbook finder** — exercises the whole Phase 1 stack in a tiny, real tool: tokenization (budget check), embeddings (meaning), similarity search (retrieval). It is also the seed of the RAG chatbot you will build on Day 22.`,diagram:`
 runbooks/*.md ──> read files ──> first heading + paragraph per file ──> embed (normalised)
                                                                              │
                                                        cache: runbook_index.npz (vectors + paths)
                                                                              │
 CLI:  python find_runbook.py "pod keeps restarting"                          v
        └─> token count check ─> embed query ─> cosine scores ─> top-3 paths + scores + preview
`,steps:[`Load Markdown runbooks from a folder.`,`Build an index of normalised embeddings and save it to disk (rebuild only when files change).`,`Embed the query with the same model.`,`Rank runbooks by cosine similarity and print the top matches with scores.`,`Print a warning when the best score is low ("no confident match") instead of guessing.`]},terminology:[{term:`Retrieval practice`,definition:`Actively recalling information (quizzes, explaining aloud) to strengthen memory, rather than re-reading.`},{term:`Generalisation`,definition:`A model's performance on new, unseen data — the real goal of training.`},{term:`Autoregressive generation`,definition:`Producing output one token at a time, each conditioned on all previous tokens.`},{term:`TTFT`,definition:`Time to first token: latency until the first output token appears, dominated by prefill.`},{term:`KV cache`,definition:`Stored keys and values of past tokens so each decode step only processes the newest token.`},{term:`Grounding`,definition:`Supplying source material in the prompt and instructing the model to answer from it, reducing hallucination.`},{term:`Index (vector)`,definition:`A stored collection of embeddings with identifiers, organised for similarity search.`},{term:`Confidence threshold`,definition:`A score below which a system reports "no good match" instead of returning a weak result.`}],realWorldExamples:[`A platform team's internal "which runbook applies?" Slack bot is essentially today's mini-project plus an LLM summary.`,`Interview loops for AI platform roles routinely ask for GPU memory estimates and explanations of attention cost — today's summary table covers both.`,`Design reviews for AI features hinge on the RAG-vs-fine-tune decision and on hallucination mitigations.`,`Cost reviews start from token counts per request — the same arithmetic as the context-budget exercise.`],cppBridge:`Map Phase 1 to C++ concepts you already own:

- **Model weights ≈ a large read-only data segment** loaded (often memory-mapped) at start-up; inference is a pure function over it.
- **Layers ≈ GEMM calls**; training adds a reverse pass (automatic differentiation ≈ recording an operation tape and replaying it backwards).
- **Attention ≈ an all-pairs loop** → O(n²); FlashAttention ≈ cache blocking.
- **Tokenizer ≈ a codec**; mismatched tokenizers are like decoding with the wrong charset.
- **Context window ≈ a fixed buffer budget**; you decide the eviction policy for chat history.
- **Embeddings ≈ feature vectors**; brute-force search ≈ GEMV + \`std::partial_sort\`.
- **Sampling ≈ a seeded RNG** over a probability table.
- **LoRA ≈ a small patch on top of a shared base binary.**

If you can explain each line above to a colleague, Phase 1 has done its job.`,implementation:`Build \`find_runbook.py\`: a command-line semantic search over a folder of Markdown runbooks.

Setup:

\`\`\`bash
pip install sentence-transformers numpy
mkdir runbooks
\`\`\`

Create 6–10 short Markdown files in \`runbooks/\` (one problem each: OOMKilled pods, disk full, certificate expiry, DNS failures, slow database queries, failed deploy rollback…). Each should start with a \`# Title\` line and a short paragraph.

Requirements:

1. Index each file's title and first paragraph (keep it short so it fits the model's input limit).
2. Cache vectors in \`runbook_index.npz\`; rebuild if any file is newer than the cache.
3. Return the top 3 matches with scores; if the best score is below a threshold (start with 0.35 and tune it), say so.
4. Reject empty queries and queries longer than 256 tokens of the model's own tokenizer.`,codeExamples:[{id:`runbook-finder`,title:`find_runbook.py — semantic search over Markdown runbooks`,language:`python`,code:`import sys
from pathlib import Path
import numpy as np
from sentence_transformers import SentenceTransformer

RUNBOOKS = Path("runbooks")
CACHE = Path("runbook_index.npz")
MODEL = "sentence-transformers/all-MiniLM-L6-v2"
THRESHOLD = 0.35

def summary(path: Path) -> str:
    text = path.read_text(encoding="utf-8").strip()
    paragraphs = [p.strip() for p in text.split("\\n\\n") if p.strip()]
    return " ".join(paragraphs[:2])[:1000]          # title + first paragraph

def build_index(model):
    files = sorted(RUNBOOKS.glob("*.md"))
    if not files:
        sys.exit("No runbooks found in ./runbooks")
    stale = not CACHE.exists() or any(f.stat().st_mtime > CACHE.stat().st_mtime for f in files)
    if not stale:
        data = np.load(CACHE, allow_pickle=False)
        if list(data["paths"]) == [str(f) for f in files]:
            return data["vectors"], files
    vectors = model.encode([summary(f) for f in files], normalize_embeddings=True)
    np.savez(CACHE, vectors=vectors, paths=np.array([str(f) for f in files]))
    return vectors, files

def main():
    query = " ".join(sys.argv[1:]).strip()
    if not query:
        sys.exit('usage: python find_runbook.py "describe the problem"')
    model = SentenceTransformer(MODEL)
    if len(model.tokenizer.tokenize(query)) > 256:
        sys.exit("Query too long; describe the symptom in a sentence or two.")
    vectors, files = build_index(model)
    q = model.encode([query], normalize_embeddings=True)[0]
    scores = vectors @ q
    order = np.argsort(-scores)[:3]
    if scores[order[0]] < THRESHOLD:
        print(f"No confident match (best score {scores[order[0]]:.2f}). Closest:")
    for i in order:
        print(f"{scores[i]:.3f}  {files[i]}  -  {summary(files[i])[:80]}")

if __name__ == "__main__":
    main()`,walkthrough:[{lines:`1-4`,text:`Standard library for arguments and paths, NumPy for vector maths, sentence-transformers for embeddings.`},{lines:`6-9`,text:`Configuration as constants: input folder, cache file, model ID and the confidence threshold (tune it on your own runbooks).`},{lines:`11-14`,text:`Summarise each runbook as its first two paragraphs (title + intro), capped at 1,000 characters, so the text fits the model's input limit.`},{lines:`16-19`,text:`Find runbooks; exit with a clear message if there are none.`},{lines:`20-24`,text:`Cache invalidation: reuse the saved index only if no file is newer than the cache and the file list is identical.`},{lines:`25-27`,text:"Otherwise embed all summaries (normalised) and save vectors and paths with `np.savez`."},{lines:`29-32`,text:`Read the query from the command line; print usage if empty.`},{lines:`33-35`,text:`Load the model and reject overly long queries using the model's own tokenizer (Day 4: counts are tokenizer-specific).`},{lines:`36-39`,text:`Build or load the index, embed the query and compute cosine similarities with one matrix-vector product (Day 6).`},{lines:`40-41`,text:`Low best score → be honest instead of presenting a weak match as an answer: the same principle as allowing an LLM to say "I don't know".`},{lines:`42-43`,text:`Print the top 3 with score, path and a short preview.`}],runNote:'Run `python find_runbook.py "container keeps getting killed"`. The first run builds runbook_index.npz; later runs reuse it until a runbook changes.'}],exercises:[{title:`Explain-it-back`,level:`beginner`,task:`Without notes, write one paragraph each explaining (1) attention, (2) why LLMs hallucinate, (3) the difference between training and inference memory. Then compare with Days 3, 4 and 5 and correct any mistakes in a note.`,solution:`Good answers mention: Q·K similarity → softmax weights → mix of V, quadratic cost; plausible-not-verified generation and mitigations (grounding, validation); activations + gradients + optimiser state vs weights + KV cache.`},{title:`Extend the runbook finder`,level:`intermediate`,task:"Add a `--k` option for the number of results and a `--rebuild` flag that forces re-indexing. Use `argparse`. Then add 5 test queries with the expected runbook and print the hit rate (how often the expected file is ranked first).",hint:`The hit rate on a fixed query set is your first evaluation dataset; you will formalise this on Day 44.`,solution:"Store test cases as a list of (query, expected_filename); for each, run the search and compare `files[order[0]].name`. Report hits/total. Use the result to tune THRESHOLD and runbook summaries."},{title:`Back-of-the-envelope review`,level:`advanced`,task:`A team wants to self-host a 32B-parameter chat model for 50 concurrent users with 8k-token contexts. Estimate weight memory at FP16 and at 4-bit, explain qualitatively what else consumes GPU memory, and list two questions you would ask before choosing hardware.`,solution:`Weights: ~64 GB at FP16, ~16–20 GB at 4-bit. Additional memory: KV cache (grows with concurrent sequences × context length × layers × KV heads), activations and runtime overhead. Questions: required latency (TTFT, tokens/s) and peak concurrency; acceptable quality loss from quantization; average vs maximum context length; whether a smaller model passes the evaluation.`}],commonMistakes:[`Re-reading lessons instead of testing yourself — recall practice is what makes knowledge durable.`,`Skipping explanations for questions answered correctly by guessing.`,`Hard-coding a similarity threshold without checking it on real queries.`,`Rebuilding the whole embedding index on every run instead of caching and invalidating.`,`Moving on with gaps in tokens/context/attention cost — Phases 3 and 5 depend on them.`],industryUseCases:[`Runbook and knowledge-base finders in SRE and support teams.`,`Interview preparation for AI platform/infrastructure roles: memory sizing and attention cost questions.`,`Architecture reviews that require explaining LLM limitations to non-specialists.`],interviewQuestions:[{question:`Walk me through what happens when a user sends a prompt to an LLM API.`,answer:`The service applies the chat template and tokenizes the input, checks it fits the context window, and schedules the request on a model replica. Prefill runs all prompt tokens through the transformer in parallel and fills the KV cache; the decode loop then generates tokens one at a time, sampling each from the softmax of the logits with temperature/top-p, until a stop condition. Tokens are detokenized and streamed back, and usage (input/output tokens) is recorded for billing and monitoring.`},{question:`How would you explain embeddings and semantic search to a backend engineer?`,answer:`An embedding model turns text into a fixed-length float vector so that texts with similar meaning have similar vectors. You store a vector per document chunk; at query time you embed the query and return the stored vectors with the highest cosine similarity — a nearest-neighbour query that a vector index accelerates.`},{question:`What determines the GPU memory needed to serve an LLM?`,answer:`Model weights (parameters × bytes per parameter for the chosen precision), the KV cache (proportional to concurrent tokens: batch × context length × layers × KV heads × head dimension × bytes), activations and framework overhead. Quantization reduces weight memory; GQA and paged KV caches reduce KV memory.`},{question:`Give three distinct reasons an LLM answer might be wrong.`,answer:`The knowledge was absent or outdated in training data (and no grounding was provided); the prompt was ambiguous or the relevant context was truncated or lost in a long window; sampling randomness or a misleading premise led to a plausible but unsupported continuation. Each has different mitigations: retrieval, prompt and context design, lower temperature plus validation.`}],checkpoint:[`Draw the Phase 1 concept map from memory.`,`Fill in the "engineering detail" column of the summary table without looking.`,`Explain why decode speed relates to memory bandwidth.`,`Explain when to use RAG, fine-tuning or just prompting.`,`Score at least 12/15 on today's assessment.`],summary:[`Training fits parameters with loss + backprop + gradient descent; inference runs them.`,`LLMs: tokens → embeddings → transformer blocks (attention + MLP) → logits → sampling, in a loop with a KV cache.`,`Costs and limits are in tokens; attention is quadratic in length; decode is bandwidth-bound.`,`Post-training (SFT, RLHF/DPO) creates assistants; LoRA makes customisation cheap; RAG adds knowledge.`,`Embeddings + cosine similarity power semantic search, the R in RAG.`,`Always be able to give both the intuition and the engineering consequence.`],resources:[{title:`Hugging Face LLM Course`,url:`https://huggingface.co/learn/llm-course`,note:`chapters 1–2 revise transformers and tokenizers`},{title:`Google ML Crash Course`,url:`https://developers.google.com/machine-learning/crash-course`},{title:`Sentence Transformers — Semantic search`,url:`https://www.sbert.net/examples/sentence_transformer/applications/semantic-search/README.html`},{title:`Python argparse tutorial`,url:`https://docs.python.org/3/howto/argparse.html`,note:`for the intermediate exercise`}]};export{e as default};