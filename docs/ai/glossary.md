# Glossary

*Last updated: November 28, 2026.*

Look up the terms that the guide defines.

Related pages: [AI fundamentals](basics.md), [History of AI](history.md), [Hardware and scaling](hardware-and-scaling.md), [Models](models.md), [Serving and post-training](serving-and-post-training.md), [Quality and agents](quality-and-agents.md), [Securing AI systems](security.md), [Observing AI systems](observability.md), [Working with agents](working-with-agents.md).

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
| TTFT / TPOT | Time to first token / time per output token (how to measure: section [19.2](observability.md#192-latency-and-throughput-definitions)) |
| Observability | The ability to explain a system's behavior from the signals it emits: metrics, traces, and logs |
| Trace / span | A record of one request as a tree of timed steps / one step in that tree |
| SLO | Service level objective: the target for a measured value, such as the 95th percentile of TTFT, over a period |
| RAS | Reliability, availability, and serviceability |
| SDC | Silent data corruption: wrong results produced without any error being reported |
| SPDM | Security Protocol and Data Model: DMTF standard for device authentication and measurement (section [15.7](security.md#157-accelerators-and-platform-isolation-attestation-and-firmware)) |
| Open-weight model | A model whose trained parameters are published for download under a license, without necessarily publishing training data or code |
| Hallucination | A fluent, confident output that is false or unsupported by the input |
| Prompt injection | An attempt to redirect an application through instructions in a prompt or in untrusted content the model reads (section [15.3](security.md#153-applications-and-agents-prompt-injection-and-excessive-agency)) |
| Jailbreak | An attempt to make a model disregard its safety training |
| Excessive agency | An application that gives a model more functionality, permissions, or autonomy than the task needs |
| Sandbox | An environment that limits what code can read, write, or reach, enforced from outside the process |
| Confidential computing | Hardware protection of code and data while in use, even from the host |
| Attestation | Evidence, checked by a verifier, of what hardware and software a node is running |
| Model collapse | Loss of distributional diversity when models are trained on model-generated data |
| Speculative decoding | A draft model proposes tokens that the large model verifies in one pass |
| State-space model (SSM) | A sequence model with a fixed-size recurrent state instead of a growing KV cache |
| Distillation | Training a smaller student model from a larger teacher's outputs |
| Test-time compute | Inference-time work, such as long reasoning chains, spent to improve an answer |
| Agent | A model that runs in a loop, in which an agent host runs the tools that the model requests and feeds the results back into the model's context |
| Agent host | The application that calls the model, runs the agent loop and the tools, and holds the history, permissions, and secrets |
| Model server | The software that loads a model's weights onto one or more accelerator nodes and turns requests into tokens |
| Accelerator node | A server with GPUs, TPUs, or similar chips, typically 4 to 8 per server |
| Context window | The tokens a model can use in one request: instructions, tool definitions, history, and retrieved text |
| Chat template | The model-specific format that turns roles, messages, and tool definitions into the prompt tokens |
| Tool call | A structured request from the model for the agent host, or the provider, to run a named tool with arguments |
| Provider-hosted tool | A tool that the model provider runs inside the API call, such as web search or code execution |
| Prefix caching | Reuse of the computed KV cache when a new prompt starts with the same tokens as a recent one |
| Stored conversation state | Conversation history that a provider API keeps for you, so the agent host does not resend it |
| MCP | Model Context Protocol: JSON-RPC standard for connecting agent hosts to tools, resources and prompts |
| RAG | Retrieval-augmented generation: fetching external passages into the prompt |
| Structured decoding | Constraining output tokens to match a schema or grammar |
| RLHF | Reinforcement learning from human feedback: training a model on human rankings of its outputs |
| TPU | Tensor processing unit: Google's accelerator built around a matrix multiply unit |
| NVLink | NVIDIA's high-bandwidth link between GPUs in a scale-up domain |
| Vera Rubin NVL72 | NVIDIA's rack that connects 72 GPUs in one liquid-cooled NVLink domain |
| Batch invariance | Property of a kernel whose result for one request does not depend on the rest of the batch |
| LoRA / QLoRA | Low-rank adapters trained over frozen base weights / 4-bit NormalFloat quantized base weights with paged optimizers |
| DPO / GRPO | Direct Preference Optimization (chosen vs. rejected pairs) / Group Relative Policy Optimization (group-relative baseline without a critic) |
| PagedAttention / RadixAttention | Block-paged KV memory allocation (vLLM) / radix-tree prefix KV reuse (SGLang) |
| BM25 / Hybrid retrieval / Reranking | Lexical scoring combined with dense embeddings (often via Reciprocal Rank Fusion), followed by cross-encoder rescoring |
| `pass@k` vs `pass^k` | Probability of at least one success in `k` tries vs. probability that all `k` tries succeed |
