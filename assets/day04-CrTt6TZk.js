var e={day:4,phase:1,title:`Large Language Models`,tagline:`What an LLM computes: tokens and tokenization, context windows, parameters, sampling with temperature and top-p, and why models hallucinate.`,estimatedMinutes:120,objectives:[`Explain an LLM as a next-token probability model run in a generation loop.`,`Describe tokenization (BPE-style subwords) and estimate token counts and their cost implications.`,`Explain context windows: what counts toward them and what happens when they are exceeded.`,`Relate parameter count to memory requirements with a back-of-the-envelope formula.`,`Control generation with temperature, top-p and top-k, and explain why hallucinations happen and how to reduce them.`],introduction:`A **large language model (LLM)** is a decoder-only transformer (Day 3) trained to predict the next **token** given the previous tokens. That is the entire interface at the lowest level:

\`\`\`text
P(next_token | token_1, token_2, ..., token_t)
\`\`\`

Chat, coding, summarisation and tool use are all built on top of this one capability by running it in a loop: predict a distribution over the vocabulary, pick a token, append it, repeat until a stop token or a length limit.

"Large" refers to the parameter count (billions to hundreds of billions) and the training data (trillions of tokens). At that scale, next-token prediction forces the model to internalise grammar, facts, reasoning patterns and code structure — because all of these help predict text.

For an engineer, the practical consequences are what matter today: you pay for and are limited by **tokens**, model size drives **memory and latency**, output is **sampled** (so it varies), and the model can be fluently **wrong**.`,whyItExists:`Before LLMs, NLP systems were built per task: one model for sentiment, one for named entities, one for translation, each needing labelled data. Researchers found that pretraining a single large model on raw text and then adapting it transfers to many tasks (BERT, GPT-2). Scaling studies (e.g. Kaplan et al. 2020, Hoffmann et al. 2022 "Chinchilla") showed that loss improves predictably with more parameters, data and compute, which justified training ever larger models.

At sufficient scale, models became usable through **instructions** alone ("summarise this log", "write a unit test"), with few or no examples. Instruction tuning and RLHF (Day 5) turned these base models into assistants. One general model replacing dozens of task-specific ones is why LLMs spread so quickly into products.`,problemItSolves:`LLMs provide a **general-purpose interface to unstructured text**: they can read, transform and generate language and code from a natural-language instruction. Tasks that previously needed custom NLP pipelines — extraction, classification, summarisation, translation, drafting, code generation — become a prompt plus validation.

What they do *not* solve by themselves: access to private or recent data (solved with retrieval, Day 20), guaranteed correctness (solved with validation, tools and evaluation), and deterministic behaviour.`,internalWorking:`#### Tokens and tokenization

Models do not see characters or words; they see **token IDs** from a fixed vocabulary (typically 32k–260k entries). Most modern tokenizers use **byte-pair encoding (BPE)** or similar subword algorithms: frequent strings become single tokens, rare words are split into pieces.

- "inference" might be 1 token; "Kubernetes" 2–3; a long random hex string many tokens.
- Rough rule for English prose: **1 token ≈ 4 characters ≈ 0.75 words**. Code, non-English text and JSON with lots of punctuation use more tokens per character.
- Different model families use different tokenizers, so counts are model-specific.

Tokens matter because **pricing, rate limits, latency and context limits are all in tokens**.

#### The generation loop

\`\`\`text
tokens = tokenize(prompt)
loop:
    logits = model(tokens)[-1]          # scores for every vocab entry (one forward pass)
    probs  = softmax(logits / temperature)
    next   = sample(probs, top_p, top_k)
    if next == END: break
    tokens.append(next)
\`\`\`

Two phases with different performance profiles:

- **Prefill**: process the whole prompt in one parallel pass (compute-bound). Determines **time to first token (TTFT)**.
- **Decode**: generate one token per step (memory-bandwidth-bound, because all weights are read for each token). Determines **tokens per second**. A **KV cache** stores past keys and values so each step only computes the new token (Day 30).

#### Context window

The **context window** is the maximum number of tokens the model can attend to at once: system prompt + conversation history + retrieved documents + tool results + the output being generated. Windows range from a few thousand to over a million tokens depending on the model. Exceeding it is an error (or silent truncation, depending on the API). Even within the limit, very long contexts cost more, are slower, and models may use information in the middle less reliably.

#### Parameters and memory

Each parameter is stored with some precision: 2 bytes for FP16/BF16, 1 byte for INT8, ~0.5 bytes for 4-bit quantization. The weights alone need:

\`\`\`text
weight memory ≈ parameters × bytes_per_parameter
7B  model @ FP16  ≈ 14 GB      7B @ 4-bit ≈ 3.5–4.5 GB
70B model @ FP16  ≈ 140 GB     70B @ 4-bit ≈ 35–40 GB
\`\`\`

plus the KV cache and runtime overhead. This arithmetic decides which GPU you need (Day 33).

#### Sampling controls

- **Temperature** divides logits before softmax. T < 1 sharpens the distribution (more deterministic); T > 1 flattens it (more varied, more errors). T → 0 approaches **greedy** decoding (always the most likely token).
- **Top-k**: sample only from the k most likely tokens.
- **Top-p (nucleus sampling)**: sample from the smallest set of tokens whose cumulative probability ≥ p.
- **Max tokens / stop sequences**: bound the output length and end generation early.

#### Hallucinations

A model generates the *plausible* continuation, not the *verified* one. If the training data did not contain a fact, or the prompt implies something false, the most probable text may still be a confident, specific, wrong answer — a **hallucination**. Mitigations are engineering, not magic: ground the model in supplied sources (RAG), ask it to cite them, allow "I don't know", lower temperature for factual tasks, validate outputs, use tools for calculations and lookups, and evaluate systematically.`,architecture:{overview:`From the application's point of view, an LLM call is a request/response (or streaming) operation over tokens. Inside the server, a single request goes through tokenization, prefill, a decode loop and detokenization.`,diagram:`
 client prompt (text)
        |
        v
 [tokenizer] "Restart the pod" -> [ 59102, 279, 7661 ]            (model-specific IDs)
        |
        v
 [PREFILL]  one forward pass over all prompt tokens ---> KV cache filled
        |                                                 time to first token
        v
 [DECODE LOOP]  forward pass for 1 new token, reusing KV cache
        |    logits -> /temperature -> softmax -> top-p/top-k -> sample -> token
        |    repeat until stop token / stop sequence / max_tokens
        v
 [detokenizer]  token IDs -> text (streamed piece by piece)
        |
        v
 response + usage { input_tokens, output_tokens }  ---> billing, quotas, metrics
`,steps:[`Count input tokens before sending; ensure prompt + expected output fit the context window.`,`Prefill processes the prompt in parallel and fills the KV cache.`,`Decode generates tokens one at a time; each step reads the full weights from memory.`,`Sampling parameters shape each token choice; stop conditions end generation.`,`The API returns text plus token usage, which drives cost and capacity planning.`]},terminology:[{term:`Token`,definition:`The unit a model reads and writes: an ID for a word, subword, byte sequence or symbol in the model's vocabulary.`},{term:`Tokenizer`,definition:`The algorithm and vocabulary that convert text to token IDs and back (e.g. BPE). Model-specific.`},{term:`Vocabulary`,definition:`The fixed set of tokens a model knows; its size sets the dimension of the output logits.`},{term:`Context window`,definition:`Maximum number of tokens (input plus output) the model can process in one request.`},{term:`Parameters`,definition:`The learned weights of the model; their count and precision determine memory footprint.`},{term:`Logits`,definition:`Raw scores over the vocabulary for the next token, before softmax.`},{term:`Temperature`,definition:`Scales logits before softmax: lower is more deterministic, higher is more random.`},{term:`Top-p (nucleus) sampling`,definition:`Sample from the smallest set of tokens whose cumulative probability reaches p.`},{term:`Greedy decoding`,definition:`Always choose the highest-probability token; deterministic for a given model and input (in principle).`},{term:`Prefill / decode`,definition:`The two inference phases: parallel processing of the prompt, then token-by-token generation.`},{term:`Hallucination`,definition:`Fluent, confident output that is not supported by the input or by facts.`},{term:`Base vs instruct model`,definition:`A base model only continues text; an instruct/chat model is further trained to follow instructions and converse.`}],realWorldExamples:[`**Customer-support assistants** answer from product docs; a low temperature and grounding reduce hallucinated policies.`,`**Code completion** uses small, fast models with short contexts for latency, and larger models for chat-style refactoring.`,`**Log summarisation** must respect the context window: 50,000 lines of logs will not fit, so logs are filtered, chunked and summarised hierarchically.`,`**Document extraction** (invoices, contracts) uses LLMs with structured output and validation (Day 17).`,`**Cost dashboards** in companies track input/output tokens per feature, because token volume is the main bill driver.`],cppBridge:`**Think of an LLM as a pure function plus a random number generator, called in a loop:**

\`\`\`cpp
std::vector<int> generate(const Model& m, std::vector<int> tokens, Sampler& s, int maxNew) {
    for (int i = 0; i < maxNew; ++i) {
        std::span<const float> logits = m.forward(tokens);   // expensive: reads all weights
        int next = s.sample(logits);                         // temperature / top-p / RNG
        if (next == m.eosId()) break;
        tokens.push_back(next);
    }
    return tokens;
}
\`\`\`

- **Tokens are like a binary protocol encoding**: text is serialised into an integer stream with a model-specific codebook. Mixing up tokenizers is like decoding with the wrong charset.
- **Context window ≈ a fixed-size buffer**. You must budget it like stack or ring-buffer space: what gets evicted when the conversation grows?
- **Decode is memory-bandwidth-bound**: generating each token streams the entire weight set from memory. For a 14 GB model on a GPU with ~1 TB/s bandwidth, the upper bound is roughly 70 tokens/s for a single sequence — the same roofline thinking you use for memory-bound C++ loops.
- **Sampling with a seed** is like seeding \`std::mt19937\`: reproducible on the same build and hardware, but floating-point non-associativity on GPUs can still change results.`,implementation:`You will:

1. Count tokens with **tiktoken** (OpenAI's open-source BPE tokenizer) to build intuition for how text, code and JSON tokenize. Counts are specific to that tokenizer — other model families (Claude, Llama) use different ones, and their APIs provide token counting for their own models.
2. Implement temperature, top-k and top-p sampling over a toy logit vector to see exactly what these knobs do.
3. Write a memory estimator for model weights at different precisions.

\`\`\`bash
pip install tiktoken numpy
\`\`\``,codeExamples:[{id:`tokens`,title:`count_tokens.py — how text becomes tokens`,language:`python`,code:`import tiktoken

enc = tiktoken.get_encoding("cl100k_base")   # one public BPE vocabulary

samples = {
    "prose": "The pod was restarted because it ran out of memory.",
    "code": "for (int i = 0; i < n; ++i) { sum += v[i]; }",
    "json": '{"level": "error", "service": "auth", "latency_ms": 1234}',
    "hex": "3f9a1c7be2d04f58a6c1",
}
for name, text in samples.items():
    ids = enc.encode(text)
    pieces = [enc.decode([i]) for i in ids]
    print(f"{name:5s} chars={len(text):3d} tokens={len(ids):3d} ratio={len(text)/len(ids):.1f}")
    print("      ", pieces)

assert enc.decode(enc.encode("round trip")) == "round trip"`,walkthrough:[{lines:`1`,text:"`tiktoken` is a fast open-source BPE tokenizer library."},{lines:`3`,text:"Load a named vocabulary. `cl100k_base` has ~100k tokens. Other providers use their own tokenizers, so treat these counts as illustrative."},{lines:`5-10`,text:`Four kinds of text: prose, C-style code, JSON and a random hex string.`},{lines:`11-12`,text:"`encode` turns text into a list of integer token IDs."},{lines:`13`,text:`Decode each ID separately to see where the tokenizer split the text. Notice leading spaces are often part of a token (" pod").`},{lines:`14-15`,text:`Print characters per token. Prose is usually around 4+, while hex strings and punctuation-heavy text are much lower — they are more expensive per character.`},{lines:`17`,text:`Encoding then decoding reproduces the original text exactly (lossless round trip).`}],runNote:"`pip install tiktoken`. The first run downloads the vocabulary file and caches it, so it needs network access once."},{id:`sampling`,title:`sampling.py — temperature, top-k and top-p from scratch`,language:`python`,code:`import numpy as np

vocab = ["restart", "scale", "rollback", "ignore", "delete", "page"]
logits = np.array([3.0, 2.5, 2.0, 0.5, -1.0, 1.0])

def probs_from(logits, temperature=1.0):
    z = logits / max(temperature, 1e-6)
    z = z - z.max()
    p = np.exp(z)
    return p / p.sum()

def sample(logits, temperature=1.0, top_k=None, top_p=None, rng=np.random.default_rng(0)):
    p = probs_from(logits, temperature)
    order = np.argsort(p)[::-1]                    # most likely first
    keep = np.ones_like(p, dtype=bool)
    if top_k is not None:
        keep[order[top_k:]] = False
    if top_p is not None:
        cum = np.cumsum(p[order])
        cutoff = np.searchsorted(cum, top_p) + 1   # smallest set reaching top_p
        keep[order[cutoff:]] = False
    p = np.where(keep, p, 0.0)
    p = p / p.sum()
    return rng.choice(len(p), p=p), p

for t in (0.2, 1.0, 2.0):
    print(f"T={t}:", {v: round(float(x), 3) for v, x in zip(vocab, probs_from(logits, t))})

idx, p = sample(logits, temperature=1.0, top_p=0.9)
print("top_p=0.9 keeps:", [v for v, x in zip(vocab, p) if x > 0], "-> sampled:", vocab[idx])`,walkthrough:[{lines:`3-4`,text:`A toy vocabulary and the model's raw scores (logits) for the next token after a prompt like "The service is down. Action:".`},{lines:`6-10`,text:"Temperature divides logits before softmax. Subtracting the max keeps `exp` stable."},{lines:`12-14`,text:`Convert to probabilities and sort token indices from most to least likely.`},{lines:`15-17`,text:`Top-k: discard everything outside the k most likely tokens.`},{lines:`18-21`,text:`Top-p: walk the sorted cumulative probabilities and keep the smallest prefix whose total reaches p.`},{lines:`22-24`,text:`Zero out discarded tokens, renormalise so the remaining probabilities sum to 1, and draw one token.`},{lines:`26-27`,text:`Verified output: at T=0.2 "restart" gets 0.918 and "delete" 0.0; at T=1.0 "delete" gets 0.008; at T=2.0 it rises to 0.043. For operational actions you want low temperature — and a human or rule check before anything destructive.`},{lines:`29-30`,text:`Top-p 0.9 keeps restart, scale, rollback and page and removes the unlikely tail (ignore, delete) before sampling.`}],runNote:"Run `python sampling.py`. Exact sampled tokens depend on the seed; the probability tables are deterministic."},{id:`memory`,title:`model_memory.py — how much memory do the weights need?`,language:`python`,code:`BYTES = {"fp32": 4, "fp16/bf16": 2, "int8": 1, "4-bit": 0.5}

def weight_gb(params_billion: float, precision: str) -> float:
    return params_billion * 1e9 * BYTES[precision] / 1024**3

for size in (1, 8, 70):
    row = ", ".join(f"{p}: {weight_gb(size, p):6.1f} GiB" for p in BYTES)
    print(f"{size:>3}B params -> {row}")
# Real files are a little larger (embeddings, metadata, quantization scales),
# and serving also needs KV-cache memory that grows with context and batch size.`,walkthrough:[{lines:`1`,text:`Bytes per parameter for common precisions. 4-bit formats store two weights per byte (plus small per-block scale factors).`},{lines:`3-4`,text:`Weight memory = parameter count × bytes per parameter, converted to GiB.`},{lines:`6-8`,text:`Print a table for 1B, 8B and 70B models. An 8B model is ~15 GiB at FP16 but ~3.7 GiB at 4-bit, which is why quantized models run on laptops.`},{lines:`9-10`,text:`The estimate is a lower bound: the KV cache, activations and runtime overhead come on top (Day 33).`}]}],exercises:[{title:`Token budget for a log summary`,level:`beginner`,task:"Take 200 lines of a real log file (or `journalctl -n 200`) and count its tokens with tiktoken. If a model has a 32,000-token context and you reserve 2,000 tokens for instructions and 1,000 for the answer, how many such 200-line chunks fit in one request?",solution:`Compute available = 32000 − 2000 − 1000 = 29000 tokens; chunks = floor(29000 / tokens_per_200_lines). Logs with timestamps, UUIDs and hex IDs tokenize poorly, so the result is often surprisingly small — a reason to filter and deduplicate logs before sending them.`},{title:`Explore sampling settings`,level:`intermediate`,task:'Using `sampling.py`, draw 1,000 samples at T=0.2, 1.0 and 2.0 (no top-p) and report how often "delete" is chosen. Then repeat with top_p=0.9. What setting would you use for (a) a command-suggestion tool, (b) brainstorming names?',solution:`"delete" is essentially never chosen at T=0.2, occasionally at 1.0, more often at 2.0; with top_p=0.9 it is usually cut entirely. Command suggestion: low temperature plus validation and human approval. Brainstorming: higher temperature/top-p for diversity.`},{title:`Estimate decode speed from bandwidth`,level:`advanced`,task:`Assume single-sequence decoding reads all weights once per token. Estimate the maximum tokens/second for an 8B model at FP16 and at 4-bit on (a) a GPU with 900 GB/s memory bandwidth, (b) a laptop CPU with 60 GB/s. Explain why quantization speeds up decoding, not just memory.`,hint:`tokens/s ≈ bandwidth / bytes_of_weights.`,solution:`FP16 8B ≈ 16 GB: GPU ≈ 56 tok/s, CPU ≈ 3.7 tok/s. 4-bit ≈ 4.5 GB: GPU ≈ 200 tok/s, CPU ≈ 13 tok/s (upper bounds). Fewer bytes per weight means less memory traffic per token, so memory-bound decoding gets proportionally faster.`}],commonMistakes:[`Estimating cost in words or characters instead of tokens — JSON, code and IDs can cost 2–3× more than prose of the same length.`,`Forgetting that the output also consumes the context window: a long prompt can leave no room for the answer.`,`Using high temperature for factual or structured tasks, then blaming the model for inconsistency.`,`Assuming temperature 0 guarantees identical outputs forever; model updates, batching and floating-point effects can still change results.`,`Treating fluent answers as verified facts. Without grounding and checks, confident errors (hallucinations) reach users.`,`Comparing models only by parameter count. Training data, tuning, architecture and quantization matter as much.`],industryUseCases:[`**FinOps for AI**: platforms meter input/output tokens per team or feature and set budgets and alerts (Day 46).`,`**Gateway services** enforce max tokens, context limits and default sampling parameters centrally.`,`**Model selection**: teams route easy requests to small, cheap models and hard ones to large models based on latency and cost targets.`,`**On-device and edge**: quantized small models run locally for privacy or offline use, sized by the memory arithmetic above.`],interviewQuestions:[{question:`What is a token and why should an engineer care about tokenization?`,answer:`A token is a vocabulary unit (often a subword) produced by the model's tokenizer. Context limits, pricing, rate limits and latency are all measured in tokens, and different text types tokenize very differently, so token counts drive capacity planning, cost and prompt design.`},{question:`Explain temperature and top-p.`,answer:`Temperature scales logits before softmax: low values concentrate probability on the most likely tokens, high values flatten the distribution. Top-p restricts sampling to the smallest set of tokens whose cumulative probability exceeds p, removing the unlikely tail. Factual or structured tasks use low temperature; creative tasks use higher values.`},{question:`Why do LLMs hallucinate and how do you reduce it in a product?`,answer:`They generate statistically plausible text without a built-in truth check, so missing or ambiguous knowledge yields confident fabrications. Reduce it with grounding (RAG with citations), instructions allowing "I don't know", low temperature, tool use for facts and calculations, output validation, and evaluation datasets that measure faithfulness.`},{question:`Estimate the GPU memory needed to serve a 13B-parameter model in FP16.`,answer:`13B × 2 bytes ≈ 26 GB for weights alone (about 24 GiB), plus KV cache that grows with batch size and context length, plus runtime overhead. A 24 GB GPU is not enough in FP16; you would use a larger GPU, multiple GPUs, or 8-/4-bit quantization.`},{question:`What are prefill and decode, and which metrics do they affect?`,answer:`Prefill processes all prompt tokens in parallel and is compute-bound; it determines time to first token. Decode generates one token per step reusing the KV cache and is memory-bandwidth-bound; it determines inter-token latency and tokens per second.`}],checkpoint:[`Describe the LLM generation loop in five steps.`,`Roughly how many tokens is a 3,000-word English document? Why might a JSON file of the same size be more?`,`What consumes the context window in a chat application with retrieval?`,`Compute the FP16 weight memory of a 34B model.`,`Give three concrete techniques to reduce hallucinations.`],summary:[`An LLM predicts a probability distribution over the next token; generation repeats predict → sample → append.`,`Tokenizers split text into model-specific subword tokens; cost, limits and latency are counted in tokens.`,`The context window holds everything — system prompt, history, documents and output.`,`Weight memory ≈ parameters × bytes per parameter; quantization reduces memory and speeds up memory-bound decoding.`,`Temperature, top-k and top-p shape randomness; low temperature for factual/structured work.`,`Hallucinations are plausible but unsupported outputs; mitigate with grounding, validation, tools and evaluation.`],resources:[{title:`tiktoken (GitHub)`,url:`https://github.com/openai/tiktoken`,note:`open-source BPE tokenizer used in the examples`},{title:`Hugging Face LLM Course — Tokenizers`,url:`https://huggingface.co/learn/llm-course/chapter2/4`},{title:`Hugging Face Transformers — Generation strategies`,url:`https://huggingface.co/docs/transformers/generation_strategies`,note:`greedy, sampling, top-k/top-p and more`},{title:`Anthropic docs — Token counting`,url:`https://platform.claude.com/docs/en/build-with-claude/token-counting`,note:`counting tokens for Claude models via the API`}],versionNotes:[`Context window sizes, vocabularies and pricing change with each model release; check the provider's current model documentation.`,`tiktoken encodings correspond to specific OpenAI model generations; they do not give exact counts for other providers' models.`]};export{e as default};