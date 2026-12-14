var e={day:20,phase:3,title:`RAG Architecture`,tagline:`Retrieval-augmented generation end to end: ingest and chunk documents, embed them, retrieve relevant chunks, and generate grounded answers with citations.`,estimatedMinutes:150,objectives:[`Explain what retrieval-augmented generation (RAG) is, why it exists and when to use it instead of fine-tuning or long prompts.`,`Build the ingestion pipeline: load documents, chunk them with structure and context, embed chunks and store an index.`,`Implement retrieval with cosine similarity, top-k and a relevance threshold, and inspect retrieval results.`,`Generate grounded answers: put retrieved chunks in a delimited prompt, require citations, and refuse when nothing relevant is found.`,`Identify RAG failure modes — retrieval misses, bad chunking, wrong citations, unsupported claims — and how to detect them.`],introduction:`On Day 6 you used embeddings to find the runbook most similar to a question. Today you turn that into the most widely deployed LLM architecture in industry: **Retrieval-Augmented Generation (RAG)**.

The idea is simple: before the model answers, **retrieve** the passages from your own documents that are relevant to the question, put them in the prompt, and instruct the model to answer **only from those passages**, citing them. The model supplies language understanding and fluent answers; your documents supply the facts.

You will build a complete, small RAG system over a set of on-call runbooks: a chunker that respects document structure, an embedding index (all-MiniLM-L6-v2, 384 dimensions), a retriever with a relevance threshold, and a grounded generator (llama3.2 via Ollama) that cites its sources. Every output in this lesson is from a real run — including a correct answer with a **wrong citation**, which you will catch automatically, and an out-of-scope question that is refused before the model is even called.`,whyItExists:`LLMs know only what was in their training data, up to a cut-off date, and nothing about your private documents: your runbooks, contracts, tickets, product manuals. When asked anyway they produce plausible guesses (hallucinations). Fine-tuning a model on your documents is expensive, slow to update, and still does not guarantee faithful recall or provide sources.

RAG exists to give a general model **just-in-time access to specific, current, private knowledge**. Updating knowledge means re-indexing a document, not retraining a model. Answers can cite their sources, so users can verify them, and access control can be applied at retrieval time so users only see documents they are allowed to see.`,problemItSolves:`- **Private and current knowledge:** answers come from your latest documents, not from training data.
- **Hallucination:** grounding plus "answer only from the excerpts" plus refusal when nothing is retrieved reduces invented answers.
- **Verifiability:** citations let users and reviewers check every claim.
- **Context limits and cost:** only the few relevant chunks are sent, instead of every document.
- **Access control:** retrieval can filter by the user's permissions (Day 21 metadata filters).`,internalWorking:`RAG has an **offline ingestion pipeline** and an **online query pipeline**.

#### Ingestion (offline, whenever documents change)

1. **Load** documents (Markdown, PDFs, HTML, tickets) and extract clean text plus metadata (source, title, date, owner, permissions).
2. **Chunk** them into passages small enough to be specific but large enough to be self-contained. Strategies: fixed size with overlap (e.g. 300–800 tokens, 10–20% overlap), or **structure-aware** splitting on headings and paragraphs (used today). Prefix each chunk with context such as the document title, so "Escalation — page the platform on-call" still makes sense on its own.
3. **Embed** each chunk with an embedding model into a vector (384 numbers here). Normalise vectors so a dot product equals cosine similarity.
4. **Store** vectors plus chunk text and metadata in an index — a NumPy array today, a vector database tomorrow (Day 21).

#### Query (online, per question)

1. **Embed the question** with the same embedding model (different models produce incompatible vector spaces).
2. **Retrieve** the top-k most similar chunks; drop those below a **relevance threshold**. If nothing passes, do not call the model — say the documents do not cover it.
3. **Augment** the prompt: system rules ("use only the excerpts, cite ids, say so if not covered") plus the excerpts in delimited blocks with ids, then the question.
4. **Generate** the answer.
5. **Post-check**: verify citations refer to retrieved chunks, and optionally that claims are supported.

#### Choosing k and the threshold

Larger k raises **recall** (the right chunk is more likely included) but adds noise and tokens; the model can be distracted by irrelevant excerpts. The threshold depends on the embedding model and corpus — measure it. Today, relevant questions scored 0.43–0.59 against their best chunks, while "How do I reset a user's password?" scored at most 0.124, so 0.35 separates them cleanly for this corpus.

#### Why RAG answers still fail

- **Retrieval miss:** the answer is in the corpus but not in the top-k (vocabulary mismatch, poor chunking). The model then answers from nothing or refuses.
- **Chunking errors:** a key sentence split away from its context.
- **Unfaithful generation:** the model adds facts not in the excerpts, or cites the wrong excerpt (seen today).
- **Stale or conflicting documents:** retrieval returns an outdated runbook.

Evaluate retrieval and generation **separately**: did the right chunk appear in the top-k (recall@k)? Given the right chunks, is the answer correct and supported (faithfulness)? Day 44 covers this in depth.`,architecture:{overview:`The two pipelines of a RAG system:`,diagram:`
 INGESTION (offline)                           QUERY (online)
 ───────────────────                           ──────────────
 docs/*.md, PDFs, wiki                         question
      │ load + clean + metadata                    │ embed (same model!)
      v                                            v
 chunk (by heading / size + overlap)           vector search: top-k by cosine
      │ prefix title for context                   │ + metadata filters (Day 21)
      v                                            v
 embed chunks ──> vectors (n × 384)            score >= threshold? ── no ──> "not covered"
      │                                            │ yes
      v                                            v
 index: vectors + chunk text + ids  ─────────> prompt = rules + <excerpt id=…> blocks + question
                                                   │
                                                   v
                                               LLM generates answer with [citations]
                                                   │
                                                   v
                                               post-check citations ⊆ retrieved ids
                                                   │
                                                   v
                                               answer + sources to the user`,steps:[`Ingestion: load, clean, chunk with context, embed, and store vectors with text and metadata.`,`Query: embed the question with the same model and retrieve the top-k chunks above a threshold.`,`Generate from delimited excerpts with citation and refusal rules.`,`Verify citations and log retrieval scores, chunk ids and the answer for evaluation.`]},terminology:[{term:`RAG`,definition:`Retrieval-Augmented Generation: retrieving relevant passages from a knowledge base and including them in the prompt so the model answers from them.`},{term:`Ingestion`,definition:`The offline pipeline that loads, cleans, chunks, embeds and indexes documents.`},{term:`Chunk`,definition:`A passage of a document stored and retrieved as a unit, with an id and metadata.`},{term:`Chunk overlap`,definition:`Repeating some text at chunk boundaries so information split across a boundary is still retrievable.`},{term:`Embedding`,definition:`A vector representation of text in which semantically similar texts are close together (Day 6).`},{term:`Top-k`,definition:`The k most similar chunks returned by a search.`},{term:`Relevance threshold`,definition:`A minimum similarity score below which retrieved chunks are discarded.`},{term:`Grounding`,definition:`Constraining an answer to supplied source material rather than the model's general knowledge.`},{term:`Citation`,definition:`A reference from an answer to the chunk(s) that support it, so it can be verified.`},{term:`Recall@k`,definition:`Retrieval metric: the fraction of questions whose relevant chunk appears among the top-k results.`},{term:`Faithfulness`,definition:`Generation metric: whether every claim in the answer is supported by the retrieved excerpts.`}],realWorldExamples:[`An on-call assistant answers "how do I drain a node?" from the team's runbooks and links the exact section it used.`,`A customer-support bot answers billing questions from the current help-centre articles; updating an article updates answers within minutes of re-indexing.`,`A legal team searches thousands of contracts for termination clauses, with every answer citing document and clause.`,`An internal "ask HR" assistant filters retrieval by country so employees only get policies that apply to them.`],cppBridge:`RAG is a **search engine in front of a text generator**:

- The index is a precomputed lookup structure — like building an inverted index or a k-d tree once, then serving many queries quickly. Re-ingesting is like rebuilding an index after the data changes.
- Embedding the question with a *different* model than the documents is like hashing keys with a different hash function than the table was built with: lookups silently return garbage.
- Retrieval then generation is a **two-stage pipeline**; debug each stage separately, like checking a parser's output before blaming the code generator.
- The relevance threshold is a **guard clause**: if no input satisfies the precondition, return early instead of calling an expensive function with garbage.
- Citation checking is an **assertion** on the output: every referenced id must exist in the set you passed in — the same check as validating that an index is in range.`,implementation:"Build a RAG system over on-call runbooks:\n\n1. Create `docs/` with a few Markdown runbooks using `#` titles and `##` sections (symptoms, actions, escalation).\n2. `ingest.py`: split each document by section, prefix the title, embed with all-MiniLM-L6-v2 (normalised), save `index/vectors.npy` and `index/chunks.json`.\n3. `retrieve.py`: load the index, embed questions, return top-k chunks above a threshold, and print scores to calibrate the threshold.\n4. `ask.py`: build a prompt with excerpt ids, call the model with grounding rules, refuse when retrieval is empty, and check citations.\n5. Requirements: `python -m pip install sentence-transformers httpx numpy`, and Ollama with llama3.2. The first run downloads the embedding model (~90 MB); afterwards set `HF_HUB_OFFLINE=1` to run fully offline.",codeExamples:[{id:`ingest`,title:`ingest.py — chunk, embed and index documents`,language:`python`,code:`"""Ingest: load documents, split them into chunks, embed the chunks, save an index."""
import json
from pathlib import Path

import numpy as np
from sentence_transformers import SentenceTransformer

MODEL = "sentence-transformers/all-MiniLM-L6-v2"


def chunk_markdown(path: Path) -> list[dict]:
    """One chunk per '## ' section, prefixed with the document title for context."""
    text = path.read_text(encoding="utf-8")
    title = text.splitlines()[0].lstrip("# ").strip()
    chunks = []
    for i, section in enumerate(text.split("\\n## ")[1:]):
        heading, _, body = section.partition("\\n")
        chunks.append({"id": f"{path.stem}#{i}", "source": path.name, "title": title,
                       "heading": heading.strip(), "text": f"{title} - {heading.strip()}\\n{body.strip()}"})
    return chunks


def build_index(doc_dir: str = "docs", out: str = "index") -> None:
    chunks = [c for p in sorted(Path(doc_dir).glob("*.md")) for c in chunk_markdown(p)]
    model = SentenceTransformer(MODEL)
    vectors = model.encode([c["text"] for c in chunks], normalize_embeddings=True)
    Path(out).mkdir(exist_ok=True)
    np.save(f"{out}/vectors.npy", vectors.astype(np.float32))
    Path(f"{out}/chunks.json").write_text(json.dumps(chunks, indent=1), encoding="utf-8")
    print(f"indexed {len(chunks)} chunks from {doc_dir}/, vectors {vectors.shape}")


if __name__ == "__main__":
    build_index()`,walkthrough:[{lines:`8`,text:`One embedding model for documents and questions. Changing it later means re-embedding the whole corpus.`},{lines:`11-14`,text:`Structure-aware chunking: the first line is the document title; sections start with "## ".`},{lines:`16-19`,text:'Each section becomes a chunk with a stable id (`file#n`), metadata (source, title, heading) and text prefixed with "Title - Heading", so a short section like "Escalation" stays meaningful on its own.'},{lines:`23-26`,text:"Embed all chunk texts in one batch. `normalize_embeddings=True` makes every vector unit length, so a dot product is cosine similarity."},{lines:`27-30`,text:`Persist vectors (float32 NumPy array) and chunk metadata (JSON) side by side; row i of the array belongs to chunk i.`}],runNote:"Output: `indexed 15 chunks from docs/, vectors (15, 384)` for five runbooks. The first run downloads the model from Hugging Face."},{id:`retrieve`,title:`retrieve.py — top-k retrieval with a relevance threshold`,language:`python`,code:`"""Retrieve: embed the question and return the most similar chunks above a threshold."""
import json
from pathlib import Path

import numpy as np
from sentence_transformers import SentenceTransformer

from ingest import MODEL


class Retriever:
    def __init__(self, index_dir: str = "index", min_score: float = 0.35):
        self.vectors = np.load(f"{index_dir}/vectors.npy")
        self.chunks = json.loads(Path(f"{index_dir}/chunks.json").read_text(encoding="utf-8"))
        self.model = SentenceTransformer(MODEL)
        self.min_score = min_score

    def search(self, question: str, k: int = 3) -> list[tuple[float, dict]]:
        q = self.model.encode([question], normalize_embeddings=True)[0]
        scores = self.vectors @ q                      # cosine similarity (vectors are normalised)
        best = np.argsort(-scores)[:k]
        return [(float(scores[i]), self.chunks[i]) for i in best if scores[i] >= self.min_score]


if __name__ == "__main__":
    r = Retriever()
    for q in ["How do I find long-running queries when the pool is exhausted?",
              "Who should I page if a certificate expires tomorrow?",
              "How do I reset a user's password?"]:
        print(q)
        for score, c in r.search(q):
            print(f"   {score:.3f}  {c['id']:22} {c['heading']}")`,walkthrough:[{lines:`12-16`,text:"Load the index once at startup; `min_score` is the relevance threshold, calibrated on this corpus."},{lines:`19-20`,text:`Embed the question with the same model, normalised, then one matrix-vector product scores every chunk at once (brute-force search — fine for thousands of chunks; Day 21 covers indexes for millions).`},{lines:`21-22`,text:`Sort descending, take the top k, and drop chunks below the threshold. An empty result is a meaningful signal: the documents probably do not cover the question.`},{lines:`25-32`,text:`Print scores and chunk ids — always look at retrieval results directly when building or debugging RAG.`}],runNote:`Real output: the pool question → db-connection-pool#1 "Immediate actions" 0.575, #3 "Escalation" 0.513, #0 "Symptoms" 0.434. Certificate question → tls-expiry#2 "Escalation" 0.591, #0 0.499, #1 0.409. Password question → nothing above 0.35 (its best chunks scored 0.124, 0.085 and 0.070).`},{id:`ask`,title:`ask.py — grounded generation with citations and refusal`,language:`python`,code:`"""Generate: answer from retrieved chunks only, with citations, or say the docs do not cover it."""
import re

import httpx

from retrieve import Retriever

SYSTEM = """You answer on-call questions using only the runbook excerpts provided.
Cite the excerpt ids you used in square brackets, e.g. [disk-full#1].
If the excerpts do not contain the answer, reply exactly: "The runbooks do not cover this." """


def build_prompt(question: str, hits: list[tuple[float, dict]]) -> str:
    excerpts = "\\n\\n".join(f'<excerpt id="{c["id"]}">\\n{c["text"]}\\n</excerpt>' for _, c in hits)
    return f"<excerpts>\\n{excerpts}\\n</excerpts>\\n\\nQuestion: {question}"


def check_citations(text: str, hits: list[tuple[float, dict]]) -> list[str]:
    """Return cited ids that were not among the retrieved excerpts (should be empty)."""
    retrieved = {c["id"] for _, c in hits}
    return [cid for cid in re.findall(r"\\[([\\w.-]+#\\d+)\\]", text) if cid not in retrieved]


def answer(question: str, retriever: Retriever) -> str:
    hits = retriever.search(question)
    if not hits:                                    # nothing relevant: don't ask the model to guess
        return "The runbooks do not cover this. (no relevant excerpts retrieved)"
    r = httpx.post("http://127.0.0.1:11434/api/chat", timeout=120, json={
        "model": "llama3.2", "stream": False, "options": {"temperature": 0},
        "messages": [{"role": "system", "content": SYSTEM},
                     {"role": "user", "content": build_prompt(question, hits)}]})
    text = r.json()["message"]["content"]
    if bad := check_citations(text, hits):
        text += f"\\n[warning: cited ids not in the retrieved excerpts: {bad}]"
    return text


if __name__ == "__main__":
    retriever = Retriever()
    for q in ["How do I find long-running queries when the pool is exhausted?",
              "Who should I page if a certificate expires tomorrow?",
              "How do I reset a user's password?"]:
        print(f"Q: {q}\\nA: {answer(q, retriever)}\\n")`,walkthrough:[{lines:`8-10`,text:`Grounding rules: answer only from the excerpts, cite excerpt ids, and use one exact refusal sentence when the answer is not there (exact wording is easy to detect in code).`},{lines:`13-15`,text:"Each excerpt is wrapped in a tag carrying its id, inside an `<excerpts>` block, followed by the question — data clearly separated from instructions (Day 16)."},{lines:`18-21`,text:`A post-check: every cited id must be one of the retrieved ids. It cannot prove the answer is right, but it catches fabricated or misattributed sources.`},{lines:`25-27`,text:`If retrieval found nothing relevant, refuse without calling the model — cheaper and impossible to hallucinate.`},{lines:`28-31`,text:`Call the model with the system rules and the augmented prompt (swap in the Day 15 adapter for a hosted model).`},{lines:`32-35`,text:`Attach a visible warning when citations do not match, so a reviewer or the UI can treat the answer with caution.`}],runNote:`Real run (llama3.2, temperature 0): (1) Pool question → the correct \`SELECT pid, now() - query_start AS age, query FROM pg_stat_activity ORDER BY age DESC LIMIT 10;\` but cited [db-connection-pool#2], a chunk that was not retrieved (the query is in #1) → the check printed "[warning: cited ids not in the retrieved excerpts: ['db-connection-pool#2']]". (2) Certificate question → "…if the certificate expires in less than 48 hours, you should page the platform on-call…" citing [tls-expiry#2] — correct and correctly cited. (3) Password question → "The runbooks do not cover this. (no relevant excerpts retrieved)" without calling the model.`}],exercises:[{title:`Calibrate the threshold`,level:`beginner`,task:`Write ten questions: six answerable from the runbooks, four not. Print the best score for each and choose a threshold that separates them. How much margin is there?`,solution:`Record the max score per question; the threshold should sit between the lowest answerable score and the highest unanswerable one. If the ranges overlap, the threshold alone cannot decide — rely on the model's refusal rule as a second line, and improve chunking or the embedding model.`},{title:`Measure recall@k`,level:`intermediate`,task:`For your six answerable questions, label the chunk id that contains the answer. Compute recall@1 and recall@3.`,solution:`recall@k = fraction of questions whose labelled chunk appears in the top-k. Track it whenever you change chunking, the embedding model or k — it isolates retrieval quality from generation quality.`},{title:`Fixed-size chunking`,level:`intermediate`,task:`Implement fixed-size chunking (e.g. 60 words with 15 words of overlap, ignoring headings), rebuild the index and compare recall@3 with the heading-based chunks.`,solution:`Fixed windows work for unstructured text but can split a command from its explanation and lose the section title; adding the document title to each window helps. Measure rather than assume which is better for your corpus.`},{title:`Answer-support check`,level:`advanced`,task:"Add a second model call that receives the excerpts and the answer and returns structured JSON `{supported: bool, unsupported_claims: [str]}` (Day 17). Flag unsupported answers.",solution:`This "LLM-as-judge" faithfulness check catches added facts that citation checking misses. It costs an extra call and can itself be wrong — evaluate it on labelled examples before trusting it (Day 44).`}],commonMistakes:[`Embedding documents and questions with different models or settings (e.g. normalised vs not).`,`Chunks without context: a section titled "Escalation" with no document title cannot be matched or understood on its own.`,`Always sending the top-k results even when none are relevant, inviting the model to improvise an answer.`,`Judging the system only by final answers; retrieval failures and generation failures need separate metrics.`,`Trusting citations without checking them — the lesson's first answer cited a chunk that was never retrieved.`,`Forgetting to re-index when documents change, or keeping stale versions that contradict new ones.`,`Ignoring permissions: retrieving from documents the user is not allowed to read.`],industryUseCases:[`Internal knowledge assistants over wikis, runbooks and policies (Confluence, SharePoint, Google Drive).`,`Customer support over help-centre articles and past resolved tickets.`,`Legal, compliance and finance search with clause-level citations.`,`Developer assistants that retrieve from code, API docs and design documents.`],interviewQuestions:[{question:`Explain RAG and when you would use it instead of fine-tuning.`,answer:`RAG retrieves relevant passages from a knowledge base at query time and puts them in the prompt so the model answers from them with citations. Use it when knowledge is private, changes often, must be cited or access-controlled. Fine-tuning changes behaviour or style; it is a poor way to inject frequently changing facts.`},{question:`How do you choose chunk size?`,answer:`Small enough to be specific and fit several in the prompt, large enough to be self-contained. Prefer structure-aware boundaries (headings, paragraphs), add document context to each chunk, use overlap for unstructured text, and pick the size by measuring recall@k on real questions.`},{question:`A RAG assistant gives a wrong answer. How do you debug it?`,answer:`Check retrieval first: was the right chunk in the top-k, and what were the scores? If not, fix chunking, the embedding model, k or add hybrid keyword search. If it was retrieved, inspect the prompt and the answer for unfaithfulness, and tighten grounding rules or use a stronger model. Log chunk ids and scores per request to make this possible.`},{question:`How do you stop a RAG system from answering questions the documents do not cover?`,answer:`Use a calibrated relevance threshold and refuse without calling the model when nothing passes, instruct the model to use an exact refusal sentence when the excerpts lack the answer, and evaluate on unanswerable questions as well as answerable ones.`},{question:`What metrics would you track for a RAG system?`,answer:`Retrieval: recall@k and mean reciprocal rank on labelled questions. Generation: correctness, faithfulness to the excerpts and citation accuracy. Operations: latency per stage, tokens per answer, refusal rate and user feedback.`}],checkpoint:[`Can you draw the ingestion and query pipelines and name each step?`,`Can you explain why documents and questions must use the same embedding model?`,`Can you calibrate a relevance threshold from scores?`,`Can you list four ways a RAG answer can fail and how to detect each?`,`Can you explain the difference between recall@k and faithfulness?`],summary:[`RAG = retrieve relevant chunks from your documents, put them in a delimited prompt, generate an answer with citations.`,`Ingestion: load, chunk with context, embed (normalised), store vectors with text and metadata.`,`Query: embed the question with the same model, top-k above a threshold, refuse early when nothing is relevant.`,`Check citations against retrieved ids — models can cite the wrong source even when the answer is right.`,`Evaluate retrieval (recall@k) and generation (faithfulness, correctness) separately.`],resources:[{title:`Lewis et al. (2020) — Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks`,url:`https://arxiv.org/abs/2005.11401`},{title:`Sentence Transformers — Semantic search`,url:`https://sbert.net/examples/sentence_transformer/applications/semantic-search/README.html`},{title:`Claude docs — Citations`,url:`https://platform.claude.com/docs/en/build-with-claude/citations`},{title:`all-MiniLM-L6-v2 model card`,url:`https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2`}],versionNotes:[`Scores and answers were produced with all-MiniLM-L6-v2 and llama3.2 (temperature 0) on the five example runbooks; thresholds must be recalibrated for other models and corpora.`,`Some providers offer built-in citation features (e.g. Claude's document citations) that return exact cited spans; the manual id-based approach here works with any model.`]};export{e as default};