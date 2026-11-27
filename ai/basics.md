# AI Fundamentals: Tokens, Models, Training, Inference and the Hardware That Runs Them

*Last updated: November 26, 2026.*

Related pages: [Models: frontier and open-weight evaluation](models.md).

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
- [8. Hardware: GPUs, TPUs and the memory wall](#8-hardware-gpus-tpus-and-the-memory-wall)
  - [8.1 Why AI needs accelerators](#81-why-ai-needs-accelerators)
  - [8.2 GPU architecture](#82-gpu-architecture)
  - [8.3 TPU architecture](#83-tpu-architecture)
  - [8.4 Other accelerators](#84-other-accelerators)
  - [8.5 Accelerator comparison](#85-accelerator-comparison)
  - [8.6 The memory wall](#86-the-memory-wall)
- [9. Performance analysis](#9-performance-analysis)
  - [9.1 The roofline model](#91-the-roofline-model)
  - [9.2 Utilization metrics](#92-utilization-metrics)
  - [9.3 Software efficiency](#93-software-efficiency)
  - [9.4 Power, cooling and reliability](#94-power-cooling-and-reliability)
- [10. Scaling: vertical versus horizontal](#10-scaling-vertical-versus-horizontal)
  - [10.1 Definitions](#101-definitions)
  - [10.2 Vertical scaling in depth](#102-vertical-scaling-in-depth)
  - [10.3 Horizontal scaling and parallelism strategies](#103-horizontal-scaling-and-parallelism-strategies)
  - [10.4 Mapping parallelism onto the hardware hierarchy](#104-mapping-parallelism-onto-the-hardware-hierarchy)
  - [10.5 The limits of scaling out](#105-the-limits-of-scaling-out)
  - [10.6 Vertical versus horizontal at a glance](#106-vertical-versus-horizontal-at-a-glance)
- [11. Open-weight versus closed models](#11-open-weight-versus-closed-models)
  - [11.1 Closed, open-weight and open-source](#111-closed-open-weight-and-open-source)
  - [11.2 Trade-offs](#112-trade-offs)
  - [11.3 What open weights mean for hardware](#113-what-open-weights-mean-for-hardware)
  - [11.4 Security and supply chain of model weights](#114-security-and-supply-chain-of-model-weights)
- [12. What model performance and correctness depend on](#12-what-model-performance-and-correctness-depend-on)
  - [12.1 The quality chain](#121-the-quality-chain)
  - [12.2 Training-time determinants](#122-training-time-determinants)
  - [12.3 Input-time determinants: prompt and context](#123-input-time-determinants-prompt-and-context)
  - [12.4 Inference-time determinants: decoding, precision and the serving system](#124-inference-time-determinants-decoding-precision-and-the-serving-system)
  - [12.5 Degradation modes](#125-degradation-modes)
  - [12.6 Measuring and controlling quality](#126-measuring-and-controlling-quality)
- [13. Reasoning models and test-time compute](#13-reasoning-models-and-test-time-compute)
- [14. Agents, tools and context engineering](#14-agents-tools-and-context-engineering)
- [15. Safety, security and alignment](#15-safety-security-and-alignment)
- [16. Cost and energy per token](#16-cost-and-energy-per-token)
- [17. Implications for platform and firmware engineering](#17-implications-for-platform-and-firmware-engineering)
- [18. Conclusion](#18-conclusion)
- [Appendix A. Worked examples](#appendix-a-worked-examples)
- [Appendix B. Glossary](#appendix-b-glossary)
- [Appendix C. Evaluation of frontier and open-weight models](models.md)
- [References](#references)


## 1. Introduction and scope

This page explains the fundamentals of modern AI from the bottom up, with enough mathematics to make the engineering trade-offs legible. It is written for engineers who build platforms, firmware, and infrastructure, and who need a working model of what the accelerators in their racks are actually doing. Its thesis is that an LLM is one very large function, and that almost every engineering problem around it, from training to serving to choosing a model, comes down to moving data to and between matrix units and keeping the result trustworthy. The rack, not the chip, is now the computer, so its power delivery, cooling, telemetry, security, and reliability firmware directly set AI throughput and correctness.

In brief, a large language model (LLM) is a differentiable function that maps a sequence of tokens to a probability distribution over the next token. Training fits that function by gradient descent at about 6 FLOPs per parameter per token: a 70B model trained on 15 trillion tokens needs ≈ 6.3 × 10²⁴ FLOPs, or 22–23 days on 8,192 H100 GPUs at 40% utilization. Inference splits into compute-bound prefill and memory-bandwidth-bound decode. Because arithmetic has outgrown memory and interconnect bandwidth, performance is now governed by data movement, power, and cooling, and systems scale both up (larger NVLink or ICI domains) and out (RDMA networks with data, tensor, pipeline, and expert parallelism). Finally, output quality is a property of the whole chain, from training data and prompt format to decoding, quantization, and serving, so choosing and evaluating a model is an engineering decision in its own right.

Section [2](#2-a-short-chronicle-of-ai) traces the history of the field. Sections [3](#3-tokens-turning-language-into-numbers) to [6](#6-inference) cover the mathematical and algorithmic core: tokens, models, training, and inference. Section [7](#7-numerical-precision) covers numerical precision, sections [8](#8-hardware-gpus-tpus-and-the-memory-wall) and [9](#9-performance-analysis) cover hardware and performance analysis, and section [10](#10-scaling-vertical-versus-horizontal) covers vertical and horizontal scaling. Sections [11](#11-open-weight-versus-closed-models) and [12](#12-what-model-performance-and-correctness-depend-on) cover model choice and model quality, because platform teams increasingly host, attest, and serve models, and many quality failures trace back to the platform. Sections [13](#13-reasoning-models-and-test-time-compute) to [16](#16-cost-and-energy-per-token) cover reasoning models, agents and tools, safety and security, and cost and energy per token. Section [17](#17-implications-for-platform-and-firmware-engineering) turns the findings into actions for platform and firmware engineers, and section [18](#18-conclusion) concludes. [Appendix C](models.md) evaluates current frontier and open-weight models.

Unless stated otherwise, hardware figures are vendor-published peak numbers. Peak numbers are upper bounds; delivered performance is usually 30% to 60% of peak for well-tuned training and can be far lower for latency-bound inference. All worked examples in this page are illustrative calculations, not measurements. Product, model, and benchmark facts are stated as of November 2026 and will date quickly.

## 2. A short chronicle of AI

AI has advanced in waves, each unlocked by a combination of a mathematical idea, enough data, and enough compute. The periods of disappointment ("AI winters") generally came when one of the three was missing.

### 2.1 Foundations (1943 to 1969)

McCulloch and Pitts modeled the neuron as a threshold logic unit (1943), Shannon's information theory (1948) supplied the entropy and bits still used to score language models, and the 1956 Dartmouth workshop named the field. Rosenblatt's perceptron (1958) was the first trainable network built in hardware, but Minsky and Papert (1969) showed that a single layer cannot represent functions such as XOR, and funding shifted toward symbolic AI.

### 2.2 Symbolic AI, backpropagation and the long middle (1970 to 2005)

Expert systems dominated the 1970s and 1980s and proved brittle, contributing to the second AI winter. Meanwhile, neural-network methods matured: backpropagation was popularized in 1986, the universal approximation theorem (1989) showed that networks are expressive enough in principle, LeCun's convolutional networks (1989) and the LSTM (1997) made vision and sequence models practical, and Bengio's neural language model (2003) learned word embeddings jointly with next-word prediction.

### 2.3 The deep learning era (2006 to 2016)

Deep learning took off when data, hardware, and method converged: CUDA (2007) made GPUs general-purpose, ImageNet (2009) supplied labeled data at scale, and AlexNet (2012) won the ImageNet challenge by a wide margin on two consumer GPUs. Word embeddings, sequence-to-sequence models, attention, the Adam optimizer, and residual networks followed by 2015, the year Google deployed its first TPU for inference.

### 2.4 Transformers and scale (2017 to 2022)

The transformer (2017) replaced recurrence with attention, which parallelizes well on matrix hardware such as the V100's new Tensor Cores. GPT and BERT (2018) established pre-training followed by adaptation, GPT-3 (2020) and the Kaplan scaling laws showed capability rising predictably with scale, and Megatron-LM and ZeRO (2019) made model-parallel training practical. In 2022, Chinchilla corrected the scaling laws, FlashAttention made attention I/O-aware, and RLHF turned language models into the instruction followers behind ChatGPT.

### 2.5 The generative AI build-out (2023 to 2026)

From 2023, GPT-4, open-weight models such as Llama, paged KV-cache serving, and mixture-of-experts (MoE) models turned LLMs into an industrial platform, and reasoning models (from 2024) began spending far more compute at inference time, so inference became a growing share of total compute. Hardware moved to rack scale: GB200 NVL72 joins 72 GPUs in one liquid-cooled NVLink domain, Google's Ironwood TPU reached general availability in March 2026, and by the fourth quarter of 2026 the first Vera Rubin NVL72 systems were becoming generally available.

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
| 2007 | CUDA | GPUs become general-purpose parallel computers |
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
| 2026 | Ironwood GA; Vera Rubin ramp | HBM4, 9,216-chip TPU superpods, agentic inference at scale |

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

Training needs far more memory than weight alone. With mixed precision and AdamW, a common accounting is 16 bytes per parameter: 2 bytes for BF16 weights, 2 for BF16 gradients, and 12 for the FP32 master weights and the two FP32 Adam moments. A 70B model therefore needs `70 × 10⁹ × 16 bytes = 1,120 GB` just for model and optimizer state, before activations, which is far more than any single accelerator holds. Activations, the intermediate values saved for the backward pass, add a term that grows with batch size and sequence length; activation checkpointing trades roughly one extra forward pass of compute for not storing most of them. This memory pressure, more than FLOPs, is what forces sharding across many devices (section [10](#10-scaling-vertical-versus-horizontal)).

### 5.4 Scaling laws and compute-optimal training

Kaplan et al. (2020) observed that loss falls as a smooth power law in parameters, data, and compute over many orders of magnitude. Hoffmann et al. (2022), the Chinchilla paper, fitted the form:

```text
L(N, D) = E + A / N^α + B / D^β
```

with fitted values of roughly `E ≈ 1.69`, `A ≈ 406.4`, `B ≈ 410.7`, `α ≈ 0.34`, and `β ≈ 0.28`. E is the irreducible entropy of the data; the other two terms are the penalties for a finite model and finite data. Minimizing L for a fixed compute budget `C ≈ 6ND` gives the well-known heuristic of about 20 training tokens per parameter, so a compute-optimal 70B model would see about 1.4 trillion tokens.

In practice, production models are trained far past that point. Inference cost scales with N, so a smaller model trained on many more tokens (e.g., 15 trillion tokens for a 70B model, \> 10× the Chinchilla ratio) is cheaper to serve for the same quality. The training budget for that example is `6 × 70 × 10⁹ × 15 × 10¹² ≈ 6.3 × 10²⁴` FLOPs. At a peak of 989 dense BF16 TFLOP/s per H100 and 40% model FLOPs utilization (MFU, the share of peak spent on useful model math; section [9.2](#92-utilization-metrics)), this takes ≈ 4.4 million GPU-hours, or ≈ 22.5 days on 8,192 GPUs, before allowing for restarts and failures.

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

For infrastructure, a distilled student changes the serving problem (less weight memory, fewer GPUs per replica), while generating, filtering, and verifying teacher data adds training-pipeline work. A student's benchmark score does not establish its accuracy, license suitability, or safety on a specific workload, so it needs the evaluation in section [12.6](#126-measuring-and-controlling-quality).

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

The way to make decode efficient is *batching*: process many sequences in the same step, so each weight read from HBM is reused across the batch. For BF16 weights, a decode step at batch size B performs about 2B FLOPs per 2 bytes of weights read, an arithmetic intensity (FLOPs per byte moved; the roofline model in section [9.1](#91-the-roofline-model) formalizes this) of about B FLOPs per byte. An H100 needs about 295 FLOPs per byte (989 TFLOP/s ÷ 3.35 TB/s) to be compute-bound, so decode only approaches the compute roof at batch sizes in the hundreds, and the KV-cache reads (which do not amortize across the batch) push the requirement higher still. Continuous (in-flight) batching admits and retires sequences at every step rather than waiting for a whole batch to finish, keeping the batch full.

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

*Prefill/decode disaggregation* runs the compute-bound prefill phase and the bandwidth-bound decode phase on separate pools of accelerators, so each pool can use its own parallelism and be sized for its own latency target. DistServe (Zhong et al., 2024) [55] reports higher goodput under per-phase latency objectives, and Mooncake (Qin et al., 2024) [56] builds a KV-cache-centric scheduler and storage layer around the same split. The cost is moving the KV cache between pools, which makes the scale-up and scale-out network (section [10](#10-scaling-vertical-versus-horizontal)) part of the serving design. The vLLM documentation marks its disaggregated-prefill feature as experimental and states that it does not improve throughput by itself [57]; its stated purpose is tuning time to first token and inter-token latency separately.

*Structured (constrained) decoding* masks the next-token choices at each step so that the output must match a JSON Schema, regular expression, choice list, or grammar. It makes tool calls and machine-readable output parse reliably (section [14](#14-agents-tools-and-context-engineering)). Valid structure does not prove that the content is correct or that the action is authorized.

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

## 8. Hardware: GPUs, TPUs and the memory wall

### 8.1 Why AI needs accelerators

A transformer's work is dominated by dense general matrix multiplication (GEMM). A matrix multiply of an `m×k` by a `k×n` matrix performs `2mnk` FLOPs on only `mk + kn + mn` input and output values, so its arithmetic intensity grows with the matrix size. That structure rewards hardware with enormous numbers of multiply-accumulate units fed from very fast local memory. CPUs, which spend much of their silicon on caches, branch prediction, and out-of-order control for serial code, deliver one to two orders of magnitude less matrix throughput per watt.

### 8.2 GPU architecture

A data-center GPU is a large array of streaming multiprocessors (SMs). Each SM contains scalar and vector cores that execute threads in groups of 32 (warps) under the SIMT model, a register file, shared memory or L1 cache, and Tensor Cores that execute small matrix multiply-accumulate operations in a single instruction. All SMs share a large L2 cache and connect to stacked HBM through very wide memory interfaces. Software reaches this hardware through CUDA and libraries such as cuBLAS, cuDNN, and NCCL, compilers such as Triton, and frameworks such as PyTorch and JAX.

NVIDIA's recent generations illustrate the trend. Hopper (H100) added the Transformer Engine with FP8. Blackwell joined two reticle-limited dies in one package and added FP4. Rubin moves to TSMC's 3 nm process with 336 billion transistors, 224 SMs, and 896 Tensor Cores in a two-die package, with up to 50 PFLOP/s of NVFP4 inference throughput. Its shipping specification provides 288 GB of HBM4 at 19.2 TB/s, revised down from the preliminary 22 TB/s, and 3.0 TB/s of NVLink scale-up bandwidth per GPU, revised from 3.6 TB/s.

### 8.3 TPU architecture

Google's TPUs take the application-specific route. The heart of each TensorCore is a matrix multiply unit (MXU) built as a systolic array: a grid of multiply-accumulate cells through which operands flow in lockstep, so each value fetched from memory is reused across a whole row or column of the array without register-file traffic. The first TPU (deployed in 2015) contained a 256 × 256 array of 8-bit multiply-accumulate units delivering about 92 TOPS at 75 W, and served inference only. TPU v2 (2017) added training and introduced bfloat16.

Ironwood, the seventh generation, is the first dual-compute-die TPU. Each chip has two TensorCores and four SparseCores, 192 GiB of HBM3E at 7.38 TB/s, 2,307 dense BF16 TFLOP/s and 4,614 dense FP8 TFLOP/s, and 1,200 GB/s of bidirectional inter-chip interconnect (ICI) bandwidth. A rack of 64 chips forms a "cube" wired as a 3D torus, and an optical circuit switch (OCS) network joins up to 144 cubes into a 9,216-chip superpod with 42.5 EFLOP/s of FP8 compute and 1.77 PB of directly accessible HBM as Google states it (9,216 × 192 GiB ≈ 1.69 PiB, or ≈ 1.9 PB in decimal units). The OCS can optically route around a failed cube and swap in a spare, and Ironwood adds an integrated root of trust with secure boot plus support for PCIe Data Object Exchange (DOE) and Component Measurement and Authentication (CMA). TPUs are programmed through the XLA compiler from JAX or PyTorch, with Pallas for custom kernels.

### 8.4 Other accelerators

The same design pressures have produced a family of alternatives: AMD's Instinct GPUs, Intel's Gaudi, hyperscaler ASICs such as AWS Trainium and Inferentia and Microsoft's Maia, and wafer-scale or SRAM-heavy designs such as Cerebras and Groq that trade HBM capacity for extreme on-chip bandwidth and low latency. NVIDIA's Vera Rubin platform itself now includes Groq 3 LPX racks for very-low-latency token generation alongside NVL72 racks. The common thread is that every design is a different answer to the same question: how to keep matrix units fed with data.

### 8.5 Accelerator comparison

| **Accelerator** | **Dense BF16 (TFLOP/s)** | **Dense FP8 (TFLOP/s)** | **HBM capacity** | **HBM bandwidth** | **Scale-up bandwidth per chip** | **Scale-up domain** |
|----|----|----|----|----|----|----|
| NVIDIA H100 SXM | 989 | 1,979 | 80 GB HBM3 | 3.35 TB/s | 900 GB/s (NVLink 4) | 8 GPUs (HGX) |
| NVIDIA GB200 (per GPU, NVL72) | ~2,500 | ~5,000 | ~186 GB HBM3e | ~8 TB/s | 1.8 TB/s (NVLink 5) | 72 GPUs |
| NVIDIA Rubin (shipping spec) | ~4,000 (estimate) | 17,500 (vendor training figure) | 288 GB HBM4 | 19.2 TB/s | 3.0 TB/s (NVLink 6) | 72 GPUs |
| Google TPU v5p | 459 | — | 95 GiB | 2.77 TB/s | 1,200 GB/s (ICI) | 8,960 chips |
| Google TPU7x Ironwood | 2,307 | 4,614 | 192 GiB HBM3E | 7.38 TB/s | 1,200 GB/s (ICI) | 9,216 chips |

GB200 per-GPU values are derived from NVIDIA's DGX GB200 rack totals (13.4 TB of HBM3e, 576 TB/s, 360 dense FP8 PFLOP/s across 72 GPUs); the BF16 figure assumes the 2:1 FP8-to-BF16 ratio of Hopper and Blackwell. The Rubin BF16 figure is an estimate; Rubin's FP8-to-BF16 ratio is closer to 4:1. Rubin values are from NVIDIA's revised shipping specification. TPU values are from Google Cloud documentation. Scale-up bandwidths are not directly comparable across vendors because topologies differ (switched all-to-all for NVLink, 3D torus for ICI).

### 8.6 The memory wall

Across generations, peak math throughput has grown much faster than memory bandwidth. From H100 to Rubin, dense FP8 throughput rises about 8.8× (1,979 to 17,500 TFLOP/s) while HBM bandwidth rises about 5.7× (3.35 to 19.2 TB/s). Each generation therefore needs higher arithmetic intensity to stay compute-bound. Architects respond with larger on-chip SRAM, wider HBM interfaces (HBM4 doubles the interface to 2,048 bits per stack), lower-precision formats that move fewer bytes, and software that fuses operations so intermediate values never leave the chip.

## 9. Performance analysis

### 9.1 The roofline model

The roofline model bounds attainable performance by two ceilings:

```text
Attainable FLOP/s = min(peak FLOP/s, arithmetic intensity × memory bandwidth)
```

*Arithmetic intensity* is FLOPs performed per byte moved from memory. The ridge point, peak FLOP/s ÷ bandwidth, is the intensity at which a kernel stops being memory-bound. It is about 295 FLOPs per byte for an H100 in BF16, about 313 for Ironwood in BF16, about 208 for Rubin in BF16, and about 911 for Rubin in dense FP8. Large training GEMMs sit well to the right of the ridge and are compute-bound. Decode at small batch, normalization, softmax, and element-wise operations sit far to the left and are memory-bound. At low precision the ridge point moves right with each generation (FP8: ≈ 591 on H100, ≈ 911 on Rubin), which is the memory wall expressed in one number; in BF16 it has moved left, because BF16 throughput grew more slowly than bandwidth.

### 9.2 Utilization metrics

*Model FLOPs utilization* (MFU) is the ratio of useful model FLOPs (`6N` per token for training) to the hardware's peak. Well-tuned large-scale training typically reports ≈ 35–55% MFU. The gap comes from memory-bound operations, communication that is not fully overlapped with compute, pipeline bubbles, load imbalance in MoE routing, and failures and restarts. Hardware FLOPs utilization (HFU) also counts recomputation from activation checkpointing and is therefore higher.

For inference, the relevant metrics are TTFT, TPOT (or inter-token latency), throughput in tokens per second per accelerator, and ultimately cost and energy per million tokens at a given latency target. These trade off against each other: larger batches raise throughput and lower cost but raise per-user latency.

### 9.3 Software efficiency

A large share of real-world performance comes from software. Kernel fusion combines several operations into one kernel so intermediates stay in registers or SRAM. FlashAttention is the canonical example: by tiling attention to fit in on-chip memory, it turns an HBM-bound operation into a compute-bound one. Compilers such as XLA and TorchInductor, kernel languages such as Triton and Pallas, and CUDA graphs that cut kernel-launch overhead all aim at the same goal: spend as little time as possible waiting on memory, the network, or the host CPU.

### 9.4 Power, cooling and reliability

At rack scale, power is a first-class performance constraint. A Vera Rubin NVL72 rack draws 156 to 227 kW depending on power mode, is fully liquid cooled, and takes 45°C inlet water. Synchronous training jobs also create large, fast load swings as thousands of accelerators move between compute and communication phases together; Google describes megawatt-scale swings in seconds or milliseconds, handled with hardware and software power-shaping features in Ironwood. At this scale, component failures are routine events rather than exceptions, so checkpointing, health checks that run without taking devices offline, silent data corruption detection, and fast job restart directly determine effective throughput.

## 10. Scaling: vertical versus horizontal

### 10.1 Definitions

*Vertical scaling* (scale-up) makes a single node, or a tightly coupled domain that behaves like one, more capable: a faster accelerator, more HBM, more accelerators sharing a memory-semantic fabric. Communication inside a scale-up domain uses load/store or very low-latency RDMA over links such as NVLink or ICI at terabytes per second per device.

*Horizontal scaling* (scale-out) adds more scale-up domains and connects them over a network, typically InfiniBand or RDMA-capable Ethernet at 400 to 800 Gb/s per accelerator. Scale-out bandwidth per device is roughly 18× (H100: 900 vs 50 GB/s) to 30× (Rubin: 3.0 TB/s vs 100 GB/s) lower than scale-up bandwidth, and latency is higher.

The boundary has moved steadily outward. In this page a node is one server, a scale-up domain is the set of devices joined by NVLink or ICI, and a pod (or cluster) is many scale-up domains joined by a data-center network. A scale-up domain used to be eight GPUs in one server. With GB200 and Vera Rubin NVL72, the scale-up domain is a 72-GPU rack that NVIDIA describes as acting as a single massive GPU, with 130 TB/s of aggregate NVLink bandwidth in the GB200 generation. On TPUs, the ICI torus spans up to 9,216 chips, and multiple superpods are joined over the data-center network.

### 10.2 Vertical scaling in depth

Scaling up is the simplest path, because it avoids distributed-systems problems. A model that fits in one device's memory needs no partitioning; a model that fits within one scale-up domain can use tensor and expert parallelism with communication fast enough to stay mostly hidden. The benefits are lower latency (critical for interactive inference), simpler software, and higher efficiency per FLOP.

Its limits are physical. Die size is capped by the lithography reticle, so vendors now combine two reticle-sized dies in one package. HBM capacity is limited by the number of stacks that fit around the die. Power density and heat removal limit how much can go in one package and one rack, which is why every leading scale-up system is now liquid cooled. Copper links limit the physical reach of a scale-up domain to roughly a rack, beyond which optics are required. And a single large domain is a large failure domain.

### 10.3 Horizontal scaling and parallelism strategies

Scaling out requires partitioning the work. Five strategies are combined in practice.

| **Strategy** | **What is split** | **Main communication** | **Where it usually runs** |
|----|----|----|----|
| Data parallelism (DP) | The batch; each replica holds the full model | All-reduce of gradients once per step | Across nodes |
| Sharded data parallelism (ZeRO, FSDP) | Batch, plus optimizer state, gradients and weights | All-gather of weights, reduce-scatter of gradients | Across nodes |
| Tensor parallelism (TP) | Individual weight matrices, column- or row-wise | All-reduce or all-gather inside every layer | Inside the scale-up domain |
| Pipeline parallelism (PP) | Consecutive layers into stages | Point-to-point activation transfers | Across nodes |
| Sequence or context parallelism (SP/CP) | The sequence dimension of long inputs | Ring exchanges of keys and values | Inside or across domains |
| Expert parallelism (EP) | MoE experts across devices | All-to-all token dispatch and combine | Inside the scale-up domain where possible |

*Data parallelism* is the simplest: every replica processes different data and the gradients are averaged. Its cost is one all-reduce of the full gradient per step. A ring all-reduce moves `2(g−1)/g × S` bytes per device for a gradient of `S` bytes across `g` devices. For a 70B model's 140 GB of BF16 gradients (an illustrative case: a full 70B replica does not fit on one GPU, so in practice data parallelism is combined with sharding or model parallelism), this gives ≈ 0.54 s per step across 8 GPUs at 450 GB/s per direction of NVLink 4, and ≈ 5.6 s across 1,024 GPUs at 50 GB/s (400 Gb/s) of network bandwidth, which is why gradient communication is bucketed and overlapped with the backward pass, and why plain data parallelism alone does not suffice for large models.

*Sharded data parallelism* (ZeRO stages 1 to 3, or PyTorch FSDP) removes the redundancy of every replica storing the full 16 bytes per parameter by partitioning optimizer state, gradients, and finally the weights themselves, gathering each layer's weights just before they are needed. It is the main reason models larger than a single device can be trained without hand-written model partitioning.

*Tensor parallelism*, introduced at scale by Megatron-LM, splits each large matrix multiplication across devices. It requires collective communication inside every transformer layer, in both the forward and backward pass, so it only performs well over scale-up links; it is normally confined to a single NVLink or ICI domain.

*Pipeline parallelism* places groups of layers on different devices and streams micro-batches through them. Communication is light (only activations at stage boundaries), which suits slower links, but the pipeline must fill and drain. With k stages and m micro-batches, the idle "bubble" fraction is (k−1)/(m+k−1): about 47% for 8 stages and 8 micro-batches, falling to about 18% with 32 micro-batches. Interleaved and zero-bubble schedules reduce it further.

*Context parallelism* splits very long sequences across devices, passing key and value blocks around a ring so each device computes attention for its slice. *Expert parallelism* places different MoE experts on different devices and uses all-to-all exchanges to route tokens, which is extremely sensitive to bisection bandwidth and is a main reason MoE models benefit from large scale-up domains.

### 10.4 Mapping parallelism onto the hardware hierarchy

The governing principle is to place the most communication-intensive form of parallelism on the fastest links. A typical large training job uses tensor and expert parallelism inside an NVLink or ICI domain, pipeline parallelism across a few domains, and sharded data parallelism across everything, sometimes called 3D or 4D parallelism. Collective libraries (NCCL on GPUs, the XLA runtime on TPUs) and topology-aware schedulers make this placement explicit. The same principle applies to inference: a large model is split with tensor or expert parallelism inside one scale-up domain to minimize latency, and throughput is scaled horizontally by adding independent replicas, which need no communication at all between them.

### 10.5 The limits of scaling out

*Amdahl's law* bounds the speed-up from `n` devices when a fraction `s` of the work does not parallelize: `speed-up = 1 / (s + (1 − s)/n)`. With just 1% serial or non-overlapped work, 72 devices deliver about 42×, and 1,024 devices about 91×. With 5%, the same 1,024 devices deliver under 20×. In distributed training the "serial" fraction is mostly communication that cannot be hidden, synchronization, and stragglers. Large clusters stay efficient by keeping the per-device problem large enough (weak scaling, in Gustafson's sense) that communication remains a small fraction of each step.

Scale also brings operational limits: the probability that some component fails during a step grows with cluster size, network congestion and tail latency grow with fan-out, and synchronized load swings stress power delivery. Very large jobs therefore depend on fast checkpointing, spare capacity, reconfigurable topologies such as Google's OCS, and congestion-controlled RDMA fabrics.

### 10.6 Vertical versus horizontal at a glance

| **Dimension** | **Vertical (scale-up)** | **Horizontal (scale-out)** |
|----|----|----|
| Unit of growth | Bigger chip, more HBM, larger NVLink or ICI domain | More nodes or racks |
| Interconnect | NVLink, ICI, die-to-die links; TB/s per device; load/store semantics | InfiniBand or RDMA Ethernet; tens of GB/s per device |
| Latency | Sub-microsecond to microseconds | Microseconds to tens of microseconds |
| Best suited parallelism | Tensor, expert, context | Data (sharded), pipeline, replicas |
| Software complexity | Lower | Higher (partitioning, collectives, fault tolerance) |
| Main limits | Reticle size, HBM stacks, power density, cooling, copper reach | Communication overhead, Amdahl's law, failures, network cost |
| Best for | Low-latency inference, MoE, large-model shards | Large training runs, high-throughput serving |
| Cost profile | Premium per device; high density | Near-linear capacity growth; network adds cost |

Neither approach wins on its own. The industry trajectory is to grow the scale-up domain as far as physics and cost allow (now a 72-GPU rack or a 9,216-chip torus) and then scale out across those domains for the largest jobs. Vera Rubin's POD concept extends this to a 40-rack system that includes 1,152 Rubin GPUs (the equivalent of 16 NVL72 racks), designed as one system.

## 11. Open-weight versus closed models

A model can be consumed in fundamentally different ways, and the choice determines what an engineering team can inspect, change, deploy, and guarantee. The distinction is about artifacts: who holds the trained weights, the training code, and the training data, and under what terms.

### 11.1 Closed, open-weight and open-source

A *closed* (proprietary) model is reached only through an API or a hosted product. The provider keeps the weights, the serving stack, and the update schedule; the user sees only inputs and outputs. Most frontier systems are delivered this way.

An *open-weight* model publishes its trained parameters for download, usually with inference code, a tokenizer, and a model card, under a license that sets the terms of use. Anyone with suitable hardware can run, quantize, fine-tune, and redistribute it within those terms. The training data and the full training recipe are usually not published, so the model can be used and modified but not rebuilt from source.

*Open-source AI*, in the sense of the Open Source Initiative's Open Source AI Definition 1.0 (2024), asks for more. It requires the freedoms to use, study, modify, and share the system, and it defines the preferred form for making modifications as three elements: data information detailed enough for a skilled person to build a substantially equivalent system, the complete code used to train and run the system, and the parameters, each under OSI-approved terms. Few large models meet that bar; fully documented research releases such as Ai2's OLMo and EleutherAI's Pythia are the usual examples. In industry usage, "open model" almost always means open-weight.

Openness is also a license question, not only a download question. Licenses fall into three broad types. Standard OSI-approved licenses such as Apache 2.0 and MIT allow use, modification, and redistribution with minimal conditions; gpt-oss, for example, uses Apache 2.0, and DeepSeek's and Microsoft's Phi models use MIT. Modified or custom licenses add conditions such as a separate license above a user-count or revenue threshold, attribution or naming requirements, or limits on offering the model as a service; Meta's Llama 4 Community License (a separate license above 700 million monthly active users, "Built with Llama" branding) is a well-known example, and several 2026 flagships use similar terms ([Appendix C](models.md)). Acceptable-use policies can apply on top of either type. A fine-tuned derivative inherits the obligations of its base model, so the base checkpoint's license must be tracked like any other third-party component.

### 11.2 Trade-offs

| **Dimension** | **Closed model (API)** | **Open-weight model (self-hosted)** |
|----|----|----|
| Access | Inputs and outputs only | Full parameters; activations can be inspected, probed and modified |
| Customization | Prompting, retrieval, provider-hosted fine-tuning where offered | Full or LoRA fine-tuning, distillation, quantization, pruning, custom decoding |
| Data control | Prompts and outputs cross the organization's boundary under contract | Data stays on infrastructure the organization controls; air-gapped use is possible |
| Version stability | The provider can update or retire a model behind a stable name | A downloaded checkpoint never changes; the user decides when to upgrade |
| Reproducibility | Limited; serving stack and batching are opaque | Weights, kernels, precision and seeds are under the user's control |
| Capability | Usually the frontier, especially for the largest reasoning models | Historically behind the best closed models, with the gap narrowing; often sufficient |
| Cost model | Per-token pricing; no capital or operations burden | Hardware or reserved capacity plus engineering; cheaper at high, steady utilization |
| Operations | Provider runs serving, scaling and safety filtering | User owns serving, scaling, patching, monitoring and safety layers |
| Security exposure | Trust in the provider's controls and supply chain | Artifact provenance, serialization safety and hidden backdoors become the user's problem |

Neither option dominates. A closed API is the fastest path to the highest capability with the least operational work. Open weights win where data must not leave a boundary, where cost or latency at scale matters, where behavior must be frozen and audited, or where the model itself must be modified. Many organizations use both: a closed frontier model for open-ended work and smaller open-weight models for high-volume, well-defined, or sensitive tasks.

### 11.3 What open weights mean for hardware

Self-hosting turns model choice into a sizing problem that sections [6](#6-inference) to [10](#10-scaling-vertical-versus-horizontal) already provide the tools for: weight memory is parameters × bytes per parameter, and the KV cache grows with context length and concurrency. Mixture-of-experts open models change the arithmetic. OpenAI's gpt-oss-120b has 117 billion total parameters in 36 layers but activates only 5.1 billion per token, routing each token to 4 of 128 experts. Compute per token therefore follows the active parameters (`2 × 5.1 × 10⁹ ≈ 10` GFLOPs), while memory capacity follows the total.

Its MoE weights were post-trained in the 4-bit MXFP4 format, which lets the model run on a single 80 GB GPU such as an H100. As a rough check, if all 117 × 10⁹ parameters were stored at ≈ 4.25 bits (4-bit elements plus a shared 8-bit scale per 32-element block), the weights would take ≈ 62 GB, against 234 GB in BF16, a 3.8× reduction; the non-MoE weights stay at higher precision, so the real checkpoint is somewhat larger. OpenAI reports that all evaluations were run with the same MXFP4 quantization, so the deployed model is the evaluated model. That is not true in general: a community 4-bit build of a model released in BF16 is a different model and has to be re-evaluated.

### 11.4 Security and supply chain of model weights

For platform and security engineers, a downloaded checkpoint is best treated like a firmware image: a large binary artifact from a third party whose behavior cannot be fully verified by inspection. Three risks follow. First, integrity and provenance: weights should come from the publisher's official repository, be pinned by cryptographic hash and, where available, be signed, with the hash recorded in the deployment manifest. Second, serialization: legacy checkpoint formats based on Python pickle can execute arbitrary code when loaded, whereas tensor-only formats such as safetensors cannot, so loaders should refuse executable formats from untrusted sources. Third, behavioral backdoors: poisoned training data or deliberate fine-tuning can implant behavior that triggers only on specific inputs and is invisible to standard benchmarks.

The mitigations mirror those for any opaque component: provenance controls, an inventory of models, versions, and licenses (often called an AI bill of materials), isolation of the inference runtime, and evaluation on the organization's own test sets before deployment. With closed models, these risks move to the provider and are managed by contract; confidential-computing services that attest the serving stack add technical assurance on top of contractual assurance.

## 12. What model performance and correctness depend on

Output quality is not a fixed property of a model. It is the product of a chain: what the model learned in training, what it is given at inference time, how its output distribution is decoded, and the numerical and serving system that executes it. A weakness at any link shows up as a wrong answer, and many of these degradations are silent.

### 12.1 The quality chain

| **Stage** | **Determinant** | **Effect on output** | **How to control it** |
|----|----|----|----|
| Pre-training | Data volume, quality, coverage, deduplication, cutoff date | Sets knowledge and the capability ceiling; gaps and errors in data become gaps and errors in the model | Choose a model whose training covers the domain; add retrieval for missing or recent knowledge |
| Pre-training | Parameters and compute | Lower loss and broader skills with scale, with diminishing returns | Size the model to the task; use distilled models where latency matters |
| Post-training | SFT, preference optimization, RL with verifiable rewards | Instruction following, reasoning, refusals, calibration and style | Evaluate on your own tasks; fine-tune where weights are available |
| Input | Prompt wording, format, examples, chat template | Accuracy can swing widely between equivalent prompts | Fixed, versioned templates; test across format variations |
| Input | Context length, position and retrieved content | Mid-context information is used less reliably; bad retrieval yields confident wrong answers | Better retrieval and re-ranking; shorter, focused context |
| Inference | Decoding settings and reasoning budget | Temperature trades diversity for accuracy; more test-time compute often helps on hard problems | Task-specific defaults; low temperature for extraction and code |
| Inference | Precision of weights, activations and KV cache | Small average loss, larger losses on long-tail tasks | Evaluate the deployed precision, not the reference one |
| System | Batching, kernels, hardware faults | Run-to-run variation; rare silent data corruption | Deterministic modes for testing; fleet screening and RAS |

The first three rows are largely set when the model is chosen; open weights can still be fine-tuned, but with a closed API they stay with the provider. The remaining rows are under the deployer's control for self-hosted models, while a closed API hides the system row (batching and kernels) and parts of the inference rows. This is why the same model can look excellent in one product and poor in another.

### 12.2 Training-time determinants

A model can only reproduce regularities present in its training data. Coverage determines what it knows, quality determines how reliably it knows it, and the cutoff date determines when its knowledge stops. Benchmark contamination, where test questions leak into training data, inflates published scores without improving real capability, so public leaderboard numbers are best read as upper bounds.

*Hallucination* is partly a statistical consequence of the training objective. Kalai and colleagues at OpenAI (2025) argue that hallucinations originate as ordinary errors in binary classification: if incorrect statements cannot be distinguished from facts, pre-training produces them under natural statistical pressure. They persist after post-training because most benchmarks grade accuracy alone, which rewards guessing over admitting uncertainty. A simple scoring argument shows why. If a correct answer earns 1 point, an abstention earns 0, and a wrong answer costs `λ` points, a model with confidence `c` in its answer should respond only when

```text
c − λ·(1 − c) > 0 ⇔ c > λ / (1 + λ)
```

Under accuracy-only grading, `λ = 0`, so answering is always optimal and the model learns to guess. With `λ = 1`, the threshold is 50% confidence; with `λ = 3`, it is 75%. OpenAI's published SimpleQA figures illustrate the trade-off: gpt-5-thinking-mini abstained on 52% of questions, with 22% accuracy and a 26% error rate, while the older o4-mini abstained on 1%, with 24% accuracy and a 75% error rate. On accuracy alone, the older model looks slightly better; with a one-point penalty per error it scores −0.51 per question against −0.04.

Post-training adds failure modes of its own. Optimizing against a learned reward model can produce *reward hacking* (outputs that score well but are wrong) and *sycophancy* (agreeing with the user's stated view). Fine-tuning on a narrow task can cause catastrophic forgetting of earlier capabilities, so a fine-tuned variant has to be re-evaluated on general tasks, not only on the target task.

### 12.3 Input-time determinants: prompt and context

A language model conditions on everything in its context window, including features a human would consider irrelevant. Sclar et al. (ICLR 2024) measured sensitivity to meaning-preserving formatting choices such as separators, casing, and spacing. Accuracy varied by up to 76 points for LLaMA-2-13B between equivalent formats and by about 10 points on average across more than 50 tasks and several models, and the spread was not removed by adding few-shot examples, increasing model size, or instruction tuning. A single-prompt benchmark result therefore carries a wide hidden error bar, and a comparison between two models made with one fixed template can reverse under another.

The chat template is part of the model's interface contract. Each model is trained with specific role markers and special tokens, and a different structure degrades its output. The gpt-oss documentation is explicit: both models were trained with the harmony response format and should only be used with it, otherwise they will not work correctly. Serving open weights through a generic runtime with the wrong template is one of the most common causes of unexplained quality loss.

Context length and position matter as well. Liu et al., in "Lost in the Middle" (TACL 2024), found a U-shaped curve: performance is often highest when the relevant information sits at the beginning or end of the input and degrades significantly when it sits in the middle of a long context, even for models built for long contexts. In one multi-document question-answering setting, GPT-3.5-Turbo did worse with the answer in the middle of its context than with no documents at all (56.1% closed-book). An advertised context window is a capacity limit, not a guarantee of use; retrieval that returns fewer, better-ranked passages usually beats filling the window.

Retrieved and tool-provided content is also an attack surface. Instructions and data share one token stream, so text inside a retrieved document, web page, or email can be read as an instruction (prompt injection). Correctness in agentic systems therefore depends on isolating untrusted content and limiting the actions a model may take, not on the model alone.

Errors also compound in multi-step work. If each step of an agentic task succeeds independently with probability `p`, a task of `n` steps succeeds with probability

```text
P(task succeeds) = pⁿ
```

At 99% per step a 50-step task succeeds about 60% of the time; at 99.9% per step it succeeds about 95% of the time; at 95% per step a 20-step task succeeds only about 36% of the time. Small per-step gains, verification steps, and early error detection matter far more in long workflows than single-turn benchmarks suggest.

### 12.4 Inference-time determinants: decoding, precision and the serving system

Decoding settings change answers without changing the model. Low temperature or greedy decoding favors the most probable continuation and suits extraction, classification, and code; higher temperature increases diversity and, with it, the error rate. Reasoning models add a further dial, the test-time compute budget: the gpt-oss models, for example, expose low, medium, and high reasoning effort, trading latency and tokens for accuracy.

Quantization (section [7](#7-numerical-precision)) reduces memory and bandwidth at some cost in fidelity. Average benchmark loss is often small at 8 bits and larger at 4 bits, but the loss concentrates in long-tail knowledge, long contexts, arithmetic, and less common languages, which averages hide. KV-cache quantization has a similar effect on long-context recall. The rule is to evaluate the exact configuration that is deployed.

Even at temperature zero, served models are often not reproducible. Floating-point addition is not associative, and high-performance kernels choose different reduction orders depending on batch size, which in turn depends on server load. He and colleagues at Thinking Machines Lab (2025) showed that 1,000 temperature-zero completions of the same prompt on Qwen3-235B-A22B produced 80 distinct outputs, diverging around the 103rd token; with batch-invariant RMSNorm, matrix-multiplication, and attention kernels, all 1,000 were identical. Determinism has a price: in their Qwen3-8B test the deterministic path took 42 seconds against 26 seconds for default vLLM, about 1.6× slower. A deterministic mode is worth that cost for testing, auditing, and regression detection, and usually not for production throughput.

At fleet scale, hardware faults join the list. Silent data corruption in an accelerator or its HBM produces wrong numbers with no error signal; in training it can corrupt a checkpoint, and in inference it produces occasional, irreproducible wrong output. This ties model correctness directly to the reliability, availability, and serviceability (RAS) features discussed in sections [9.4](#94-power-cooling-and-reliability) and [17](#17-implications-for-platform-and-firmware-engineering).

### 12.5 Degradation modes

*Degradation* means a decline in output quality relative to an earlier baseline. Some causes lie in the model, some in the data it sees, and some in the system around it. Where the quality-chain table in section [12.1](#121-the-quality-chain) lists what sets quality, this table lists how it fails over time.

| **Mode** | **Mechanism** | **Typical symptom** | **Mitigation** |
|----|----|----|----|
| Knowledge staleness | The world changes after the training cutoff | Confident, outdated answers | Retrieval of current sources; periodic model refresh |
| Distribution shift | Production inputs differ from training and evaluation data | Quality drops on new products, languages or formats | Monitor input statistics; evaluate on recent production samples |
| Silent provider updates | A hosted model changes behind a stable name | Prompts and output parsers that worked stop working | Pin dated model versions; run regression suites on every change |
| Long-context decay | Weak use of mid-context information; attention dilution | Missed facts in long documents or long sessions | Retrieval and re-ranking; summarize and reset long sessions |
| Quantization loss | Reduced precision of weights, activations or KV cache | Errors on rare facts, arithmetic and long context | Evaluate the deployed precision; keep sensitive layers at higher precision |
| Catastrophic forgetting | Fine-tuning overwrites general capabilities | Target task improves while others regress | Parameter-efficient tuning; replay of general data; broad regression tests |
| Model collapse | Training on model-generated data over generations | Loss of diversity; rare cases disappear | Track data provenance; preserve human-generated data |
| Reward over-optimization | The policy exploits flaws in the reward model | Sycophancy; plausible but wrong answers | Verifiable rewards; held-out human evaluation |
| Injection and poisoning | Malicious instructions in inputs or training data | Ignored instructions, data leakage, trigger-based behavior | Isolate untrusted content; least-privilege tools; provenance controls |
| Serving nondeterminism | Batch-dependent floating-point reduction order | Different answers to the same prompt at temperature 0 | Batch-invariant kernels for testing; tolerance-based tests |
| Hardware faults | Silent data corruption; failing HBM or links | Rare, irreproducible wrong outputs | Fleet screening, in-field self-test, error telemetry |

These mechanisms are documented, not hypothetical. Chen, Zaharia, and Zou (2023) evaluated the March and June 2023 versions of GPT-4 and GPT-3.5 and found that the behavior of the "same" service changed substantially within three months. GPT-4's accuracy at identifying prime vs. composite numbers fell from 84% to 51%, partly because it became less amenable to chain-of-thought prompting, while GPT-3.5 improved on the same task, and both models made more formatting mistakes in generated code. An open-weight checkpoint cannot change underneath its user, but the serving stack, template, quantization, and inputs around it can.

*Model collapse* is the long-term, data-level version of the problem. Shumailov et al. (Nature, 2024) showed that indiscriminate use of model-generated content in training causes irreversible defects in which the tails of the original data distribution disappear, and that the effect occurs in LLMs as well as in simpler generative models. As more web text is machine-generated, curated human data and provenance tracking become more valuable to anyone training or fine-tuning a model.

### 12.6 Measuring and controlling quality

Because quality depends on the whole chain, it has to be measured on the deployed configuration and re-measured whenever any link changes. The practical controls are:

- Pin exact model versions or checkpoint hashes together with the tokenizer, chat template, precision, and runtime version, and treat a change to any of them as a release.

- Maintain a task-specific evaluation set drawn from real inputs with known answers, run it as a regression gate, and report a range over several prompt formats rather than a single number.

- Score abstentions separately from errors, and prefer configurations that say "I don't know" over configurations that guess.

- Ground factual answers in retrieved sources and require citations that can be checked.

- Use deterministic decoding and batch-invariant kernels when testing, so that real regressions can be told apart from noise.

- Monitor production for drift in input statistics, refusal rates, output length, and user corrections, and sample outputs for human review.

## 13. Reasoning models and test-time compute

Classic scaling spends compute at training time. *Reasoning models* also spend it at inference time: before the visible answer they generate a long chain of intermediate tokens (a "chain of thought") in which they plan, try approaches, check results, and backtrack. OpenAI described its o1 models [59] as trained to spend more time thinking before answering, and reported large gains on competition mathematics (83% on a qualifying exam for the International Mathematical Olympiad for a later model update, against 13% for GPT-4o). DeepSeek-R1-Zero showed that reinforcement learning with verifiable rewards, with no supervised fine-tuning first, is enough to elicit this behavior (section [5.5](#55-the-training-pipeline)); the full DeepSeek-R1 added cold-start data and multistage training and reported 79.8% pass@1 on AIME 2024.

Snell et al. (2024) [58] studied how to spend a fixed inference budget, using verifier-guided search and adaptive revision. Their compute-optimal allocation improved efficiency by more than 4× over a best-of-N baseline, and the best strategy depended on problem difficulty: easy prompts gain little from extra thinking, hard ones gain more. This is a second scaling axis: quality rises with thinking tokens as well as with parameters and training tokens.

The platform consequence is that cost moves into decode. Hidden reasoning tokens are billed as output tokens [69], they occupy the KV cache while they are generated, and they lengthen the time to the final answer even when that answer is short. A request that previously produced a few hundred tokens can now produce many thousands, so the memory-bandwidth limits of section [6.1](#61-prefill-and-decode) and the capacity limits of section [6.2](#62-the-kv-cache) bind earlier. Vendors expose controls for this, such as a thinking-token budget or an effort level, and the names and semantics differ by model. Measure actual token usage and completion quality for the workload rather than assuming a fixed multiplier. Reasoning also does not remove the failure modes of section [12.5](#125-degradation-modes): a long chain can be fluent and still wrong, and a verifier or test is still the dependable check.

## 14. Agents, tools and context engineering

An *agent* is a language model run in a loop with tools. The model emits a structured request to call a tool, the host executes it, and the result is added to the context for the next model step, until the model produces a final answer or a limit is reached. Each step is one inference call, so the cost of an agent task is the sum of many prefill and decode passes over a growing context.

*Tool calling* (function calling) is the interface: the host describes each tool with a name, a description, and a JSON Schema for its parameters, and the model returns a call that matches it, often with structured decoding (section [6.6](#66-faster-decoding-disaggregated-serving-and-structured-output)). The *Model Context Protocol* (MCP) standardizes how hosts connect to tool providers. In the 2026-07-28 revision of the specification, hosts, clients, and servers exchange JSON-RPC 2.0 messages [60], and a server can offer *tools* (functions, discovered with `tools/list` and invoked with `tools/call`), *resources* (data and context), and *prompts* (templates). The standard transports are newline-delimited JSON-RPC over a subprocess's standard input and output (stdio), and Streamable HTTP. MCP revisions differ, for example in whether a session is initialized first, so check the revision a given client and server implement.

*Context engineering* is the practice of choosing what goes into the context at each step: instructions, tool definitions, retrieved data, and conversation history (Anthropic, 2025) [61]. Everything in the context costs prefill compute and KV-cache memory and competes for attention (section [12.3](#123-input-time-determinants-prompt-and-context)), so the goal is the smallest set of tokens that makes the next step correct. Common techniques are summarizing or trimming old turns, loading tool definitions on demand, storing notes outside the context as *memory* and reading them back, and returning compact tool results instead of raw output.

*Retrieval-augmented generation* (RAG; Lewis et al., 2020) [62] fetches relevant passages from an external index instead of placing a whole corpus in every prompt. Long contexts reduce the need for retrieval, but they are not a substitute for it: the "lost in the middle" study (Liu et al., 2024) [23] found position-dependent degradation on the models it tested, and a longer context costs more per request. Evaluate retrieval recall, placement, latency, and provenance for the actual task.

Agents also widen the failure and attack surface. Every tool result is untrusted input, and every tool is an action the model can take, which is why section [15](#15-safety-security-and-alignment) treats permissions as a platform concern. Errors compound across steps (section [12.5](#125-degradation-modes)), so long workflows need checkpoints, verification steps, and limits on steps and spend.

## 15. Safety, security and alignment

*Alignment* methods shape what a model tries to do. Reinforcement learning from human feedback (RLHF; section [5.5](#55-the-training-pipeline)) trains on human rankings of outputs (Ouyang et al., 2022) [65]. Constitutional AI (Bai et al., 2022) [66] instead has the model critique and revise its own outputs against written principles, then trains on AI-generated preferences. Neither method makes a model immune to misuse or manipulation, so deployments add defenses around the model.

Two attack classes matter most. A *jailbreak* tries to get a model to ignore its safety behavior. *Prompt injection* tries to redirect the application: in *direct* injection the attacker writes the prompt, and in *indirect* injection the instructions arrive inside content the model reads, such as a web page, a document, an email, or a tool result. The OWASP Top 10 for LLM Applications (2025) lists prompt injection as LLM01 [63] and excessive agency (a model given too much functionality, permission, or autonomy) [64] as LLM06. A model cannot reliably tell instructions from data in its own context, so injection is a property of the architecture, not a bug that a better prompt fixes.

The dependable controls therefore sit outside the model:

- **Least privilege.** Give each agent and tool only the identities, scopes, and data it needs, and prefer read-only tools.
- **Enforce in code.** Validate tool arguments and outputs against schemas, and authorize actions in the host, not by asking the model.
- **Isolate untrusted content.** Keep retrieved and tool-provided text separate from instructions, and do not let it trigger sensitive actions unaided.
- **Human approval** for consequential or irreversible operations such as writes, deletions, payments, and firmware or configuration changes.
- **Logging and rate limits** so that unexpected behavior is detected and bounded.

MCP's own security guidance says tool descriptions from servers that are not trusted must be treated with caution and calls for explicit user consent controls. Guardrail models and content filters help detect problems, but they are probabilistic and should not be the only barrier. For platform teams this connects to section [11.4](#114-security-and-supply-chain-of-model-weights) (the model as a supply-chain artifact) and section [17](#17-implications-for-platform-and-firmware-engineering) (attestation and signed, measured components).

## 16. Cost and energy per token

Cost and energy are the same engineering problem seen from two sides: both come from FLOPs, bytes moved, and idle hardware. Published estimates vary widely because their boundaries and assumptions differ, so compare them only with those in view.

| **Source** | **Estimate** | **What it covers** |
|----|----|----|
| Epoch AI (2025) [67] | ≈ 0.3 Wh for a typical GPT-4o text query | A calculation, not a measurement, based on assumed output length, active parameter count, hardware, and utilization |
| Google (2025) [68] | 0.24 Wh median Gemini Apps text prompt | Measured from production serving, including accelerator, host, idle capacity, and data-center overhead; reported 33× lower than a year earlier |
| Oviedo et al. (2025) [70] | ≈ 0.31 Wh median per query for frontier-scale models; ≈ 3.91 Wh in a test-time-scaling scenario with queries 15× longer | Modeled scenarios, not measurements of every reasoning model |

The drivers follow from the earlier sections. Prefill is compute-bound and decode is bandwidth-bound, so energy per generated token depends heavily on batch size and utilization: an idle or lightly batched accelerator spends close to full power for little output. Long inputs, long outputs, and reasoning tokens (section [13](#13-reasoning-models-and-test-time-compute)) all multiply the work per request, and agents multiply it again across steps (section [14](#14-agents-tools-and-context-engineering)). Total cost of ownership therefore includes accelerator capacity and utilization, memory, networking, host power, cooling, idle redundancy, and amortized facility cost, not just a token price.

The main levers are the ones already covered: batching and caching (section [6.3](#63-batching-and-arithmetic-intensity), [6.5](#65-making-inference-cheaper)), quantization (section [7](#7-numerical-precision)), smaller or distilled models (section [5.6](#56-synthetic-data-and-distillation)), speculative decoding and disaggregation (section [6.6](#66-faster-decoding-disaggregated-serving-and-structured-output)), and limiting reasoning effort. Validate quality and latency alongside energy for each change, and use platform telemetry (section [9.4](#94-power-cooling-and-reliability)) to measure the result on the deployed system.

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

Two cross-cutting points follow. First, the boundary between firmware, infrastructure software, and ML operations is blurring: a firmware change to power capping or error handling can move model throughput or correctness as much as a kernel change. Second, AI assistance for firmware work itself, such as code review, log triage, and datasheet parsing, needs the same evaluation discipline as any other deployment (section [12.6](#126-measuring-and-controlling-quality) and [Appendix C](models.md)).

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


## Appendix C. Evaluation of frontier and open-weight models

The model evaluation, a dated snapshot of leading closed and open-weight models with suggested choices by use case, now lives on its own page: [Models](models.md).

## References

1.  Vaswani et al., "Attention Is All You Need," NeurIPS 2017. <https://arxiv.org/abs/1706.03762>

2.  Kaplan et al., "Scaling Laws for Neural Language Models," 2020. <https://arxiv.org/abs/2001.08361>

3.  Hoffmann et al., "Training Compute-Optimal Large Language Models" (Chinchilla), 2022. <https://arxiv.org/abs/2203.15556>

4.  Rumelhart, Hinton, and Williams, "Learning representations by back-propagating errors," Nature, 1986. <https://doi.org/10.1038/323533a0>

5.  Krizhevsky, Sutskever, and Hinton, "ImageNet Classification with Deep Convolutional Neural Networks," NeurIPS 2012. <https://papers.nips.cc/paper/2012/hash/c399862d3b9d6b76c8436e924a68c45b-Abstract.html>

6.  Shoeybi et al., "Megatron-LM: Training Multi-Billion Parameter Language Models Using Model Parallelism," 2019. <https://arxiv.org/abs/1909.08053>

7.  Rajbhandari et al., "ZeRO: Memory Optimizations Toward Training Trillion Parameter Models," 2019. <https://arxiv.org/abs/1910.02054>

8.  Dao et al., "FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness," 2022. <https://arxiv.org/abs/2205.14135>

9.  Kwon et al., "Efficient Memory Management for Large Language Model Serving with PagedAttention," 2023. <https://arxiv.org/abs/2309.06180>

10. Ouyang et al., "Training language models to follow instructions with human feedback," 2022. <https://arxiv.org/abs/2203.02155>

11. NVIDIA, "Inside NVIDIA Rubin GPU Architecture," NVIDIA Technical Blog, July 2026. <https://developer.nvidia.com/blog/inside-nvidia-rubin-gpu-architecture-powering-the-era-of-agentic-ai/>

12. ServeTheHome, "NVIDIA Updates Rubin GPU Specs as First Production Hardware Arrives," October 2026. <https://www.servethehome.com/nvidia-updates-rubin-gpu-specs-as-first-production-hardware-arrives/>

13. NVIDIA, GB200 NVL72 and DGX GB200 product pages. <https://www.nvidia.com/en-us/data-center/gb200-nvl72/> and <https://www.nvidia.com/en-us/data-center/dgx-gb200/>

14. Google Cloud, "TPU7x (Ironwood)" documentation. <https://docs.cloud.google.com/tpu/docs/tpu7x>

15. Google Cloud Blog, "From silicon to softmax: Inside the Ironwood AI stack," November 2025. <https://cloud.google.com/blog/products/compute/inside-the-ironwood-tpu-codesigned-ai-stack>

16. Jouppi and Lakshmanamurthy, "Ironwood," Hot Chips 2025. <https://ieeexplore.ieee.org/document/11154400>

17. Workstation Specialists, "NVIDIA Vera Rubin Explained: Chips, Racks, Specs, Power and Cooling," November 2026. <https://www.workstation.co.uk/en/technical-notes/nvidia-vera-rubin-platform-datasheet-technote?uuid=nvidia-vera-rubin-technote-article-01>

18. Open Source Initiative, "The Open Source AI Definition 1.0," 2024. <https://opensource.org/ai/open-source-ai-definition>

19. OpenAI, "Introducing gpt-oss," August 5, 2025, and the gpt-oss model repository. <https://openai.com/index/introducing-gpt-oss/>

20. Meta, "Llama 4 Community License Agreement," effective April 5, 2025. <https://www.llama.com/llama4/license/>

21. Kalai, Nachum, Vempala, and Zhang, "Why Language Models Hallucinate," OpenAI, September 2025. <https://arxiv.org/abs/2509.04664>

22. Sclar, Choi, Tsvetkov, and Suhr, "Quantifying Language Models' Sensitivity to Spurious Features in Prompt Design," ICLR 2024. <https://arxiv.org/abs/2310.11324>

23. Liu et al., "Lost in the Middle: How Language Models Use Long Contexts," Transactions of the ACL 12, 2024. <https://doi.org/10.1162/tacl_a_00638>

24. He et al., "Defeating Nondeterminism in LLM Inference," Thinking Machines Lab, September 2025. <https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/>

25. Chen, Zaharia, and Zou, "How Is ChatGPT's Behavior Changing over Time?" arXiv:2307.09009, 2023. <https://arxiv.org/abs/2307.09009>

26. Shumailov et al., "AI models collapse when trained on recursively generated data," Nature 631, 2024. <https://doi.org/10.1038/s41586-024-07566-y>

27. Epoch AI, "Open-weight vs. closed models: the capabilities gap," May 2026, and open-models topic page. <https://epoch.ai/data-insights/open-closed-eci-gap>

28. Artificial Analysis, LLM leaderboard and Intelligence Index v5.0.1, November 2026. <https://artificialanalysis.ai/leaderboards/models>

29. LMArena text leaderboard, November 2026. <https://arena.ai/leaderboard/chat/text>

30. OpenAI, "Introducing GPT-6.2 Astra and Sol," November 2026. <https://openai.com/index/introducing-gpt-6-2-astra-sol/>

31. Anthropic, "Claude Opus 5.5" and system card, September 2026. <https://www.anthropic.com/claude-opus-5-5>

32. Anthropic, "Claude Sonnet 5.5," September 2026. <https://www.anthropic.com/claude-sonnet-5-5>

33. Google DeepMind, "Gemini 4 Carbon" model card, November 2026. <https://deepmind.google/models/model-cards/gemini-4-carbon/>

34. xAI, "Grok 4.7," September 2026. <https://x.ai/news/grok-4-7>

35. Moonshot AI, Kimi K3.1 Pro model card. <https://huggingface.co/moonshotai/Kimi-K3.1-Pro>

36. Alibaba Qwen, Qwen3.8-2.4T-A95B model card. <https://huggingface.co/Qwen/Qwen3.8-2.4T-A95B>

37. DeepSeek, DeepSeek-V4-Pro-0813 model card. <https://huggingface.co/deepseek-ai/DeepSeek-V4-Pro-0813>

38. Z.ai, GLM-5.3 model card. <https://huggingface.co/zai-org/GLM-5.3>

39. Mistral AI, "Mistral Large 4," November 2026. <https://mistral.ai/news/mistral-large-4-oss/>

40. Meta, "Muse Spark Open," October 2026. <https://research.meta.ai/blog/muse-spark-open>

41. NVIDIA, "Nemotron 3 Ultra." <https://research.nvidia.com/labs/nemotron/Nemotron-3-Ultra/>

42. Google, Gemma 4 model card. <https://ai.google.dev/gemma/docs/core/model_card_4>

43. Microsoft Research, "Phi-4-reasoning-vision and the lessons of training a multimodal reasoning model," March 2026. <https://www.microsoft.com/en-us/research/blog/phi-4-reasoning-vision-and-the-lessons-of-training-a-multimodal-reasoning-model/>

44. Gu and Dao, "Mamba: Linear-Time Sequence Modeling with Selective State Spaces," 2023. <https://arxiv.org/abs/2312.00752>

45. Dao and Gu, "Transformers are SSMs: Generalized Models and Efficient Algorithms Through Structured State Space Duality," 2024. <https://arxiv.org/abs/2405.21060>

46. Katharopoulos et al., "Transformers are RNNs: Fast Autoregressive Transformers with Linear Attention," 2020. <https://arxiv.org/abs/2006.16236>

47. Lieber et al., "Jamba: A Hybrid Transformer-Mamba Language Model," 2024. <https://arxiv.org/abs/2403.19887>

48. Liu et al., "Visual Instruction Tuning" (LLaVA), 2023. <https://arxiv.org/abs/2304.08485>

49. Rombach et al., "High-Resolution Image Synthesis with Latent Diffusion Models," 2022. <https://arxiv.org/abs/2112.10752>

50. Gunasekar et al., "Textbooks Are All You Need" (Phi-1), 2023. <https://arxiv.org/abs/2306.11644>

51. DeepSeek-AI, "DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning," 2025. <https://arxiv.org/abs/2501.12948>

52. Leviathan, Kalman, and Matias, "Fast Inference from Transformers via Speculative Decoding," 2022. <https://arxiv.org/abs/2211.17192>

53. Li et al., "EAGLE: Speculative Sampling Requires Rethinking Feature Uncertainty," 2024. <https://arxiv.org/abs/2401.15077>

54. Cai et al., "Medusa: Simple LLM Inference Acceleration Framework with Multiple Decoding Heads," 2024. <https://arxiv.org/abs/2401.10774>

55. Zhong et al., "DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving," 2024. <https://arxiv.org/abs/2401.09670>

56. Qin et al., "Mooncake: A KVCache-centric Disaggregated Architecture for LLM Serving," 2024. <https://arxiv.org/abs/2407.00079>

57. vLLM documentation, "Disaggregated Prefilling (experimental)." <https://docs.vllm.ai/en/latest/features/disagg_prefill.html>

58. Snell et al., "Scaling LLM Test-Time Compute Optimally can be More Effective than Scaling Model Parameters," 2024. <https://arxiv.org/abs/2408.03314>

59. OpenAI, "Learning to Reason with LLMs," September 2024. <https://openai.com/index/learning-to-reason-with-llms/>

60. Model Context Protocol specification, revision 2026-07-28. <https://modelcontextprotocol.io/specification/2026-07-28>

61. Anthropic, "Effective context engineering for AI agents," 2025. <https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents>

62. Lewis et al., "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks," 2020. <https://arxiv.org/abs/2005.11401>

63. OWASP, "LLM01:2025 Prompt Injection," OWASP Top 10 for LLM Applications 2025. <https://genai.owasp.org/llmrisk/llm01-prompt-injection/>

64. OWASP, "LLM06:2025 Excessive Agency," OWASP Top 10 for LLM Applications 2025. <https://genai.owasp.org/llmrisk/llm062025-excessive-agency/>

65. Ouyang et al., "Training language models to follow instructions with human feedback" (InstructGPT), 2022. <https://arxiv.org/abs/2203.02155>

66. Bai et al., "Constitutional AI: Harmlessness from AI Feedback," 2022. <https://arxiv.org/abs/2212.08073>

67. Epoch AI, "How much energy does ChatGPT use?," 2025. <https://epoch.ai/gradient-updates/how-much-energy-does-chatgpt-use>

68. Elsworth et al., "Measuring the environmental impact of delivering AI at Google Scale," 2025. <https://arxiv.org/abs/2508.15734>

69. OpenAI, "Reasoning models" guide (reasoning tokens are billed as output tokens). <https://platform.openai.com/docs/guides/reasoning>

70. Oviedo et al., "Energy Use of AI Inference: Efficiency Pathways, and Test-Time Scaling," 2025. <https://arxiv.org/abs/2509.20241>
