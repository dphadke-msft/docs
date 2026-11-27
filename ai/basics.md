# AI Fundamentals: Tokens, Models, Training, Inference and the Hardware That Runs Them

*Last updated: November 27, 2026.*

Start here to follow the path from tokens to model behavior and its implications for platform engineers.

Related pages: [Hardware and scaling](hardware-and-scaling.md), [Models](models.md), [Quality and agents](quality-and-agents.md).

## Contents

- [1. Introduction and scope](#1-introduction-and-scope)
- [2. A short chronicle of AI](#2-a-short-chronicle-of-ai)
  - [2.1 Foundations (1943 to 1969)](#21-foundations-1943-to-1969)
  - [2.2 Symbolic AI, backpropagation and the long middle (1970 to 2005)](#22-symbolic-ai-backpropagation-and-the-long-middle-1970-to-2005)
  - [2.3 The deep learning era (2006 to 2016)](#23-the-deep-learning-era-2006-to-2016)
  - [2.4 Transformers and scale (2017 to 2022)](#24-transformers-and-scale-2017-to-2022)
  - [2.5 The generative AI build-out (2023 to 2026)](#25-the-generative-ai-build-out-2023-to-2026)
- [3. Tokens: turning language into numbers](#3-tokens-turning-language-into-numbers)
  - [3.1 Tokenization](#31-tokenization)
  - [3.2 Embeddings](#32-embeddings)
  - [3.3 Next-token prediction](#33-next-token-prediction)
- [4. Models: the transformer and its variants](#4-models-the-transformer-and-its-variants)
  - [4.1 Neural networks as function approximators](#41-neural-networks-as-function-approximators)
  - [4.2 Attention](#42-attention)
  - [4.3 The transformer block](#43-the-transformer-block)
  - [4.4 Parameters, FLOPs and model families](#44-parameters-flops-and-model-families)
  - [4.5 Beyond dense attention: state-space models, hybrids and multimodal inputs](#45-beyond-dense-attention-state-space-models-hybrids-and-multimodal-inputs)
- [5. Training](#5-training)
  - [5.1 The objective: cross-entropy](#51-the-objective-cross-entropy)
  - [5.2 Backpropagation and optimization](#52-backpropagation-and-optimization)
  - [5.3 Memory footprint of training](#53-memory-footprint-of-training)
  - [5.4 Scaling laws and compute-optimal training](#54-scaling-laws-and-compute-optimal-training)
  - [5.5 The training pipeline](#55-the-training-pipeline)
  - [5.6 Synthetic data and distillation](#56-synthetic-data-and-distillation)
- [6. Inference](#6-inference)
  - [6.1 Prefill and decode](#61-prefill-and-decode)
  - [6.2 The KV cache](#62-the-kv-cache)
  - [6.3 Batching and arithmetic intensity](#63-batching-and-arithmetic-intensity)
  - [6.4 Sampling and decoding strategies](#64-sampling-and-decoding-strategies)
  - [6.5 Making inference cheaper](#65-making-inference-cheaper)
  - [6.6 Faster decoding, disaggregated serving and structured output](#66-faster-decoding-disaggregated-serving-and-structured-output)
- [7. Numerical precision](#7-numerical-precision)
- [13. Reasoning models and test-time compute](#13-reasoning-models-and-test-time-compute)
- [15. Safety, security and alignment](#15-safety-security-and-alignment)
- [17. Implications for platform and firmware engineering](#17-implications-for-platform-and-firmware-engineering)
- [18. Conclusion](#18-conclusion)
- [Appendix A. Worked examples](#appendix-a-worked-examples)
- [Appendix B. Glossary](#appendix-b-glossary)
- [References](#references)

## 1. Introduction and scope

This guide explains the fundamentals of modern AI from the bottom up, with enough mathematics to make the engineering trade-offs legible. It is written for engineers who build platforms, firmware, and infrastructure, and who need a working model of what the accelerators in their racks are actually doing. Its thesis is that an LLM is one very large function, and that almost every engineering problem around it, from training to serving to choosing a model, comes down to moving data to and between matrix units and keeping the result trustworthy. The rack, not the chip, is now the computer, so its power delivery, cooling, telemetry, security, and reliability firmware directly set AI throughput and correctness.

In brief, a large language model (LLM) is a differentiable function that maps a sequence of tokens to a probability distribution over the next token. Training fits that function by gradient descent at about 6 FLOPs per parameter per token: a 70B model trained on 15 trillion tokens needs ≈ 6.3 × 10²⁴ FLOPs, or 22–23 days on 8,192 H100 GPUs at 40% utilization. Inference splits into compute-bound prefill (processing the prompt) and memory-bandwidth-bound decode (generating the answer token by token). Because arithmetic has outgrown memory and interconnect bandwidth, performance is now governed by data movement, power, and cooling, and systems scale both up (larger NVLink or ICI domains) and out (RDMA networks with data, tensor, pipeline, and expert parallelism). Finally, output quality is a property of the whole chain, from training data and prompt format to decoding, quantization, and serving, so choosing and evaluating a model is an engineering decision in its own right.

**Learning path.** Start with the fundamentals, then follow the question you need to answer. Section numbers run across all four pages; gaps in a page's contents point to material on a companion page.

| Page | Read it when you want to… |
|---|---|
| [Basics](#3-tokens-turning-language-into-numbers) | Follow a token through training and inference (sections 1–7), then see how reasoning and safety change the picture (13 and 15). |
| [Hardware and scaling](hardware-and-scaling.md) | Size a system, find its bottleneck, and estimate what it costs to serve a request (8–10 and 16). |
| [Models](models.md) | Decide what to host yourself and what to buy as a service (11); use [Appendix C](models.md#appendix-c-evaluation-of-frontier-and-open-weight-models) to build a shortlist. |
| [Quality and agents](quality-and-agents.md) | Diagnose a wrong answer, evaluate an application, or design a tool-using workflow (12 and 14). |

Return to [platform and firmware implications](#17-implications-for-platform-and-firmware-engineering) and the [conclusion](#18-conclusion) to connect those decisions to the rack.

Unless stated otherwise, hardware figures are vendor-published peak numbers. Peak numbers are upper bounds; delivered performance is usually 30% to 60% of peak for well-tuned training and can be far lower for latency-bound inference. All worked examples in this guide are illustrative calculations, not measurements. Product, model, and benchmark facts are stated as of November 2026 and will date quickly.

## 2. A short chronicle of AI

AI has advanced in waves, each unlocked by a combination of a mathematical idea, enough data, and enough compute. The periods of disappointment ("AI winters") generally came when one of the three was missing.

### 2.1 Foundations (1943 to 1969)

McCulloch and Pitts modeled the neuron as a threshold logic unit (1943), Shannon's information theory (1948) supplied the entropy and bits still used to score language models, and the 1956 Dartmouth workshop named the field. Rosenblatt's perceptron (1958) was the first trainable network built in hardware, but Minsky and Papert (1969) showed that a single layer cannot represent functions such as XOR, and funding shifted toward symbolic AI.

### 2.2 Symbolic AI, backpropagation and the long middle (1970 to 2005)

Expert systems dominated the 1970s and 1980s and proved brittle, contributing to the second AI winter. Meanwhile, neural-network methods matured: backpropagation was popularized in 1986 [4], the universal approximation theorem (1989) showed that networks are expressive enough in principle, LeCun's convolutional networks (1989) and the LSTM (1997) made vision and sequence models practical, and Bengio's neural language model (2003) learned word embeddings jointly with next-word prediction.

### 2.3 The deep learning era (2006 to 2016)

Deep learning took off when data, hardware, and method converged: [CUDA](hardware-and-scaling.md#81-why-ai-needs-accelerators) (2007) made NVIDIA GPUs easier to program for general-purpose computation, ImageNet (2009) supplied labeled data at scale, and AlexNet (2012) [5] won the ImageNet challenge by a wide margin on two consumer GPUs. Word embeddings, sequence-to-sequence models, attention, the Adam optimizer, and residual networks followed by 2015, the year Google deployed its first TPU for inference.

### 2.4 Transformers and scale (2017 to 2022)

The transformer (2017) [1] replaced recurrence with attention, which parallelizes well on matrix hardware such as the V100's new Tensor Cores. GPT and BERT (2018) established pre-training followed by adaptation, GPT-3 (2020) and the Kaplan scaling laws [2] showed capability rising predictably with scale, and Megatron-LM and ZeRO (2019) made model-parallel training practical. In 2022, Chinchilla [3] corrected the scaling laws, FlashAttention made attention I/O-aware [8], and reinforcement learning from human feedback (RLHF) [10] turned language models into the instruction followers behind ChatGPT.

### 2.5 The generative AI build-out (2023 to 2026)

From 2023, GPT-4 and open-weight models such as Llama brought LLMs into wider use. Serving systems began paging the key/value (KV) cache, which stores attention keys and values so the model can reuse work from earlier tokens [9]. Mixture-of-experts (MoE) models took a different route to efficiency: each token uses only a subset of the experts. From 2024, reasoning models began spending more compute per answer, increasing inference's share of total compute.

Hardware moved to rack scale: GB200 NVL72 joins 72 GPUs in one liquid-cooled NVLink domain, Google's Ironwood TPU reached general availability in March 2026, and by the fourth quarter of 2026 the first Vera Rubin NVL72 systems were becoming generally available.

| **Year** | **Milestone** | **Why it mattered** |
|----|----|----|
| 1943 | McCulloch-Pitts neuron | First mathematical model of a neuron as a logic unit |
| 1948 | Shannon's information theory | Entropy and bits; the basis of cross-entropy loss and perplexity |
| 1950 | Turing, "Computing Machinery and Intelligence" | Framed the question of machine intelligence |
| 1956 | Dartmouth workshop | Coined the term "artificial intelligence" |
| 1958 | Rosenblatt's perceptron | First trainable neural network, built in hardware |
| 1969 | Minsky and Papert, "Perceptrons" | Exposed single-layer limits; contributed to the first AI winter |
| 1986 | Backpropagation popularized | Made multi-layer networks trainable |
| 1989 | Universal approximation theorem; LeCun's CNN | Theoretical expressiveness; practical convolutional networks |
| 1997 | LSTM | Long-range memory in recurrent networks |
| 2003 | Neural probabilistic language model | Learned embeddings plus next-word prediction |
| 2007 | CUDA | Easier general-purpose programming on NVIDIA GPUs |
| 2009 | ImageNet | Large labeled dataset for benchmarking |
| 2012 | AlexNet | GPU-trained deep CNN wins ImageNet; deep learning era begins |
| 2014 | Seq2seq, attention, Adam | Core building blocks of modern language models |
| 2015 | ResNet; first TPU deployed | Very deep networks; first AI-specific datacenter ASIC |
| 2017 | Transformer; V100 Tensor Cores | Parallel attention architecture meets matrix hardware |
| 2018 | GPT, BERT | Pre-train then adapt becomes the dominant paradigm |
| 2020 | GPT-3; scaling laws; A100 | Capability as a predictable function of scale |
| 2022 | Chinchilla; FlashAttention; RLHF; ChatGPT | Compute-optimal training, efficient attention, mass adoption |
| 2023 | GPT-4; open-weight models; paged KV cache; MoE | LLMs become a platform; serving efficiency matters |
| 2024 | Reasoning models; Blackwell announced | Test-time compute; rack-scale NVLink domains |
| 2025 | GB200 NVL72 deployments; Ironwood unveiled | Rack and pod become the unit of compute |
| 2026 | Ironwood GA; Vera Rubin ramp | Fourth-generation high-bandwidth memory (HBM4), 9,216-chip TPU superpods, agentic inference at scale |

## 3. Tokens: turning language into numbers

### 3.1 Tokenization

Neural networks operate on numbers, so text must first be split into discrete units called tokens and each token mapped to an integer ID from a fixed vocabulary. Character-level tokenization produces very long sequences; word-level tokenization cannot handle rare or new words. Modern models use subword tokenization, which sits between the two.

The most common algorithm is *byte-pair encoding* (BPE). Training starts from individual bytes (256 symbols, so any input can be encoded) and repeatedly merges the most frequent adjacent pair into a new symbol until the vocabulary reaches a target size, typically 32,000 to 256,000 entries. Frequent words become single tokens, while rare words decompose into several pieces. Related methods include WordPiece and the unigram language model used by SentencePiece.

As a rule of thumb, one token is about three-quarters of an English word, or about four characters. Code, non-Latin scripts, and numbers usually need more tokens per character. This matters operationally: context limits, latency, and pricing are all measured in tokens, and a tokenizer that is inefficient for a language makes every downstream cost higher for that language.

### 3.2 Embeddings

Each token ID indexes a row of an *embedding matrix* `W_E` of shape `|V| × d`, where `|V|` is the vocabulary size and `d` is the model width (e.g., 4,096 or 8,192). The result is a d-dimensional vector. Embeddings are learned during training, so tokens used in similar contexts end up near each other in the vector space. The same idea, learned dense vectors, is what makes semantic search and retrieval-augmented generation (RAG) work.

Because attention by itself is order-agnostic, position must be injected. The original transformer added fixed sinusoidal position vectors. Most current models use rotary position embeddings (RoPE), which rotate pairs of query and key dimensions by an angle proportional to position, so that the dot product between two tokens depends on their relative distance. Extending a model's context window largely comes down to how RoPE frequencies are scaled.

### 3.3 Next-token prediction

An *autoregressive* language model factorizes the probability of a sequence with the chain rule of probability:

```text
P(x1, ..., xT) = P(x1) × P(x2 | x1) × ... × P(xT | x1, ..., xT-1)
```

The model only ever learns one thing: given a prefix, output a probability distribution over the next token. The final hidden vector `h` is projected to `|V|` logits `z = W_U·h`, where `W_U` is the output (unembedding) matrix, and the softmax function turns them into probabilities, `p_i = exp(z_i) / Σ_j exp(z_j)`. Generation repeats this step, appending one sampled token at a time.

## 4. Models: the transformer and its variants

### 4.1 Neural networks as function approximators

A neural network is a composition of parameterized functions. A single layer computes `y = σ(W·x + b)`, where `W` is a weight matrix, `b` a bias vector, and `σ` a non-linear activation such as ReLU or GELU. Without the non-linearity, any stack of layers would collapse into one linear map. With it, deep networks can represent highly complex functions, and the universal approximation theorem guarantees that sufficiently wide networks can approximate any continuous function. What the theorem does not guarantee is that gradient descent will find good weights or that the result will generalize; those are empirical properties that scale has largely delivered.

### 4.2 Attention

The core operation of a transformer is *scaled dot-product attention*. Each token's vector is projected into three vectors: a query (what this token is looking for), a key (what it offers) and a value (what it contributes). For a sequence stacked into matrices Q, K, and V:

```text
Attention(Q, K, V) = softmax(Q·Kᵀ / √d_k + M) · V
```

`Q·Kᵀ` is an `n × n` matrix of similarity scores between every pair of tokens. Dividing by `√d_k` keeps the scores in a range where softmax gradients do not vanish. `M` is a causal mask that sets scores for future positions to minus infinity, so a token can only attend to earlier tokens. The softmax turns each row into weights that sum to one, and multiplying by `V` produces a weighted mix of value vectors.

Multi-head attention runs `n_h` attention operations in parallel on lower-dimensional projections and concatenates the results, letting different heads specialize (syntax, coreference, copying, etc.). Grouped-query attention (GQA) shares each key/value head among several query heads, which cuts the memory needed to cache keys and values during inference by the grouping factor with little quality loss; multi-query attention is the extreme case with a single shared key/value head.

The cost of attention grows with the square of sequence length n, in both compute and (naively) memory. FlashAttention removes the memory problem by computing attention in tiles that stay in on-chip SRAM and never materializing the full n × n matrix; the quadratic compute remains, which is why very long contexts are still expensive.

### 4.3 The transformer block

A decoder-only transformer, the architecture behind essentially all current LLMs, is a stack of L identical blocks. Each block applies, with a residual connection around each step:

1.  Normalization (usually RMSNorm), then multi-head or grouped-query self-attention.

2.  Normalization, then a position-wise feed-forward network (FFN), usually a gated variant such as SwiGLU that expands the width by a factor of ≈ 3–4 and projects back.

The *residual stream*, the running vector for each token that every block reads from and adds to, is what makes stacks of 80 or more layers trainable. With a gated FFN and grouped-query attention, about 80% of a block's parameters sit in the FFN layers (≈ 82% for the 70B configuration used in this page) and the rest in attention projections; with full multi-head attention and a plain 4× FFN the split is closer to two-thirds and one-third. Both are matrix multiplications, which is why the transformer maps so well onto matrix hardware.

### 4.4 Parameters, FLOPs and model families

For a dense decoder-only model with `N` non-embedding parameters, a forward pass costs ≈ `2N` FLOPs per token (one multiply and one add per weight), plus an attention term of ≈ `2·L·n·d` that grows with the context length `n`. For a 70-billion-parameter model with 80 layers and width 8,192, the attention term at a 128K-token context is ≈ 1.7 × 10¹¹ FLOPs per token, slightly more than the 1.4 × 10¹¹ from the weights. At short contexts, the weight term dominates; at long contexts, attention does.

*Mixture-of-experts* (MoE) models replace each FFN with many expert FFNs and a small router that sends each token to the top-k experts (commonly 2 to 8 out of 64 to 256). Total parameters can be very large, while active parameters per token, which set the FLOPs, stay modest. MoE buys capacity cheaply in FLOPs but expensively in memory and communication: all experts must be resident somewhere, and tokens must be shuffled to the devices that hold their experts.

Beyond text, the same blocks process images (vision transformers split an image into patches that act as tokens), audio, and video. Diffusion models, used for image and video generation, learn to reverse a gradual noising process, and increasingly use transformer backbones as well.

### 4.5 Beyond dense attention: state-space models, hybrids and multimodal inputs

Attention keeps a key/value (KV) cache that grows with context length (section [6.2](#62-the-kv-cache)). *State-space models* (SSMs) take a different route: they carry a fixed-size recurrent state that is updated once per token, so memory per sequence does not grow with context. Mamba (Gu and Dao, 2023) [44] makes the state update input-dependent so the model can choose what to keep or forget, and its authors report about 5× higher generation throughput than similarly sized Transformers. Mamba-2 (Dao and Gu, 2024) [45] shows that SSMs and attention are closely related ("state-space duality") and reports a 2–8× faster core layer. *Linear attention* (Katharopoulos et al., 2020) [46] reaches linear instead of quadratic cost in sequence length with kernel feature maps, but it is not equivalent to softmax attention.

In practice most production designs are *hybrids*. Jamba (Lieber et al., 2024) [47] interleaves Transformer and Mamba layers and adds mixture-of-experts in some layers; the authors report support for contexts up to 256K tokens on a single 80 GB GPU. Because attention layers remain, a hybrid still needs their KV cache, so its memory saving depends on the layer mix. For platform sizing, compare weights, recurrent state, residual KV cache, batch size, context length, and quality, not architecture names, and measure on the target hardware.

*Multimodal* models add non-text inputs. A common design connects a pretrained vision encoder to the language model through a projection layer and instruction-tunes the combination (LLaVA, Liu et al., 2023) [48], so images become extra tokens and the encoder adds compute before prefill. Image generation is a separate design choice: latent diffusion (Rombach et al., 2022) [49] repeatedly denoises a compressed image representation, while autoregressive image models predict image tokens one at a time like text. Diffusion has sequential denoising steps and autoregressive generation has sequential token dependencies; neither is faster or smaller in general.

## 5. Training

### 5.1 The objective: cross-entropy

Pre-training minimizes the average negative log-likelihood of the actual next token:

```text
Loss = −(1/T) Σ_t log P_θ(x_t | x_<t)
```

This is the cross-entropy between the data distribution and the model's distribution, measured in nats (or bits with log base 2). Its exponential, `perplexity = exp(Loss)`, can be read as the effective number of equally likely choices the model is hesitating between at each step. A model that drives this loss down on a broad corpus must learn grammar, facts, reasoning patterns, and code structure, because all of them help predict the next token.

### 5.2 Backpropagation and optimization

Gradients of the loss with respect to every parameter are computed by backpropagation: the chain rule applied in reverse through the computation graph. The backward pass costs about twice the forward pass, because for every matrix multiplication it must compute gradients both with respect to the inputs and with respect to the weights. That is the origin of the training rule of thumb:

```text
Training FLOPs ≈ 6 · N · D
```

where N is the parameter count and D the number of training tokens (2N forward plus 4N backward per token).

Parameters are updated by a variant of stochastic gradient descent, θ ← θ − η·g, where η is the learning rate and g the gradient estimated on a mini-batch. Nearly all LLMs use AdamW, which keeps two extra values per parameter (running averages of the gradient and of its square) to give each parameter its own adaptive step size, plus decoupled weight decay. Learning rates are warmed up over the first few thousand steps and then decayed, typically on a cosine or linear schedule. Gradient clipping guards against loss spikes.

### 5.3 Memory footprint of training

Training needs far more memory than weight alone. With mixed precision and AdamW, a common accounting is 16 bytes per parameter: 2 bytes for BF16 weights, 2 for BF16 gradients, and 12 for the FP32 master weights and the two FP32 Adam moments. A 70B model therefore needs `70 × 10⁹ × 16 bytes = 1,120 GB` just for model and optimizer state, before activations, which is far more than any single accelerator holds. Activations, the intermediate values saved for the backward pass, add a term that grows with batch size and sequence length; activation checkpointing trades roughly one extra forward pass of compute for not storing most of them. This memory pressure, more than FLOPs, is what forces sharding across many devices (section [10](hardware-and-scaling.md#10-scaling-vertical-versus-horizontal)).

### 5.4 Scaling laws and compute-optimal training

Kaplan et al. (2020) observed that loss falls as a smooth power law in parameters, data, and compute over many orders of magnitude. Hoffmann et al. (2022), the Chinchilla paper, fitted the form:

```text
L(N, D) = E + A / N^α + B / D^β
```

with fitted values of roughly `E ≈ 1.69`, `A ≈ 406.4`, `B ≈ 410.7`, `α ≈ 0.34`, and `β ≈ 0.28`. E is the irreducible entropy of the data; the other two terms are the penalties for a finite model and finite data. Minimizing L for a fixed compute budget `C ≈ 6ND` gives the well-known heuristic of about 20 training tokens per parameter, so a compute-optimal 70B model would see about 1.4 trillion tokens.

In practice, production models are trained far past that point. Inference cost scales with N, so a smaller model trained on many more tokens (e.g., 15 trillion tokens for a 70B model, \> 10× the Chinchilla ratio) is cheaper to serve for the same quality. The training budget for that example is `6 × 70 × 10⁹ × 15 × 10¹² ≈ 6.3 × 10²⁴` FLOPs. At a peak of 989 dense BF16 TFLOP/s per H100 and 40% model FLOPs utilization (MFU, the share of peak spent on useful model math; section [9.2](hardware-and-scaling.md#92-utilization-metrics)), this takes ≈ 4.4 million GPU-hours, or ≈ 22.5 days on 8,192 GPUs, before allowing for restarts and failures.

### 5.5 The training pipeline

A modern LLM goes through several stages:

1.  Data preparation: crawling, deduplication, quality filtering, toxicity and privacy filtering, mixing of sources (web, code, books, mathematics, multilingual text) and tokenization.

2.  Pre-training on trillions of tokens with the next-token objective, often finishing with a context-extension phase on long documents.

3.  Supervised fine-tuning (SFT) on curated instruction and response pairs.

4.  Preference optimization, via RLHF with a learned reward model and an algorithm such as proximal policy optimization (PPO), or via simpler methods such as direct preference optimization (DPO).

5.  Reinforcement learning with verifiable rewards (unit tests, math checkers, tool outcomes), which since 2024 has been the main lever for reasoning and agentic behavior.

6.  Evaluation, red-teaming, and safety mitigations before release.

Parameter-efficient methods such as LoRA, which train small low-rank adapter matrices instead of the full weights, make domain adaptation affordable on a single node.

### 5.6 Synthetic data and distillation

*Synthetic data* is training data generated by a model instead of collected from people or the web. It is used to fill gaps (code, mathematics, rare languages), to build instruction and reasoning examples at scale, and to raise average quality. *Distillation* trains a smaller student from a larger teacher's outputs or probabilities. The two overlap, but they are not the same: synthetic data does not require a teacher-student relationship, and distillation can use real inputs.

Two published examples show the range. Microsoft's Phi-1 (Gunasekar et al., 2023) [50] is a 1.3B-parameter code model trained on 6B tokens of filtered web data plus 1B tokens of GPT-3.5-generated textbook-style text and exercises, and its authors report 50.6% pass@1 on HumanEval. DeepSeek (2025) [51] generated reasoning data with DeepSeek-R1 and fine-tuned smaller Qwen and Llama models, releasing six dense checkpoints from 1.5B to 70B parameters; the 32B Qwen student scored 72.6% on AIME 2024 in its authors' evaluation. These are results for specific setups, not evidence that synthetic data helps every task.

For infrastructure, a distilled student changes the serving problem (less weight memory, fewer GPUs per replica), while generating, filtering, and verifying teacher data adds training-pipeline work. A student's benchmark score does not establish its accuracy, license suitability, or safety on a specific workload, so it needs the evaluation in section [12.6](quality-and-agents.md#126-measuring-and-controlling-quality).

## 6. Inference

### 6.1 Prefill and decode

Serving a request has two very different phases. In *prefill*, the model processes the entire prompt in one forward pass. All prompt tokens are known, so the work is large, parallel matrix multiplications and the phase is compute-bound. Prefill determines time to first token (TTFT).

In *decode*, the model generates output one token at a time. Each step processes a single new token per sequence but must read every weight from memory. For a 70B model in BF16 that is `70 × 10⁹ × 2 bytes = 140 GB` of weights per step. Even spread across eight H100s with a combined 26.8 TB/s of HBM bandwidth, the upper bound for a single sequence is ≈ 190 tokens per second, and real systems achieve less. Decode is memory-bandwidth-bound, and it determines time per output token (TPOT) and overall throughput.

### 6.2 The KV cache

To avoid recomputing attention over the whole prefix at every step, the server caches each layer's key and value vectors for every token already processed. The size per token is:

```text
KV bytes per token = 2 × layers × KV heads × head dimension × bytes per element
```

For a 70B-class model with 80 layers, 8 KV heads (grouped-query attention), head dimension 128, and BF16 storage: `2 × 80 × 8 × 128 × 2 = 327,680 bytes` ≈ 0.33 MB per token, or ≈ 43 GB for a single 128K-token context. With full multi-head attention (64 KV heads), the same context would need about 344 GB. Thirty-two concurrent users at 128K context would need about 1.4 TB of KV cache with GQA. KV-cache capacity, not weights, often limits how many users a server can hold, which is why HBM capacity, KV-cache quantization, paged allocation (vLLM's PagedAttention), prefix caching, and KV offload to CPU memory or SSD are central to serving design.

### 6.3 Batching and arithmetic intensity

The way to make decode efficient is *batching*: process many sequences in the same step, so each weight read from HBM is reused across the batch. For BF16 weights, a decode step at batch size B performs about 2B FLOPs per 2 bytes of weights read, an arithmetic intensity (FLOPs per byte moved; the roofline model in section [9.1](hardware-and-scaling.md#91-the-roofline-model) formalizes this) of about B FLOPs per byte. An H100 needs about 295 FLOPs per byte (989 TFLOP/s ÷ 3.35 TB/s) to be compute-bound, so decode only approaches the compute roof at batch sizes in the hundreds, and the KV-cache reads (which do not amortize across the batch) push the requirement higher still. Continuous (in-flight) batching admits and retires sequences at every step rather than waiting for a whole batch to finish, keeping the batch full.

### 6.4 Sampling and decoding strategies

The model outputs a distribution; a sampler chooses the token. *Greedy decoding* takes the most likely token. *Temperature* τ divides logits before the softmax, sharpening (τ \< 1) or flattening (τ \> 1) the distribution. Top-k and top-p (nucleus) sampling restrict choice to the most likely tokens. Constrained decoding masks tokens that would violate a grammar, which is how structured JSON output is enforced.

### 6.5 Making inference cheaper

| **Technique** | **What it does** | **Main benefit** |
|----|----|----|
| Quantization (FP8, INT8, FP4, INT4; formats in section [7](#7-numerical-precision)) | Stores weights, and sometimes activations and KV cache, in fewer bits | Fewer bytes per step; more capacity; faster decode |
| Grouped-query attention | Shares KV heads across query heads | Smaller KV cache |
| Paged KV cache and prefix caching | Allocates cache in blocks; reuses shared prompt prefixes | Higher concurrency; lower TTFT for repeated prefixes |
| Continuous batching | Adds and removes sequences at every step | Higher utilization |
| Speculative decoding | A small draft model proposes several tokens; the large model verifies them in one pass | Lower latency with unchanged output distribution |
| Distillation | Trains a small model to imitate a large one | Smaller model to serve |
| Disaggregated prefill and decode | Runs the two phases on separate pools of hardware | Each pool tuned to its bottleneck |
| Mixture of experts | Activates a fraction of parameters per token | Fewer FLOPs per token |

Reasoning and agentic workloads change the economics further. A model that "thinks" for thousands of tokens before answering, or that runs many tool-calling steps, multiplies decode work per user request. This is why the industry's emphasis has moved toward decode throughput, long-context efficiency, and KV-cache capacity.

### 6.6 Faster decoding, disaggregated serving and structured output

Decode is memory-bound (section [6.1](#61-prefill-and-decode)), so two techniques attack it directly.

*Speculative decoding* uses a small draft model to propose several tokens and the large model to verify them in one forward pass, accepting the longest correct prefix. With the right acceptance rule the output distribution is unchanged. Leviathan et al. (2023) [52] report 2–3× acceleration on T5-XXL, and EAGLE (Li et al., 2024) [53] reports 2.7–3.5× lower latency for LLaMA2-Chat 70B; Medusa (Cai et al., 2024) [54] instead adds extra prediction heads to the model itself. Gains depend on the acceptance rate, batch size, and hardware: at large batch sizes the accelerator is no longer idle during decode and the benefit shrinks.

*Prefill/decode disaggregation* runs the compute-bound prefill phase and the bandwidth-bound decode phase on separate pools of accelerators, so each pool can use its own parallelism and be sized for its own latency target. DistServe (Zhong et al., 2024) [55] reports higher goodput under per-phase latency objectives, and Mooncake (Qin et al., 2024) [56] builds a KV-cache-centric scheduler and storage layer around the same split. The cost is moving the KV cache between pools, which makes the scale-up and scale-out network (section [10](hardware-and-scaling.md#10-scaling-vertical-versus-horizontal)) part of the serving design. The vLLM documentation marks its disaggregated-prefill feature as experimental and states that it does not improve throughput by itself [57]; its stated purpose is tuning time to first token and inter-token latency separately.

*Structured (constrained) decoding* masks the next-token choices at each step so that the output must match a JSON Schema, regular expression, choice list, or grammar. It makes tool calls and machine-readable output parse reliably (section [14](quality-and-agents.md#14-agents-tools-and-context-engineering)). Valid structure does not prove that the content is correct or that the action is authorized.

## 7. Numerical precision

Deep learning tolerates low precision remarkably well, because training is a noisy statistical process and inference only needs the top choices to stay in the same order. Every halving of bits halves memory traffic and at least doubles peak math throughput per unit area (on Rubin, dense FP8 is roughly 4× BF16, because vendors now spend most new silicon on low precision), so precision is one of the strongest performance levers available.

| **Format** | **Sign / exponent / mantissa bits** | **Typical use** |
|----|----|----|
| FP32 | 1 / 8 / 23 | Master weights, optimizer state, reductions |
| TF32 | 1 / 8 / 10 | Tensor-core math on FP32 inputs |
| FP16 | 1 / 5 / 10 | Older mixed-precision training; needs loss scaling |
| BF16 | 1 / 8 / 7 | Default training and inference format; FP32 range, no loss scaling |
| FP8 E4M3 | 1 / 4 / 3 | Forward-pass weights and activations; inference |
| FP8 E5M2 | 1 / 5 / 2 | Gradients, which need more range |
| FP4 E2M1 (MXFP4, NVFP4) | 1 / 2 / 1 | Inference and, increasingly, training, with per-block scale factors |
| INT8 / INT4 | Integer with scale | Weight-only and activation quantization for inference |

BF16 was popularized by Google's TPU v2 because it keeps FP32's exponent range, which avoids overflow and underflow without the loss-scaling tricks that FP16 needs. FP8 and FP4 work only with scaling: a tensor, or a small block of values within it, is stored with a shared scale factor so the narrow format covers the right range. Microscaling (MX) formats share one scale per block of 32 values; NVIDIA's NVFP4 uses smaller 16-value blocks with an FP8 scale for finer-grained accuracy. Accumulation inside tensor cores is still performed at higher precision, typically FP32.

## 13. Reasoning models and test-time compute

Classic scaling spends compute at training time. *Reasoning models* also spend it at inference time: before the visible answer they generate a long chain of intermediate tokens (a "chain of thought") in which they plan, try approaches, check results, and backtrack. OpenAI described its o1 models [59] as trained to spend more time thinking before answering, and reported large gains on competition mathematics (83% on a qualifying exam for the International Mathematical Olympiad for a later model update, against 13% for GPT-4o). DeepSeek-R1-Zero showed that reinforcement learning with verifiable rewards, with no supervised fine-tuning first, is enough to elicit this behavior (section [5.5](#55-the-training-pipeline)); the full DeepSeek-R1 added cold-start data and multistage training and reported 79.8% pass@1 on AIME 2024.

Snell et al. (2024) [58] studied how to spend a fixed inference budget, using verifier-guided search and adaptive revision. Their compute-optimal allocation improved efficiency by more than 4× over a best-of-N baseline, and the best strategy depended on problem difficulty: easy prompts gain little from extra thinking, hard ones gain more. This is a second scaling axis: quality rises with thinking tokens as well as with parameters and training tokens.

The platform consequence is that cost moves into decode. Hidden reasoning tokens are billed as output tokens [69], they occupy the KV cache while they are generated, and they lengthen the time to the final answer even when that answer is short. A request that previously produced a few hundred tokens can now produce many thousands, so the memory-bandwidth limits of section [6.1](#61-prefill-and-decode) and the capacity limits of section [6.2](#62-the-kv-cache) bind earlier. Vendors expose controls for this, such as a thinking-token budget or an effort level, and the names and semantics differ by model. Measure actual token usage and completion quality for the workload rather than assuming a fixed multiplier. Reasoning also does not remove the failure modes of section [12.5](quality-and-agents.md#125-degradation-modes): a long chain can be fluent and still wrong, and a verifier or test is still the dependable check.

## 15. Safety, security and alignment

*Alignment* methods shape what a model tries to do. Reinforcement learning from human feedback (RLHF; section [5.5](#55-the-training-pipeline)) trains on human rankings of outputs (Ouyang et al., 2022) [65]. Constitutional AI (Bai et al., 2022) [66] instead has the model critique and revise its own outputs against written principles, then trains on AI-generated preferences. Neither method makes a model immune to misuse or manipulation, so deployments add defenses around the model.

Two attack classes matter most. A *jailbreak* tries to get a model to ignore its safety behavior. *Prompt injection* tries to redirect the application: in *direct* injection the attacker writes the prompt, and in *indirect* injection the instructions arrive inside content the model reads, such as a web page, a document, an email, or a tool result. The OWASP Top 10 for LLM Applications (2025) lists prompt injection as LLM01 [63] and excessive agency (a model given too much functionality, permission, or autonomy) [64] as LLM06. A model cannot reliably tell instructions from data in its own context, so injection is a property of the architecture, not a bug that a better prompt fixes.

The dependable controls therefore sit outside the model:

- **Least privilege.** Give each agent and tool only the identities, scopes, and data it needs, and prefer read-only tools.
- **Enforce in code.** Validate tool arguments and outputs against schemas, and authorize actions in the host, not by asking the model.
- **Isolate untrusted content.** Keep retrieved and tool-provided text separate from instructions, and do not let it trigger sensitive actions unaided.
- **Human approval** for consequential or irreversible operations such as writes, deletions, payments, and firmware or configuration changes.
- **Logging and rate limits** so that unexpected behavior is detected and bounded.

MCP's own security guidance says tool descriptions from servers that are not trusted must be treated with caution and calls for explicit user consent controls. Guardrail models and content filters help detect problems, but they are probabilistic and should not be the only barrier. For platform teams this connects to section [11.4](models.md#114-security-and-supply-chain-of-model-weights) (the model as a supply-chain artifact) and section [17](#17-implications-for-platform-and-firmware-engineering) (attestation and signed, measured components).

## 17. Implications for platform and firmware engineering

The thesis in the introduction has a direct consequence for platform and firmware teams: as the rack and pod become the unit of compute, power, cooling, telemetry, security, and RAS move from supporting functions into the critical path of AI throughput and correctness. A slow or unreliable health signal from a baseboard management controller (BMC) or rack manager translates directly into lost accelerator hours. The table maps the paper's main findings to concrete platform and firmware actions.

| **Finding** | **Platform and firmware action** | **Section** |
|----|----|----|
| Synchronous jobs create megawatt-scale load swings within seconds | Rack- and row-level power capping and load smoothing with response times matched to the swing; power-mode control and power telemetry exposed through the BMC and rack manager (for example, Redfish) | 9.4 |
| Rack-scale systems are liquid cooled (45°C inlet water on Vera Rubin NVL72) | Close the loop between coolant telemetry, leak detection, and throttling policy in firmware; report cooling faults as job-level events | 9.4 |
| At fleet scale, silent data corruption (SDC) and HBM or link errors are certainties | In-field self-test that runs without taking devices offline; fine-grained ECC, link, and SDC telemetry (for example, PLDM over MCTP); fast isolation of failed components | 9.4, 12.4 |
| A large scale-up domain is a large failure domain | Fast fault isolation, spare swap-in, and NVLink or ICI reconfiguration; health signals integrated with the job scheduler | 10.2, 10.5 |
| Accelerators carry their own roots of trust | Attestation chains across CPU, GPU or TPU, NIC, and data processing unit (DPU) firmware using SPDM (Security Protocol and Data Model) over PCIe DOE; verify measurements before a node joins a job | 8.3, 11.4 |
| Model weights are opaque third-party artifacts | Treat checkpoints like firmware images: hash, sign, and inventory them, refuse executable formats, and measure weights into attestation evidence for confidential inference | 11.4 |
| Correctness depends on the exact serving configuration | Pin firmware, driver, runtime, and kernel versions together with the model; provide deterministic test modes for regression checks | 12.4, 12.6 |
| Scale-out communication dominates large jobs | Treat RDMA congestion control, link health, and topology-aware placement as platform features rather than application tuning | 10.3, 10.5 |

Two cross-cutting points follow. First, the boundary between firmware, infrastructure software, and ML operations is blurring: a firmware change to power capping or error handling can move model throughput or correctness as much as a kernel change. Second, AI assistance for firmware work itself, such as code review, log triage, and datasheet parsing, needs the same evaluation discipline as any other deployment (section [12.6](quality-and-agents.md#126-measuring-and-controlling-quality) and [Appendix C](models.md#appendix-c-evaluation-of-frontier-and-open-weight-models)).

## 18. Conclusion

Modern AI rests on a short list of ideas (tokens, attention, gradient descent, and the split between prefill and decode) running on hardware whose performance is now limited by data movement, power, and cooling rather than arithmetic. Model choice and model quality are system properties, set by the whole chain from training data to the kernels and hardware that execute the model. For platform and firmware engineers, three takeaways follow.

- The rack and pod are the computer: power, cooling, telemetry, and RAS firmware directly set effective AI throughput.
- Trust extends to models: weights belong in the same signed, measured, and attested supply chain as firmware.
- Correctness is a platform feature: pinned versions, deterministic test modes, and silent-data-corruption detection make model behavior reproducible.

## Appendix A. Worked examples

| **Quantity** | **Assumptions** | **Result** |
|----|----|----|
| Training compute | 70B parameters, 15T tokens, `6ND` | ≈ 6.3 × 10²⁴ FLOPs |
| Training time | H100 at 989 dense BF16 TFLOP/s, 40% MFU | ≈ 4.4 million GPU-hours; ≈ 22.5 days on 8,192 GPUs |
| Compute-optimal data | 20 tokens per parameter for 70B | ≈ 1.4T tokens |
| Training state memory | 16 bytes per parameter (mixed precision AdamW), 70B | ≈ 1,120 GB before activations |
| Inference weights | 70B in BF16 / FP8 | 140 GB / 70 GB |
| Decode upper bound | 70B BF16 on 8 × H100 (26.8 TB/s), batch 1 | ≈ 190 tokens/s per sequence |
| KV cache per token | 80 layers, 8 KV heads, head dim 128, BF16 | 327,680 bytes (≈ 0.33 MB) |
| KV cache per 128K context | Same model, GQA / full MHA (64 heads) | ≈ 43 GB / ≈ 344 GB |
| Roofline ridge point | H100 BF16 / Rubin FP8 dense | ≈ 295 / ≈ 911 FLOPs per byte |
| Ring all-reduce of 140 GB gradients | 8 GPUs at 450 GB/s; 1,024 GPUs at 50 GB/s | ≈ 0.54 s; ≈ 5.6 s per step (before overlap) |
| Pipeline bubble | 8 stages with 8 / 32 micro-batches | ≈ 47% / ≈ 18% |
| Amdahl speed-up, 1% serial | 72 / 1,024 devices | ≈ 42× / ≈ 91× |
| MoE weight memory | gpt-oss-120b, 117B parameters at ≈ 4.25 bits (MXFP4) vs BF16 | ≈ 62 GB vs 234 GB (≈ 3.8× smaller) |
| Abstention threshold | Wrong answer costs `λ = 1` / `λ = 3` points | Answer only above 50% / 75% confidence |
| Compounded task reliability | 50 steps at 99% / 99.9% per step | ≈ 60.5% / ≈ 95.1% |
| Deterministic serving cost | Qwen3-8B, batch-invariant kernels vs default vLLM (42 s vs 26 s) | ≈ 1.6× slower |

## Appendix B. Glossary

| **Term** | **Meaning** |
|----|----|
| Token | A subword unit; the atomic input and output of a language model |
| Embedding | A learned vector representing a token or other object |
| Parameter | A trainable weight; model size is usually quoted in parameters |
| Attention | Mechanism that mixes information across tokens using query-key similarity |
| KV cache | Stored keys and values of past tokens, reused during decode |
| Prefill / decode | Prompt-processing phase / token-by-token generation phase |
| MFU | Model FLOPs utilization: useful FLOPs as a fraction of peak |
| HBM | High-bandwidth memory: stacked DRAM beside the accelerator die |
| Node | One server, typically with 4 to 8 accelerators |
| Scale-up domain | Devices joined by a high-bandwidth, low-latency fabric (NVLink, ICI); one server or a whole rack |
| Pod | Many scale-up domains joined by a data-center network and operated as one system |
| Scale-out | Growth across domains over a data-center network (InfiniBand, Ethernet) |
| MoE | Mixture of experts: sparse models that activate a subset of parameters per token |
| TTFT / TPOT | Time to first token / time per output token |
| RAS | Reliability, availability, and serviceability |
| SDC | Silent data corruption: wrong results produced without any error being reported |
| SPDM | Security Protocol and Data Model: DMTF standard for device authentication and measurement |
| Open-weight model | A model whose trained parameters are published for download under a license, without necessarily publishing training data or code |
| Hallucination | A fluent, confident output that is false or unsupported by the input |
| Prompt injection | Instructions hidden in untrusted input that the model treats as commands |
| Model collapse | Loss of distributional diversity when models are trained on model-generated data |
| Speculative decoding | A draft model proposes tokens that the large model verifies in one pass |
| State-space model (SSM) | A sequence model with a fixed-size recurrent state instead of a growing KV cache |
| Distillation | Training a smaller student model from a larger teacher's outputs |
| Test-time compute | Inference-time work, such as long reasoning chains, spent to improve an answer |
| Agent | A model run in a loop that calls tools and feeds the results back into its context |
| MCP | Model Context Protocol: JSON-RPC standard for connecting models' hosts to tools, resources and prompts |
| RAG | Retrieval-augmented generation: fetching external passages into the prompt |
| Structured decoding | Constraining output tokens to match a schema or grammar |
| Batch invariance | Property of a kernel whose result for one request does not depend on the rest of the batch |

## References

[1] Vaswani et al., "Attention Is All You Need," NeurIPS 2017. <https://arxiv.org/abs/1706.03762>

[2] Kaplan et al., "Scaling Laws for Neural Language Models," 2020. <https://arxiv.org/abs/2001.08361>

[3] Hoffmann et al., "Training Compute-Optimal Large Language Models" (Chinchilla), 2022. <https://arxiv.org/abs/2203.15556>

[4] Rumelhart, Hinton, and Williams, "Learning representations by back-propagating errors," Nature, 1986. <https://doi.org/10.1038/323533a0>

[5] Krizhevsky, Sutskever, and Hinton, "ImageNet Classification with Deep Convolutional Neural Networks," NeurIPS 2012. <https://papers.nips.cc/paper/2012/hash/c399862d3b9d6b76c8436e924a68c45b-Abstract.html>

[8] Dao et al., "FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness," 2022. <https://arxiv.org/abs/2205.14135>

[9] Kwon et al., "Efficient Memory Management for Large Language Model Serving with PagedAttention," 2023. <https://arxiv.org/abs/2309.06180>

[10] Ouyang et al., "Training language models to follow instructions with human feedback," 2022. <https://arxiv.org/abs/2203.02155>

[44] Gu and Dao, "Mamba: Linear-Time Sequence Modeling with Selective State Spaces," 2023. <https://arxiv.org/abs/2312.00752>

[45] Dao and Gu, "Transformers are SSMs: Generalized Models and Efficient Algorithms Through Structured State Space Duality," 2024. <https://arxiv.org/abs/2405.21060>

[46] Katharopoulos et al., "Transformers are RNNs: Fast Autoregressive Transformers with Linear Attention," 2020. <https://arxiv.org/abs/2006.16236>

[47] Lieber et al., "Jamba: A Hybrid Transformer-Mamba Language Model," 2024. <https://arxiv.org/abs/2403.19887>

[48] Liu et al., "Visual Instruction Tuning" (LLaVA), 2023. <https://arxiv.org/abs/2304.08485>

[49] Rombach et al., "High-Resolution Image Synthesis with Latent Diffusion Models," 2022. <https://arxiv.org/abs/2112.10752>

[50] Gunasekar et al., "Textbooks Are All You Need" (Phi-1), 2023. <https://arxiv.org/abs/2306.11644>

[51] DeepSeek-AI, "DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning," 2025. <https://arxiv.org/abs/2501.12948>

[52] Leviathan, Kalman, and Matias, "Fast Inference from Transformers via Speculative Decoding," 2022. <https://arxiv.org/abs/2211.17192>

[53] Li et al., "EAGLE: Speculative Sampling Requires Rethinking Feature Uncertainty," 2024. <https://arxiv.org/abs/2401.15077>

[54] Cai et al., "Medusa: Simple LLM Inference Acceleration Framework with Multiple Decoding Heads," 2024. <https://arxiv.org/abs/2401.10774>

[55] Zhong et al., "DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving," 2024. <https://arxiv.org/abs/2401.09670>

[56] Qin et al., "Mooncake: A KVCache-centric Disaggregated Architecture for LLM Serving," 2024. <https://arxiv.org/abs/2407.00079>

[57] vLLM documentation, "Disaggregated Prefilling (experimental)." <https://docs.vllm.ai/en/latest/features/disagg_prefill.html>

[58] Snell et al., "Scaling LLM Test-Time Compute Optimally can be More Effective than Scaling Model Parameters," 2024. <https://arxiv.org/abs/2408.03314>

[59] OpenAI, "Learning to Reason with LLMs," September 2024. <https://openai.com/index/learning-to-reason-with-llms/>

[63] OWASP, "LLM01:2025 Prompt Injection," OWASP Top 10 for LLM Applications 2025. <https://genai.owasp.org/llmrisk/llm01-prompt-injection/>

[64] OWASP, "LLM06:2025 Excessive Agency," OWASP Top 10 for LLM Applications 2025. <https://genai.owasp.org/llmrisk/llm062025-excessive-agency/>

[65] Ouyang et al., "Training language models to follow instructions with human feedback" (InstructGPT), 2022. <https://arxiv.org/abs/2203.02155>

[66] Bai et al., "Constitutional AI: Harmlessness from AI Feedback," 2022. <https://arxiv.org/abs/2212.08073>

[69] OpenAI, "Reasoning models" guide (reasoning tokens are billed as output tokens). <https://platform.openai.com/docs/guides/reasoning>
