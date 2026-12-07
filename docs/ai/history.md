# History of AI

*Last updated: November 28, 2026.*

Optional background: how a working method, enough data, and fast enough hardware combined to produce today's models.

Related pages: [AI fundamentals](basics.md), [Hardware and scaling](hardware-and-scaling.md), [Models](models.md), [Serving and post-training](serving-and-post-training.md), [Quality and agents](quality-and-agents.md), [Securing AI systems](security.md), [Observing AI systems](observability.md), [Working with agents](working-with-agents.md), [Glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [2. A short chronicle of AI](#2-a-short-chronicle-of-ai)
  - [2.1 Foundations (1943 to 1969)](#21-foundations-1943-to-1969)
  - [2.2 Symbolic AI, backpropagation and the long middle (1970 to 2005)](#22-symbolic-ai-backpropagation-and-the-long-middle-1970-to-2005)
  - [2.3 The deep learning era (2006 to 2016)](#23-the-deep-learning-era-2006-to-2016)
  - [2.4 Transformers and scale (2017 to 2022)](#24-transformers-and-scale-2017-to-2022)
  - [2.5 The generative AI build-out (2023 to 2026)](#25-the-generative-ai-build-out-2023-to-2026)
- [References](#references)
- [References](#references)

</details>

## 2. A short chronicle of AI

Three developments recur in this history: a method that works, data to train it on, and hardware that can run it. When progress fell short of expectations, interest and funding declined; these periods became known as “AI winters.”

### 2.1 Foundations (1943 to 1969)

In 1943, McCulloch and Pitts modeled a neuron as a logic unit that fires when its input crosses a threshold. Shannon's information theory (1948) supplied measures of uncertainty still used to score language models. The 1956 Dartmouth workshop gave artificial intelligence its name.

Rosenblatt built the perceptron, an early trainable network, in hardware in 1958. In 1969, Minsky and Papert showed a limit of a single layer: it cannot represent exclusive OR (XOR). Funding shifted toward systems based on explicit rules.

### 2.2 Symbolic AI, backpropagation and the long middle (1970 to 2005)

Expert systems encoded human knowledge as rules. They dominated the 1970s and 1980s, but their brittleness contributed to the second AI winter.

Neural networks offered a different approach: learn from examples. Backpropagation, popularized in 1986 [[4]](#ref-4), calculated how each weight contributed to prediction error. The universal approximation theorem (1989) established what a network could represent in principle. LeCun's convolutional networks (1989) recognized patterns in images; long short-term memory (LSTM) networks (1997) retained information across a sequence. In 2003, Bengio's language model learned numerical representations of words while predicting the next word.

### 2.3 The deep learning era (2006 to 2016)

[CUDA](hardware-and-scaling.md#81-why-ai-needs-accelerators) (2007) made NVIDIA GPUs easier to program for general-purpose work. ImageNet (2009) supplied a large set of labeled images. AlexNet (2012) [[5]](#ref-5) brought the two together: trained on two consumer GPUs, it won the ImageNet challenge by a wide margin.

By 2015, researchers were using word embeddings, sequence-to-sequence models, attention, the Adam optimizer, and residual networks. That year Google deployed its first tensor processing unit (TPU), a chip designed for matrix arithmetic, for inference.

### 2.4 Transformers and scale (2017 to 2022)

The transformer (2017) [[1]](#ref-1) replaced a sequential calculation with *attention*: each position can combine information from other positions. During training, many positions can be processed together on matrix hardware such as the V100's Tensor Cores.

GPT and BERT (2018) established a pattern: train a general model first, then adapt it. Megatron-LM and ZeRO (2019) helped distribute training across devices. GPT-3 (2020) demonstrated the benefits of scale, and Kaplan et al. [[2]](#ref-2) measured how prediction error changed with scale.

In 2022, Chinchilla [[3]](#ref-3) revised the balance of model size and training data for a fixed compute budget. FlashAttention [[8]](#ref-8) reduced memory traffic during attention. Reinforcement learning from human feedback (RLHF) [[10]](#ref-10) used preferences over responses to train instruction-following models such as those behind ChatGPT.

### 2.5 The generative AI build-out (2023 to 2026)

From 2023, GPT-4 and open-weight models such as Llama brought LLMs into wider use. Open-weight means the trained parameters are available to download under a license.

Servers began allocating the *key/value (KV) cache* in pages: this cache stores information from earlier tokens so the model need not recompute it [[9]](#ref-9). Mixture-of-experts (MoE) models saved arithmetic by using only a subset of their component networks, or *experts*, for each token. From 2024, reasoning models spent more compute per answer, shifting more work to inference.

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

## References

<a id="ref-1"></a>[1] Vaswani et al., "Attention Is All You Need," NeurIPS 2017. <https://arxiv.org/abs/1706.03762>

<a id="ref-2"></a>[2] Kaplan et al., "Scaling Laws for Neural Language Models," 2020. <https://arxiv.org/abs/2001.08361>

<a id="ref-3"></a>[3] Hoffmann et al., "Training Compute-Optimal Large Language Models" (Chinchilla), 2022. <https://arxiv.org/abs/2203.15556>

<a id="ref-4"></a>[4] Rumelhart, Hinton, and Williams, "Learning representations by back-propagating errors," Nature, 1986. <https://doi.org/10.1038/323533a0>

<a id="ref-5"></a>[5] Krizhevsky, Sutskever, and Hinton, "ImageNet Classification with Deep Convolutional Neural Networks," NeurIPS 2012. <https://papers.nips.cc/paper/2012/hash/c399862d3b9d6b76c8436e924a68c45b-Abstract.html>

<a id="ref-8"></a>[8] Dao et al., "FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness," 2022. <https://arxiv.org/abs/2205.14135>

<a id="ref-9"></a>[9] Kwon et al., "Efficient Memory Management for Large Language Model Serving with PagedAttention," 2023. <https://arxiv.org/abs/2309.06180>

<a id="ref-10"></a>[10] Ouyang et al., "Training language models to follow instructions with human feedback," 2022. <https://arxiv.org/abs/2203.02155>
