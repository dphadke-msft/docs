# Serving Engines, Fine-Tuning, and Post-Training Operations

*Last updated: December 7, 2026.*

Choose an inference serving engine, decide between prompting, retrieval, and fine-tuning, and run post-training updates without breaking reproducibility or production reliability.

Related pages: [AI fundamentals](basics.md), [History of AI](history.md), [Hardware and scaling](hardware-and-scaling.md), [Models](models.md), [Quality and agents](quality-and-agents.md), [Securing AI systems](security.md), [Observing AI systems](observability.md), [Working with agents](working-with-agents.md), [Glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [20. Serving engines and runtime operations](#20-serving-engines-and-runtime-operations)
  - [20.1 Comparing vLLM, SGLang, and TensorRT-LLM](#201-comparing-vllm-sglang-and-tensorrt-llm)
  - [20.2 Operational serving checklist](#202-operational-serving-checklist)
- [21. Fine-tuning and post-training operations](#21-fine-tuning-and-post-training-operations)
  - [21.1 Prompting, RAG, or fine-tuning](#211-prompting-rag-or-fine-tuning)
  - [21.2 Parameter-efficient tuning and preference alignment](#212-parameter-efficient-tuning-and-preference-alignment)
  - [21.3 Data curation, split hygiene, and release gates](#213-data-curation-split-hygiene-and-release-gates)
- [References](#references)

</details>

## 20. Serving engines and runtime operations

An open-weight checkpoint requires a serving runtime to schedule batches, manage KV-cache memory, execute quantized kernels, and expose an API.

### 20.1 Comparing vLLM, SGLang, and TensorRT-LLM

| Engine | Memory and prefix reuse | Scheduling and output control | Quantization and deployment notes |
|---|---|---|---|
| **vLLM** | Uses PagedAttention to allocate KV cache in non-contiguous blocks [[155]](#ref-155) | Continuous batching and chunked prefill; the V1 architecture prioritizes decode steps when chunked prefill is enabled [[156]](#ref-156) | Supports FP8 quantization, tensor and pipeline parallelism across GPUs, and fast Python-first startup [[155]](#ref-155) [[156]](#ref-156) |
| **SGLang** | Uses **RadixAttention**, organizing cached KV blocks in a radix tree to reuse shared prompt prefixes across calls [[157]](#ref-157) | Uses XGrammar by default for constrained structured output decoding (building on its earlier compressed finite-state machine design) [[157]](#ref-157) [[158]](#ref-158) | Well suited to multi-turn agents and structured schemas with recurring prefixes |
| **TensorRT-LLM** | Paged KV cache paired with in-flight batching that mixes context and generation phases [[159]](#ref-159) | Offers two distinct paths: pre-compiled TensorRT engine builds tuned for target shapes, or a PyTorch backend [[161]](#ref-161) [[162]](#ref-162) | Supports NVIDIA FP8 and NVFP4 kernels [[160]](#ref-160); compiled engines require rebuilding when hardware, tensor parallelism, or max shape budgets change |

Do not pick an engine from vendor peak benchmarks alone. Measure TTFT, TPOT, startup cold-start time, and structured-output overhead on your actual prompt distribution, max context, and concurrency target.

### 20.2 Operational serving checklist

- **Pin the full serving tuple.** Track engine version, CUDA/ROCm driver, quantization calibration config, chat template, and checkpoint SHA-256 together. Changing any piece can shift outputs (section [12.5](quality-and-agents.md#125-degradation-modes)).
- **Cap concurrency and queue timeouts.** Set `max_num_seqs` / max queue limits and client timeouts so overload fails fast with `429`/`503` rather than letting queues build multi-minute tail latency.
- **Stage weights locally.** Cache verified Safetensors shards on local NVMe or cluster-local storage so autoscaled replicas do not bottleneck on remote object-store pulls.
- **Canary before fleet rollout.** Run load tests and tail-quality regression suites at target precision before promoting an engine or kernel upgrade.

## 21. Fine-tuning and post-training operations

### 21.1 Prompting, RAG, or fine-tuning

OpenAI's optimization guide recommends starting with prompts and an automated evaluation baseline first [[163]](#ref-163). Add RAG when the model lacks domain or up-to-date facts. Reach for fine-tuning when you need consistent tone, specialized format compliance, domain adaptation, or smaller-model distillation where prompting alone falls short [[163]](#ref-163). Fine-tuning is a weak substitute for a changing knowledge base: facts baked into weights go stale immediately.

### 21.2 Parameter-efficient tuning and preference alignment

| Technique | What it updates | Memory and operational trade-off |
|---|---|---|
| **LoRA** | Freezes pretrained base weights and trains low-rank adapter matrices alongside selected projections [[164]](#ref-164) | Greatly shrinks optimizer state and checkpoint size; multiple task adapters can share one frozen base model |
| **QLoRA** | Quantizes frozen base weights to 4-bit NormalFloat (`NF4`), uses double quantization, and offloads spikes with paged optimizers [[165]](#ref-165) | Lets large models fine-tune on much smaller GPU memory, trading quantization/dequantization compute for capacity |
| **DPO** | Direct Preference Optimization aligns responses using chosen-vs-rejected pairs via a classification-style objective [[166]](#ref-166) | Simpler than training a separate reward model and running PPO |
| **GRPO** | Group Relative Policy Optimization estimates the advantage baseline from a group of sampled completions instead of a separate critic model [[167]](#ref-167) | Suits verifiable tasks (math, code, unit tests) while avoiding critic memory overhead |

### 21.3 Data curation, split hygiene, and release gates

- **Deduplicate before training.** Near-duplicate documents distort loss and increase memorization. For web-scale curation, the FineWeb pipeline applied document 5-gram MinHash deduplication (using 14 buckets of 8 hashes) alongside filtering [[168]](#ref-168).
- **Keep splits strictly separate.** Hold out evaluation and test examples from training and prompt-example pools; OpenAI's fine-tuning guidance explicitly warns to maintain separate training and test sets [[169]](#ref-169).
- **Plan checkpointing and rollback.** Save optimizer and step state asynchronously, test resume before long runs, and compare every fine-tuned or aligned checkpoint against the base model on both target-task accuracy and general regressions (catastrophic forgetting, safety refusals).

## References

<a id="ref-155"></a>[155] vLLM project, Documentation (v0.6.5 overview). <https://docs.vllm.ai/en/v0.6.5/index.html>

<a id="ref-156"></a>[156] vLLM project, "Optimization and Tuning" (v0.17.1). <https://docs.vllm.ai/en/v0.17.1/configuration/optimization/>

<a id="ref-157"></a>[157] Zheng et al., "SGLang: Efficient Execution of Structured Language Model Programs," 2023. <https://arxiv.org/html/2312.07104v2>

<a id="ref-158"></a>[158] SGLang documentation, "Structured Outputs." <https://docs.sglang.io/docs/advanced_features/structured_outputs.md>

<a id="ref-159"></a>[159] NVIDIA TensorRT-LLM documentation, "GPT Attention" (in-flight batching). <https://nvidia.github.io/TensorRT-LLM/1.0.0rc2/advanced/gpt-attention.html>

<a id="ref-160"></a>[160] NVIDIA TensorRT-LLM documentation, "Numerical Precision." <https://nvidia.github.io/TensorRT-LLM/1.0.0rc2/reference/precision.html>

<a id="ref-161"></a>[161] NVIDIA TensorRT-LLM documentation, "Workflow." <https://nvidia.github.io/TensorRT-LLM/1.0.0rc2/architecture/workflow.html>

<a id="ref-162"></a>[162] NVIDIA TensorRT-LLM documentation, "PyTorch Backend." <https://nvidia.github.io/TensorRT-LLM/1.0.0rc2/torch.html>

<a id="ref-163"></a>[163] OpenAI, "Optimizing LLM accuracy." <https://developers.openai.com/api/docs/guides/optimizing-llm-accuracy.md>

<a id="ref-164"></a>[164] Hu et al., "LoRA: Low-Rank Adaptation of Large Language Models," 2021. <https://arxiv.org/abs/2106.09685>

<a id="ref-165"></a>[165] Dettmers et al., "QLoRA: Efficient Finetuning of Quantized LLMs," 2023. <https://arxiv.org/abs/2305.14314>

<a id="ref-166"></a>[166] Rafailov et al., "Direct Preference Optimization: Your Language Model is Secretly a Reward Model," 2023. <https://arxiv.org/abs/2305.18290>

<a id="ref-167"></a>[167] Shao et al., "DeepSeekMath: Pushing the Limits of Mathematical Reasoning in Open Language Models" (GRPO), 2024. <https://arxiv.org/html/2402.03300v3>

<a id="ref-168"></a>[168] Penedo et al., "The FineWeb Datasets: Decanting the Web for the Finest Text Data at Scale," 2024. <https://arxiv.org/html/2406.17557v1>

<a id="ref-169"></a>[169] OpenAI, "Fine-tuning best practices." <https://developers.openai.com/api/docs/guides/fine-tuning-best-practices.md>
