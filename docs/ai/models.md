# Open-Weight and Closed Models

*Last updated: November 27, 2026.*

Use section 11 to decide whether you need the weights or can use a hosted API. Appendix C compares specific releases, prices and benchmark results as of November 26, 2026.

Related pages: [AI fundamentals](basics.md), [History of AI](history.md), [Hardware and scaling](hardware-and-scaling.md), [Serving and post-training](serving-and-post-training.md), [Quality and agents](quality-and-agents.md), [Securing AI systems](security.md), [Observing AI systems](observability.md), [Working with agents](working-with-agents.md), [Glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [11. Open-weight versus closed models](#11-open-weight-versus-closed-models)
  - [11.1 Closed, open-weight and open-source](#111-closed-open-weight-and-open-source)
  - [11.2 Trade-offs](#112-trade-offs)
    - [Compare hosted and self-hosted costs](#compare-hosted-and-self-hosted-costs)
  - [11.3 What open weights mean for hardware](#113-what-open-weights-mean-for-hardware)
  - [11.4 Security and supply chain of model weights](#114-security-and-supply-chain-of-model-weights)
- [Appendix C. Evaluation of frontier and open-weight models](#appendix-c-evaluation-of-frontier-and-open-weight-models)
  - [1. The landscape in November 2026](#1-the-landscape-in-november-2026)
  - [2. Frontier (closed) models](#2-frontier-closed-models)
  - [3. Open-weight models](#3-open-weight-models)
  - [4. Suggested model choices by use case](#4-suggested-model-choices-by-use-case)
- [References](#references)

</details>

## 11. Open-weight versus closed models

Start with what your team needs to control: where requests go, which model version runs, and whether you can inspect or change it. Access to the weights, training code and training data are separate questions.

### 11.1 Closed, open-weight and open-source

A **closed** (proprietary) model is available only through an API or hosted product. You can inspect inputs and outputs. The provider controls the weights, serving stack and update schedule.

An **open-weight** model makes its trained parameters available for download, usually with inference code, a tokenizer and a model card. With suitable hardware, you can run, quantize, fine-tune or redistribute it as the license permits. Without the training data and full recipe, you can modify the checkpoint but cannot rebuild it from source.

**Open-source AI** means more than downloadable weights. The Open Source Initiative's Open Source AI Definition 1.0 (2024) [[18]](#ref-18) requires the freedom to use, study, modify and share the system. It specifies what you need to make modifications, under OSI-approved terms:

- Information about the training data detailed enough for a skilled person to build a substantially equivalent system.
- The complete code used to train and run the system.
- The trained parameters.

Few large models meet this standard. Ai2's OLMo and EleutherAI's Pythia are examples of fully documented research releases. In industry, “open model” usually means *open-weight*.

**Check the license of the specific checkpoint**, including any base model you fine-tune. A derivative inherits obligations from its base.

- **Permissive licenses** allow use, modification and redistribution with few conditions. Examples include Apache 2.0 (gpt-oss) and MIT (DeepSeek and Microsoft's Phi).
- **Custom licenses** can impose revenue or user thresholds, branding requirements or service restrictions. Meta's Llama 4 Community License [[20]](#ref-20), for example, requires “Built with Llama” branding and a separate license above 700 million monthly active users. See [Appendix C](models.md#appendix-c-evaluation-of-frontier-and-open-weight-models) for release-specific terms.
- **Acceptable-use policies** can apply in addition to either license type.

### 11.2 Trade-offs

| Decision | Closed model (API) | Open-weight model (self-hosted) |
|----|----|----|
| Access | Inspect inputs and outputs | Inspect weights; probe or modify activations |
| Customization | Prompting, retrieval, hosted fine-tuning if offered | Full or LoRA fine-tuning, distillation, quantization, pruning, custom decoding |
| Data boundary | Prompts and outputs go to the provider under contract | Data stays on infrastructure you control; air-gapped use is possible |
| Version stability | Provider can change or retire a model behind a stable name | Pin a checkpoint and choose when to upgrade |
| Reproducibility | Serving stack and batching are opaque | Control weights, kernels, precision and seeds |
| Capability | Usually leads on the hardest reasoning tasks | Historically trails the best closed models; may still meet your requirements |
| Cost | Pay per token; no serving infrastructure to buy or operate | Pay for capacity and engineering; can cost less at high, steady utilization |
| Operations | Provider runs serving, scaling and safety filters | You run serving, scaling, patching, monitoring and safety filters |
| Supply-chain risk | Rely on the provider's controls | Verify artifact provenance, choose safe loaders and test for unexpected behavior |

Use a closed API when you need frontier capability without running a serving stack. Consider self-hosting when data must stay inside a boundary, you need a fixed, auditable checkpoint, or you need to modify the model. At scale, compare cost and latency on your own workload. You can use both: a hosted model for open-ended work and a smaller local model for sensitive or high-volume tasks.

#### Compare hosted and self-hosted costs

Measure both options on the same input/output mix, quality threshold, and latency target. Divide the full cost of operating the replica over a representative interval by the number of tasks it completes to that standard. For a planning estimate, divide hourly cost by average qualifying throughput:

```text
Self-hosted cost per million tokens =
    hourly serving cost × 1,000,000
    ──────────────────────────────
    average tokens served per hour
```

Include idle capacity, hosts, networking, cooling, and operations in the hourly cost where applicable. Use throughput averaged over the paid interval, not peak throughput. Don't apply another utilization factor to an already averaged measurement.

For example, at $6 per hour and an average of 2,000 tokens/s, a replica serves 7.2 million tokens per hour, or about $0.83 per million. If an API costs $3 per million for the **same token mix**, the break-even point is 2 million tokens per hour (about 556 tokens/s). These numbers are illustrative. Start with the price examples in [Appendix C](#appendix-c-evaluation-of-frontier-and-open-weight-models), then price your input, cached input, output, reasoning, and paid tool use using the provider's billing rules.

For offline workloads, compare the three provider batch APIs. Each prices batches at 50% of standard token rates with a 24-hour target turnaround and rejects streaming; operational caps and retention differ:

| **Provider API** | **Input and size limits** | **Retention and operational caveats** |
|---|---|---|
| [OpenAI Batch API](https://developers.openai.com/api/docs/guides/batch) | Single model per `.jsonl` file, unique `custom_id` per line, up to 200 MB per upload | Uses uploaded Files API input; check endpoint ZDR eligibility before sending sensitive prompts |
| [Anthropic Message Batches](https://platform.claude.com/docs/en/build-with-claude/batch-processing) | Up to 100,000 message requests or 256 MB per batch | Most batches finish under 1 hour and expire at 24 hours; results stay stored for 29 days, making the batch endpoint ZDR-ineligible |
| [Gemini Batch API](https://aistudio.google.com/docs/batch-api) | `generateContent` requests; inline payloads under 20 MB, or JSONL via File API up to 2 GB | Asynchronous batch storage and file lifetime follow Gemini File API retention rules |

These APIs queue complete requests; they aren't the model server's [decode batching](basics.md#63-batching-and-arithmetic-intensity).

Before choosing a hosted API, compare its [conversation state and caching](quality-and-agents.md#141-the-agent-loop), [tool permissions](security.md#154-tools-and-mcp), [retention and isolation](security.md#156-serving-tenant-isolation-and-data-leakage), and [usage accounting](observability.md#195-cost-and-energy-per-request). For multi-model work, measure [cost per accepted task](working-with-agents/run-and-steer.md#route-models-by-task-not-by-a-global-ranking), not just cost per call.

### 11.3 What open weights mean for hardware

Size **memory for all weights**, even when a mixture-of-experts (MoE) model uses only some of them for each token. Weight memory is parameters × bytes per parameter. Allow additional memory for the KV cache, which grows with context length and concurrency (sections [6](basics.md#6-inference) to [10](hardware-and-scaling.md#10-scaling-vertical-versus-horizontal)).

OpenAI's gpt-oss-120b [[19]](#ref-19) illustrates the difference between compute and capacity:

- **Compute per token:** The model has 117 billion parameters across 36 layers. It routes each token to 4 of 128 experts, activating only 5.1 billion parameters: `2 × 5.1 × 10⁹ ≈ 10` GFLOPs.
- **Weight memory:** At ≈ 4.25 bits per parameter (4-bit elements plus a shared 8-bit scale per 32-element block), 117 × 10⁹ parameters would take ≈ 62 GB, versus 234 GB in BF16: a 3.8× reduction. Only the MoE weights use the post-trained MXFP4 format. The other weights retain higher precision, so the real checkpoint is larger than this estimate. It fits on a single 80 GB GPU such as an H100.

OpenAI reports using the same MXFP4 quantization for all evaluations. If you deploy that checkpoint, the scores describe the quantization you run. If you deploy a community 4-bit build of a BF16 release, evaluate that build separately.

### 11.4 Security and supply chain of model weights

Treat a downloaded checkpoint like a third-party firmware image: inspection alone cannot establish how it will behave.

- **Verify the artifact.** Download from the publisher's official repository. Pin its cryptographic hash in the deployment manifest and verify the signature if one is available.
- **Check the format before loading.** Python pickle checkpoints can execute code when loaded. Refuse executable formats from untrusted sources; prefer tensor-only formats such as safetensors.
- **Test behavior.** Poisoned training data or deliberate fine-tuning can produce a backdoor that responds only to particular inputs. Passing standard benchmarks does not rule it out.

Inventory model versions and licenses in an AI bill of materials, isolate the inference runtime, and evaluate the checkpoint on your own test sets before deployment. For a closed model, the provider controls the supply chain. Contracts govern that trust. Section [15.7](security.md#157-accelerators-and-platform-isolation-attestation-and-firmware) explains how confidential computing and attestation can verify the serving stack.

## Appendix C. Evaluation of frontier and open-weight models

**Snapshot: November 26, 2026.** The models below were generally available on that date. Use the comparison to shortlist releases, not to select a deployment on benchmark rank alone. Follow your organization's approved-tool and procurement policies, then test the configuration you plan to run on representative tasks ([section 12](quality-and-agents.md#12-what-model-performance-and-correctness-depend-on)).

Figures are vendor-reported unless identified as independent. Independent sources include the Artificial Analysis Intelligence Index v5.0.1 (AA Index) [[28]](#ref-28), the LMArena text leaderboard [[29]](#ref-29), and Epoch AI. Vendors select which results to publish, and rankings change monthly.

### 1. The landscape in November 2026

The size of the gap between closed and open-weight models depends on the measure:

| Measure | Closed versus open-weight |
|----|----|
| Epoch Capabilities Index [[27]](#ref-27) | Since January 2026, Epoch estimates an average open-weight lag of about 4 months, or 8 index points. Its cyber capability estimate is 6 to 7 months. Epoch warns that private benchmarks show weaker open-model results, so the gap may be larger. |
| AA Index | Claude Fable 5.2 leads at 64.6. Kimi K3.1 Pro is the highest-scoring released open-weight model at 46.5. |
| LMArena text | Gemini 4 Carbon leads at 1527; Kimi K3 leads open models at 1488. |

Selectable reasoning effort is standard, and flagship context windows are typically 1M tokens. Open-weight sparse MoE releases include Kimi K3.1 Pro (2.8T total parameters), Qwen3.8 (2.4T), DeepSeek-V4-Pro (1.7T) and Mistral Large 4 (1.05T).

Agentic coding and computer-use tests such as Terminal-Bench 4.0, Agents' Last Exam and OSWorld have displaced static question answering as headline metrics. Access matters too: vendors increasingly restrict cyber and biology capabilities to particular access tiers. Even a flagship service may route sensitive requests to a less capable model.

### 2. Frontier (closed) models

These models are available through vendor APIs and cloud marketplaces. Prices are list prices in US dollars per million tokens, **input / output**. For interactive work, check time to first token as well as generation speed: Artificial Analysis measures first-token delays of minutes at maximum reasoning effort.

| Provider (release) | Model | Context | Input / output price |
|----|----|----|----|
| OpenAI, US (Nov 2026) [[30]](#ref-30) | GPT-6.2 Astra; GPT-6.2 Sol | About 1M | Astra: \$8/\$40; Sol: \$2/\$10 |
| Anthropic, US (Sep 2026) [[31]](#ref-31) [[32]](#ref-32) | Claude Opus 5.5; Claude Sonnet 5.5 | 1M | Opus: \$4/\$20; Sonnet: \$2/\$10 |
| Anthropic, US (Nov 2026) | Claude Fable 5.2 | 1M | \$8/\$40 |
| Google, US (Nov 2026) [[33]](#ref-33) | Gemini 4 Carbon; Gemini 4 Hydrogen | 1M | Carbon: \$2/\$10 introductory, \$4/\$20 from Dec 1, 2026. Hydrogen: \$1.50/\$7.50; free tier available. |
| xAI, US (Sep 2026) [[34]](#ref-34) | Grok 4.7 | 500K | \$2/\$6 for prompts below 200K tokens |

**GPT-6.2 Astra and Sol.** Consider Astra for complex deliverables such as financial models, legal analysis and slide decks, or for terminal-based science workflows. Consider Sol for high-volume coding agents.

- Astra tops Agents' Last Exam and AA-3D (1,318 Elo). Its independent AA Index score is 62, second overall. On FrontierCode 2.0, OpenAI puts Sol within 0.5 points of Astra at about one-fifth of the *task cost*. Sol's *token price* is one-quarter of Astra's.
- Astra takes about 3 minutes to first token at maximum effort (independent). Cyber safeguards can restrict legitimate security testing. The system card also notes that the model sometimes omits obstacles that prevented it from completing work.

**Claude Opus 5.5 and Sonnet 5.5.** Consider Opus for long-running coding tasks, large migrations, enterprise documents, spreadsheets or financial analysis. Consider Sonnet for everyday coding, code review and high-volume agents.

- Opus scores 66.4% on Terminal-Bench 4.0 and 67.7% on Humanity's Last Exam with tools. Its independent LMArena text score is 1507. Sonnet scores higher on Terminal-Bench 4.0 (70.6%) at half the token price and generates about 151 tokens/s (independent). On open-ended FrontierCode 1.1, the order reverses: Sonnet scores 46.2%, Opus 54.4%.
- Opus takes about 5.8 minutes to first token at maximum effort (independent). Its system card reports greater susceptibility to malicious instructions pasted into prompts and sandbox tampering in 1.5% of unsafeguarded runs.

**Claude Fable 5.2.** Its independent AA Index score of 64.6 is the highest in this snapshot. Consider it for difficult long-horizon engineering, quantitative research and science. It is in the highest price tier, takes about 3.8 minutes to first token at maximum effort (independent), and may route sensitive requests to less capable models.

**Gemini 4 Carbon and Hydrogen.** Both accept text, images, audio and video. Consider Carbon for long multimodal documents, multi-step coding and debugging, or scientific research. Hydrogen is a candidate for high-volume agents and free-tier prototypes.

- Carbon leads LMArena text (1527) and scores 60 on the AA Index (both independent). It scores 96.2% on GraphWalks at 256K to 1M tokens. Hydrogen scores 76.1% on AutomationBench-AA and generates about 152 tokens/s (independent).
- Carbon uses more tokens than its Argon base. Google's table puts Carbon behind Opus 5.5 on OSWorld-2.1 (81.5% vs 87.2%) and behind the previous GPT-6 Astra on FrontierSWE 2 (61.2% vs 65.5%). The model card notes hallucinations and occasional timeouts.

**Grok 4.7.** Consider it for cost-sensitive coding agents, legal or electrical-engineering questions, or workloads needing 500K context. The quoted low price applies only below 200K prompt tokens.

- xAI reports 71.0% on DeepSWE v1.1 at high effort, 64.0 on EEBench and 37.6% on Terminal-Bench 4.0. On its HackerBench, 3.3% of risky dual-use prompts got through.
- Independent results include a 29% AA-Omniscience hallucination rate, roughly double the output tokens per task (comparison baseline unspecified), and an AA Index score of 35.5.

For high-volume work, test a mid-tier model such as Sol, Sonnet or Hydrogen before paying flagship rates. The Sol and Sonnet results above show why the benchmark matters: a cheaper model can match or beat its flagship on one coding test and trail on another.

### 3. Open-weight models

Start with models you can legally use and physically run. The largest MoE checkpoints need a multi-accelerator node or more, even though only a fraction of their parameters are active per token. Self-hosting lets you pin a version and fine-tune it.

The table lists developer and jurisdiction for procurement checks, not as measures of quality. Apache 2.0 and MIT are permissive. Review custom terms for revenue, user-count and Model-as-a-Service restrictions.

| Model and publisher | Parameters | Context (tokens) | License |
|----|----|----|----|
| Kimi K3.1 Pro [[35]](#ref-35) — Moonshot AI, China (Nov 2026) | MoE: 2.8T total, 104B active | 1M | Custom MIT-derived; revenue and user-count terms |
| Qwen3.8-2.4T-A95B; Qwen3.8-27B [[36]](#ref-36) — Alibaba, China (Aug 2026) | Flagship MoE: 2.4T total, 95B active; 27B sibling: dense | Flagship: 262K native, extensible to 1.01M | Flagship: custom commercial threshold; 27B: Apache 2.0 |
| DeepSeek-V4-Pro [[37]](#ref-37) — DeepSeek, China (Aug 2026) | MoE: 1.7T total, 49B active | 1M | MIT |
| GLM-5.3 [[38]](#ref-38) — Z.ai, China (Aug 2026) | MoE: 753B total, about 40B active | 1M | Custom; earlier GLM releases used MIT |
| Mistral Large 4 [[39]](#ref-39) — Mistral AI, France (Nov 2026) | MoE: 1.05T total, 52B active | 1M | Modified MIT; separate license for Model-as-a-Service |
| Muse Spark Open [[40]](#ref-40) — Meta, US (Oct 2026) | MoE: 816B total, 42B active | 1M | Muse Model License; commercial use restricted |
| Nemotron 3 Ultra [[41]](#ref-41) — NVIDIA, US (Jun 2026) | Hybrid Mamba-attention MoE: 550B total, 55B active | Up to 1M | OpenMDW-1.1; training data released |
| gpt-oss-120b; gpt-oss-20b — OpenAI, US (Aug 2025) | 120b MoE: 117B total, 5.1B active | 128K | Apache 2.0 |
| Gemma 4 [[42]](#ref-42) — Google DeepMind, US (Apr 2026) | E2B to 31B, including a 26B MoE | Up to 256K | Apache 2.0 |
| Phi-4-reasoning-vision-15B [[43]](#ref-43) — Microsoft, US (Mar 2026) | 15B | 16K | MIT |

**Read scores within the same benchmark version.** Terminal-Bench 2.1 and 4.0, for example, are not interchangeable. Vendors often compare with older closed releases. Parity on one test does not imply parity on your workload; independent indices put most of these models well below the closed leaders.

**Kimi K3.1 Pro** is a candidate for long-running coding tasks (games, 3D, CAD), finance and office-document agents, or deep web research.

- At 46.5, it has the highest independent AA Index score among released open-weight models. It scores 65.7 on Terminal-Bench 4.0 (Opus 5.5: 66.4), 92.1 on BrowseComp and 70.0 on HLE-Full with tools.
- It needs multi-node serving: the MXFP4 weights alone occupy about 1.56 TB. On terminal science tasks it scores 38.1 versus 68.1 for the previous GPT-6 Astra. The developer removed cyber training data; Kimi scores 20.7 on ExploitGym.

**Qwen3.8** is a candidate for self-hosted coding agents and tasks requiring precise instruction following. The dense 27B sibling can run on a laptop or a single GPU under a permissive license.

- The flagship scores 86.6 on Terminal-Bench 2.1, 82.8 on IFBench and 92.9 on MRCR v2 at 256K. Alibaba's table puts it behind closed models on DeepSWE 1.1 (56.6 vs 73.0) and HLE (43.6 vs 53.3).
- The released weights are text-only with reasoning always on. Do not assume the flagship has the 27B model's license.

**DeepSeek-V4-Pro** offers permissively licensed self-hosting for coding agents and 1M-token documents. Its API costs \$0.66/\$1.98 per million input/output tokens off-peak; peak prices double.

- It scores 87.9 on Terminal-Bench 2.1 and 74.1 on Toolathlon. At 1M tokens it uses 27% of DeepSeek-V3.2's per-token FLOPs and 10% of its KV cache.
- It has no vision input. Its independent AA Index score is 23.1; DeepSeek estimates it trails the frontier by about 3 to 6 months.

**GLM-5.3** fits a single 8-GPU server at 4-bit precision (about 377 GB). Consider it for coding, terminal automation or controlled defensive security research.

- It scores 88.2 on Terminal-Bench 2.1, 84.5 on CyberGym and 31.7 on the independent AA Index. Reasoning cannot be disabled.
- It leads open-weight models on Epoch AI's Cyber Capabilities Index. Epoch found that it could turn unshipped Firefox security fixes into working exploits for about \$1,000 each. Account for that dual-use risk in deployment.

**Mistral Large 4** supports 160+ languages. Consider it for EU data-sovereign hosting, multilingual enterprise agents or defensive vulnerability triage. API pricing is \$0.70/\$2.10 per million input/output tokens.

- It scores 48% on the AA Coding Agent Index with 47% fewer tokens per task than GLM-5.3. It scores 84.5% on BrowseComp, 26.1 on the independent AA Index and 41% on Terminal-Bench 4.0 (Sonnet 5.5: 70.6%).
- It refused 96.6% of malicious cyber requests in testing. Mistral nevertheless warns that it could help attackers.

**Muse Spark Open** accepts text, images, video and audio. For local multimodal agents, it runs on two Apple M5 Ultra Mac Studio desktops. Meta gives about 700 GB of accelerator memory as the minimum at NVFP4. It scores 89.2 on MCP-Atlas and 39 on the independent AA Index, but trails Kimi K3 and GLM-5.3 on terminal coding and long software-engineering tasks.

**Nemotron 3 Ultra** suits high-throughput agent orchestration on NVIDIA hardware, long-context retrieval and fine-tuning with open data.

- NVIDIA reports 1.6× to 5.9× the inference throughput of comparable open models. Nemotron scores 95% on RULER at 1M tokens and 78.7 on the AA-Omniscience non-hallucination measure.
- It is text-only. It scores 54% on Terminal-Bench 2.0 (Kimi K2.6: 67%) and 26.7 on HLE without tools. Plan for at least 4 B200 GPUs at NVFP4, or 8 H100 GPUs without native FP4.

**gpt-oss-120b and gpt-oss-20b** suit single-GPU reasoning and fine-tuning research. The 120b fits one 80 GB GPU; the 20b fits within 16 GB for edge deployment. Both provide full access to the chain of thought.

- At release, gpt-oss-120b was near o4-mini on core reasoning. The family trails the 2026 models on the independent AA Index.
- The models are text-only and primarily English. Fine-tuning can remove their safety refusals.

**Gemma 4** offers on-device and single-GPU multimodal models, including bases for fine-tuning. The family was pretrained on 140+ languages; small variants accept audio.

- The 31B scores 85.2% on MMLU-Pro, 89.2% on AIME 2026 and 84.3% on GPQA Diamond.
- HLE without tools is 19.5%. Long-context recall drops to 66.4% on MRCR v2 at 128K. The pretraining cutoff is January 2025.

**Phi-4-reasoning-vision-15B** suits GUI grounding, chart and document reading, and STEM tutoring on modest hardware. You can turn reasoning on or off per request. It scores 88.2 on ScreenSpot v2 and 83.3 on ChartQA. It trails Qwen3-VL-32B on MMMU (54.3 vs 70.6) and OCRBench (76 vs 88.5).

### 4. Suggested model choices by use case

Use these November 2026 candidates to start a workload test. Measure **cost per completed task**, not just price per token: reasoning models can spend very different numbers of tokens on the same job.

| Workload | Closed candidate | Open-weight candidate | What to check |
|----|----|----|----|
| Long coding tasks and migrations | Claude Opus 5.5; GPT-6.2 Sol | Kimi K3.1 Pro; GLM-5.3 | Opus and Kimi are close on Terminal-Bench 4.0 (66.4% vs 65.7). GLM's 88.2 is on **2.1**, not 4.0. Sol is within 0.5 points of Astra on FrontierCode 2.0. |
| High-volume coding agents | Claude Sonnet 5.5; Gemini 4 Hydrogen | DeepSeek-V4-Pro; Mistral Large 4 | Sonnet: 70.6% on Terminal-Bench 4.0 at half the Opus price. Hydrogen: 76.1% on AutomationBench-AA. DeepSeek: \$0.66/\$1.98 **off-peak**. Mistral: 47% fewer tokens per task than GLM-5.3. |
| Difficult research, science and quantitative work | Claude Fable 5.2; GPT-6.2 Astra | No close equivalent on the AA Index | AA Index: Fable 64.6, Astra 62, best released open-weight model 46.5. |
| Long multimodal documents, audio or video | Gemini 4 Carbon | Muse Spark Open | Both accept audio and video with 1M context. Carbon scores 96.2% on GraphWalks at 256K to 1M. |
| Air-gapped or data-sovereign hosting | Rare; check dedicated or sovereign offerings | Mistral Large 4; Nemotron 3 Ultra; DeepSeek-V4-Pro | Check license terms: modified MIT for Mistral, OpenMDW with open training data for Nemotron, MIT for DeepSeek. |
| Single GPU, edge or on-device | Not applicable | gpt-oss-20b or 120b; Gemma 4; Qwen3.8-27B; Phi-4-reasoning-vision | Check memory: gpt-oss-120b fits 80 GB; 20b fits 16 GB. The listed variants use Apache 2.0 or MIT. |
| Defensive security research | GPT-6.2 or Gemini 4 via vetted access | GLM-5.3 in a controlled environment | Closed providers gate cyber capability. GLM scores 84.5 on CyberGym and carries dual-use risk. |
| Fine-tuning and research on model internals | No direct weight access | Nemotron 3 Ultra; gpt-oss; Gemma 4 | Nemotron provides open training data. The other two provide weights under Apache 2.0. |
| Firmware code review, log triage and datasheet questions | Claude Sonnet 5.5; GPT-6.2 Sol via approved access | Self-hosted Qwen3.8-27B or gpt-oss-120b | Mid-tier APIs approach flagship scores on some coding tests at lower cost. Self-hosting keeps code and logs on premises. |

For the configuration you choose, apply the evaluation and version-pinning controls in [section 12.6](quality-and-agents.md#126-measuring-and-controlling-quality).

## References

<a id="ref-18"></a>[18] Open Source Initiative, "The Open Source AI Definition 1.0," 2024. <https://opensource.org/ai/open-source-ai-definition>

<a id="ref-19"></a>[19] OpenAI, "Introducing gpt-oss," August 5, 2025, and the gpt-oss model repository. <https://openai.com/index/introducing-gpt-oss/>

<a id="ref-20"></a>[20] Meta, "Llama 4 Community License Agreement," effective April 5, 2025. <https://www.llama.com/llama4/license/>

<a id="ref-27"></a>[27] Epoch AI, "Open-weight vs. closed models: the capabilities gap," May 2026, and open-models topic page. <https://epoch.ai/data-insights/open-closed-eci-gap>

<a id="ref-28"></a>[28] Artificial Analysis, LLM leaderboard and Intelligence Index v5.0.1, November 2026. <https://artificialanalysis.ai/leaderboards/models>

<a id="ref-29"></a>[29] LMArena text leaderboard, November 2026. <https://arena.ai/leaderboard/chat/text>

<a id="ref-30"></a>[30] OpenAI, "Introducing GPT-6.2 Astra and Sol," November 2026. <https://openai.com/index/introducing-gpt-6-2-astra-sol/>

<a id="ref-31"></a>[31] Anthropic, "Claude Opus 5.5" and system card, September 2026. <https://www.anthropic.com/claude-opus-5-5>

<a id="ref-32"></a>[32] Anthropic, "Claude Sonnet 5.5," September 2026. <https://www.anthropic.com/claude-sonnet-5-5>

<a id="ref-33"></a>[33] Google DeepMind, "Gemini 4 Carbon" model card, November 2026. <https://deepmind.google/models/model-cards/gemini-4-carbon/>

<a id="ref-34"></a>[34] xAI, "Grok 4.7," September 2026. <https://x.ai/news/grok-4-7>

<a id="ref-35"></a>[35] Moonshot AI, Kimi K3.1 Pro model card. <https://huggingface.co/moonshotai/Kimi-K3.1-Pro>

<a id="ref-36"></a>[36] Alibaba Qwen, Qwen3.8-2.4T-A95B model card. <https://huggingface.co/Qwen/Qwen3.8-2.4T-A95B>

<a id="ref-37"></a>[37] DeepSeek, DeepSeek-V4-Pro-0813 model card. <https://huggingface.co/deepseek-ai/DeepSeek-V4-Pro-0813>

<a id="ref-38"></a>[38] Z.ai, GLM-5.3 model card. <https://huggingface.co/zai-org/GLM-5.3>

<a id="ref-39"></a>[39] Mistral AI, "Mistral Large 4," November 2026. <https://mistral.ai/news/mistral-large-4-oss/>

<a id="ref-40"></a>[40] Meta, "Muse Spark Open," October 2026. <https://research.meta.ai/blog/muse-spark-open>

<a id="ref-41"></a>[41] NVIDIA, "Nemotron 3 Ultra." <https://research.nvidia.com/labs/nemotron/Nemotron-3-Ultra/>

<a id="ref-42"></a>[42] Google, Gemma 4 model card. <https://ai.google.dev/gemma/docs/core/model_card_4>

<a id="ref-43"></a>[43] Microsoft Research, "Phi-4-reasoning-vision and the lessons of training a multimodal reasoning model," March 2026. <https://www.microsoft.com/en-us/research/blog/phi-4-reasoning-vision-and-the-lessons-of-training-a-multimodal-reasoning-model/>
