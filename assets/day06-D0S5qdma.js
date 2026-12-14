var e={day:6,phase:1,title:`Embeddings`,tagline:`Turning text into vectors: semantic similarity, cosine similarity, and brute-force vs approximate vector search.`,estimatedMinutes:120,objectives:[`Explain what an embedding is and why semantically similar texts get nearby vectors.`,`Compute cosine similarity and dot product, and know when normalisation makes them equivalent.`,`Generate sentence embeddings with an open-source model and search them.`,`Describe brute-force (exact) and approximate nearest-neighbour (ANN) search and their trade-offs.`,`Identify practical issues: model choice, dimensionality, chunking, and mixing embeddings from different models.`],introduction:`An **embedding** is a fixed-length vector of floating-point numbers that represents the meaning of a piece of data — a word, a sentence, a log line, a code snippet, an image. Embedding models are trained so that items with similar meaning end up **close together** in this vector space, and unrelated items end up far apart.

\`\`\`text
"pod restarted due to OOM"           -> [ 0.021, -0.113, 0.087, ... ]  (e.g. 384 numbers)
"container killed: out of memory"    -> [ 0.019, -0.108, 0.091, ... ]  close!
"quarterly revenue grew 4%"          -> [-0.072,  0.044, -0.015, ... ] far away
\`\`\`

The first two sentences share almost no words, yet their vectors are close. This is what makes **semantic search** possible: find documents by meaning rather than by exact keywords.

Embeddings are the foundation of **RAG** (Day 20) and **vector databases** (Day 21), and are also used for clustering, deduplication, recommendation, anomaly detection and classification.`,whyItExists:`Computers need numbers. Older text representations were sparse and literal:

- **One-hot / bag-of-words:** a huge vector with one dimension per vocabulary word. "car" and "automobile" are as different as "car" and "banana".
- **TF-IDF:** weights words by importance, great for keyword search, but still no notion of synonyms or paraphrase.

**Word embeddings** (word2vec, 2013; GloVe, 2014) learned dense vectors from word co-occurrence, so related words became neighbours. Transformers then produced **contextual embeddings**, where the vector for "bank" depends on the sentence. Modern **sentence embedding models** are transformer encoders fine-tuned with *contrastive learning*: pull together pairs that mean the same thing (question/answer, paraphrases), push apart unrelated pairs. The result is a general-purpose, dense, meaning-aware representation.`,problemItSolves:`Embeddings solve **similarity by meaning at scale**:

- "Find runbooks relevant to this incident" even when the wording differs.
- "Group these 100,000 support tickets into themes" without labels.
- "Is this new log message like any known error?" for anomaly detection.
- "Retrieve the 5 most relevant document chunks for this question" — the R in RAG.

They also turn a hard problem (comparing meaning) into a well-studied one (nearest-neighbour search in a vector space), which databases and libraries can index and accelerate.`,internalWorking:`#### How a sentence embedding is produced

1. Tokenize the text.
2. Run it through a transformer **encoder**: each token gets a contextual vector.
3. **Pool** the token vectors into one vector — commonly the mean of all token vectors, or the vector of a special \`[CLS]\` token.
4. Usually **L2-normalise** the result to length 1.

Typical dimensions: 384 (small, fast), 768, 1024, 1536, 3072. Higher dimensions can capture more nuance but cost more storage and compute.

#### Similarity measures

For vectors \`a\` and \`b\`:

\`\`\`text
dot(a, b)       = Σ a_i * b_i
cosine(a, b)    = dot(a, b) / (|a| * |b|)          range [-1, 1]
euclidean(a, b) = sqrt( Σ (a_i - b_i)^2 )
\`\`\`

- **Cosine similarity** measures the angle between vectors, ignoring their length. 1 = same direction, 0 = unrelated (orthogonal).
- If vectors are **normalised** to length 1, cosine similarity equals the dot product, and ranking by Euclidean distance gives the same order. That is why many systems normalise once at write time and use the cheap dot product at query time.
- Absolute scores are model-specific. A cosine of 0.6 might be "very similar" for one model and "barely related" for another; calibrate thresholds on your own data.

#### Vector search

Given a query vector, find the k most similar stored vectors:

- **Exact (brute force):** compute similarity with every vector — one matrix-vector product. For 100,000 × 384 vectors that is ~38M multiply-adds: milliseconds. Exact search is fine up to roughly hundreds of thousands to a few million vectors.
- **Approximate nearest neighbour (ANN):** index structures that trade a little recall for big speedups at millions to billions of vectors:
  - **HNSW** (Hierarchical Navigable Small World graphs): navigate a multi-layer proximity graph; excellent recall/latency, more memory.
  - **IVF** (inverted file): cluster vectors, search only the nearest clusters.
  - **PQ** (product quantization): compress vectors to reduce memory, at some accuracy cost.

You will use these through vector databases on Day 21.

#### Practical rules

- **Embed queries and documents with the same model** (and the same version). Vectors from different models live in different, incompatible spaces.
- Some models expect **prefixes** or separate modes for queries vs documents (e.g. "query: " / "passage: "); follow the model card.
- Embedding models have a **maximum input length** (often 256–8192 tokens); longer text is truncated, so documents are split into chunks first.
- Embeddings capture *topic and meaning*, not exact identifiers. Searching for an error code like \`ERR_4012\` often works better with keyword search; production systems combine both (**hybrid search**).`,architecture:{overview:`Every embedding-based system has two paths: an **indexing path** run when data changes, and a **query path** run on each request. Both must use the same embedding model.`,diagram:`
 INDEXING (offline / on change)
   documents -> clean -> split into chunks -> [embedding model] -> vectors (normalised)
                                                                       |
                                                    store: vector + id + text + metadata
                                                                       v
                                                            [ vector index / DB ]
 QUERY (per request)                                                   ^
   user question -> [same embedding model] -> query vector -> top-k similarity search
                                                                       |
                                                 ranked chunks + scores + metadata
                                                                       v
                                     use: show results / cluster / feed to LLM (RAG)
`,steps:[`Choose an embedding model that fits your language, domain, length and latency needs.`,`Split documents into chunks that fit the model's input limit.`,`Embed and normalise each chunk; store vector, text and metadata (source, date, permissions).`,`At query time embed the query with the same model.`,`Retrieve the top-k most similar chunks (exact or ANN) and optionally re-rank.`,`Evaluate retrieval quality with real queries and known relevant documents.`]},terminology:[{term:`Embedding`,definition:`A dense, fixed-length vector representing the meaning of an input so that similar inputs have nearby vectors.`},{term:`Vector space`,definition:`The d-dimensional space in which embeddings live; distances in it approximate semantic differences.`},{term:`Cosine similarity`,definition:`The cosine of the angle between two vectors: dot(a,b) / (|a||b|). Insensitive to vector length.`},{term:`L2 normalisation`,definition:`Scaling a vector to length 1; afterwards cosine similarity equals the dot product.`},{term:`Pooling`,definition:`Combining per-token vectors into one sentence vector, e.g. mean pooling or using a [CLS] token.`},{term:`Contrastive learning`,definition:`Training that pulls similar pairs together and pushes dissimilar pairs apart in vector space.`},{term:`Semantic search`,definition:`Retrieving items by meaning using embedding similarity rather than exact keyword matches.`},{term:`k-nearest neighbours (kNN)`,definition:`The k stored vectors most similar to a query vector.`},{term:`ANN`,definition:`Approximate nearest-neighbour search: index structures (HNSW, IVF, PQ) that trade some recall for speed at scale.`},{term:`Recall@k`,definition:`Fraction of truly relevant items that appear in the top-k results; the key retrieval quality metric.`},{term:`Hybrid search`,definition:`Combining keyword (lexical, e.g. BM25) and vector (semantic) search results.`},{term:`Dimensionality`,definition:`The number of values in each embedding; affects storage, speed and expressiveness.`}],realWorldExamples:[`**Documentation search** that finds "how to rotate TLS certificates" when the page title says "Renewing HTTPS keys".`,`**Duplicate ticket detection**: new bug reports are compared with existing ones and likely duplicates are suggested.`,`**Log clustering**: millions of log lines are embedded and clustered to surface new error patterns after a deployment.`,`**Recommendation**: "similar articles" or "customers also viewed" use item embeddings.`,`**RAG chatbots** retrieve relevant chunks by embedding similarity before generating an answer.`],cppBridge:`**An embedding is a feature vector; vector search is a nearest-neighbour query.** If you have worked with spatial data structures (k-d trees, BVHs in graphics, spatial hashing) the concepts map directly — except the dimension is 384–3072, where k-d trees break down (the "curse of dimensionality"), so graph-based (HNSW) and clustering (IVF) indexes are used instead.

Brute-force search is a dense, SIMD-friendly loop you could write today:

\`\`\`cpp
// vectors: N x D row-major, all L2-normalised; returns indices of top-k
std::vector<int> topK(const float* vecs, size_t N, size_t D, const float* q, int k) {
    std::vector<std::pair<float,int>> scored(N);
    for (size_t i = 0; i < N; ++i) {
        float s = 0.f;
        for (size_t d = 0; d < D; ++d) s += vecs[i*D + d] * q[d];   // dot = cosine
        scored[i] = {s, int(i)};
    }
    std::partial_sort(scored.begin(), scored.begin() + k, scored.end(),
                      [](auto& a, auto& b){ return a.first > b.first; });
    std::vector<int> out; for (int j = 0; j < k; ++j) out.push_back(scored[j].second);
    return out;
}
\`\`\`

- \`std::partial_sort\` (or a min-heap of size k) is the right tool: O(N log k), not a full sort.
- Store vectors **contiguously** and normalise once at insert time; the query loop becomes a GEMV that compilers auto-vectorise (or call BLAS \`sgemv\`).
- Libraries like **FAISS** (C++ with Python bindings) implement exactly this plus ANN indexes and GPU versions.`,implementation:`Today you will:

1. Implement cosine similarity in NumPy and see the effect of normalisation.
2. Embed sentences with **sentence-transformers** using the small open model \`all-MiniLM-L6-v2\` (384 dimensions, runs fast on CPU), and run a semantic search over a tiny "runbook" corpus.
3. Compare the semantic results with naive keyword matching.

\`\`\`bash
pip install sentence-transformers   # pulls in torch and transformers
\`\`\`

The model (~90 MB) downloads from Hugging Face on first use. If you run Ollama (Day 31), you can also get embeddings from a local embedding model via its HTTP API — the search code stays the same.`,codeExamples:[{id:`cosine`,title:`cosine.py — similarity measures by hand`,language:`python`,code:`import numpy as np

a = np.array([1.0, 2.0, 3.0])
b = np.array([2.0, 4.0, 6.0])        # same direction as a, twice as long
c = np.array([-3.0, 0.0, 1.0])       # orthogonal to a (dot product 0)

def cosine(x, y):
    return float(x @ y / (np.linalg.norm(x) * np.linalg.norm(y)))

print("dot(a,b)    =", a @ b)                     # 28.0 (depends on length)
print("cos(a,b)    =", round(cosine(a, b), 4))    # 1.0  (same direction)
print("cos(a,c)    =", round(cosine(a, c), 4))    # 0.0  (unrelated)

def normalize(x):
    return x / np.linalg.norm(x)

an, bn = normalize(a), normalize(b)
print("dot after normalising =", round(float(an @ bn), 4))   # equals cosine`,walkthrough:[{lines:`3-5`,text:"Three small vectors: `b` points the same way as `a` but is longer; `c` is perpendicular to `a` (1·−3 + 2·0 + 3·1 = 0)."},{lines:`7-8`,text:`Cosine similarity: dot product divided by the product of lengths.`},{lines:`10`,text:`The raw dot product grows with vector length, so it is not a pure similarity measure unless vectors are normalised.`},{lines:`11-12`,text:`Cosine ignores length: a and b score 1.0; a and c score 0.0.`},{lines:`14-15`,text:`L2 normalisation divides by the vector length.`},{lines:`17-18`,text:`After normalisation the dot product equals the cosine similarity — the reason vector stores normalise at write time.`}]},{id:`semantic-search`,title:`semantic_search.py — embed and search runbooks`,language:`python`,code:`import numpy as np
from sentence_transformers import SentenceTransformer

docs = [
    "Pod is OOMKilled: increase the memory limit or fix the leak",
    "Rotate TLS certificates before they expire",
    "Disk usage above 90% on /var/log: clean up old logs",
    "Database connection pool exhausted: tune max connections",
    "High p99 latency after deploy: check recent config changes",
]
model = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
doc_vecs = model.encode(docs, normalize_embeddings=True)       # (5, 384)

def search(query: str, k: int = 2):
    q = model.encode([query], normalize_embeddings=True)[0]    # (384,)
    scores = doc_vecs @ q                                       # cosine similarities
    top = np.argsort(-scores)[:k]
    return [(round(float(scores[i]), 3), docs[i]) for i in top]

for query in ["container killed because it ran out of RAM",
              "https cert is about to expire",
              "requests got slow after the release"]:
    print(query)
    for score, doc in search(query):
        print(f"   {score:.3f}  {doc}")

words = set("container killed because it ran out of ram".split())
print("keyword hits:", [d for d in docs if words & set(d.lower().split())])`,walkthrough:[{lines:`1-2`,text:"`sentence-transformers` wraps Hugging Face models with pooling and normalisation for sentence embeddings."},{lines:`4-10`,text:`A tiny corpus of runbook titles. In a real system these would be chunks of longer documents.`},{lines:`11`,text:`Load a small, popular embedding model (384-dimensional). Downloads once, then loads from the local cache.`},{lines:`12`,text:`Embed all documents in one batch and L2-normalise. Result shape (5, 384). This is the "indexing" step.`},{lines:`14-15`,text:`Embed the query with the same model and normalisation.`},{lines:`16-18`,text:"One matrix-vector product gives the cosine similarity with every document (brute-force exact search); `argsort(-scores)` ranks from best to worst."},{lines:`20-25`,text:`Queries share few or no words with the best matching documents ("RAM" vs "memory", "https cert" vs "TLS certificates"), yet the right runbook ranks first.`},{lines:`27-28`,text:`Naive keyword matching for comparison: it returns an empty list, because no runbook shares a single word with the query. Semantic search still found the OOM runbook.`}],runNote:"`pip install sentence-transformers`; the first run downloads the model (~90 MB). Verified output: the top hits score 0.527 (OOM runbook), 0.572 (TLS) and 0.414 (latency), with runner-up scores of 0.26–0.28 or lower; keyword hits: []. Scores vary slightly by library version. On Windows a harmless warning about symlinks in the Hugging Face cache may appear."}],exercises:[{title:`Similarity matrix`,level:`beginner`,task:"Embed 8 sentences of your choice (4 about Kubernetes, 4 about cooking) and print the 8×8 cosine similarity matrix (`vecs @ vecs.T`). Do the two topics form visible blocks?",solution:`Within-topic similarities are noticeably higher than cross-topic ones, producing two bright blocks on the diagonal. The diagonal itself is 1.0 (each sentence with itself).`},{title:`Find the failure mode`,level:`intermediate`,task:`Add documents containing exact identifiers (e.g. "Error E1047 in payment-service", "Error E1074 in auth-service") and search for "E1047". Does semantic search reliably find the right one? Propose a fix.`,hint:`Embedding models compress meaning; near-identical codes look almost the same to them.`,solution:`Semantic search may rank both similarly or pick the wrong one because the codes have little semantic content. Fix: hybrid search (BM25/keyword + vector), or exact filters on extracted identifiers, then merge results.`},{title:`Exact vs approximate search`,level:`advanced`,task:"Generate 200,000 random normalised 384-d vectors with NumPy. Time brute-force top-10 search for 100 queries. Then install `faiss-cpu`, build an `IndexHNSWFlat`, and measure query time and recall@10 against the brute-force results.",solution:`Brute force takes on the order of tens of milliseconds per query on a laptop; HNSW is typically sub-millisecond with recall@10 above ~0.9 depending on parameters (M, efSearch). Raising efSearch increases recall and latency — the core ANN trade-off.`}],commonMistakes:[`Comparing vectors produced by different embedding models or model versions — the spaces are incompatible.`,`Forgetting to normalise, then using dot product as if it were cosine similarity.`,`Embedding whole long documents: the model truncates input beyond its limit, silently dropping content.`,`Using one global similarity threshold copied from a blog; thresholds must be calibrated per model and dataset.`,`Relying only on vector search for exact identifiers, error codes, or names — combine with keyword search.`,`Re-embedding the entire corpus on every change instead of incrementally indexing changed documents.`],industryUseCases:[`**Enterprise search** across wikis, tickets and code using hybrid vector + keyword retrieval.`,`**AIOps**: embedding log templates and alerts to deduplicate and correlate incidents.`,`**E-commerce**: semantic product search and recommendations.`,`**Security**: finding phishing emails similar to known campaigns.`,`**Data quality**: near-duplicate detection in training datasets.`],interviewQuestions:[{question:`What is an embedding and how is it trained?`,answer:`An embedding is a dense vector representation of an input where semantic similarity corresponds to geometric closeness. Sentence embedding models are typically transformer encoders fine-tuned with contrastive objectives on pairs of related texts, so related pairs end up close and unrelated pairs far apart.`},{question:`Why is cosine similarity commonly used, and how does it relate to dot product?`,answer:`Cosine similarity compares direction and ignores magnitude, which tends to track semantic similarity for embeddings. For L2-normalised vectors cosine similarity equals the dot product, so systems normalise at index time and use fast dot products at query time.`},{question:`When would you use exact search versus an ANN index like HNSW?`,answer:`Exact search is simple and gives perfect recall; it is fine up to roughly hundreds of thousands or a few million vectors depending on latency targets. ANN indexes like HNSW or IVF are needed at larger scale or tighter latency, trading a small amount of recall for orders-of-magnitude speedups, at the cost of extra memory and tuning.`},{question:`What are the limitations of embedding-based retrieval?`,answer:`Weak handling of exact identifiers, numbers and negation; input length limits requiring chunking; domain mismatch if the model was not trained on similar text; model-specific score scales; and drift if documents and queries are embedded with different model versions. Hybrid search and re-ranking address several of these.`}],checkpoint:[`Explain why "car" and "automobile" are far apart in a bag-of-words vector but close as embeddings.`,`What is the cosine similarity of a vector with itself? With an orthogonal vector?`,`Why must queries and documents use the same embedding model?`,`What is the complexity of brute-force top-k search over N vectors of dimension D?`,`Name two ANN index types and the trade-off they make.`],summary:[`Embeddings map inputs to dense vectors where closeness approximates semantic similarity.`,`Sentence embeddings come from transformer encoders + pooling, trained contrastively.`,`Cosine similarity measures angle; with normalised vectors it equals the dot product.`,`Exact search is one matrix-vector product; ANN indexes (HNSW, IVF, PQ) scale to millions or billions.`,`Use one model consistently, chunk long text, calibrate thresholds, and combine with keyword search for identifiers.`],resources:[{title:`Sentence Transformers documentation`,url:`https://www.sbert.net/`,note:`official docs for the library used today`},{title:`all-MiniLM-L6-v2 model card`,url:`https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2`},{title:`MTEB leaderboard (embedding benchmark)`,url:`https://huggingface.co/spaces/mteb/leaderboard`,note:`compare embedding models by task`},{title:`FAISS (GitHub)`,url:`https://github.com/facebookresearch/faiss`,note:`C++/Python library for exact and approximate vector search`}],versionNotes:[`Embedding model rankings change often; re-check the MTEB leaderboard and validate on your own data before choosing.`,`Some newer models support configurable output dimensions (Matryoshka embeddings); check the model card for supported sizes.`]};export{e as default};