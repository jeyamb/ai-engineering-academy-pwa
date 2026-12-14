var e={day:21,phase:3,title:`Vector Databases`,tagline:`How vector databases store embeddings, index them for fast approximate search, and combine similarity with metadata filters — measured with FAISS and Chroma.`,estimatedMinutes:120,objectives:[`Explain what a vector database stores and the operations it provides (upsert, delete, similarity search, filtering).`,`Compare exact search with approximate nearest-neighbour (ANN) indexes such as HNSW and IVF, and reason about the recall/latency/memory trade-off.`,`Benchmark exact and approximate search and tune index parameters (efSearch, nprobe) with measured recall.`,`Use metadata filtering for scoping and access control, and explain its interaction with relevance.`,`Choose between options such as a NumPy array, FAISS, an embedded database (Chroma), Postgres with pgvector, or a managed vector service.`],introduction:`Yesterday's RAG index was a NumPy array searched by brute force: multiply the question vector with every chunk vector and sort. That is exactly right for a few thousand chunks. Real systems hold millions or billions of vectors, change constantly, serve many users at once, and must answer "only search documents this user may see". That is the job of a **vector database**.

A vector database stores **vectors together with ids, the original text and metadata**, keeps an **index** that finds near neighbours without comparing against every vector, supports **filters** on metadata, and handles the database basics: persistence, updates, deletes, concurrency, backups and replication.

Today you will measure what an index buys you with FAISS on 100,000 vectors — including the surprising result that brute force is perfectly fast at that size — then use Chroma as an embedded vector database over the runbook chunks, with metadata filters for team scoping and access control.`,whyItExists:`Similarity search over high-dimensional vectors is expensive: an exact search costs one dot product per stored vector per query. At 100 million 768-dimensional vectors that is roughly 77 billion multiply-adds per question, and the raw vectors alone take about 300 GB as float32. Traditional database indexes (B-trees) do not help, because "nearest in 768 dimensions" has no sort order.

Vector databases exist to make this practical: **approximate nearest-neighbour (ANN)** indexes trade a little accuracy for orders-of-magnitude less work, compression reduces memory, and the database layer adds the persistence, filtering, updates and scaling that applications need.`,problemItSolves:`- **Latency at scale:** sub-linear search instead of scanning every vector.
- **Memory:** compressed representations (e.g. product quantization) fit large corpora in RAM.
- **Scoped retrieval:** metadata filters restrict search to a team, tenant, language, date range or permission set.
- **Freshness:** upserts and deletes keep the index in step with changing documents.
- **Operations:** persistence, replication, backups and monitoring instead of a pickled array on one server.`,internalWorking:`#### What is stored

Each record: an **id**, a **vector** (fixed dimension, from one embedding model), the **document text** (or a pointer to it), and **metadata** (source, team, date, permissions). The distance metric is chosen per collection: **cosine** (direction only), **inner product** (equal to cosine for normalised vectors), or **L2** (Euclidean).

#### Exact search (flat index)

Compare the query with every vector. Perfect recall, cost O(n·d) per query, trivially easy to update. With optimised BLAS it is fast up to hundreds of thousands of vectors — today it took 0.5–1.2 ms per query for 100,000 × 384 vectors on a laptop CPU.

#### Approximate nearest-neighbour indexes

- **HNSW (Hierarchical Navigable Small World):** a multi-layer graph in which each vector links to its neighbours. Search starts at the top layer and greedily walks toward the query, descending layers. Parameters: **M** (links per node — memory and quality) and **efSearch** (candidate list size at query time — the main speed/recall knob). Fast queries and good recall, but large memory and slow builds; it is the default index in many vector databases.
- **IVF (inverted file):** k-means clusters the vectors into **nlist** cells; a query searches only the **nprobe** nearest cells. Cheaper to build and smaller; recall depends on nprobe. Needs a training step on representative data.
- **Product quantization (PQ):** compresses vectors into short codes (e.g. 384 floats → 48 bytes), trading accuracy for memory; often combined with IVF (IVF-PQ).

ANN quality is measured as **recall@k** against exact search. Tuning means choosing the cheapest settings that meet your recall target, measured on data that looks like yours. ANN works because real embeddings are **clustered by topic**; on unstructured random vectors (no clusters) the same indexes performed terribly in a first test run (HNSW recall@10 ≈ 0.18, IVF ≈ 0.08) — benchmark on realistic data.

#### Metadata filtering

Filters (\`team == "platform"\`, \`date > ...\`, \`tenant_id in [...]\`) can be applied **before** the vector search (pre-filtering: exact on the allowed subset), **after** it (post-filtering: may return fewer than k results), or **during** graph traversal (filtered HNSW, used by most modern engines). Filters are the standard way to enforce **multi-tenancy and access control** in RAG: never rely on the prompt to hide documents a user must not see. Remember that a filter **restricts candidates; it does not create relevance** — you still need a score threshold.

#### Hybrid search

Pure vector search can miss exact terms (error codes, product names, ticket ids). **Hybrid search** combines vector similarity with keyword scoring (BM25) and merges the ranked lists (e.g. reciprocal rank fusion). A **re-ranker** (a cross-encoder model) can then re-score the top 20–100 candidates more accurately.

#### The landscape

- **In-process libraries:** NumPy, FAISS, hnswlib — fast, but you build persistence and filtering yourself.
- **Embedded databases:** Chroma, LanceDB — a library with storage and filters, good for prototypes and single-node apps.
- **Database extensions:** Postgres + pgvector, OpenSearch/Elasticsearch k-NN — vectors next to existing relational or search data, with transactions and SQL filters.
- **Dedicated vector databases:** Qdrant, Milvus, Weaviate, and managed services such as Pinecone — sharding, replication and high throughput at large scale.`,architecture:{overview:`Inside a vector database and how a RAG service uses it:`,diagram:`
 ingestion workers                         RAG query service
   │ upsert(id, vector, text, metadata)       │ query(vector, k, filter={team in user.teams})
   v                                          v
 ┌──────────────────────── vector database ───────────────────────────┐
 │ write path: WAL ─> segment ─> index build (HNSW graph / IVF lists) │
 │                                                                    │
 │ query path: filter on metadata ─┐                                  │
 │             ANN search ─────────┴─> candidates ─> top-k by score   │
 │                                                                    │
 │ storage: vectors (float32 or PQ codes) · text · metadata · ids     │
 │ ops: persistence · replication · backups · deletes · compaction    │
 └────────────────────────────────────────────────────────────────────┘
   │ results: id, score, text, metadata
   v
 threshold ─> (optional) keyword merge + re-ranker ─> prompt (Day 20)`,steps:[`Choose the embedding model and distance metric per collection; never mix models in one collection.`,`Upsert vectors with ids, text and metadata; delete or update when source documents change.`,`Query with the question embedding, k and metadata filters derived from the user's permissions.`,`Tune index parameters against a measured recall target and monitor latency and index size.`]},terminology:[{term:`Vector database`,definition:`A database specialised for storing embedding vectors with ids and metadata and answering similarity queries efficiently.`},{term:`Collection`,definition:`A named set of vectors sharing one dimension, embedding model and distance metric (like a table).`},{term:`Flat index`,definition:`Exact search comparing the query with every stored vector; perfect recall, linear cost.`},{term:`ANN`,definition:`Approximate nearest-neighbour search: finds most of the true nearest neighbours with far less computation.`},{term:`HNSW`,definition:`Hierarchical Navigable Small World graph index; tuned with M (links per node) and efSearch (query-time candidate list size).`},{term:`IVF`,definition:`Inverted-file index: vectors are clustered into nlist cells and queries scan only the nprobe nearest cells.`},{term:`Product quantization (PQ)`,definition:`Compressing vectors into short codes to save memory at some cost in accuracy.`},{term:`Upsert`,definition:`Insert a record or replace it if the id already exists — makes re-ingestion idempotent.`},{term:`Metadata filter`,definition:`A condition on record metadata applied during search, e.g. team or tenant, used for scoping and access control.`},{term:`Hybrid search`,definition:`Combining vector similarity with keyword (BM25) relevance to handle both meaning and exact terms.`},{term:`Re-ranker`,definition:`A more accurate (slower) model that re-scores a short list of retrieved candidates.`}],realWorldExamples:[`A SaaS support assistant stores every customer's documents in one collection with a tenant_id field and filters every query by the caller's tenant.`,`An e-commerce site runs product search over 50 million item embeddings in a dedicated vector database, combined with filters for stock, price and region.`,`A company already running Postgres adds pgvector and keeps document chunks, permissions and embeddings in the same transactional database.`,`A log-analysis tool uses hybrid search so that error codes like "ORA-01555" match exactly while free-text descriptions match semantically.`],cppBridge:"- A flat index is `std::partial_sort` over a dot-product array: O(n·d), cache-friendly, unbeatable for small n — the same reason a linear scan of a small `std::vector` beats a `std::map`.\n- HNSW is a **skip list generalised to graphs**: upper layers have few long-range links for big jumps, lower layers have many short links for precise local search.\n- IVF is a **hash table with buckets chosen by k-means**: probe the nearest buckets instead of every element; `nprobe` is how many buckets you check.\n- Product quantization is **lossy compression** of each vector into small codebook indices — like palettised images.\n- FAISS itself is a C++ library (with Python bindings) built on BLAS and SIMD; Days 39–42 return to the C++ side of such performance-critical code.",implementation:"Measure and use vector search:\n\n1. Install: `python -m pip install faiss-cpu chromadb sentence-transformers`.\n2. `ann_benchmark.py`: build exact (flat), HNSW and IVF indexes over 100,000 clustered 384-dimensional vectors; measure build time, query latency and recall@10 against exact search; tune efSearch and nprobe.\n3. `chroma_store.py`: store the Day 20 runbook chunks in an embedded Chroma collection with your own embeddings and metadata (source, team, section), upsert idempotently, and query with and without filters, including an access-control filter.\n4. Compare scores with Day 20: the same embeddings give the same similarities — the database adds storage, filtering and indexing, not better relevance.",codeExamples:[{id:`ann-benchmark`,title:`ann_benchmark.py — exact vs approximate search, measured`,language:`python`,code:`"""Exact vs approximate nearest-neighbour search with FAISS: speed vs recall."""
import time

import faiss
import numpy as np

rng = np.random.default_rng(0)
n, d, k = 100_000, 384, 10
# Real embeddings are clustered by topic; mimic that with points around 2,000 centres.
centres = rng.standard_normal((2_000, d), dtype=np.float32)
data = centres[rng.integers(0, 2_000, n)] + 0.5 * rng.standard_normal((n, d), dtype=np.float32)
faiss.normalize_L2(data)                               # unit vectors: inner product = cosine
queries = data[rng.choice(n, 200, replace=False)] + 0.1 * rng.standard_normal((200, d), dtype=np.float32)
faiss.normalize_L2(queries)

exact = faiss.IndexFlatIP(d)                           # brute force: compares with every vector
exact.add(data)
t = time.perf_counter(); _, truth = exact.search(queries, k); t_exact = time.perf_counter() - t


def recall(found: np.ndarray) -> float:
    return np.mean([len(set(f) & set(g)) / k for f, g in zip(found, truth)])


def bench(name: str, index, build) -> None:
    t = time.perf_counter(); build(index); t_build = time.perf_counter() - t
    t = time.perf_counter(); _, found = index.search(queries, k); t_q = time.perf_counter() - t
    print(f"{name:28} build {t_build:6.2f}s  query {1000 * t_q / len(queries):6.3f} ms/q  "
          f"recall@10 {recall(found):.3f}")


print(f"{'Flat (exact)':28} build   0.00s  query {1000 * t_exact / len(queries):6.3f} ms/q  recall@10 1.000")

hnsw = faiss.IndexHNSWFlat(d, 32, faiss.METRIC_INNER_PRODUCT)
hnsw.hnsw.efSearch = 64
bench("HNSW (M=32, efSearch=64)", hnsw, lambda ix: ix.add(data))

ivf = faiss.IndexIVFFlat(faiss.IndexFlatIP(d), d, 1024, faiss.METRIC_INNER_PRODUCT)
ivf.nprobe = 8
bench("IVF (1024 lists, nprobe=8)", ivf, lambda ix: (ix.train(data), ix.add(data)))
ivf.nprobe = 64
_, found = ivf.search(queries, k)
print(f"{'IVF with nprobe=64':28} recall@10 {recall(found):.3f}")

hnsw.hnsw.efSearch = 512                               # wider search: slower, more accurate
t = time.perf_counter(); _, found = hnsw.search(queries, k); t_q = time.perf_counter() - t
print(f"{'HNSW with efSearch=512':28} query {1000 * t_q / len(queries):6.3f} ms/q  recall@10 {recall(found):.3f}")`,walkthrough:[{lines:`7-14`,text:`100,000 vectors of dimension 384 (like all-MiniLM). They are generated around 2,000 cluster centres because real embeddings cluster by topic; queries are perturbed copies of stored vectors. Everything is L2-normalised so inner product = cosine.`},{lines:`16-18`,text:`The exact flat index is the ground truth: its top-10 results define recall 1.0.`},{lines:`21-22`,text:`recall@10 = average overlap between an index's top-10 and the exact top-10.`},{lines:`25-29`,text:`A small harness measuring build time, average query time per query (200 queries searched as a batch) and recall.`},{lines:`34-36`,text:`HNSW with M=32 links per node and efSearch=64 candidates at query time.`},{lines:`38-43`,text:`IVF with 1,024 k-means cells; it must be trained before adding vectors. nprobe=8 scans 8 cells per query; then nprobe=64.`},{lines:`45-47`,text:`The same HNSW graph searched with efSearch=512: no rebuild needed, only a query-time setting.`}],runNote:`Real run on a laptop CPU (faiss-cpu 1.16): Flat 0.520 ms/query, recall 1.000 (another run measured 1.204 ms — timing noise). HNSW build 13.2 s, efSearch=64: 0.140 ms/q, recall 0.658; efSearch=512: 0.835 ms/q, recall 0.993. IVF build 4.8 s, nprobe=8: 0.091 ms/q, recall 0.985; nprobe=64: recall 0.995. Lessons: at 100k vectors exact search is already fast; ANN settings must be tuned to reach a target recall; results depend on data shape (on unclustered random vectors the same indexes reached only 0.08–0.29 recall).`},{id:`chroma`,title:`chroma_store.py — an embedded vector database with metadata filters`,language:`python`,code:`"""A vector database in practice: Chroma with our own embeddings and metadata filters."""
from pathlib import Path

import chromadb
from sentence_transformers import SentenceTransformer

OWNERS = {"db-connection-pool": "data-platform", "checkout-5xx": "checkout",
          "disk-full": "platform", "tls-expiry": "platform", "oncall-policy": "all"}

model = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
client = chromadb.PersistentClient(path="chroma_data")          # embedded, stored on disk
collection = client.get_or_create_collection("runbooks", metadata={"hnsw:space": "cosine"})

ids, texts, metas = [], [], []
for path in sorted(Path("docs").glob("*.md")):
    title, *_ = path.read_text(encoding="utf-8").splitlines()
    for i, section in enumerate(path.read_text(encoding="utf-8").split("\\n## ")[1:]):
        heading, _, body = section.partition("\\n")
        ids.append(f"{path.stem}#{i}")
        texts.append(f"{title.lstrip('# ')} - {heading}\\n{body.strip()}")
        metas.append({"source": path.name, "team": OWNERS[path.stem], "section": heading})

collection.upsert(ids=ids, documents=texts, metadatas=metas,       # upsert = idempotent re-ingest
                  embeddings=model.encode(texts, normalize_embeddings=True).tolist())
print("stored:", collection.count(), "chunks")


def search(question: str, k: int = 3, **where) -> None:
    res = collection.query(query_embeddings=model.encode([question], normalize_embeddings=True).tolist(),
                           n_results=k, where=where or None)
    print(f"\\n{question}  filter={where or 'none'}")
    for cid, dist, meta in zip(res["ids"][0], res["distances"][0], res["metadatas"][0]):
        print(f"   similarity {1 - dist:.3f}  {cid:22} team={meta['team']}")


search("what should I do when the disk is almost full?")
search("escalation: when should I page the on-call engineer?")
search("escalation: when should I page the on-call engineer?", team="platform")

# Access control: only search documents owned by teams this user may read.
search("database connections are exhausted", team={"$in": ["checkout", "all"]})`,walkthrough:[{lines:`7-8`,text:`Metadata we attach to every chunk: which team owns the runbook. Real systems add tenant, permissions, language, document date and version.`},{lines:`10-12`,text:`A persistent Chroma client stores data in a local folder. The collection uses cosine distance; we supply embeddings from our own model so documents and queries use exactly the same model.`},{lines:`14-21`,text:`The same heading-based chunking as Day 20, producing ids, texts and metadata records.`},{lines:`23-25`,text:"`upsert` inserts or replaces by id, so re-running ingestion does not create duplicates (the second run still reports 15 chunks)."},{lines:`28-33`,text:"`query` takes the question embedding, k and an optional `where` filter. Chroma returns cosine distance; similarity = 1 − distance."},{lines:`36-38`,text:`An unfiltered query, then the same escalation question unfiltered and restricted to the platform team.`},{lines:`40-41`,text:"Access control: `$in` restricts search to the teams this user may read. A user without data-platform access cannot retrieve the database runbook, whatever they ask."}],runNote:`Real output: disk question → disk-full#1 0.601, #2 0.482, #0 0.478 (the same scores as the Day 20 NumPy index — same embeddings). Escalation question unfiltered → oncall-policy#1 0.531, oncall-policy#0 0.516, checkout-5xx#2 0.383; filtered to team=platform → tls-expiry#2 0.280, disk-full#2 0.143, tls-expiry#1 0.097. Access-controlled "database connections are exhausted" → only checkout and all-team chunks (best 0.236): the database runbook is invisible to this user, and the low scores show the threshold must still decide whether anything relevant was found.`}],exercises:[{title:`Where does exact search stop being enough?`,level:`beginner`,task:"Change `n` in ann_benchmark.py to 20,000, 100,000 and 400,000 (watch memory) and record flat query time per query each time.",solution:`Flat query time grows roughly linearly with n. Note at which size it exceeds your latency budget (e.g. 10 ms per query including everything else) — below that, exact search is simpler and has perfect recall.`},{title:`Tune to a target`,level:`intermediate`,task:`Find the smallest efSearch (HNSW) and nprobe (IVF) that reach recall@10 ≥ 0.95, and report query time at those settings.`,solution:`Sweep values (e.g. efSearch 32–512, nprobe 1–128) and plot recall against latency. The right setting is the cheapest one meeting the target on representative queries; re-check after the corpus grows.`},{title:`Delete and update`,level:`intermediate`,task:"Edit one runbook, re-run ingestion, then delete a removed section with `collection.delete(ids=[...])`. Verify queries no longer return the deleted chunk.",solution:'Upsert replaces changed chunks; deletions must be explicit — track which ids each source document produced (e.g. by `source` metadata: `collection.delete(where={"source": "disk-full.md"})` then re-insert). Stale chunks are a common source of wrong answers.'},{title:`Hybrid search`,level:`advanced`,task:"Add a keyword scorer (e.g. `rank_bm25`) over the same chunks and merge its ranking with the vector ranking by reciprocal rank fusion (score = Σ 1/(60 + rank)). Test with a query containing an exact command such as `pg_cancel_backend`.",solution:`Keyword search ranks the chunk containing the exact token first, vector search finds paraphrases; RRF combines both without calibrating raw scores. Measure recall@k for both query types before and after.`}],commonMistakes:[`Reaching for a distributed vector database for 5,000 chunks, when a NumPy array or an embedded store would do.`,`Using ANN defaults without measuring recall on your own data and queries.`,`Mixing embeddings from different models (or dimensions) in one collection.`,`Relying on the prompt to hide documents; access control must be a retrieval filter (or separate collections).`,`Expecting filters to improve relevance — they restrict candidates; low scores still mean "nothing relevant".`,`Never deleting stale chunks, so old versions of documents keep being retrieved.`,`Ignoring index build time and memory (HNSW took 13 s for 100k vectors here; that scales to hours at hundreds of millions).`],industryUseCases:[`Multi-tenant RAG platforms with tenant and permission filters on every query.`,`Semantic product and content search with structured filters (price, stock, region).`,`Recommendation and deduplication (near-duplicate tickets, images, documents).`,`Long-term memory stores for assistants and agents (Day 26).`],interviewQuestions:[{question:`When do you need a vector database rather than a NumPy array?`,answer:`When the corpus is too large for brute-force latency or memory, when data changes frequently and needs upserts and deletes, when you need metadata filtering, multi-tenancy, persistence, replication or concurrent access. For a few thousand static chunks an array is simpler and exact.`},{question:`Explain HNSW and its main parameters.`,answer:`A layered proximity graph: search enters at the sparse top layer and greedily moves to closer nodes, descending to denser layers. M sets links per node (memory and graph quality); efSearch sets the candidate list size at query time, trading latency for recall; efConstruction affects build quality and time.`},{question:`How do you implement document-level access control in RAG?`,answer:`Store permission metadata (tenant, groups, document ACL) with each chunk and apply a filter derived from the authenticated user on every query, or use separate collections per tenant. Never retrieve unauthorized chunks and rely on the prompt to hide them.`},{question:`How do you evaluate an ANN index configuration?`,answer:`Compute exact top-k for a set of representative queries, then measure recall@k, query latency percentiles, memory and build time for each configuration, and choose the cheapest one that meets the recall target; re-check as data grows.`}],checkpoint:[`Can you explain exact vs approximate search and what recall@k measures?`,`Can you name the tuning knob for HNSW and for IVF at query time?`,`Can you explain why ANN performed badly on random vectors but well on clustered ones?`,`Can you write a metadata filter that enforces access control?`,`Can you choose a storage option for 5k, 5M and 500M chunks and justify it?`],summary:[`Vector databases store vectors with ids, text and metadata, and provide fast similarity search, filtering and updates.`,`Exact search is simple and fast for small corpora (≈0.5–1.2 ms/query at 100k × 384 here).`,`ANN indexes (HNSW, IVF, PQ) trade recall for speed and memory; tune efSearch/nprobe against measured recall.`,`Metadata filters scope retrieval and enforce access control, but do not create relevance.`,`Pick the simplest store that meets scale, update, filtering and operational needs.`],resources:[{title:`FAISS documentation`,url:`https://faiss.ai/`},{title:`Malkov & Yashunin — HNSW paper`,url:`https://arxiv.org/abs/1603.09320`},{title:`Chroma documentation`,url:`https://docs.trychroma.com/`},{title:`pgvector (Postgres extension)`,url:`https://github.com/pgvector/pgvector`},{title:`Qdrant documentation — filtering`,url:`https://qdrant.tech/documentation/search/filtering/`}],versionNotes:[`Measured with faiss-cpu 1.16.1 and chromadb 1.5.9 on a laptop CPU; timings vary between runs and machines.`,`Vector database APIs (filter syntax, distance naming) differ between products and versions; check the documentation of the one you use.`]};export{e as default};