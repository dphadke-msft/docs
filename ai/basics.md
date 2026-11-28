# AI Fundamentals: Tokens, Models, Training, Inference and the Hardware That Runs Them

*Last updated: November 27, 2026.*

Follow a prompt from text to tokens to an answer, and see what the accelerator must compute, move, and store along the way.

Related pages: [Hardware and scaling](hardware-and-scaling.md), [Models](models.md), [Quality and agents](quality-and-agents.md), [Working with agents](working-with-agents.md).

<details markdown="1">
<summary>Contents</summary>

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

</details>

## 1. Introduction and scope

A large language model (LLM) takes a sequence of *tokens* (pieces of text) and estimates how likely each possible next token is. Its *parameters* are numbers learned during training. During *inference*, the model uses those numbers to generate an answer without changing them.

Training and inference stress a platform in different ways:

- **Training:** Adjust the parameters to improve next-token predictions. For a dense model, budget about 6 floating-point operations (FLOPs) per parameter per training token. A 70-billion-parameter (70B) model trained on 15 trillion tokens needs ≈ 6.3 × 10²⁴ FLOPs. At 40% of peak, that is about 22–23 days on 8,192 H100 graphics processing units (GPUs), before interruptions.
- **Inference:** Process the prompt together (*prefill*), then generate the answer one token at a time (*decode*). Prefill often runs out of arithmetic throughput first. Decode for a single request often runs out of memory bandwidth first.

Adding accelerators helps only if the rack can power and cool them and the interconnect can feed them. Answer quality is a separate engineering question: it depends on the training data, prompt format, numerical precision, and serving software as well as the model.

**Learning path.** Start with the fundamentals, then follow the question you need to answer. Section numbers run across all of the pages; gaps in a page's contents point to material on a companion page.

| Page | Read it when you want to… |
|---|---|
| [Basics](#3-tokens-turning-language-into-numbers) | Follow a token through training and inference (sections 1–7), then see how reasoning and safety change the picture (13 and 15). |
| [Hardware and scaling](hardware-and-scaling.md) | Size a system, find its bottleneck, and estimate what it costs to serve a request (8–10 and 16). |
| [Models](models.md) | Decide what to host yourself and what to buy as a service (11); use [Appendix C](models.md#appendix-c-evaluation-of-frontier-and-open-weight-models) to build a shortlist. |
| [Quality and agents](quality-and-agents.md) | Diagnose a wrong answer, evaluate an application, or design a tool-using workflow (12 and 14). |
| [Working with agents](working-with-agents.md) | Write prompts, instructions, and skills that an agent can follow, and test them ([Appendix D](working-with-agents.md#appendix-d-writing-effective-prompts-instructions-and-skills)). |

Return to [platform and firmware implications](#17-implications-for-platform-and-firmware-engineering) and the [conclusion](#18-conclusion) to connect those decisions to the rack.

Unless noted, hardware figures are vendor-published peaks, not sustained rates. Well-tuned training usually delivers 30% to 60% of peak; latency-bound inference can deliver far less. The worked examples are estimates, not measurements. Product and benchmark details reflect November 2026.

## 2. A short chronicle of AI

Three developments recur in this history: a method that works, data to train it on, and hardware that can run it. When progress fell short of expectations, interest and funding declined; these periods became known as “AI winters.”

### 2.1 Foundations (1943 to 1969)

In 1943, McCulloch and Pitts modeled a neuron as a logic unit that fires when its input crosses a threshold. Shannon's information theory (1948) supplied measures of uncertainty still used to score language models. The 1956 Dartmouth workshop gave artificial intelligence its name.

Rosenblatt built the perceptron, an early trainable network, in hardware in 1958. In 1969, Minsky and Papert showed a limit of a single layer: it cannot represent exclusive OR (XOR). Funding shifted toward systems based on explicit rules.

### 2.2 Symbolic AI, backpropagation and the long middle (1970 to 2005)

Expert systems encoded human knowledge as rules. They dominated the 1970s and 1980s, but their brittleness contributed to the second AI winter.

Neural networks offered a different approach: learn from examples. Backpropagation, popularized in 1986 [4], calculated how each weight contributed to prediction error. The universal approximation theorem (1989) established what a network could represent in principle. LeCun's convolutional networks (1989) recognized patterns in images; long short-term memory (LSTM) networks (1997) retained information across a sequence. In 2003, Bengio's language model learned numerical representations of words while predicting the next word.

### 2.3 The deep learning era (2006 to 2016)

[CUDA](hardware-and-scaling.md#81-why-ai-needs-accelerators) (2007) made NVIDIA GPUs easier to program for general-purpose work. ImageNet (2009) supplied a large set of labeled images. AlexNet (2012) [5] brought the two together: trained on two consumer GPUs, it won the ImageNet challenge by a wide margin.

By 2015, researchers were using word embeddings, sequence-to-sequence models, attention, the Adam optimizer, and residual networks. That year Google deployed its first tensor processing unit (TPU), a chip designed for matrix arithmetic, for inference.

### 2.4 Transformers and scale (2017 to 2022)

The transformer (2017) [1] replaced a sequential calculation with *attention*: each position can combine information from other positions. During training, many positions can be processed together on matrix hardware such as the V100's Tensor Cores.

GPT and BERT (2018) established a pattern: train a general model first, then adapt it. Megatron-LM and ZeRO (2019) helped distribute training across devices. GPT-3 (2020) demonstrated the benefits of scale, and Kaplan et al. [2] measured how prediction error changed with scale.

In 2022, Chinchilla [3] revised the balance of model size and training data for a fixed compute budget. FlashAttention [8] reduced memory traffic during attention. Reinforcement learning from human feedback (RLHF) [10] used preferences over responses to train instruction-following models such as those behind ChatGPT.

### 2.5 The generative AI build-out (2023 to 2026)

From 2023, GPT-4 and open-weight models such as Llama brought LLMs into wider use. Open-weight means the trained parameters are available to download under a license.

Servers began allocating the *key/value (KV) cache* in pages: this cache stores information from earlier tokens so the model need not recompute it [9]. Mixture-of-experts (MoE) models saved arithmetic by using only a subset of their component networks, or *experts*, for each token. From 2024, reasoning models spent more compute per answer, shifting more work to inference.

Hardware also grew beyond a single server. GB200 NVL72 connects 72 GPUs through NVLink in a liquid-cooled rack. Google's Ironwood TPU reached general availability in March 2026. The first Vera Rubin NVL72 systems began reaching general availability in the fourth quarter of 2026.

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

A *tokenizer* splits text into units and assigns each one an integer ID from a fixed vocabulary. One character per token makes sequences long. One word per token leaves no ID for an unfamiliar word. Subword tokenizers can represent a familiar word as one token and an unfamiliar one as several pieces.

One common method is *byte-pair encoding* (BPE). To build a byte-level BPE vocabulary, start with 256 byte values. Repeatedly merge the most frequent adjacent pair into a new entry until the vocabulary reaches its target size, typically 32,000 to 256,000 entries. The original bytes remain available, so any input can be encoded. Alternatives include WordPiece and the unigram model used by SentencePiece.

For English prose, a rough estimate is three-quarters of a word, or four characters, per token. Code, numbers, and non-Latin scripts often take more tokens per character. Size requests in tokens rather than characters: a longer token sequence uses more of the model's context window (the number of tokens it can use at once) and can increase latency and cost.

### 3.2 Embeddings

A token ID selects a row from the *embedding matrix* `W_E`. The matrix has shape `|V| × d`: one row per vocabulary entry and `d` numbers per row (the model width, for example 4,096 or 8,192). That row is the token's *embedding*. Training can place tokens used in similar contexts near each other in this space. Semantic search uses the same idea to find related passages; retrieval-augmented generation (RAG) adds retrieved passages to a prompt.

Attention alone does not encode word order. The original transformer added fixed sinusoidal vectors to mark positions. Rotary position embeddings (RoPE) instead rotate pairs of query and key coordinates according to each token's position. When attention compares a query with a key, their relative distance affects the result. Scaling the rotation frequencies is one way to extend the context window.

### 3.3 Next-token prediction

An *autoregressive* model predicts each token from the ones before it. The probability of the whole sequence is the product of those conditional probabilities:

```text
P(x1, ..., xT) = P(x1) × P(x2 | x1) × ... × P(xT | x1, ..., xT-1)
```

At each step, the model converts its final vector `h` into one score, or *logit*, per vocabulary entry: `z = W_U·h`. Here `W_U` is the output (unembedding) matrix, and there are `|V|` scores. *Softmax* converts the scores into probabilities: `p_i = exp(z_i) / Σ_j exp(z_j)`. The server chooses a token, appends it to the sequence, and repeats.

## 4. Models: the transformer and its variants

### 4.1 Neural networks as function approximators

A neural network passes a vector through a series of layers. One layer computes `y = σ(W·x + b)`: multiply the input by a weight matrix `W`, add a bias vector `b`, then apply a nonlinear function `σ` such as ReLU or GELU. Without that last step, stacking layers would still give just one affine transformation.

The universal approximation theorem explains why nonlinearity matters: a sufficiently wide network can approximate a continuous function on a bounded, closed domain. The theorem does not tell us how to find the weights or whether predictions will hold up on new data.

### 4.2 Attention

The core operation of a transformer is *scaled dot-product attention*. Each token's vector is projected into three vectors: a query (what this token is looking for), a key (what it offers) and a value (what it contributes). For a sequence stacked into matrices Q, K, and V:

```text
Attention(Q, K, V) = softmax(Q·Kᵀ / √d_k + M) · V
```

For `n` tokens, `Q·Kᵀ` gives an `n × n` table: each row compares one query with every key. Dividing by `√d_k`, the square root of the key width, keeps large scores from saturating the softmax. The causal mask `M` sets future positions to minus infinity; a token can use its own position and earlier ones, but not later ones. Softmax turns each row into weights that sum to one. Multiplying by `V` then mixes the values in those proportions.

Multi-head attention runs `n_h` attention operations in parallel using different projections, then joins their outputs. One head might track syntax while another connects a pronoun to its referent. In grouped-query attention (GQA), several query heads share one key/value head. This reduces cache size by the grouping factor, often with little quality loss. Multi-query attention takes sharing furthest: all query heads use the same key/value head.

Doubling sequence length roughly quadruples the work for full attention. A straightforward implementation also stores the full square score matrix. FlashAttention instead works on tiles that fit in on-chip SRAM, so it avoids storing the full `n × n` matrix in accelerator memory. It still performs the quadratic amount of arithmetic.

### 4.3 The transformer block

A decoder-only transformer stacks `L` blocks of the same design, each with its own weights. Each block performs two updates:

1. Normalize the token vectors (usually with root mean square normalization, RMSNorm). Apply self-attention to mix information across tokens, then add the result back to the input.

2. Normalize again, then apply the same feed-forward network (FFN) to each position separately. A common gated FFN, SwiGLU, expands the width by a factor of ≈ 3–4 and projects back. Add that result back too.

These additions are *residual connections*. Each token keeps a running vector, the *residual stream*, that every block reads and updates. This helps make stacks of 80 or more layers trainable.

With a gated FFN and grouped-query attention, about 80% of a block's parameters are in the FFN (≈ 82% in the 70B example here). With full multi-head attention and a plain 4× FFN, the split is closer to two-thirds FFN and one-third attention. Both rely on matrix multiplications.

### 4.4 Parameters, FLOPs and model families

For a dense decoder-only model, start by counting its `N` non-embedding parameters. Using each weight once costs one multiply and one add: ≈ `2N` FLOPs per token in a forward pass. Add ≈ `2·L·n·d` for attention, where `L` is layer count, `n` is context length, and `d` is model width.

At short contexts, the weight term dominates. At 128K tokens, the balance can reverse: for a 70-billion-parameter model with 80 layers and width 8,192, attention costs ≈ 1.7 × 10¹¹ FLOPs per token, compared with ≈ 1.4 × 10¹¹ from the weights.

A *mixture-of-experts* (MoE) layer replaces one FFN with several expert FFNs. A small router selects the top-k experts for each token, commonly 2 to 8 out of 64 to 256. Count active parameters to estimate arithmetic, but count *all* parameters to size weight memory. If the selected experts live on different devices, the interconnect must also carry tokens to them.

Beyond text, the same blocks process images (vision transformers split an image into patches that act as tokens), audio, and video. Diffusion models, used for image and video generation, learn to reverse a gradual noising process, and increasingly use transformer backbones as well.

### 4.5 Beyond dense attention: state-space models, hybrids and multimodal inputs

In a transformer, the key/value cache grows as the input gets longer (section [6.2](#62-the-kv-cache)). A *state-space model* (SSM) instead updates a fixed-size state after each token. Its memory for that state does not grow with context length.

Mamba (Gu and Dao, 2023) [44] uses the current input to decide what to retain. Its authors reported about 5× higher generation throughput than similarly sized transformers. Mamba-2 (Dao and Gu, 2024) [45] describes a mathematical relationship between SSMs and attention (“state-space duality”). Its 2–8× speedup is for the **core layer**, not end-to-end generation.

Another approach, *linear attention* (Katharopoulos et al., 2020) [46], transforms queries and keys so cost grows linearly rather than quadratically with sequence length. It does not compute the same result as softmax attention.

A *hybrid* combines layer types. Jamba (Lieber et al., 2024) [47] interleaves transformer and Mamba layers and uses experts in some layers. Its authors reported contexts up to 256K tokens on a single 80 GB GPU. The attention layers still need a KV cache. To compare designs, budget for weights, recurrent state, and the remaining cache at your batch size and context length. Measure speed and quality on the target workload and hardware.

A *multimodal* model accepts more than one kind of input. LLaVA (Liu et al., 2023) [48] connects a pretrained image encoder to a language model and tunes them to follow instructions. The encoder adds work before prompt processing, and the resulting image tokens take space in the context window.

Generating an image is a different task. Latent diffusion (Rombach et al., 2022) [49] removes noise from a compressed image representation over several steps. An autoregressive image model predicts one image token after another. Both have sequential work; neither approach is always faster or smaller.

## 5. Training

### 5.1 The objective: cross-entropy

During pre-training, each position in a text supplies a target: the token that actually comes next. A high predicted probability for that token gives a small penalty; a low probability gives a large one. Training minimizes the average penalty over `T` positions:

```text
Loss = −(1/T) Σ_t log P_θ(x_t | x_<t)
```

This average is the *cross-entropy loss*. Natural logarithms give units of *nats*; base-2 logarithms give bits. With natural logs, `perplexity = exp(Loss)` expresses the loss as an effective number of equally likely next-token choices. Lower is better on the same evaluation data with the same tokenizer. Grammar, facts, reasoning patterns, and code structure can all help a model predict the next token.

### 5.2 Backpropagation and optimization

A *gradient* tells the optimizer how changing a parameter would change the loss locally. *Backpropagation* computes gradients by applying the chain rule backward through the layers. For each matrix multiplication in the forward pass, the backward pass needs gradients for both inputs and weights. That costs roughly twice the forward pass, giving this estimate for dense models:

```text
Training FLOPs ≈ 6 · N · D
```

Here `N` is the parameter count and `D` the number of training tokens: about `2N` FLOPs forward plus `4N` backward per token.

Stochastic gradient descent uses a small batch of examples to estimate the gradient `g`. The update θ ← θ − η·g moves the parameters `θ` in the direction of lower loss; the learning rate `η` sets the step size.

A common optimizer, AdamW, tracks running averages of each gradient and its square to adjust the step size per parameter. It also applies weight decay separately. Training typically increases the learning rate over the first few thousand steps, then lowers it on a cosine or linear schedule. Gradient clipping limits unusually large updates.

### 5.3 Memory footprint of training

Training needs memory for more than weights. A common mixed-precision AdamW budget is 16 bytes per parameter: 2 for a 16-bit bfloat16 (BF16) weight, 2 for its BF16 gradient, and 12 for three 32-bit floating-point (FP32) values: a master weight and two running averages. For 70B parameters, that is `70 × 10⁹ × 16 bytes = 1,120 GB` before saving any intermediate results.

Those intermediate results, called *activations*, are needed for the backward pass. They grow with batch size and sequence length. Activation checkpointing saves only some activations and recomputes the rest, at a cost of roughly one extra forward pass. When the state will not fit on one accelerator, *sharding* splits it across devices (section [10](hardware-and-scaling.md#10-scaling-vertical-versus-horizontal)).

### 5.4 Scaling laws and compute-optimal training

Kaplan et al. (2020) observed that loss falls as a smooth power law in parameters, data, and compute over many orders of magnitude. Hoffmann et al. (2022), the Chinchilla paper, fitted the form:

```text
L(N, D) = E + A / N^α + B / D^β
```

The fitted constants were roughly `E ≈ 1.69`, `A ≈ 406.4`, `B ≈ 410.7`, `α ≈ 0.34`, and `β ≈ 0.28`. `E` is the estimated floor on loss. The other terms describe the penalties for limited model size and training data.

For fixed training compute `C ≈ 6ND`, the Chinchilla heuristic suggests about 20 training tokens per parameter. For a 70B model, that is about 1.4 trillion tokens.

The cheapest model to *train* is not necessarily the cheapest to *serve* at a given quality. A smaller model uses less arithmetic per generated token, so it can be worth training it longer. For example, 15 trillion tokens for a 70B model is more than 10× the Chinchilla ratio. Training costs `6 × 70 × 10⁹ × 15 × 10¹² ≈ 6.3 × 10²⁴` FLOPs.

An H100 peaks at 989 dense BF16 TFLOP/s (trillion FLOPs per second). At 40% model FLOPs utilization (MFU), useful model arithmetic averages 40% of peak (section [9.2](hardware-and-scaling.md#92-utilization-metrics)). That gives ≈ 4.4 million GPU-hours, or ≈ 22.5 days on 8,192 GPUs, **before restarts or failures**.

### 5.5 The training pipeline

A training pipeline can include these stages:

1. **Prepare the data.** Collect, deduplicate, and filter for quality, toxicity, and privacy. Mix sources such as web text, code, books, mathematics, and multilingual text, then tokenize them.

2. **Pre-train.** Predict the next token over trillions of tokens. A final phase may use long documents to extend the context window.

3. **Teach instruction following.** Supervised fine-tuning (SFT) trains on curated pairs of instructions and responses.

4. **Learn preferences.** RLHF can train a reward model from ranked answers, then optimize for that reward with proximal policy optimization (PPO). Direct preference optimization (DPO) trains on preference pairs without a separate reward model.

5. **Reward verifiable results.** Unit tests, math checkers, and tool outcomes can score a response. Since 2024, such rewards have played a major role in training models to reason and use tools.

6. **Test before release.** Evaluate quality, deliberately probe for unsafe behavior (red-teaming), and address the failures.

Low-rank adaptation (LoRA) is a cheaper way to adapt a trained model: keep the original weights fixed and train small adapter matrices instead. This can make domain-specific tuning feasible on a single node.

### 5.6 Synthetic data and distillation

*Synthetic data* describes where examples come from: a model generates them. It can supply instruction and reasoning examples or fill gaps in code, mathematics, and rare languages.

*Distillation* describes how a model learns: a smaller *student* imitates a larger *teacher's* outputs or probabilities. Distillation can use real inputs, and synthetic data need not be used to train a student.

Two examples illustrate the distinction:

- **Synthetic data:** Microsoft's Phi-1 (Gunasekar et al., 2023) [50] is a 1.3B-parameter code model. It trained on 6B tokens of filtered web data plus 1B tokens of textbook-style text and exercises generated by GPT-3.5. Its authors reported 50.6% pass@1 on HumanEval: the fraction of problems solved on a single attempt.
- **Distillation:** DeepSeek (2025) [51] used reasoning examples generated by DeepSeek-R1 to fine-tune smaller Qwen and Llama models. It released six dense model checkpoints from 1.5B to 70B parameters. The 32B Qwen student scored 72.6% on the AIME 2024 math benchmark in the authors' evaluation.

These results describe specific training and evaluation setups, not a guarantee that synthetic data helps every task.

A smaller student needs less weight memory and may need fewer GPUs per serving replica. The training pipeline still has to generate, filter, and verify the teacher's examples. Check license suitability, then evaluate the student for accuracy and safety on your workload (section [12.6](quality-and-agents.md#126-measuring-and-controlling-quality)).

## 6. Inference

### 6.1 Prefill and decode

During *prefill*, all prompt tokens are already known. The model processes them together in a forward pass using large parallel matrix multiplications. This phase often depends more on arithmetic throughput than on memory bandwidth. It contributes to *time to first token* (TTFT), the wait before a user sees output.

During *decode*, the model must generate one token before it knows the input for the next step. For one sequence in a dense 70B model using BF16, each step reads `70 × 10⁹ × 2 bytes = 140 GB` of weights.

Eight H100s can read a combined 26.8 TB/s from high-bandwidth memory (HBM). Dividing bandwidth by bytes per step gives an **upper bound** of ≈ 190 tokens per second for that sequence; actual throughput is lower.

In this case, decode waits mainly on memory. Its latency shows up as *time per output token* (TPOT), the interval between successive tokens.

### 6.2 The KV cache

After each token, the server saves its key and value vectors at every attention layer. The next decode step still attends to earlier positions, but it does not have to calculate their keys and values again. Each cached token costs:

```text
KV bytes per token = 2 × layers × KV heads × head dimension × bytes per element
```

For a 70B-class model with 80 layers, 8 KV heads, head width 128, and BF16 storage, that is `2 × 80 × 8 × 128 × 2 = 327,680 bytes` ≈ 0.33 MB per token. One 128K-token context needs ≈ 43 GB with grouped-query attention, compared with about 344 GB for full multi-head attention with 64 KV heads.

Thirty-two concurrent users at 128K tokens each need about 1.4 TB of KV cache even with GQA. The weights fit once per replica; the cache grows with the tokens retained for users. When cache capacity limits concurrency, options include storing elements in fewer bits, allocating cache in pages (vLLM's PagedAttention), reusing common prefixes, or moving cache to CPU memory or SSD.

### 6.3 Batching and arithmetic intensity

*Batching* processes several sequences in one decode step. The server reads a weight once and uses it across the batch. With BF16 and batch size B, that gives about 2B FLOPs per 2 bytes of weights, or B FLOPs per byte. This ratio of work to data moved is *arithmetic intensity* (see the roofline model in section [9.1](hardware-and-scaling.md#91-the-roofline-model)).

An H100 needs about 295 FLOPs per byte (989 TFLOP/s ÷ 3.35 TB/s) to saturate its arithmetic units. Counting weights alone suggests a batch in the hundreds. Each sequence also reads its own KV cache, so the actual requirement is higher. *Continuous batching* admits new sequences as others finish rather than waiting for the slowest request in a batch.

### 6.4 Sampling and decoding strategies

The model assigns probabilities; the *decoding strategy* selects the next token. Greedy decoding takes the most likely token. Temperature τ divides the logits before softmax: τ \< 1 favors high-scoring choices more strongly; τ \> 1 spreads probability more evenly.

Top-k sampling keeps a fixed number of the highest-probability tokens. Top-p (nucleus) sampling keeps the smallest set of top choices whose probabilities sum to at least p. Constrained decoding instead rules out tokens that would violate a grammar, for example when generating JSON.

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

A short visible answer can still require thousands of intermediate reasoning tokens. An agent that calls tools in a loop can also generate tokens over many steps. Size decode throughput and KV-cache capacity for the whole request, not just the text the user sees.

### 6.6 Faster decoding, disaggregated serving and structured output

When memory limits decode (section [6.1](#61-prefill-and-decode)), consider how many tokens each model pass can produce and where each phase should run.

*Speculative decoding* lets a small model draft several tokens. The large model checks the draft in one forward pass and accepts a prefix. With the right acceptance rule, the output distribution matches ordinary sampling from the large model.

Leviathan et al. (2023) [52] reported 2–3× acceleration on T5-XXL. EAGLE (Li et al., 2024) [53] reported a 2.7–3.5× latency improvement for LLaMA2-Chat 70B. Medusa (Cai et al., 2024) [54] uses extra prediction heads on the model itself. Gains depend on how much of the draft is accepted, the hardware, and the batch size. Large batches leave less idle capacity for verification.

*Prefill/decode disaggregation* puts the phases on separate accelerator pools. Each pool can use a different number and arrangement of devices to meet its latency target. The trade-off is that the KV cache must cross the network between pools (section [10](hardware-and-scaling.md#10-scaling-vertical-versus-horizontal)).

DistServe (Zhong et al., 2024) [55] reported higher *goodput*: more requests served per unit time within the phase-specific latency limits. Mooncake (Qin et al., 2024) [56] schedules work around KV-cache storage and transfer. vLLM documents disaggregated prefill as experimental [57]. Its purpose is to tune first-token and inter-token latency separately; the split does not by itself increase throughput.

*Structured (constrained) decoding* masks the next-token choices at each step so that the output must match a JSON Schema, regular expression, choice list, or grammar. It makes tool calls and machine-readable output parse reliably (section [14](quality-and-agents.md#14-agents-tools-and-context-engineering)). Valid structure does not prove that the content is correct or that the action is authorized.

## 7. Numerical precision

Numerical precision sets a trade-off between bytes moved and information retained. Halving the bits per stored weight halves the bytes needed for those weights, apart from scaling metadata. Lower-precision formats can also run faster: on Rubin, peak dense FP8 throughput is roughly 4× BF16. That is a hardware peak, not a promise of 4× application speed. Check output quality when changing precision: rounding can change which token the model selects.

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

In a floating-point number, the exponent sets the range and the mantissa sets the precision within that range. BF16, popularized by Google's TPU v2, keeps FP32's exponent range with fewer precision bits. It typically avoids the loss scaling needed during FP16 training.

FP8 and FP4 use scale factors so a narrow format can represent the values in a tensor or block. Microscaling (MX) formats share one scale across 32 values. NVIDIA's NVFP4 uses an FP8 scale per 16 values for finer control. Tensor cores typically accumulate intermediate sums at higher precision, often FP32.

## 13. Reasoning models and test-time compute

A *reasoning model* can spend compute on a particular request, not just during training. Before producing a visible answer, it generates intermediate tokens to try an approach, check a result, or revise it. OpenAI describes this as a goal of its o1 training [59]. It reported 83% on a qualifying exam for the International Mathematical Olympiad for a later model update, compared with 13% for GPT-4o.

DeepSeek-R1-Zero produced reasoning behavior after reinforcement learning with verifiable rewards, without supervised fine-tuning first (section [5.5](#55-the-training-pipeline)). The full DeepSeek-R1 also used initial training examples and multiple training stages. Its authors reported 79.8% pass@1 on AIME 2024.

How should a server spend a fixed inference budget? Snell et al. (2024) [58] tested search guided by a verifier and revision of candidate answers. Their best allocation improved efficiency by more than 4× over generating N answers and selecting the best. Difficulty mattered: easy prompts gained little from extra work, while harder prompts gained more. Extra tokens are a resource to allocate, not a guarantee of quality.

Intermediate tokens count even if users never see them. OpenAI bills reasoning tokens as output tokens [69]. They also occupy KV cache during generation and delay the final answer. A request can generate thousands of tokens to return a few hundred, reaching decode bandwidth limits (section [6.1](#61-prefill-and-decode)) or cache capacity limits (section [6.2](#62-the-kv-cache)) sooner.

Some models expose a token budget; others expose an effort level. The controls differ, so measure tokens consumed and answer quality on the actual workload. A fluent reasoning chain can still be wrong (section [12.5](quality-and-agents.md#125-degradation-modes)); use a verifier or test where one is available.

## 15. Safety, security and alignment

*Alignment* shapes the responses a model favors. Reinforcement learning from human feedback (RLHF; section [5.5](#55-the-training-pipeline)) uses human rankings of outputs (Ouyang et al., 2022) [65]. In Constitutional AI (Bai et al., 2022) [66], the model critiques and revises responses against written principles, and training uses AI-generated preferences. Neither approach enforces an application's permissions.

A *jailbreak* tries to make the model disregard its safety training. *Prompt injection* tries to redirect an application through text the model processes. In direct injection, the instructions come from the user's prompt. In indirect injection, they arrive through a document, web page, email, or tool result.

The OWASP Top 10 for LLM Applications (2025) lists prompt injection as LLM01 [63] and *excessive agency* as LLM06 [64]. Excessive agency means giving a model more tools, permissions, or autonomy than the task requires. A better prompt cannot reliably separate instructions from untrusted data or substitute for access control.

The dependable controls therefore sit outside the model:

- **Least privilege.** Give each agent and tool only the identities, scopes, and data it needs, and prefer read-only tools.
- **Enforce in code.** Validate tool arguments and outputs against schemas, and authorize actions in the host, not by asking the model.
- **Isolate untrusted content.** Keep retrieved and tool-provided text separate from instructions, and do not let it trigger sensitive actions unaided.
- **Require human approval** for consequential or irreversible operations such as writes, deletions, payments, and firmware or configuration changes.
- **Log actions and set rate limits** to detect unexpected behavior and bound its impact.

The Model Context Protocol (MCP) connects applications to tool servers. Its security guidance calls for explicit user consent controls and caution with tool descriptions from untrusted servers. Guardrail models and content filters can flag problems, but they can miss them. For the corresponding controls on model files and hardware, see section [11.4](models.md#114-security-and-supply-chain-of-model-weights) on the model supply chain and section [17](#17-implications-for-platform-and-firmware-engineering) on component attestation.

## 17. Implications for platform and firmware engineering

A training job may span a rack or a pod of connected racks. A fault on one device can hold up the whole job. A late health signal from a baseboard management controller (BMC) or rack manager can therefore waste time on healthy accelerators too. The table connects these shared failure and performance limits to firmware decisions.

| **Finding** | **Platform and firmware action** | **Section** |
|----|----|----|
| Synchronous jobs create megawatt-scale load swings within seconds | Set rack and row power caps that respond on the timescale of the swing. Expose power modes and telemetry through the BMC and rack manager (for example, via Redfish). | 9.4 |
| Rack-scale systems use liquid cooling (45°C inlet water on Vera Rubin NVL72) | Use coolant telemetry and leak detection to trigger firmware throttling. Report cooling faults to the job scheduler. | 9.4 |
| Fleet workloads encounter silent data corruption (SDC), memory errors, and link errors | Run in-field self-tests without taking devices offline. Report error-correction, link, and SDC telemetry (for example, using PLDM over MCTP) to isolate failed components quickly. | 9.4, 12.4 |
| A large scale-up domain is a large failure domain | Isolate faults, substitute spares, and reconfigure NVLink or Google's inter-chip interconnect (ICI). Feed device health to the scheduler. | 10.2, 10.5 |
| Accelerators carry their own roots of trust | Verify measurements of CPU, GPU or TPU, network interface, and data processing unit (DPU) firmware before a node joins a job. Use SPDM (Security Protocol and Data Model) over PCIe Data Object Exchange (DOE). | 8.3, 11.4 |
| Model weights are opaque third-party artifacts | Hash, sign, and inventory model checkpoints as you would firmware images. Reject executable formats. Include weight measurements in attestation evidence for confidential inference. | 11.4 |
| Correctness depends on the exact serving configuration | Pin firmware, driver, runtime, and kernel versions together with the model; provide deterministic test modes for regression checks | 12.4, 12.6 |
| Communication across servers can dominate large jobs | Manage remote direct memory access (RDMA) congestion and link health. Place jobs with network topology in mind. | 10.3, 10.5 |

A power-capping or error-handling change can affect throughput or correctness just as a compute-kernel change can. Test firmware changes against the workload, not just the individual device. Apply the same evaluation discipline when using AI for firmware code review, log triage, or datasheet parsing (section [12.6](quality-and-agents.md#126-measuring-and-controlling-quality) and [Appendix C](models.md#appendix-c-evaluation-of-frontier-and-open-weight-models)).

## 18. Conclusion

To diagnose a slow request, first ask **where the time goes**. A long wait before the first token points to prompt processing or queuing. Long gaps between tokens call for a look at decode bandwidth and batching. If the server cannot admit another long request even though the weights fit, check the KV cache.

- **Measure the rack, not just the chip.** Correlate job throughput with power caps, cooling, and device health. One throttled or failed device can hold back its peers.
- **Verify what ran.** Sign and inventory model weights alongside firmware. Check measurements before admitting a node to a job.
- **Separate reproducibility from correctness.** Pin the model and serving stack, use deterministic regression tests, and monitor for silent data corruption. A repeatable answer can still be wrong; evaluate it on the task the system must perform.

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
| Token | One vocabulary entry the model reads or generates; it may represent a whole word, part of a word, or a byte |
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
| Prompt injection | An attempt to redirect an application through instructions in a prompt or in untrusted content the model reads |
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
