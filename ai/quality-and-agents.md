# Model Quality and Agents

*Last updated: November 27, 2026.*

Trace errors from training data to the serving system, then apply those checks to agents, tools, and retrieved context.

Related pages: [AI fundamentals](basics.md), [Hardware and scaling](hardware-and-scaling.md), [Models](models.md), [glossary](basics.md#appendix-b-glossary).

## Contents

- [12. What model performance and correctness depend on](#12-what-model-performance-and-correctness-depend-on)
  - [12.1 The quality chain](#121-the-quality-chain)
  - [12.2 Training-time determinants](#122-training-time-determinants)
  - [12.3 Input-time determinants: prompt and context](#123-input-time-determinants-prompt-and-context)
  - [12.4 Inference-time determinants: decoding, precision and the serving system](#124-inference-time-determinants-decoding-precision-and-the-serving-system)
  - [12.5 Degradation modes](#125-degradation-modes)
  - [12.6 Measuring and controlling quality](#126-measuring-and-controlling-quality)
- [14. Agents, tools and context engineering](#14-agents-tools-and-context-engineering)
- [References](#references)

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

*Hallucination* is partly a statistical consequence of the training objective. Kalai and colleagues at OpenAI (2025) [21] argue that hallucinations originate as ordinary errors in binary classification: if incorrect statements cannot be distinguished from facts, pre-training produces them under natural statistical pressure. They persist after post-training because most benchmarks grade accuracy alone, which rewards guessing over admitting uncertainty. A simple scoring argument shows why. If a correct answer earns 1 point, an abstention earns 0, and a wrong answer costs `λ` points, a model with confidence `c` in its answer should respond only when

```text
c − λ·(1 − c) > 0 ⇔ c > λ / (1 + λ)
```

Under accuracy-only grading, `λ = 0`, so answering is always optimal and the model learns to guess. With `λ = 1`, the threshold is 50% confidence; with `λ = 3`, it is 75%. OpenAI's published SimpleQA figures illustrate the trade-off: gpt-5-thinking-mini abstained on 52% of questions, with 22% accuracy and a 26% error rate, while the older o4-mini abstained on 1%, with 24% accuracy and a 75% error rate. On accuracy alone, the older model looks slightly better; with a one-point penalty per error it scores −0.51 per question against −0.04.

Post-training adds failure modes of its own. Optimizing against a learned reward model can produce *reward hacking* (outputs that score well but are wrong) and *sycophancy* (agreeing with the user's stated view). Fine-tuning on a narrow task can cause catastrophic forgetting of earlier capabilities, so a fine-tuned variant has to be re-evaluated on general tasks, not only on the target task.

### 12.3 Input-time determinants: prompt and context

A language model conditions on everything in its context window, including features a human would consider irrelevant. Sclar et al. (ICLR 2024) [22] measured sensitivity to meaning-preserving formatting choices such as separators, casing, and spacing. Accuracy varied by up to 76 points for LLaMA-2-13B between equivalent formats and by about 10 points on average across more than 50 tasks and several models, and the spread was not removed by adding few-shot examples, increasing model size, or instruction tuning. A single-prompt benchmark result therefore carries a wide hidden error bar, and a comparison between two models made with one fixed template can reverse under another.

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

Quantization (section [7](basics.md#7-numerical-precision)) reduces memory and bandwidth at some cost in fidelity. Average benchmark loss is often small at 8 bits and larger at 4 bits, but the loss concentrates in long-tail knowledge, long contexts, arithmetic, and less common languages, which averages hide. KV-cache quantization has a similar effect on long-context recall. The rule is to evaluate the exact configuration that is deployed.

Even at temperature zero, served models are often not reproducible. Floating-point addition is not associative, and high-performance kernels choose different reduction orders depending on batch size, which in turn depends on server load. He and colleagues at Thinking Machines Lab [24] (2025) showed that 1,000 temperature-zero completions of the same prompt on Qwen3-235B-A22B produced 80 distinct outputs, diverging around the 103rd token; with batch-invariant RMSNorm, matrix-multiplication, and attention kernels, all 1,000 were identical. Determinism has a price: in their Qwen3-8B test the deterministic path took 42 seconds against 26 seconds for default vLLM, about 1.6× slower. A deterministic mode is worth that cost for testing, auditing, and regression detection, and usually not for production throughput.

At fleet scale, hardware faults join the list. Silent data corruption in an accelerator or its HBM produces wrong numbers with no error signal; in training it can corrupt a checkpoint, and in inference it produces occasional, irreproducible wrong output. This ties model correctness directly to the reliability, availability, and serviceability (RAS) features discussed in sections [9.4](hardware-and-scaling.md#94-power-cooling-and-reliability) and [17](basics.md#17-implications-for-platform-and-firmware-engineering).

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

These mechanisms are documented, not hypothetical. Chen, Zaharia, and Zou (2023) [25] evaluated the March and June 2023 versions of GPT-4 and GPT-3.5 and found that the behavior of the "same" service changed substantially within three months. GPT-4's accuracy at identifying prime vs. composite numbers fell from 84% to 51%, partly because it became less amenable to chain-of-thought prompting, while GPT-3.5 improved on the same task, and both models made more formatting mistakes in generated code. An open-weight checkpoint cannot change underneath its user, but the serving stack, template, quantization, and inputs around it can.

*Model collapse* is the long-term, data-level version of the problem. Shumailov et al. (Nature, 2024) [26] showed that indiscriminate use of model-generated content in training causes irreversible defects in which the tails of the original data distribution disappear, and that the effect occurs in LLMs as well as in simpler generative models. As more web text is machine-generated, curated human data and provenance tracking become more valuable to anyone training or fine-tuning a model.

### 12.6 Measuring and controlling quality

Because quality depends on the whole chain, it has to be measured on the deployed configuration and re-measured whenever any link changes. The practical controls are:

- Pin exact model versions or checkpoint hashes together with the tokenizer, chat template, precision, and runtime version, and treat a change to any of them as a release.

- Maintain a task-specific evaluation set drawn from real inputs with known answers, run it as a regression gate, and report a range over several prompt formats rather than a single number.

- Score abstentions separately from errors, and prefer configurations that say "I don't know" over configurations that guess.

- Ground factual answers in retrieved sources and require citations that can be checked.

- Use deterministic decoding and batch-invariant kernels when testing, so that real regressions can be told apart from noise.

- Monitor production for drift in input statistics, refusal rates, output length, and user corrections, and sample outputs for human review.

## 14. Agents, tools and context engineering

An *agent* is a language model run in a loop with tools. The model emits a structured request to call a tool, the host executes it, and the result is added to the context for the next model step, until the model produces a final answer or a limit is reached. Each step is one inference call, so the cost of an agent task is the sum of many prefill and decode passes over a growing context.

*Tool calling* (function calling) is the interface: the host describes each tool with a name, a description, and a JSON Schema for its parameters, and the model returns a call that matches it, often with structured decoding (section [6.6](basics.md#66-faster-decoding-disaggregated-serving-and-structured-output)). The *Model Context Protocol* (MCP) standardizes how hosts connect to tool providers. In the 2026-07-28 revision of the specification, hosts, clients, and servers exchange JSON-RPC 2.0 messages [60], and a server can offer *tools* (functions, discovered with `tools/list` and invoked with `tools/call`), *resources* (data and context), and *prompts* (templates). The standard transports are newline-delimited JSON-RPC over a subprocess's standard input and output (stdio), and Streamable HTTP. MCP revisions differ, for example in whether a session is initialized first, so check the revision a given client and server implement.

*Context engineering* is the practice of choosing what goes into the context at each step: instructions, tool definitions, retrieved data, and conversation history (Anthropic, 2025) [61]. Everything in the context costs prefill compute and KV-cache memory and competes for attention (section [12.3](#123-input-time-determinants-prompt-and-context)), so the goal is the smallest set of tokens that makes the next step correct. Common techniques are summarizing or trimming old turns, loading tool definitions on demand, storing notes outside the context as *memory* and reading them back, and returning compact tool results instead of raw output.

*Retrieval-augmented generation* (RAG; Lewis et al., 2020) [62] fetches relevant passages from an external index instead of placing a whole corpus in every prompt. Long contexts reduce the need for retrieval, but they are not a substitute for it: the "lost in the middle" study (Liu et al., 2024) [23] found position-dependent degradation on the models it tested, and a longer context costs more per request. Evaluate retrieval recall, placement, latency, and provenance for the actual task.

Agents also widen the failure and attack surface. Every tool result is untrusted input, and every tool is an action the model can take, which is why section [15](basics.md#15-safety-security-and-alignment) treats permissions as a platform concern. Errors compound across steps (section [12.5](#125-degradation-modes)), so long workflows need checkpoints, verification steps, and limits on steps and spend.

## References

[21] Kalai, Nachum, Vempala, and Zhang, "Why Language Models Hallucinate," OpenAI, September 2025. <https://arxiv.org/abs/2509.04664>

[22] Sclar, Choi, Tsvetkov, and Suhr, "Quantifying Language Models' Sensitivity to Spurious Features in Prompt Design," ICLR 2024. <https://arxiv.org/abs/2310.11324>

[23] Liu et al., "Lost in the Middle: How Language Models Use Long Contexts," Transactions of the ACL 12, 2024. <https://doi.org/10.1162/tacl_a_00638>

[24] He et al., "Defeating Nondeterminism in LLM Inference," Thinking Machines Lab, September 2025. <https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/>

[25] Chen, Zaharia, and Zou, "How Is ChatGPT's Behavior Changing over Time?" arXiv:2307.09009, 2023. <https://arxiv.org/abs/2307.09009>

[26] Shumailov et al., "AI models collapse when trained on recursively generated data," Nature 631, 2024. <https://doi.org/10.1038/s41586-024-07566-y>

[60] Model Context Protocol specification, revision 2026-07-28. <https://modelcontextprotocol.io/specification/2026-07-28>

[61] Anthropic, "Effective context engineering for AI agents," 2025. <https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents>

[62] Lewis et al., "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks," 2020. <https://arxiv.org/abs/2005.11401>
