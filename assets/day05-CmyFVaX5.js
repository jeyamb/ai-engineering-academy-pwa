var e={day:5,phase:1,title:`Training and Inference`,tagline:`How an LLM is made — pretraining, supervised fine-tuning, RLHF/DPO, LoRA — and how a trained model is run in an inference pipeline.`,estimatedMinutes:120,objectives:[`Describe the LLM training pipeline: pretraining, supervised fine-tuning (SFT) and preference tuning (RLHF, DPO).`,`Explain the difference between supervised learning in general and SFT for chat models, including loss masking.`,`Explain parameter-efficient fine-tuning (LoRA) and when fine-tuning is (and is not) the right tool.`,`Walk through an inference pipeline: tokenize → forward → sample → detokenize → post-process.`,`Compare the infrastructure needs of training versus inference.`],introduction:`A chat model you call through an API is the product of several training stages, each with its own data and objective. After training, the same weights are run millions of times in an **inference pipeline**.

Understanding the stages tells you what you can change as an application or platform engineer:

- You almost never **pretrain** (it costs millions of dollars of compute).
- You sometimes **fine-tune** (a few GPUs, hours to days) to teach format, style or domain behaviour.
- You always **run inference**, and that is where most of your engineering effort goes: latency, throughput, cost, reliability and safety.

The general principle from Day 1 still holds: training adjusts parameters to reduce a loss; inference runs the frozen parameters. What changes between stages is *the data* and *what the loss rewards*.`,whyItExists:`A model pretrained only on internet text is a powerful **text continuer**, not an assistant. Ask a base model "How do I restart nginx?" and it may continue with three more forum questions, because that is what text on the web looks like.

Later stages exist to close this gap:

- **SFT** shows the model thousands of examples of instructions paired with good responses, so it learns the *format* of being helpful.
- **Preference tuning** (RLHF — reinforcement learning from human feedback — or DPO — direct preference optimisation) teaches which of several possible answers people prefer: more helpful, more honest, safer, better formatted. It is easier for humans to *compare* two answers than to write the perfect one.
- **Fine-tuning by customers** adapts a general model to a domain, output schema or tone when prompting alone is not enough.`,problemItSolves:`The staged pipeline solves the problem of **turning broad knowledge into controllable behaviour** at a manageable cost:

- Pretraining (expensive, done once) gives general knowledge and language ability.
- SFT and preference tuning (much cheaper) shape behaviour, safety and style.
- Parameter-efficient fine-tuning (LoRA) lets many teams customise one base model cheaply, storing only small adapter files.

The inference pipeline solves the operational problem of **serving that model** efficiently and safely to many users.`,internalWorking:`#### Stage 1 — Pretraining (self-supervised)

- **Data:** trillions of tokens of web text, books, code, papers — filtered and deduplicated.
- **Objective:** next-token prediction with cross-entropy loss on every position.
- **Compute:** thousands of GPUs for weeks to months; data, tensor and pipeline parallelism across machines.
- **Result:** a **base model** with broad knowledge but no instruction-following habits.

#### Stage 2 — Supervised fine-tuning (SFT)

- **Data:** tens of thousands to millions of (prompt, ideal response) conversations, written or curated by people and increasingly generated and filtered with model help.
- **Objective:** the same next-token loss, but usually **masked** so only the *assistant's* tokens contribute: we want to learn to produce answers, not to predict user messages.
- **Chat template:** conversations are serialised with special tokens marking roles (system, user, assistant). Inference must use the *same* template the model was trained with.

#### Stage 3 — Preference tuning

- **RLHF:** people rank several model responses; a **reward model** is trained to predict those preferences; the LLM is then optimised (classically with the PPO algorithm) to maximise reward while a penalty (KL divergence) keeps it close to the SFT model so it does not drift into nonsense that games the reward.
- **DPO:** skips the separate reward model and optimises directly on pairs (chosen, rejected) with a classification-style loss. Simpler and widely used.
- Related approaches use AI feedback guided by written principles (for example Anthropic's *Constitutional AI*) to scale up preference data.

#### Fine-tuning options for you

- **Full fine-tuning:** update all weights. Needs memory for weights + gradients + optimiser state (roughly 12–16 bytes per parameter with Adam in mixed precision) — large.
- **LoRA (Low-Rank Adaptation):** freeze the base weights and learn a small low-rank update \`ΔW = B·A\` for selected layers. Trainable parameters drop by orders of magnitude; the adapter file is megabytes, not gigabytes.
- **QLoRA:** LoRA on top of a 4-bit quantized frozen base, so fine-tuning fits on a single consumer or workstation GPU.

**When to fine-tune:** consistent output format or style, a narrow repetitive task where a small model must match a large model's quality, latency/cost reduction. **When not to:** to add frequently changing or private *knowledge* — use retrieval (RAG, Day 20) instead, because fine-tuned facts are hard to update, cite or audit.

#### Inference pipeline

1. **Pre-processing:** apply the chat template, tokenize, check token budget.
2. **Model execution:** prefill + decode loop with a KV cache, on GPU/CPU, with batching across requests.
3. **Sampling:** temperature/top-p, stop sequences, max tokens.
4. **Post-processing:** detokenize, strip special tokens, parse/validate structured output, apply safety filters, log usage.

#### Training vs inference infrastructure

| | Training | Inference |
|---|---|---|
| Goal | minimise loss | answer requests |
| Workload | batch jobs, hours–weeks | online service, milliseconds–seconds |
| Bottleneck | compute (FLOPs), interconnect | memory bandwidth, latency, concurrency |
| Memory | weights + grads + optimiser + activations | weights + KV cache |
| Failure handling | checkpoint and resume | retries, fallbacks, autoscaling |`,architecture:{overview:`The lifecycle runs from data to a served endpoint. Each arrow is an artifact you can version: datasets, checkpoints, adapters, evaluation reports and deployment configurations.`,diagram:`
 web/code/books ──> [PRETRAINING] ──> base model checkpoint
                       next-token loss, 1000s of GPUs
                                │
 instruction data ──> [SFT] ────┴──> instruct model
   (prompt, response)   loss only on assistant tokens
                                │
 preference pairs ──> [RLHF / DPO] ──> aligned chat model  ──> [EVALUATION] ──> release
   (chosen, rejected)                                    │
                                                          ├─> (optional) [LoRA fine-tune] -> adapter.safetensors
                                                          v
 ─────────────────────────────── INFERENCE ───────────────────────────────
 request -> chat template -> tokenize -> [prefill -> decode loop (KV cache)] -> sample
         -> detokenize -> validate/parse -> safety checks -> response + usage metrics
`,steps:[`Pretrain a base model on broad data with next-token prediction.`,`Supervised fine-tune on curated conversations with loss masking.`,`Align with human or AI preferences (RLHF or DPO).`,`Evaluate capabilities and safety; release versioned weights.`,`Optionally adapt with LoRA for a domain or format.`,`Serve behind an inference pipeline with pre/post-processing and monitoring.`]},terminology:[{term:`Pretraining`,definition:`Self-supervised next-token training on very large general corpora, producing a base model.`},{term:`Base model`,definition:`A pretrained model that continues text but has not been tuned to follow instructions.`},{term:`Supervised fine-tuning (SFT)`,definition:`Training on (instruction, response) examples so the model learns to respond helpfully in a chat format.`},{term:`Loss masking`,definition:`Excluding some tokens (e.g. user turns, padding) from the loss so the model only learns to produce the target tokens.`},{term:`RLHF`,definition:`Reinforcement learning from human feedback: train a reward model on human preference rankings, then optimise the LLM against it.`},{term:`DPO`,definition:`Direct preference optimisation: tune directly on chosen/rejected response pairs without a separate reward model.`},{term:`Reward model`,definition:`A model that scores responses according to learned human preferences.`},{term:`LoRA`,definition:`Low-Rank Adaptation: learn small low-rank matrices added to frozen weights, making fine-tuning cheap and adapters small.`},{term:`QLoRA`,definition:`LoRA fine-tuning on a 4-bit quantized frozen base model to reduce memory further.`},{term:`Chat template`,definition:`The model-specific way roles and messages are serialised into tokens; must match training.`},{term:`Checkpoint`,definition:`A saved snapshot of model weights (and optionally optimiser state) during or after training.`},{term:`Catastrophic forgetting`,definition:`Loss of previously learned abilities when fine-tuning too aggressively on narrow data.`}],realWorldExamples:[`**Open-weight model releases** typically publish both a base and an instruct variant (e.g. "-Base" and "-Instruct" models on Hugging Face).`,`**A support team fine-tunes a small model** with LoRA to classify tickets into 40 categories, matching a large model's accuracy at a fraction of the latency and cost.`,`**A bank uses RAG rather than fine-tuning** for policy Q&A because policies change monthly and answers must cite sources.`,`**Hosted fine-tuning APIs** from cloud providers let teams upload JSONL training data and receive a private tuned model endpoint.`,`**Code models** receive extra pretraining on code (continued pretraining) before instruction tuning.`],cppBridge:`**Training vs inference is like build time vs run time.**

- Pretraining ≈ building a huge, general library from source: expensive, done rarely, produces a binary artifact (the checkpoint).
- Fine-tuning ≈ applying a patch or compile-time configuration for a specific product; **LoRA is like a small patch file** applied on top of the unchanged base binary — many products can share the base and swap patches.
- Inference ≈ executing the binary: performance, memory and concurrency dominate.

**Loss masking ≈ only asserting on the fields you own.** In a test you do not assert on the input you constructed, only on the output under test. Masking user tokens means the model is only graded on the assistant's response.

**Chat templates ≈ an ABI / wire format.** If you serialise a struct with the wrong field order, the receiver misreads it. Sending a conversation to a model in a different template than it was trained with silently degrades quality.

**Infrastructure contrast:** training resembles an HPC batch job (MPI-style collectives, checkpoint/restart, maximise FLOP utilisation); inference resembles a low-latency service (request queues, tail latency, autoscaling).`,implementation:'Three hands-on pieces today:\n\n1. **Run inference step by step** with Hugging Face Transformers on a small model (`gpt2`, ~124M parameters, runs on CPU): tokenize, generate, decode — and see the base-model behaviour described above.\n2. **See loss masking** in a tiny PyTorch example: compute cross-entropy only on "assistant" positions using the `-100` ignore index convention.\n3. **Implement a LoRA layer** around a frozen `nn.Linear` and count trainable parameters.\n\n```bash\npip install torch --index-url https://download.pytorch.org/whl/cpu\npip install transformers\n```\n\nThe first Transformers run downloads model files (~500 MB for gpt2) into the Hugging Face cache (`~/.cache/huggingface`).',codeExamples:[{id:`hf-inference`,title:`inference_pipeline.py — tokenize, generate, decode`,language:`python`,code:`import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

model_id = "gpt2"                                    # small base model, CPU friendly
tok = AutoTokenizer.from_pretrained(model_id)
model = AutoModelForCausalLM.from_pretrained(model_id)
model.eval()                                         # inference mode (disables dropout)

prompt = "How do I restart nginx on Ubuntu?"
inputs = tok(prompt, return_tensors="pt")            # 1. pre-process: text -> token IDs
print("input tokens:", inputs["input_ids"].shape[1])

with torch.no_grad():                                # 2. execute: no gradients needed
    out = model.generate(
        **inputs,
        max_new_tokens=40,
        do_sample=True, temperature=0.7, top_p=0.9,  # 3. sampling parameters
        pad_token_id=tok.eos_token_id,
    )

new_tokens = out[0, inputs["input_ids"].shape[1]:]
text = tok.decode(new_tokens, skip_special_tokens=True)   # 4. post-process
print(repr(text))`,walkthrough:[{lines:`1-2`,text:"Transformers provides `Auto*` classes that load the right architecture and tokenizer from a model ID on the Hugging Face Hub."},{lines:`4-6`,text:`Download (first time) and load the tokenizer and model weights. gpt2 is a 2019 *base* model — good for showing mechanics, not quality.`},{lines:`7`,text:"`eval()` switches layers such as dropout to inference behaviour."},{lines:`9-11`,text:`Tokenize the prompt into a tensor of IDs with a batch dimension; print the token count.`},{lines:`13`,text:"`no_grad()` avoids building the autograd graph, saving memory and time."},{lines:`14-19`,text:"`generate` runs prefill and the decode loop with a KV cache internally. `max_new_tokens` bounds cost; sampling parameters control randomness. gpt2 has no pad token, so we reuse EOS."},{lines:`21-22`,text:`Slice off the prompt tokens and decode only the new ones back to text.`},{lines:`23`,text:`Expect rambling continuation rather than a clean answer (one verified run produced "The first thing you should do is to download nginx from https://nginx.org. The nginx package manager will look for…" — fluent, partly wrong): a base model continues text — exactly the gap SFT and RLHF close.`}],runNote:'Requires `torch` and `transformers`; downloads ~500 MB on first run. For a chat model use an instruct model and `tok.apply_chat_template(messages, add_generation_prompt=True, return_tensors="pt")`.'},{id:`loss-mask`,title:`sft_loss_mask.py — train only on the assistant's tokens`,language:`python`,code:`import torch
import torch.nn.functional as F

vocab, seq = 10, 8
torch.manual_seed(0)
logits = torch.randn(1, seq, vocab)                  # model output for 8 positions

# Token IDs of: [user prompt (4 tokens)] [assistant answer (4 tokens)]
targets = torch.tensor([[3, 1, 4, 1, 5, 9, 2, 6]])
labels = targets.clone()
labels[0, :4] = -100                                 # mask the user part

full = F.cross_entropy(logits.view(-1, vocab), targets.view(-1))
masked = F.cross_entropy(logits.view(-1, vocab), labels.view(-1), ignore_index=-100)
print(f"loss on all tokens:       {full:.3f}")
print(f"loss on assistant tokens: {masked:.3f}")`,walkthrough:[{lines:`4-6`,text:`Fake model output: logits for each of 8 positions over a 10-token vocabulary.`},{lines:`9`,text:`The target token at each position. The first four belong to the user turn, the last four to the assistant answer.`},{lines:`10-11`,text:`Copy the targets and set user positions to −100, the conventional "ignore" label in PyTorch and Hugging Face.`},{lines:`13`,text:`Cross-entropy over all positions: what pretraining does.`},{lines:`14`,text:"With `ignore_index=-100`, masked positions contribute nothing to the loss or the gradients — what SFT does."},{lines:`15-16`,text:`Verified output: 2.115 on all tokens vs 1.527 on assistant tokens. The two losses differ: only the assistant tokens shape the model in SFT. (Real training also shifts labels by one position so each position predicts the next token; Transformers models do that internally.)`}]},{id:`lora`,title:`lora_layer.py — a minimal LoRA adapter`,language:`python`,code:`import torch
from torch import nn

class LoRALinear(nn.Module):
    def __init__(self, base: nn.Linear, r: int = 8, alpha: int = 16):
        super().__init__()
        self.base = base
        for p in self.base.parameters():
            p.requires_grad = False                  # freeze original weights
        self.A = nn.Parameter(torch.randn(r, base.in_features) * 0.01)
        self.B = nn.Parameter(torch.zeros(base.out_features, r))
        self.scale = alpha / r

    def forward(self, x):
        return self.base(x) + (x @ self.A.T @ self.B.T) * self.scale

base = nn.Linear(4096, 4096)                         # one projection in a 7B-class model
lora = LoRALinear(base, r=8)
trainable = sum(p.numel() for p in lora.parameters() if p.requires_grad)
total = sum(p.numel() for p in lora.parameters())
print(f"trainable {trainable:,} of {total:,} ({100 * trainable / total:.2f}%)")

x = torch.randn(2, 4096)
assert torch.allclose(lora(x), base(x))              # B starts at zero: no change yet`,walkthrough:[{lines:`4-9`,text:`Wrap an existing linear layer and freeze its parameters so the optimiser never updates them.`},{lines:`10-11`,text:`Two small matrices: A (r × in) and B (out × r). Their product B·A has the full layer's shape but rank at most r.`},{lines:`11`,text:`B starts at zero, so at initialisation the adapter adds nothing and the model behaves exactly like the base model.`},{lines:`12`,text:`A scaling factor (alpha / r) controls the adapter's strength, as in the LoRA paper.`},{lines:`14-15`,text:`Output = frozen base output + low-rank update. Only A and B receive gradients.`},{lines:`17-21`,text:`For a 4096×4096 layer, LoRA with r=8 trains 65,536 parameters instead of ~16.8 million — about 0.39%.`},{lines:`23-24`,text:`Sanity check: before any training the wrapped layer gives identical outputs.`}],runNote:"In practice use the Hugging Face PEFT library (`peft.LoraConfig`) instead of hand-written adapters; this example shows the mechanism."}],exercises:[{title:`Base vs instruct`,level:`beginner`,task:"Run `inference_pipeline.py` three times with gpt2. Then (if you have ~2 GB disk and patience) run a small instruct model such as `Qwen/Qwen2.5-0.5B-Instruct` with `apply_chat_template`. Describe the difference in behaviour and relate it to SFT.",solution:`gpt2 continues the text (often more questions or unrelated prose); the instruct model answers in assistant format. The instruct model saw SFT/preference data that rewards answering the user, the base model only saw raw text.`},{title:`Fine-tune or RAG?`,level:`intermediate`,task:`For each scenario decide: prompt engineering, RAG, fine-tuning, or a combination — and justify: (a) answer questions about internal runbooks that change weekly; (b) always output a specific JSON incident schema; (c) reduce cost by replacing a large model on a high-volume classification task; (d) write in your company's brand voice.`,solution:`(a) RAG — knowledge changes and needs citations. (b) Structured outputs / schema validation first (Day 17); fine-tune only if still unreliable. (c) Fine-tune a small model (distillation from the large model's labels). (d) Prompting with examples first; fine-tuning if consistency is still insufficient.`},{title:`Size a fine-tuning job`,level:`advanced`,task:`Estimate GPU memory for (a) full fine-tuning of an 8B model with Adam in mixed precision (~16 bytes/parameter excluding activations) and (b) QLoRA on the same model (4-bit base ≈ 0.5 bytes/parameter + adapters + activations). Which fits on a single 24 GB GPU?`,solution:`(a) ≈ 8e9 × 16 B ≈ 128 GB — needs several large GPUs or sharding (FSDP/ZeRO). (b) ≈ 4–5 GB for weights plus a few GB for adapters, optimiser state of adapters and activations — fits on 24 GB, which is why QLoRA made fine-tuning accessible.`}],commonMistakes:[`Fine-tuning to "teach facts" that change; use retrieval for knowledge and fine-tuning for behaviour/format.`,`Using the wrong chat template at inference time after fine-tuning, causing degraded or bizarre outputs.`,`Fine-tuning on a small, narrow dataset for too long, causing catastrophic forgetting of general abilities.`,`Skipping a held-out evaluation set for fine-tuning; you cannot tell whether the tuned model is actually better.`,`Sizing inference hardware with training numbers (or the reverse) — they have very different memory profiles.`,`Leaking evaluation or test data into fine-tuning data, producing inflated results.`],industryUseCases:[`**Model platform teams** run fine-tuning pipelines (data validation → LoRA training → evaluation gates → adapter registry) as internal services.`,`**Multi-tenant serving** loads one base model and swaps LoRA adapters per customer (supported by servers such as vLLM).`,`**Distillation**: a large model labels data; a small fine-tuned model serves production traffic cheaply.`,`**Regulated industries** keep full lineage: which data, which base checkpoint, which hyperparameters produced each deployed model version.`],interviewQuestions:[{question:`Describe the stages used to build a modern chat LLM.`,answer:`Pretraining on huge unlabelled corpora with next-token prediction yields a base model. Supervised fine-tuning on instruction–response conversations teaches the assistant format. Preference tuning (RLHF with a reward model, or DPO directly on preference pairs) aligns outputs with human preferences for helpfulness and safety. The result is evaluated and released; customers may further fine-tune with methods like LoRA.`},{question:`What is LoRA and why is it popular?`,answer:`LoRA freezes the pretrained weights and learns a low-rank update (two small matrices) for selected layers. It cuts trainable parameters and optimiser memory by orders of magnitude, produces small adapter files, avoids catastrophic changes to the base model, and allows serving many adapters on one base model.`},{question:`When would you choose RAG over fine-tuning?`,answer:`When the requirement is access to specific, private or frequently changing knowledge with traceable sources. RAG updates instantly by re-indexing documents and supports citations; fine-tuning bakes behaviour into weights and is better for format, style, or narrow task specialisation.`},{question:`How do the infrastructure requirements of training and inference differ?`,answer:`Training is a long-running batch workload that needs high aggregate compute, fast interconnects, memory for gradients/optimiser state/activations, and checkpointing. Inference is an online service optimised for latency, throughput and cost, bottlenecked by memory bandwidth and KV-cache capacity, needing autoscaling, batching and high availability.`},{question:`What is the purpose of the KL penalty in RLHF?`,answer:`It keeps the optimised policy close to the reference (SFT) model, preventing it from drifting into degenerate outputs that exploit weaknesses of the reward model ("reward hacking") while still improving on preferences.`}],checkpoint:[`What data and objective are used in pretraining, SFT and DPO?`,`Why are user tokens masked in SFT?`,`How many trainable parameters does LoRA with rank r add to a d×d layer?`,`List the four steps of an inference pipeline.`,`Give one case for fine-tuning and one for RAG.`],summary:[`Pretraining (next-token, huge data) → base model; SFT (instruction pairs, masked loss) → assistant; RLHF/DPO (preferences) → aligned model.`,`Fine-tune for behaviour, format and cost; use RAG for changing or private knowledge.`,`LoRA/QLoRA make fine-tuning cheap by training small low-rank adapters on frozen (possibly quantized) weights.`,`Inference pipeline: chat template + tokenize → prefill/decode → sample → detokenize → validate → log.`,`Training is compute- and memory-heavy batch work; inference is a latency-sensitive, bandwidth-bound service.`],resources:[{title:`Hugging Face Transformers — LLM inference / generation`,url:`https://huggingface.co/docs/transformers/llm_tutorial`},{title:`Hugging Face Transformers — Chat templates`,url:`https://huggingface.co/docs/transformers/chat_templating`},{title:`Hugging Face PEFT documentation (LoRA)`,url:`https://huggingface.co/docs/peft/index`},{title:`LoRA: Low-Rank Adaptation of Large Language Models`,url:`https://arxiv.org/abs/2106.09685`},{title:`Direct Preference Optimization (Rafailov et al.)`,url:`https://arxiv.org/abs/2305.18290`},{title:`Training language models to follow instructions with human feedback (InstructGPT)`,url:`https://arxiv.org/abs/2203.02155`}],versionNotes:["Transformers APIs evolve quickly (e.g. generation config options, chat template handling); check the docs for your installed version with `pip show transformers`.",`Hosted fine-tuning availability and supported models differ between providers and change frequently.`]};export{e as default};