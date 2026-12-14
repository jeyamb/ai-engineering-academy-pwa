var e={day:3,phase:1,title:`Transformers`,tagline:`Attention, self-attention, multi-head attention, positional encoding and the encoder/decoder layout behind every modern LLM.`,estimatedMinutes:120,objectives:[`Explain why transformers replaced recurrent networks for language: parallelism and long-range context.`,`Compute scaled dot-product attention with queries, keys and values, including the causal mask.`,`Explain multi-head attention and what different heads can specialise in.`,`Describe why positional information is needed and the main approaches (sinusoidal, learned, RoPE).`,`Distinguish encoder-only, decoder-only and encoder–decoder transformers and their typical uses.`],introduction:`The **transformer** was introduced in the 2017 paper *"Attention Is All You Need"* (Vaswani et al.). It is the architecture inside GPT, Claude, Llama, Gemini, BERT, most embedding models, Whisper (speech) and vision transformers.

Its central idea is **attention**: when computing the representation of one token, the model looks at *all* other tokens in the sequence and takes a weighted mix of their information, where the weights are computed from the data itself. "The server crashed because **it** ran out of memory" — to represent *it*, attention can put most weight on *server*.

A transformer layer is just two sub-blocks repeated dozens of times: **attention** (tokens exchange information) and an **MLP** (each token is transformed independently — the neural network from Day 2). Add residual connections and normalisation and you have the full architecture.`,whyItExists:`Before transformers, sequence models were mostly **recurrent neural networks (RNNs/LSTMs)**. They read a sequence one token at a time, carrying a hidden state forward. This had two serious problems:

- **No parallelism over the sequence:** token 500 cannot be processed until tokens 1–499 are done. Training on GPUs, which want huge parallel batches of work, was slow.
- **Long-range forgetting:** information from early tokens had to survive hundreds of sequential state updates, so long dependencies were hard to learn.

Attention connects every token directly to every other token in a single step, and the whole sequence can be processed in parallel with matrix multiplications. This made it feasible to train on internet-scale data with thousands of GPUs, which is what produced large language models.`,problemItSolves:`The transformer solves **context-dependent representation at scale**: each token's meaning depends on its context ("bank" of a river vs a bank account), and attention computes that dependency explicitly and in parallel.

It also solves an engineering problem: it maps almost all computation onto **dense matrix multiplications**, which modern accelerators execute extremely efficiently. The cost is that attention compares every token with every other token, so compute and memory grow **quadratically** with sequence length — the root of context-window limits and of many inference optimisations (FlashAttention, KV caching, Day 30).`,internalWorking:`#### Queries, keys and values

Each token starts as a vector (its embedding, dimension \`d_model\`, e.g. 4096). For attention, three different learned projections are applied to every token vector:

- **Query (Q):** "what am I looking for?"
- **Key (K):** "what do I contain?"
- **Value (V):** "what information do I pass on if selected?"

\`\`\`text
Q = X @ Wq     K = X @ Wk     V = X @ Wv        X: (seq_len, d_model)
scores  = Q @ K^T / sqrt(d_k)                     (seq_len, seq_len)
weights = softmax(scores, along each row)         rows sum to 1
output  = weights @ V                             (seq_len, d_v)
\`\`\`

Row *i* of \`weights\` says how much token *i* attends to each token *j*. Dividing by \`sqrt(d_k)\` keeps dot products from growing with dimension, which would push softmax into saturated, near one-hot outputs with tiny gradients.

#### Self-attention and the causal mask

In **self-attention**, Q, K and V all come from the same sequence. For text **generation**, a token must not see the future, so a **causal mask** sets scores for positions *j > i* to −∞ before softmax (giving weight 0). This is what makes a model *autoregressive*: it predicts token *t+1* from tokens 1..*t*.

#### Multi-head attention

Instead of one attention with large vectors, the model runs *h* attention **heads** in parallel, each on a smaller slice (\`d_k = d_model / h\`), then concatenates the results and projects them with \`Wo\`. Different heads learn different relations — syntax, coreference, nearby tokens, delimiters. In code this is a reshape, not a loop.

Modern LLMs often use **grouped-query attention (GQA)**: many query heads share fewer key/value heads, which shrinks the KV cache and speeds up inference.

#### Positional information

Attention by itself is order-blind: shuffling tokens shuffles outputs the same way. Order is injected by:

- **Sinusoidal encodings** (original paper): fixed sine/cosine patterns added to embeddings.
- **Learned absolute position embeddings** (GPT-2, BERT): a trained vector per position.
- **Rotary position embeddings (RoPE)** (Llama, Mistral, many current LLMs): rotate Q and K vectors by a position-dependent angle so attention scores depend on *relative* distance.

#### The full layer

\`\`\`text
h = x + Attention(Norm(x))        # residual connection around attention
y = h + MLP(Norm(h))              # residual connection around the MLP
\`\`\`

**Residual connections** (the \`x +\`) let gradients flow through dozens of layers; **layer normalisation** (LayerNorm or RMSNorm) keeps activations in a stable range. Stack N of these layers (e.g. 32–100+), put an embedding table at the bottom and a projection to vocabulary logits at the top, and you have an LLM.`,architecture:{overview:`There are three families of transformer. Knowing which one a model is tells you what it is good for and how it is served.`,diagram:`
 DECODER-ONLY (GPT, Claude, Llama, Mistral)       -> text generation, chat, code
   tokens -> embed (+pos) -> [ masked self-attn -> MLP ] x N -> norm -> logits over vocab
                                     ^ causal mask: token i sees only 1..i

 ENCODER-ONLY (BERT, many embedding models)       -> classification, embeddings, search
   tokens -> embed (+pos) -> [ bidirectional self-attn -> MLP ] x N -> vectors per token

 ENCODER-DECODER (original Transformer, T5, Whisper) -> translation, speech-to-text
   source -> ENCODER stack ------------------------------+
                                                          v
   target-so-far -> [ masked self-attn -> CROSS-attn(Q=target, K/V=encoder) -> MLP ] x N -> logits

 One transformer block (pre-norm, as in most modern LLMs):
   x ──┬─> RMSNorm -> Multi-Head Attention ──(+)──┬─> RMSNorm -> MLP ──(+)──> out
       └──────────────── residual ─────────────────┘└──────── residual ───────┘
`,steps:[`Tokenise text into IDs and look up an embedding vector for each token.`,`Add or apply positional information (e.g. RoPE inside attention).`,`Pass through N transformer blocks: attention mixes information across tokens; the MLP transforms each token.`,`Apply a final normalisation and project each position to vocabulary-sized logits.`,`For generation, take the logits of the last position, sample the next token, append it and repeat.`]},terminology:[{term:`Attention`,definition:`A mechanism computing a weighted average of value vectors, with weights from the similarity of a query to each key.`},{term:`Self-attention`,definition:`Attention where queries, keys and values all come from the same sequence.`},{term:`Cross-attention`,definition:`Attention where queries come from one sequence (decoder) and keys/values from another (encoder output).`},{term:`Query / Key / Value`,definition:`Three learned linear projections of each token used to compute attention scores (Q·K) and mix information (V).`},{term:`Causal mask`,definition:`A mask preventing a position from attending to future positions; required for autoregressive generation.`},{term:`Multi-head attention`,definition:`Several attention operations in parallel on lower-dimensional projections, concatenated and projected back.`},{term:`Positional encoding`,definition:`Information about token order added to or applied within the model, e.g. sinusoidal, learned or rotary (RoPE).`},{term:`Residual connection`,definition:`Adding a block's input to its output (x + f(x)) so gradients and information flow through deep stacks.`},{term:`Layer normalisation`,definition:`Normalising each token vector (LayerNorm/RMSNorm) to stabilise training.`},{term:`Decoder-only`,definition:`A transformer using only masked self-attention; the architecture of most chat LLMs.`},{term:`Logits`,definition:`Unnormalised scores for every vocabulary token; softmax converts them into probabilities.`},{term:`GQA (grouped-query attention)`,definition:`Several query heads share one key/value head, reducing KV-cache memory during inference.`}],realWorldExamples:[`**Chat assistants and code assistants** are decoder-only transformers generating one token at a time.`,`**Semantic search** uses encoder (or embedding-tuned) transformers to turn documents and queries into vectors (Day 6).`,`**Machine translation** systems use encoder–decoder transformers.`,`**Speech recognition (Whisper)** is an encoder–decoder transformer: audio features in, text tokens out.`,`**Vision transformers (ViT)** split images into patches and treat them like tokens.`],cppBridge:`**Attention is a soft, differentiable hash-map lookup.** In C++ a \`std::unordered_map<Key, Value>\` returns exactly one value for an exact key match. Attention instead compares the query with *every* key, converts similarities into weights that sum to 1, and returns a weighted blend of all values:

\`\`\`cpp
// For one query q: out = sum_j softmax_j(dot(q, k_j) / sqrt(d)) * v_j
std::vector<float> scores(n);
for (size_t j = 0; j < n; ++j) scores[j] = dot(q, K[j]) / std::sqrt(float(d));
softmaxInPlace(scores);
std::vector<float> out(d, 0.0f);
for (size_t j = 0; j < n; ++j) axpy(scores[j], V[j], out);   // out += w * v
\`\`\`

Engineering parallels:

- **O(n²) cost**: comparing every token with every token is like an all-pairs loop. Doubling context length quadruples attention work — a classic algorithmic-complexity trade-off.
- **Batching the loops into GEMMs**: real implementations compute all queries at once (\`Q @ Kᵀ\`) instead of per-query loops, for the same reasons you prefer BLAS over naive loops.
- **FlashAttention** reorganises the computation into tiles that fit in on-chip SRAM and never materialises the full n×n matrix — the cache-blocking technique you know from optimised matrix multiplication.
- **Masks are just data**: a causal mask is an upper-triangular matrix of −∞ added to scores, analogous to a branchless predicate.`,implementation:`Today you will implement scaled dot-product attention in NumPy, add a causal mask, and then compare with PyTorch's built-in multi-head attention.

Things to verify yourself:

1. Every row of the attention-weight matrix sums to 1.
2. With the causal mask, the weight matrix is lower-triangular: token *i* has zero weight on tokens after it.
3. The output has the same number of rows (tokens) as the input — attention mixes information *across* tokens but keeps one vector per token.
4. PyTorch's \`scaled_dot_product_attention\` gives the same result as your manual version (up to floating-point tolerance).`,codeExamples:[{id:`attention-numpy`,title:`attention.py — scaled dot-product attention with a causal mask`,language:`python`,code:`import numpy as np

def softmax(x, axis=-1):
    x = x - x.max(axis=axis, keepdims=True)     # numerical stability
    e = np.exp(x)
    return e / e.sum(axis=axis, keepdims=True)

def attention(Q, K, V, causal=False):
    d_k = Q.shape[-1]
    scores = Q @ K.T / np.sqrt(d_k)              # (seq, seq)
    if causal:
        seq = scores.shape[0]
        future = np.triu(np.ones((seq, seq), dtype=bool), k=1)
        scores = np.where(future, -np.inf, scores)
    weights = softmax(scores, axis=-1)           # each row sums to 1
    return weights @ V, weights

rng = np.random.default_rng(0)
seq_len, d_model, d_k = 4, 8, 8
X = rng.normal(size=(seq_len, d_model))          # 4 token embeddings
Wq, Wk, Wv = (rng.normal(size=(d_model, d_k)) for _ in range(3))

out, w = attention(X @ Wq, X @ Wk, X @ Wv, causal=True)
np.set_printoptions(precision=2, suppress=True)
print("attention weights:\\n", w)
print("row sums:", w.sum(axis=1))
print("output shape:", out.shape)`,walkthrough:[{lines:`3-6`,text:"Softmax along the last axis. Subtracting the row maximum does not change the result but prevents `exp` overflow — every production softmax does this."},{lines:`8-10`,text:"Core formula: similarity of each query with each key, scaled by √d_k. With 4 tokens, `scores` is 4×4."},{lines:`11-14`,text:"Causal mask: `np.triu(..., k=1)` marks positions strictly above the diagonal (the future). Setting them to −∞ makes their softmax weight exactly 0."},{lines:`15-16`,text:`Normalise scores into weights and use them to mix value vectors. Also return the weights so we can inspect them.`},{lines:`18-21`,text:"Random token embeddings and random projection matrices stand in for learned ones. In a real model `Wq`, `Wk`, `Wv` are trained parameters."},{lines:`23`,text:`Project X into Q, K and V and run causal self-attention.`},{lines:`25-27`,text:`Expect a lower-triangular weight matrix (row 1 is [1, 0, 0, 0]: the first token can only see itself), row sums of 1, and an output of shape (4, 8).`}],runNote:"`python attention.py` with NumPy installed. The first row of the weights is always [1, 0, 0, 0] because of the causal mask."},{id:`mha-torch`,title:`mha_torch.py — multi-head attention and a check against PyTorch`,language:`python`,code:`import torch
import torch.nn.functional as F

torch.manual_seed(0)
batch, seq, d_model, heads = 2, 5, 16, 4
d_head = d_model // heads
x = torch.randn(batch, seq, d_model)
Wq, Wk, Wv, Wo = (torch.randn(d_model, d_model) / d_model**0.5 for _ in range(4))

def split_heads(t):                       # (B, S, D) -> (B, H, S, D/H)
    return t.view(batch, seq, heads, d_head).transpose(1, 2)

q, k, v = split_heads(x @ Wq), split_heads(x @ Wk), split_heads(x @ Wv)

# Manual causal attention, all heads at once
scores = q @ k.transpose(-2, -1) / d_head**0.5           # (B, H, S, S)
mask = torch.triu(torch.ones(seq, seq, dtype=torch.bool), diagonal=1)
manual = scores.masked_fill(mask, float("-inf")).softmax(-1) @ v

# PyTorch fused kernel (uses FlashAttention-style kernels where available)
fused = F.scaled_dot_product_attention(q, k, v, is_causal=True)
print("max difference:", (manual - fused).abs().max().item())

out = manual.transpose(1, 2).reshape(batch, seq, d_model) @ Wo   # concat heads
print("output shape:", tuple(out.shape))`,walkthrough:[{lines:`5-6`,text:`A batch of 2 sequences, 5 tokens each, model width 16, split into 4 heads of width 4.`},{lines:`8`,text:"Random projection matrices, scaled by 1/√d to keep values in a sensible range. `Wo` is the output projection applied after concatenating heads."},{lines:`10-11`,text:`Splitting into heads is just a reshape plus transpose: no data is copied per head. Shape (B, S, D) becomes (B, H, S, D/H).`},{lines:`13`,text:`Compute Q, K, V for all tokens and all heads with three matrix multiplications.`},{lines:`16`,text:`Scores for every head in one batched matmul: (B,H,S,d)@(B,H,d,S) → (B,H,S,S).`},{lines:`17-18`,text:"Build the causal mask once and apply it with `masked_fill`, then softmax and multiply by V."},{lines:`21`,text:"`scaled_dot_product_attention` is PyTorch's optimised implementation. On supported GPUs it dispatches to memory-efficient fused kernels."},{lines:`22`,text:`The difference should be tiny (around 1e-7), confirming the manual maths matches the library.`},{lines:`24`,text:`Concatenate heads back to (B, S, D) and apply the output projection: the full multi-head attention output.`}],runNote:`Requires PyTorch (CPU build is fine). Expected: a max difference near 1e-7 and output shape (2, 5, 16).`}],exercises:[{title:`Inspect attention without the mask`,level:`beginner`,task:"Run `attention.py` with `causal=False`. How does the weight matrix change? Which transformer family (encoder or decoder) uses unmasked self-attention, and why is that fine for it?",solution:`Without the mask every row has non-zero weights on all tokens. Encoder-only models such as BERT use bidirectional (unmasked) attention because they read a whole input at once and do not generate text left to right.`},{title:`Measure the quadratic cost`,level:`intermediate`,task:"Time `attention()` for seq_len = 256, 512, 1024, 2048 with d_k = 64 (use `time.perf_counter`). Plot or tabulate time and the size of the `scores` matrix in MB (float64). What growth do you observe?",hint:`scores has seq_len² elements; at 8 bytes each, 2048 tokens is already 32 MiB per head.`,solution:`Time and memory both grow roughly 4× when sequence length doubles. This is why long-context inference needs FlashAttention-style tiling and why context length is a major cost driver.`},{title:`Implement sinusoidal positional encoding`,level:`advanced`,task:"Implement `PE[pos, 2i] = sin(pos / 10000^(2i/d))` and `PE[pos, 2i+1] = cos(pos / 10000^(2i/d))` for 50 positions and d = 16. Verify that the dot product between encodings depends mainly on the distance between positions (compare pos 10 vs 12 and pos 30 vs 32).",solution:`The two dot products are almost identical because sinusoids at fixed frequencies make PE(p)·PE(p+k) a function of k. This relative-position property is what RoPE later builds into attention directly.`}],commonMistakes:[`Thinking attention "understands" meaning by itself. It is a learned weighted average; meaning emerges from training billions of parameters across many layers.`,`Forgetting the √d_k scaling, which makes softmax nearly one-hot and gradients vanish.`,`Assuming context length is free. Attention cost grows quadratically, and the KV cache grows linearly per token during generation.`,`Confusing encoder-only models (embeddings, classification) with decoder-only models (generation). Using a chat LLM to produce embeddings is usually worse and more expensive than a dedicated embedding model.`,`Assuming more heads always means a better model. Head count and dimension are architectural trade-offs fixed at training time.`],industryUseCases:[`**LLM serving platforms** optimise attention kernels (FlashAttention, paged attention in vLLM) because attention and the KV cache dominate long-context cost.`,`**Search and recommendation** use encoder transformers for embeddings and re-ranking (cross-encoders).`,`**Document AI** uses transformers to extract fields from invoices, contracts and reports.`,`**Code intelligence** tools use decoder transformers for completion and encoder models for code search.`],interviewQuestions:[{question:`Explain self-attention and its computational complexity.`,answer:`Each token is projected to a query, key and value. Attention scores are dot products of every query with every key, scaled by √d_k and softmaxed; the output for a token is the weighted sum of values. For sequence length n and width d, the score computation is O(n²·d) in time and O(n²) in memory per head, which is why long contexts are expensive.`},{question:`Why do transformers need positional encodings?`,answer:`Self-attention is permutation-equivariant: it treats the input as a set. Positional information — sinusoidal or learned embeddings, or rotary embeddings applied to Q and K — lets the model distinguish token order and relative distance.`},{question:`What is the difference between encoder-only, decoder-only and encoder–decoder models?`,answer:`Encoder-only models use bidirectional attention and output contextual vectors (good for classification and embeddings). Decoder-only models use causal attention and generate text autoregressively (chat LLMs). Encoder–decoder models encode a source sequence and decode a target with cross-attention (translation, speech-to-text).`},{question:`What is the purpose of multi-head attention?`,answer:`Running several attention heads on lower-dimensional projections lets the model attend to different kinds of relationships simultaneously (syntax, coreference, position) at similar total cost to one large head. Outputs are concatenated and projected back to model width.`},{question:`Why did transformers replace RNNs for large-scale language modelling?`,answer:`Transformers process all positions of a sequence in parallel during training and connect distant tokens directly, avoiding the sequential bottleneck and long-range forgetting of RNNs. That parallelism maps well to GPUs and enabled training on far more data.`}],checkpoint:[`Write the attention formula from memory and state the shape of every intermediate for n tokens.`,`Why is the causal mask needed for text generation?`,`What do residual connections and normalisation contribute to a deep transformer?`,`Which transformer family would you use for embeddings, and which for chat?`,`Why does doubling the context length roughly quadruple attention cost?`],summary:[`Attention = softmax(QKᵀ/√d_k)·V: each token takes a weighted mix of all tokens' values.`,`Self-attention uses one sequence for Q, K, V; a causal mask hides future tokens for generation.`,`Multi-head attention runs parallel heads on slices of the model width; GQA shares K/V heads to shrink the KV cache.`,`Order comes from positional encodings: sinusoidal, learned or rotary (RoPE).`,`A block = attention + MLP, each with residual connections and normalisation; LLMs stack dozens of blocks.`,`Decoder-only → generation; encoder-only → embeddings/classification; encoder–decoder → translation/speech.`,`Attention cost is quadratic in sequence length — a central constraint for inference engineering.`],resources:[{title:`Attention Is All You Need (Vaswani et al., 2017)`,url:`https://arxiv.org/abs/1706.03762`,note:`the original transformer paper`},{title:`Hugging Face LLM Course — How do Transformers work?`,url:`https://huggingface.co/learn/llm-course/chapter1/4`},{title:`PyTorch scaled_dot_product_attention`,url:`https://docs.pytorch.org/docs/stable/generated/torch.nn.functional.scaled_dot_product_attention.html`},{title:`RoFormer: Rotary Position Embedding (Su et al.)`,url:`https://arxiv.org/abs/2104.09864`}],versionNotes:["`torch.nn.functional.scaled_dot_product_attention` exists since PyTorch 2.0; which fused kernel it selects depends on hardware, dtype and version.",`Architectural details (RMSNorm vs LayerNorm, SwiGLU MLPs, RoPE variants, GQA) differ between model families and releases; check each model card.`]};export{e as default};