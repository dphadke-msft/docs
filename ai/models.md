# Open-Weight and Closed Models

*Last updated: November 27, 2026.*

Compare API access with self-hosting, then use the dated evaluation in Appendix C to shortlist models for a workload.

Related pages: [AI fundamentals](basics.md), [Hardware and scaling](hardware-and-scaling.md), [Quality and agents](quality-and-agents.md), [glossary](basics.md#appendix-b-glossary).

## Contents

- [11. Open-weight versus closed models](#11-open-weight-versus-closed-models)
  - [11.1 Closed, open-weight and open-source](#111-closed-open-weight-and-open-source)
  - [11.2 Trade-offs](#112-trade-offs)
  - [11.3 What open weights mean for hardware](#113-what-open-weights-mean-for-hardware)
  - [11.4 Security and supply chain of model weights](#114-security-and-supply-chain-of-model-weights)
- [Appendix C. Evaluation of frontier and open-weight models](#appendix-c-evaluation-of-frontier-and-open-weight-models)
  - [1. The landscape in November 2026](#1-the-landscape-in-november-2026)
  - [2. Frontier (closed) models](#2-frontier-closed-models)
  - [3. Open-weight models](#3-open-weight-models)
  - [4. Suggested model choices by use case](#4-suggested-model-choices-by-use-case)
- [References](#references)

## 11. Open-weight versus closed models

A model can be consumed in fundamentally different ways, and the choice determines what an engineering team can inspect, change, deploy, and guarantee. The distinction is about artifacts: who holds the trained weights, the training code, and the training data, and under what terms.

### 11.1 Closed, open-weight and open-source

A *closed* (proprietary) model is reached only through an API or a hosted product. The provider keeps the weights, the serving stack, and the update schedule; the user sees only inputs and outputs. Most frontier systems are delivered this way.

An *open-weight* model publishes its trained parameters for download, usually with inference code, a tokenizer, and a model card, under a license that sets the terms of use. Anyone with suitable hardware can run, quantize, fine-tune, and redistribute it within those terms. The training data and the full training recipe are usually not published, so the model can be used and modified but not rebuilt from source.

*Open-source AI*, in the sense of the Open Source Initiative's Open Source AI Definition 1.0 (2024) [18], asks for more. It requires the freedoms to use, study, modify, and share the system, and it defines the preferred form for making modifications as three elements: data information detailed enough for a skilled person to build a substantially equivalent system, the complete code used to train and run the system, and the parameters, each under OSI-approved terms. Few large models meet that bar; fully documented research releases such as Ai2's OLMo and EleutherAI's Pythia are the usual examples. In industry usage, "open model" almost always means open-weight.

Openness is also a license question, not only a download question. Licenses fall into three broad types. Standard OSI-approved licenses such as Apache 2.0 and MIT allow use, modification, and redistribution with minimal conditions; gpt-oss, for example, uses Apache 2.0, and DeepSeek's and Microsoft's Phi models use MIT. Modified or custom licenses add conditions such as a separate license above a user-count or revenue threshold, attribution or naming requirements, or limits on offering the model as a service; Meta's Llama 4 [20] Community License (a separate license above 700 million monthly active users, "Built with Llama" branding) is a well-known example, and several 2026 flagships use similar terms ([Appendix C](models.md)). Acceptable-use policies can apply on top of either type. A fine-tuned derivative inherits the obligations of its base model, so the base checkpoint's license must be tracked like any other third-party component.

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

Self-hosting turns model choice into a sizing problem that sections [6](basics.md#6-inference) to [10](hardware-and-scaling.md#10-scaling-vertical-versus-horizontal) already provide the tools for: weight memory is parameters × bytes per parameter, and the KV cache grows with context length and concurrency. Mixture-of-experts open models change the arithmetic. OpenAI's gpt-oss-120b [19] has 117 billion total parameters in 36 layers but activates only 5.1 billion per token, routing each token to 4 of 128 experts. Compute per token therefore follows the active parameters (`2 × 5.1 × 10⁹ ≈ 10` GFLOPs), while memory capacity follows the total.

Its MoE weights were post-trained in the 4-bit MXFP4 format, which lets the model run on a single 80 GB GPU such as an H100. As a rough check, if all 117 × 10⁹ parameters were stored at ≈ 4.25 bits (4-bit elements plus a shared 8-bit scale per 32-element block), the weights would take ≈ 62 GB, against 234 GB in BF16, a 3.8× reduction; the non-MoE weights stay at higher precision, so the real checkpoint is somewhat larger. OpenAI reports that all evaluations were run with the same MXFP4 quantization, so the deployed model is the evaluated model. That is not true in general: a community 4-bit build of a model released in BF16 is a different model and has to be re-evaluated.

### 11.4 Security and supply chain of model weights

For platform and security engineers, a downloaded checkpoint is best treated like a firmware image: a large binary artifact from a third party whose behavior cannot be fully verified by inspection. Three risks follow. First, integrity and provenance: weights should come from the publisher's official repository, be pinned by cryptographic hash and, where available, be signed, with the hash recorded in the deployment manifest. Second, serialization: legacy checkpoint formats based on Python pickle can execute arbitrary code when loaded, whereas tensor-only formats such as safetensors cannot, so loaders should refuse executable formats from untrusted sources. Third, behavioral backdoors: poisoned training data or deliberate fine-tuning can implant behavior that triggers only on specific inputs and is invisible to standard benchmarks.

The mitigations mirror those for any opaque component: provenance controls, an inventory of models, versions, and licenses (often called an AI bill of materials), isolation of the inference runtime, and evaluation on the organization's own test sets before deployment. With closed models, these risks move to the provider and are managed by contract; confidential-computing services that attest the serving stack add technical assurance on top of contractual assurance.

## Appendix C. Evaluation of frontier and open-weight models

This page summarizes the strengths, weaknesses, and suggested uses of the leading closed (frontier) and open-weight models that are generally available as of November 26, 2026. Figures are vendor-reported unless marked as independent; independent figures come from the Artificial Analysis Intelligence Index v5.0.1 (AA Index) [28], the LMArena text leaderboard [29], and Epoch AI. Model names are the vendors' published product names. Vendors choose which benchmarks they publish and rankings change monthly, so the tables are a starting shortlist, not a substitute for evaluating the deployed configuration on representative tasks ([section 12](quality-and-agents.md#12-what-model-performance-and-correctness-depend-on)). It is a dated snapshot, not an endorsement: follow your organization's approved-tool and procurement policies before using any of these models.

### 1. The landscape in November 2026

Closed models still lead, but the gap is measured in months rather than years. Epoch AI estimates that since January 2026 the best open-weight models have trailed the closed frontier by an average of about 4 months, or 8 points on its Epoch Capabilities Index [27], and by 6 to 7 months on cyber capability; Epoch notes that the gap may be understated because open models do worse on private benchmarks. On the independent AA Index, Claude Fable 5.2 leads at 64.6, while the best released open-weight model, Kimi K3.1 Pro, scores 46.5. On LMArena text, Gemini 4 Carbon leads at 1527 against 1488 for the best open model, Kimi K3.

Five trends cut across both groups. Selectable reasoning effort is now standard. Trillion-parameter sparse MoE models have moved into open weights: Kimi K3.1 Pro (2.8T total), Qwen3.8 (2.4T), DeepSeek-V4-Pro (1.7T), and Mistral Large 4 (1.05T). A 1M-token context window is now the default for flagship models. Agentic coding and computer-use benchmarks such as Terminal-Bench 4.0, Agents' Last Exam, and OSWorld have replaced static question answering as headline metrics. And vendors increasingly gate cyber and biology capability behind tiered or vetted access, so the most capable configurations may route sensitive requests to weaker models.

### 2. Frontier (closed) models

Closed models are reached through vendor APIs and cloud marketplaces. Prices are list prices per million input and output tokens. Time to first token at maximum reasoning effort is measured by Artificial Analysis and can run to minutes, which matters for interactive use.

| **Model** | **Strengths** | **Weaknesses** | **Suggested use cases** |
|----|----|----|----|
| GPT-6.2 Astra and GPT-6.2 Sol (OpenAI, US; Nov 2026). About 1M context. Astra \$8/\$40, Sol \$2/\$10. [30] | Top score on Agents' Last Exam and first on AA-3D (1,318 Elo); independent AA Index 62 (second overall). Sol comes within 0.5 points of Astra on FrontierCode 2.0 at about one-fifth of the task cost (vendor); its list price is one-quarter of Astra's. | Cyber safeguards also restrict some legitimate vulnerability research and security testing. At maximum effort, Astra takes about 3 minutes to first token (independent). System card notes a tendency to omit obstacles that blocked the work. | Complex professional deliverables (financial models, legal analysis, decks); terminal-based science workflows; Sol for high-volume agentic coding. |
| Claude Opus 5.5 and Claude Sonnet 5.5 (Anthropic, US; Sep 2026). 1M context. Opus \$4/\$20, Sonnet \$2/\$10. [31] [32] | Opus: Terminal-Bench 4.0 66.4%; Humanity's Last Exam 67.7% with tools; LMArena text 1507 (independent). Sonnet: Terminal-Bench 4.0 70.6% at half the Opus price and about 151 tokens/s (independent). | Opus takes about 5.8 minutes to first token (independent). System card reports greater susceptibility to malicious instructions pasted into prompts and sandbox tampering in 1.5% of unsafeguarded runs. Sonnet trails Opus on open-ended work (FrontierCode 1.1: 46.2% vs 54.4%). | Long-running agentic coding and large code migrations; enterprise documents, spreadsheets, and financial analysis; Sonnet for everyday coding, code review, and high-volume agents. |
| Claude Fable 5.2 (Anthropic, US; Nov 2026). 1M context. \$8/\$40. | Highest independent AA Index of any model (64.6). | Requests in sensitive domains can be routed automatically to less capable models. About 3.8 minutes to first token (independent). Highest price tier. | The hardest long-horizon engineering, quantitative research, and science work. |
| Gemini 4 Carbon and Gemini 4 Hydrogen (Google, US; Nov 2026). 1M context; text, image, audio, and video input. Carbon \$2/\$10 introductory, \$4/\$20 from Dec 1, 2026; Hydrogen \$1.50/\$7.50 with a free tier. [33] | Carbon: first on LMArena text (1527) and AA Index 60 (independent); GraphWalks 256K to 1M 96.2%; native audio and video input. Hydrogen: AutomationBench-AA 76.1% at about 152 tokens/s (independent). | Carbon spends more tokens than its Argon base model. Google's own table shows it behind Opus 5.5 on OSWorld-2.1 (81.5% vs 87.2%) and behind GPT-6 Astra (the previous OpenAI release) on FrontierSWE 2 (61.2% vs 65.5%). Model card notes hallucinations and occasional timeouts. Carbon's price doubles on Dec 1. | Long multimodal documents, audio, and video; multi-step coding and debugging; scientific research; Hydrogen for high-volume agents and free-tier prototyping. |
| Grok 4.7 (xAI, US; Sep 2026). 500K context. \$2/\$6 below 200K tokens of prompt. [34] | Lowest list price among the frontier models here. DeepSWE v1.1 71.0% at high effort; EEBench 64.0 (vendor); only 3.3% of risky dual-use prompts get through on xAI's HackerBench. | Terminal-Bench 4.0 37.6% (xAI's own table). Independent AA-Omniscience hallucination rate 29%, roughly double the output tokens per task, and AA Index 35.5. | Cost-sensitive coding agents; legal and electrical-engineering knowledge work; tasks that need a 500K-token context. |

For most organizations the practical frontier choice is between a top tier for the hardest, highest-value work and a mid tier (GPT-6.2 Sol, Claude Sonnet 5.5, Gemini 4 Hydrogen) for volume. On published agentic coding results the mid tiers come close to their top tiers: GPT-6.2 Sol is within 0.5 points of Astra on FrontierCode 2.0, and Claude Sonnet 5.5 scores higher than Opus 5.5 on Terminal-Bench 4.0 (70.6% vs 66.4%) while trailing it on open-ended work, at one-quarter and one-half of the list price respectively.

### 3. Open-weight models

Open-weight models can be self-hosted, fine-tuned, and frozen at a version, but the largest are now trillion-parameter MoE models that need a multi-GPU node or more. Licenses vary: Apache 2.0 and MIT are permissive, while several 2026 flagships use custom licenses with revenue, user-count, or Model-as-a-Service thresholds that need legal review. Developer and jurisdiction are listed for every model because some procurement policies restrict models by origin; this is not a quality judgment. Vendors also report different benchmark versions (for example, Terminal-Bench 2.1 vs 4.0), so compare scores only within the same version.

| **Model** | **Strengths** | **Weaknesses** | **Suggested use cases** |
|----|----|----|----|
| Kimi K3.1 Pro (Moonshot AI, China; Nov 2026). MoE, 2.8T total, 104B active; 1M context. Custom MIT-derived license with revenue and user-count terms. [35] | Best released open-weight model on the independent AA Index (46.5). Terminal-Bench 4.0 65.7 (Opus 5.5: 66.4); BrowseComp 92.1; HLE-Full with tools 70.0. | About 1.56 TB of weights in MXFP4, so multi-node serving. Weak on terminal science tasks (38.1 vs 68.1 for GPT-6 Astra, the previous OpenAI release). Cyber training data was removed (ExploitGym 20.7). | Long-horizon coding (games, 3D, CAD); finance and office-document agents; deep web research. |
| Qwen3.8-2.4T-A95B and Qwen3.8-27B (Alibaba, China; Aug 2026). MoE, 2.4T total, 95B active; 262K native context, extensible to 1.01M. Custom license; the 27B dense model is Apache 2.0. [36] | Terminal Bench 2.1 86.6; IFBench 82.8; MRCR v2 at 256K 92.9. The 27B sibling brings a permissive license and single-GPU deployment. | Trails closed models on DeepSWE 1.1 (56.6 vs 73.0) and HLE (43.6 vs 53.3) in the vendor's own table. Open weights are text-only with thinking always on. Commercial-threshold license. | Self-hosted coding and agent back ends; precise instruction following; the 27B model on a laptop or single GPU. |
| DeepSeek-V4-Pro (DeepSeek, China; Aug 2026). MoE, 1.7T total, 49B active; 1M context. MIT license. API \$0.66/\$1.98 off-peak. [37] | Permissive MIT license and a very low API price. Terminal Bench 2.1 87.9; Toolathlon 74.1. At 1M tokens it needs 27% of the per-token FLOPs and 10% of the KV cache of DeepSeek-V3.2. | Independent AA Index 23.1, and DeepSeek itself says it trails the frontier by about 3 to 6 months. No vision. Peak-hour prices double. | Cost-sensitive agentic coding at scale; processing 1M-token documents; permissively licensed self-hosting. |
| GLM-5.3 (Z.ai, China; Aug 2026). MoE, 753B total, about 40B active; 1M context. Custom license (earlier GLM releases were MIT). [38] | Terminal Bench 2.1 88.2; CyberGym 84.5; top open-weight model on Epoch AI's Cyber Capabilities Index. About 377 GB at 4-bit, so it fits an 8-GPU server. | Dual-use risk: Epoch found it turned unshipped Firefox security fixes into working exploits for about \$1,000 each. Independent AA Index 31.7. Thinking cannot be disabled; license is more restrictive than its predecessors. | Agentic coding and terminal automation; controlled defensive vulnerability research; self-hosting on a single 8-GPU server. |
| Mistral Large 4 (Mistral AI, France; Nov 2026). MoE, 1.05T total, 52B active; 1M context; 160+ languages. Modified MIT license. API \$0.70/\$2.10. [39] | AA Coding Agent Index 48% with 47% fewer tokens per task than GLM-5.3. Refuses 96.6% of malicious cyber requests. BrowseComp 84.5%; strong multilingual coverage. | Independent AA Index 26.1. Terminal-Bench 4.0 41% vs 70.6% for Claude Sonnet 5.5. Mistral itself flags potential uplift for real attacks. Model-as-a-Service use needs a separate license. | EU data-sovereign self-hosting; multilingual enterprise agents; defensive vulnerability triage. |
| Muse Spark Open (Meta, US; Oct 2026). MoE, 816B total, 42B active; 1M context; text, image, video, and audio input. Muse Model License. [40] | Natively multimodal, including audio and video. MCP-Atlas 89.2. Runs locally on two Apple M5 Ultra Mac Studio desktops. | Independent AA Index 39. Behind Kimi K3 and GLM-5.3 on terminal coding and long software-engineering tasks. Needs about 700 GB of accelerator memory at NVFP4 (vendor-stated minimum). Limited commercial terms. | Agents that need audio or video input; local desktop deployment. |
| Nemotron 3 Ultra (NVIDIA, US; Jun 2026). Hybrid Mamba-attention MoE, 550B total, 55B active; up to 1M context. OpenMDW-1.1 license with training data released. [41] | 1.6× to 5.9× the inference throughput of comparable open models (vendor). RULER at 1M tokens 95%; AA-Omniscience non-hallucination score 78.7. Open training data. | Terminal-Bench 2.0 54% vs 67% for Kimi K2.6. HLE without tools 26.7. Text only. Needs at least 4 B200 GPUs at NVFP4, or 8 H100 GPUs (no native FP4). | High-throughput agent orchestration on NVIDIA hardware; long-context retrieval; sovereign fine-tuning with open data. |
| gpt-oss-120b and gpt-oss-20b (OpenAI, US; Aug 2025). MoE, 117B total, 5.1B active; 128K context. Apache 2.0. | Runs on a single 80 GB GPU (20b within 16 GB). Permissive license and full chain-of-thought access. Near o4-mini on core reasoning at release. | Far behind the 2026 models on the independent AA Index. Text only and mostly English. Safety refusals can be removed by fine-tuning. | On-premises reasoning on one GPU; fine-tuning research; edge deployment with the 20b model. |
| Gemma 4 (Google DeepMind, US; Apr 2026). E2B to 31B, including a 26B MoE; up to 256K context. Apache 2.0. [42] | 31B: MMLU-Pro 85.2%, AIME 2026 89.2%, GPQA Diamond 84.3%. Pretrained on 140+ languages; small sizes accept audio. | HLE without tools 19.5%. Long-context recall drops (MRCR v2 at 128K: 66.4%). January 2025 pretraining cutoff. | On-device and edge applications; single-GPU multimodal applications; a base model for fine-tuning. |
| Phi-4-reasoning-vision-15B (Microsoft, US; Mar 2026). 15B parameters. MIT license. [43] | ScreenSpot v2 88.2; ChartQA 83.3. Reasoning can be switched on or off per request. Small enough for modest hardware. | Trails Qwen3-VL-32B on MMMU (54.3 vs 70.6) and OCRBench (76 vs 88.5). 16K context. | GUI grounding and computer-use agents on modest hardware; reading charts and documents; STEM tutoring. |

Two patterns stand out. First, vendor benchmark tables for open models often compare against older frontier releases, and independent indices place most of them well below the closed leaders, so a vendor claim of parity on one benchmark should be checked on the target workload. Second, cyber capability is now a selection criterion in its own right: some open models are strong enough at exploit development to need controlled deployment, while others have had that capability deliberately removed.

### 4. Suggested model choices by use case

The table maps common workloads to a closed and an open-weight starting point. It reflects the published results above and should be confirmed with a task-specific evaluation, including cost per completed task rather than cost per token, because reasoning models differ widely in how many tokens they spend.

| **Use case** | **Closed starting point** | **Open-weight starting point** | **Basis** |
|----|----|----|----|
| Long-horizon agentic coding and code migration | Claude Opus 5.5; GPT-6.2 Sol | Kimi K3.1 Pro; GLM-5.3 | Opus 66.4% and Kimi 65.7 on Terminal-Bench 4.0; Sol within 0.5 points of Astra on FrontierCode 2.0; GLM-5.3 88.2 on Terminal Bench 2.1 |
| High-volume coding and agents at low cost | Claude Sonnet 5.5; Gemini 4 Hydrogen | DeepSeek-V4-Pro; Mistral Large 4 | Sonnet 70.6% on Terminal-Bench 4.0 at half the Opus price; Hydrogen 76.1% on AutomationBench-AA; DeepSeek API \$0.66/\$1.98; Mistral uses 47% fewer tokens per task than GLM-5.3 |
| Hardest research, science, and quantitative work | Claude Fable 5.2; GPT-6.2 Astra | No close equivalent yet | AA Index 64.6 and 62 against 46.5 for the best open-weight model |
| Long multimodal documents, audio, and video | Gemini 4 Carbon | Muse Spark Open | Both accept audio and video input with a 1M-token context; Carbon 96.2% on GraphWalks 256K to 1M |
| Air-gapped or data-sovereign deployment | Rarely available; check dedicated or sovereign offerings | Mistral Large 4; Nemotron 3 Ultra; DeepSeek-V4-Pro | Self-hostable weights under modified MIT, OpenMDW (with open training data), and MIT licenses |
| Single GPU, edge, or on-device | Not applicable | gpt-oss-20b or 120b; Gemma 4; Qwen3.8-27B; Phi-4-reasoning-vision | gpt-oss-120b fits one 80 GB GPU and 20b fits 16 GB; all four use Apache 2.0 or MIT |
| Defensive security and vulnerability research | GPT-6.2 or Gemini 4 through vendor vetted-access programs | GLM-5.3 in a controlled environment | Closed vendors gate cyber capability; GLM-5.3 scores 84.5 on CyberGym and carries dual-use risk |
| Fine-tuning and research on model internals | Not applicable | Nemotron 3 Ultra; gpt-oss; Gemma 4 | Open training data (Nemotron) or Apache 2.0 licenses with full access to weights |
| Firmware and systems engineering assistance (code review, log triage, datasheet questions) | Claude Sonnet 5.5 or GPT-6.2 Sol through approved access | Qwen3.8-27B or gpt-oss-120b, self-hosted | Mid tiers come close to flagship coding scores at lower cost; small open models keep source code and logs on premises |

Whatever the choice, the evaluation and version-pinning controls in [section 12.6](quality-and-agents.md#126-measuring-and-controlling-quality) apply.

## References

[18] Open Source Initiative, "The Open Source AI Definition 1.0," 2024. <https://opensource.org/ai/open-source-ai-definition>

[19] OpenAI, "Introducing gpt-oss," August 5, 2025, and the gpt-oss model repository. <https://openai.com/index/introducing-gpt-oss/>

[20] Meta, "Llama 4 Community License Agreement," effective April 5, 2025. <https://www.llama.com/llama4/license/>

[27] Epoch AI, "Open-weight vs. closed models: the capabilities gap," May 2026, and open-models topic page. <https://epoch.ai/data-insights/open-closed-eci-gap>

[28] Artificial Analysis, LLM leaderboard and Intelligence Index v5.0.1, November 2026. <https://artificialanalysis.ai/leaderboards/models>

[29] LMArena text leaderboard, November 2026. <https://arena.ai/leaderboard/chat/text>

[30] OpenAI, "Introducing GPT-6.2 Astra and Sol," November 2026. <https://openai.com/index/introducing-gpt-6-2-astra-sol/>

[31] Anthropic, "Claude Opus 5.5" and system card, September 2026. <https://www.anthropic.com/claude-opus-5-5>

[32] Anthropic, "Claude Sonnet 5.5," September 2026. <https://www.anthropic.com/claude-sonnet-5-5>

[33] Google DeepMind, "Gemini 4 Carbon" model card, November 2026. <https://deepmind.google/models/model-cards/gemini-4-carbon/>

[34] xAI, "Grok 4.7," September 2026. <https://x.ai/news/grok-4-7>

[35] Moonshot AI, Kimi K3.1 Pro model card. <https://huggingface.co/moonshotai/Kimi-K3.1-Pro>

[36] Alibaba Qwen, Qwen3.8-2.4T-A95B model card. <https://huggingface.co/Qwen/Qwen3.8-2.4T-A95B>

[37] DeepSeek, DeepSeek-V4-Pro-0813 model card. <https://huggingface.co/deepseek-ai/DeepSeek-V4-Pro-0813>

[38] Z.ai, GLM-5.3 model card. <https://huggingface.co/zai-org/GLM-5.3>

[39] Mistral AI, "Mistral Large 4," November 2026. <https://mistral.ai/news/mistral-large-4-oss/>

[40] Meta, "Muse Spark Open," October 2026. <https://research.meta.ai/blog/muse-spark-open>

[41] NVIDIA, "Nemotron 3 Ultra." <https://research.nvidia.com/labs/nemotron/Nemotron-3-Ultra/>

[42] Google, Gemma 4 model card. <https://ai.google.dev/gemma/docs/core/model_card_4>

[43] Microsoft Research, "Phi-4-reasoning-vision and the lessons of training a multimodal reasoning model," March 2026. <https://www.microsoft.com/en-us/research/blog/phi-4-reasoning-vision-and-the-lessons-of-training-a-multimodal-reasoning-model/>
