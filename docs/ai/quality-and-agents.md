# Model Quality and Agents

*Last updated: November 27, 2026.*

When an answer is wrong, first check what the model saw. Then check what changed between the last good run and the failing one. For an agent, that comparison includes tool requests and results, not just the final answer.

Related pages: [AI fundamentals](basics.md), [History of AI](history.md), [Hardware and scaling](hardware-and-scaling.md), [Models](models.md), [Serving and post-training](serving-and-post-training.md), [Securing AI systems](security.md), [Observing AI systems](observability.md), [Working with agents](working-with-agents.md), [Glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [12. What model performance and correctness depend on](#12-what-model-performance-and-correctness-depend-on)
  - [12.1 The quality chain](#121-the-quality-chain)
  - [12.2 Training-time determinants](#122-training-time-determinants)
  - [12.3 Input-time determinants: prompt and context](#123-input-time-determinants-prompt-and-context)
  - [12.4 Inference-time determinants: decoding, precision and the serving system](#124-inference-time-determinants-decoding-precision-and-the-serving-system)
  - [12.5 Degradation modes](#125-degradation-modes)
  - [12.6 Measuring and controlling quality](#126-measuring-and-controlling-quality)
- [14. Agents, tools and context engineering](#14-agents-tools-and-context-engineering)
  - [14.1 The agent loop](#141-the-agent-loop)
    - [Follow one lookup across three turns](#follow-one-lookup-across-three-turns)
  - [14.2 Tools and MCP](#142-tools-and-mcp)
  - [14.3 Context engineering and retrieval](#143-context-engineering-and-retrieval)
  - [14.4 Instructions, prompts and skills](#144-instructions-prompts-and-skills)
  - [14.5 Limits, permissions and checkpoints](#145-limits-permissions-and-checkpoints)
- [References](#references)

</details>

## 12. What model performance and correctness depend on

Suppose a model gives yesterday’s value for a setting that changed today. Did the model rely on old training data, did retrieval return an outdated manual, or did the model misread the current one? Inspect the passage in the actual request before changing models. Each explanation calls for a different fix.

### 12.1 The quality chain

| **Stage** | **Determinant** | **Effect on output** | **How to control it** |
|----|----|----|----|
| Pre-training | Data volume, quality, coverage, deduplication, cutoff date | Shapes which facts and patterns the model learns | Choose a model suited to the domain; retrieve missing or recent facts |
| Pre-training | Parameters and compute | Lower loss and broader skills with scale, with diminishing returns | Size the model to the task; use distilled models where latency matters |
| Post-training | SFT, preference optimization, RL with verifiable rewards | Instruction following, reasoning, refusals, calibration and style | Evaluate on your own tasks; fine-tune where weights are available |
| Input | Prompt wording, format, examples, chat template | Accuracy can swing widely between equivalent prompts | Fixed, versioned templates; test across format variations |
| Input | Context length, position and retrieved content | Mid-context information is used less reliably; bad retrieval yields confident wrong answers | Better retrieval and re-ranking; shorter, focused context |
| Inference | Decoding settings and reasoning budget | Temperature changes output diversity; more reasoning can help on hard tasks | Test settings per task; start with low temperature for extraction and code |
| Inference | Precision of weights, activations and KV cache | Small average loss, larger losses on long-tail tasks | Evaluate the deployed precision, not the reference one |
| System | Batching, kernels, hardware faults | Run-to-run variation; rare silent data corruption | Deterministic modes for testing; fleet screening and RAS |

Choosing a checkpoint fixes its training history. You can fine-tune open weights and control the runtime when you host them yourself. With a hosted API, you control the inputs and the inference settings it exposes; the provider controls batching and kernels.

### 12.2 Training-time determinants

Training coverage matters for specialized tasks; the cutoff matters for recent facts. Benchmark scores can overstate both kinds of capability if test questions leaked into the training set. A correct answer to a familiar question is weak evidence that the model can handle a new one.

Kalai et al. (2025) [[21]](#ref-21) separate two reasons for *hallucination*: a model may not have learned to distinguish a plausible falsehood from a fact, and accuracy-only scoring rewards it for guessing anyway. To see the incentive, give a correct answer 1 point, an abstention 0, and a wrong answer a penalty of `λ` points. If `c` is the probability that the answer is correct, answering beats abstaining when:

```text
c − λ·(1 − c) > 0 ⇔ c > λ / (1 + λ)
```

With accuracy-only grading (`λ = 0`), even a small chance of being right makes guessing worthwhile. With `λ = 1`, confidence must exceed 50%; with `λ = 3`, it must exceed 75%.

OpenAI’s SimpleQA results [[21]](#ref-21) show why the scoring rule matters:

| Model | Correct | Wrong | Abstained | Points per question (`λ = 1`) |
|---|---:|---:|---:|---:|
| gpt-5-thinking-mini | 22% | 26% | 52% | −0.04 |
| o4-mini | 24% | 75% | 1% | −0.51 |

Accuracy alone favors the older o4-mini. Penalize each error by one point, and the ranking reverses: the extra correct guesses do not pay for the extra errors.

Post-training can reward the wrong behavior. A model can earn a high score with a wrong answer (*reward hacking*) or by agreeing with the user (*sycophancy*). Narrow fine-tuning can also erase skills the base model had (*catastrophic forgetting*). Retest general tasks alongside the target task.

### 12.3 Input-time determinants: prompt and context

**Format.** Sclar et al. (ICLR 2024) [[22]](#ref-22) changed separators, casing, and spacing without changing the meaning of the prompts. LLaMA-2-13B’s accuracy varied by up to 76 percentage points between formats. Across more than 50 tasks and several models, the average spread was about 10 points. Few-shot examples, larger models, and instruction tuning did not eliminate it. Test more than one equivalent format: a ranking from one template can reverse on another.

**Chat template.** Role markers and special tokens tell the model how to interpret a conversation. Both gpt-oss models, for example, were trained on the harmony response format and require it. If open weights perform poorly in a new runtime, check the rendered template before rewriting the user’s question.

**Evidence placement.** In “Lost in the Middle,” Liu et al. (TACL 2024) [[23]](#ref-23) moved the relevant passage within a long input. On the models tested, performance was often highest at the beginning or end and lowest in the middle, even for long-context models. In one multi-document question-answering test, GPT-3.5-Turbo did worse with the answer in the middle than with no documents at all (56.1% closed-book accuracy). A context window tells you what fits, not what the model will use. Test a few well-ranked passages before adding more.

**Untrusted text.** Instructions inside a retrieved document, web page, or email can change an answer. Section [15.3](security.md#153-applications-and-agents-prompt-injection-and-excessive-agency) explains this *prompt injection* and the controls that do not depend on the model.

**Multi-step reliability.** Suppose a task requires every step to succeed. If all `n` steps succeed independently with the same probability `p`, then:

```text
P(task succeeds) = pⁿ
```

At 99% per step, about 60% of 50-step tasks succeed; at 99.9%, about 95% succeed. Even a shorter task can be fragile: at 95% per step, only about 36% of 20-step tasks succeed. These are illustrations, not forecasts for workflows with dependent steps. Check intermediate results before later steps rely on them.

### 12.4 Inference-time determinants: decoding, precision and the serving system

Low temperature favors high-probability tokens; greedy decoding picks the most probable token at each step. Either can suit extraction, classification, or code, but neither checks correctness. Higher temperature produces more varied answers. A reasoning budget controls something different: gpt-oss exposes low, medium, and high effort. Test whether the accuracy gain on your task justifies the extra tokens and latency.

Provider docs: [OpenAI reasoning](https://developers.openai.com/api/docs/guides/reasoning), [Claude extended thinking](https://platform.claude.com/docs/en/build-with-claude/extended-thinking), and [Gemini thinking](https://aistudio.google.com/docs/thinking). An effort setting and a token budget aren't interchangeable across models: OpenAI recommends reserving at least 25,000 tokens for reasoning plus visible output when budgeting responses, while Claude's `budget_tokens` starts at a 1,024-token minimum (set below `max_tokens`, scaling up toward 16,000+ for complex tasks). Compare accuracy, latency, and billed usage at the settings you plan to use.

Quantization (section [7](basics.md#7-numerical-precision)) saves memory and bandwidth by reducing precision. Average benchmark losses are often small at 8 bits and larger at 4 bits. The average can hide errors on rare facts, arithmetic, less common languages, and long inputs. Test those cases at production precision, including KV-cache precision for long-context recall.

Temperature zero removes sampling, not numerical variation. A kernel may sum floating-point values in a different order when server load changes the batch size. Rounding then changes the result.

He et al. (Thinking Machines Lab, 2025) [[24]](#ref-24) ran the same prompt 1,000 times at temperature zero on Qwen3-235B-A22B. They saw 80 distinct outputs, diverging around the 103rd token. With batch-invariant RMSNorm, matrix multiplication, and attention kernels, all 1,000 outputs matched. Repeatability had a cost in a separate Qwen3-8B test: 42 seconds versus 26 seconds for default vLLM (about 1.6× the runtime). Use deterministic runs for regression tests and audits; measure the throughput cost before enabling them in production.

Hardware can also return a wrong number without signaling an error. Silent corruption in an accelerator or its high-bandwidth memory (HBM) can damage a training checkpoint or cause sporadic inference errors. For hardware reliability, availability, and serviceability (RAS), see sections [9.4](hardware-and-scaling.md#94-power-cooling-and-reliability) and [17](basics.md#17-implications-for-platform-and-firmware-engineering).

### 12.5 Degradation modes

*Degradation* means quality has fallen relative to a baseline. Use section [12.1](#121-the-quality-chain) to identify what you can control. Use the symptoms below to choose a comparison, not to infer the cause from a single bad answer.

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
| Injection and poisoning | Malicious instructions in inputs or training data | Ignored instructions, data leakage, trigger-based behavior | Controls in section [15.3](security.md#153-applications-and-agents-prompt-injection-and-excessive-agency); provenance checks in section [11.4](models.md#114-security-and-supply-chain-of-model-weights) |
| Serving nondeterminism | Batch-dependent floating-point reduction order | Different answers to the same prompt at temperature 0 | Batch-invariant kernels for testing; tolerance-based tests |
| Hardware faults | Silent data corruption; failing HBM or links | Rare, irreproducible wrong outputs | Fleet screening, in-field self-test, error telemetry |

A stable service name does not guarantee stable behavior. Chen, Zaharia, and Zou (2023) [[25]](#ref-25) compared GPT-4 and GPT-3.5 in March and June 2023. GPT-4’s accuracy on their prime-versus-composite task fell from 84% to 51%, partly because it responded less well to chain-of-thought prompting. GPT-3.5 improved on that task; both models made more formatting errors in generated code. This was a change on particular tests, not an across-the-board decline. Pinning an open-weight checkpoint fixes the weights, but not the template, precision, runtime, or inputs.

*Model collapse* happens across training generations, not across turns in a chat. Shumailov et al. (Nature, 2024) [[26]](#ref-26) found that indiscriminately training successive models on generated data could irreversibly lose rare cases from the original distribution. They observed this in LLMs and simpler generative models. Preserve human-generated examples and track where training data came from.

### 12.6 Measuring and controlling quality

1. **Capture a failing case.** Record the expected answer and the rendered request, including retrieved passages. Pin the model version or checkpoint hash, tokenizer, chat template, precision, and runtime version. Record the decoding settings so you can replay the request. Stored requests can contain sensitive data, so apply your retention and access rules first (section [15.6](security.md#156-serving-tenant-isolation-and-data-leakage)).
2. **Isolate the change.** Replay the same input on the last good configuration and the deployed one. For the outdated setting in the opening example, first check whether the current manual reached the prompt. If not, supply the correct passage and retry. If it was already there, hold the passage fixed and test its placement. Change one thing at a time; use deterministic decoding and batch-invariant kernels where available to separate regressions from run-to-run variation.
3. **Test the fix beyond that case.** Run real inputs with known answers against the exact release configuration. Include several equivalent prompt formats and report the score range. Count correct answers, errors, and abstentions separately. For factual lookups, check whether the cited passage actually supports the answer.
4. **Watch production.** Treat a change to any pinned component as a release and rerun the regression set. Monitor the input mix, refusal rate, output length, and user corrections. When a signal shifts, sample answers for human review before concluding that quality fell. Section [19.3](observability.md#193-signals-by-layer) lists where to collect these signals.

**Design the evaluation harness deliberately:**

- **Code graders vs. model judges.** Use deterministic code/unit-test graders wherever outputs are verifiable. When scoring open-ended tasks with an LLM-as-a-judge, calibrate against human ratings and mitigate known biases documented in MT-Bench (position bias, verbosity preference, and self-enhancement) [[170]](#ref-170) [[171]](#ref-171).
- **Measure consistency (`pass^k`), not only best-of-`k` (`pass@k`).** `pass@k` measures whether at least one of `k` tries succeeds; `pass^k` measures whether **all** `k` independent runs succeed, which better reflects production agent reliability [[170]](#ref-170) [[172]](#ref-172).
- **Guard against contamination and small samples.** Test questions or close variants appearing in training data inflate public scores [[173]](#ref-173); keep private eval sets unpublished and compute confidence bounds (such as Wilson intervals in Inspect) [[174]](#ref-174). Use open harnesses like `lm-evaluation-harness` [[175]](#ref-175) or `Inspect` [[174]](#ref-174) for accuracy and MLPerf Inference for workload-standardized throughput under quality targets [[176]](#ref-176).

## 14. Agents, tools and context engineering

### 14.1 The agent loop

An *agent* is a model running in a loop controlled by an *agent host*, the application that calls the model. The model can ask for a tool; the agent host decides whether to execute it. Consider a user asking, “What timeout does the current manual specify?”

1. **Request.** The host gives the model the question and a read-only manual-search tool. The model returns a structured search request for the timeout, not a timeout value.
2. **Execute.** The host checks the arguments and permissions, runs the search, and adds the matching passage, manual revision, and section to the next request.
3. **Read and decide.** On the next inference call, the model can answer with the value, units, and citation if the passage supports them. If the result is for the wrong revision, the model can request a narrower search or say it could not verify the value.
4. **Stop.** The host returns the final answer or ends the loop at its step or spending limit. Reaching a limit is not evidence that the lookup succeeded.

If the final value is wrong, inspect the search request, the returned passage, and the answer in order. A search that returned the old manual needs a different fix from a model that misquoted the current one. Each model turn adds another prefill and decode pass; keeping irrelevant search results in the history also enlarges later requests.

**Where each part runs.** The agent host runs the loop. The model server turns a request into tokens. When the model wants a tool, it returns a tool request, and the agent host runs the tool.

```mermaid
flowchart LR
    C["Agent host"] -->|"request"| G["Model server"]
    G -->|"reply or tool request"| C
    C -->|"run if allowed"| T["Local tools<br/>search, shell, MCP servers"]
    T -->|"result"| C
```

Each step is a new request. In a stateless API, the agent host sends the instructions, tool definitions, history, and new tool result every time. OpenAI's Chat Completions [[123]](#ref-123), Anthropic's Messages API [[124]](#ref-124), and Gemini's `generateContent` [[125]](#ref-125) work this way. Some APIs store the state for you instead, such as OpenAI's Responses API and Google's Interactions API [[123]](#ref-123) [[125]](#ref-125). Stored state means the provider keeps your prompts, so apply the retention rule in section [15.6](security.md#156-serving-tenant-isolation-and-data-leakage).

The model server tokenizes each request and renders it with the model's chat template, which includes the tool definitions [[132]](#ref-132). Where this step runs depends on the serving stack. With **prefix caching**, the stack can reuse computed work for a prompt prefix it has seen recently [[131]](#ref-131). OpenAI documents automatic caching [[129]](#ref-129). Anthropic supports automatic caching when requested and explicit `cache_control` breakpoints [[130]](#ref-130). [Gemini context caching](https://aistudio.google.com/docs/caching) offers implicit caching and explicit cache resources. Reuse cuts prefill work, not decode work. Unlike stored conversation state, caching does not carry forward missing conversation turns.

Some tools run on the provider's side. Web search, code execution, and file search can run inside one API call, and the results come back in the reply [[126]](#ref-126) [[127]](#ref-127) [[128]](#ref-128). A remote MCP connector makes the provider call a tool server for you [[127]](#ref-127). These tools run outside your sandbox, so section [15.4](security.md#154-tools-and-mcp) covers what changes.

```mermaid
flowchart LR
    subgraph H["Agent host: your side"]
        direction TB
        L["Loop and stop limits"]
        S["History and context"]
        P["Permissions and secrets"]
    end
    subgraph N["Model server: provider or your cluster"]
        direction TB
        W["Weights on accelerator nodes"]
        K["KV cache and batching"]
    end
    T["Local tools and sandbox"]
    X["Provider-hosted tools"]
    H -->|"context each step"| N
    N -->|"tokens"| H
    H --> T
    N -.->|"some APIs only"| X
```

#### Follow one lookup across three turns

On turn 1, the user asks where a timeout is configured. The agent searches the manual and returns a passage with its revision and section. On turn 2, the user asks whether the default applies to a different firmware revision. The model needs the follow-up, the earlier question, and enough evidence to know which manual each claim came from.

| What the host can do on turn 2 | Stored or reused | What still matters |
|---|---|---|
| Resend the relevant history with the new question, as with Claude Messages and Gemini `generateContent` [[124]](#ref-124) [[125]](#ref-125) | The application owns the history it resends. If the stable prefix qualifies for caching, the provider can reuse its prefill work. | Send the right excerpts and current instructions. A cache hit can't restore a tool result that isn't in the effective input. |
| Chain to a stored OpenAI Response with `previous_response_id`, or a Gemini Interaction with `previous_interaction_id` [[123]](#ref-123) [[125]](#ref-125) | A provider record supplies prior context. The app can send the new question and the ID instead of uploading the same transcript. | Less data on the wire doesn't necessarily mean fewer processed or billed tokens. Check what the API carries forward and resend current instructions where required. |

By turn 3, suppose several earlier tool outputs are no longer relevant. Replace them with a compact record of which revisions were checked and what remains uncertain. Keep the required constraints and current source passage available separately. OpenAI and Claude offer API compaction; Google ADK can compact framework events. See [context engineering and retrieval](#143-context-engineering-and-retrieval) for the distinction.

To debug a stale answer, inspect the **effective input**, not just the request body or cache-hit counter. Check the manual revision, the passage, and any summary that replaced older evidence. Use the [retention rules](security.md#156-serving-tenant-isolation-and-data-leakage) for stored history, cached context, and compacted records.

### 14.2 Tools and MCP

*Tool calling* (function calling) defines what the model can request. The host supplies a tool name, description, and JSON Schema for the arguments. Structured decoding can constrain the request to that schema (section [6.6](basics.md#66-faster-decoding-disaggregated-serving-and-structured-output)). Valid syntax does not establish that the model chose the right manual or has permission to read it.

For schemas and supported features, compare [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [Claude structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs), and [Gemini structured output](https://aistudio.google.com/docs/structured-output). Four operational rules prevent silent failures:

- OpenAI `strict: true` requires `"additionalProperties": false` on every object and requires every field to be listed under `required`.
- Claude separates `output_config.format` (for final JSON responses) from `strict: true` on tool definitions, and compiles and caches schema grammars for up to 24 hours.
- Avoid untyped map fields such as Python `dict` or Zod `z.record()` in SDK schemas; without concrete properties, strict validation can constrain the model to returning `{}`.
- Constrained decoding governs completed, non-refusal outputs only; application code still must handle refusals, `max_tokens` truncation, and domain checks.

The *Model Context Protocol* (MCP) connects agent hosts to tool providers. In revision 2026-07-28 [[60]](#ref-60), the agent host’s client exchanges JSON-RPC 2.0 messages with a server. A server can offer *tools* (discover with `tools/list`, invoke with `tools/call`), *resources* (data), and *prompts* (templates). The standard transports are newline-delimited JSON-RPC over subprocess standard input and output (stdio), and Streamable HTTP. Check the revision both sides implement: revisions differ, for example, on whether to initialize a session first.

### 14.3 Context engineering and retrieval

*Context engineering* means deciding what the model needs for its next step: instructions, tool definitions, retrieved data, and relevant history (Anthropic, 2025) [[61]](#ref-61). In the lookup, keep the passage and its source together; omit unrelated search hits. Extra tokens cost prefill compute and KV-cache memory, and can make relevant details harder to use (section [12.3](#123-input-time-determinants-prompt-and-context)). In longer sessions, trim or summarize old turns, load tool definitions on demand, and keep notes outside the context as *memory* to read back when needed.

*Retrieval-augmented generation* (RAG; Lewis et al., 2020) [[62]](#ref-62) fetches passages from an external index for the model to use in its answer. The manual search illustrates what to evaluate: did retrieval find the relevant passage (recall), did it come from the right revision (provenance), where did it appear in the prompt, and how long did the lookup take? A longer context can hold more of the manual, but costs more per request and does not guarantee that the model will use a passage in the middle [[23]](#ref-23).

**Compaction** changes what history is carried forward, rather than reusing computation for the same prefix. Compare [OpenAI Responses compaction](https://developers.openai.com/api/docs/guides/compaction), [Claude API compaction](https://platform.claude.com/docs/en/build-with-claude/compaction), and [Google ADK compaction](https://adk.dev/context/compaction/). Google's example is a framework feature, not a feature of every Gemini API call. Keep critical constraints and approvals outside the summary.

**Document support is not always retrieval.** OpenAI [File Search](https://developers.openai.com/api/docs/guides/tools-file-search) and [Gemini File Search](https://aistudio.google.com/docs/file-search) manage retrieval from stored files. [Claude citations](https://platform.claude.com/docs/en/build-with-claude/citations) reference passages in documents you supply; citations alone are not a managed index. If you already know which document to send, compare direct inputs: [OpenAI](https://developers.openai.com/api/docs/guides/file-inputs), [Anthropic](https://platform.claude.com/docs/en/build-with-claude/pdf-support), and [Gemini](https://aistudio.google.com/docs/document-processing).

In the timeout lookup, **retrieval** selects the passage for the requested revision; **citation** points the reader to that passage. Test them separately: give the search both current and obsolete manuals, check which revision it returns, then check whether the cited passage actually supports the answer. A valid citation to the wrong revision is still a failure.

**Design the retrieval pipeline end to end:**

- **Chunking and context.** Split documents along structural boundaries with overlap so headings and units stay attached to facts; prepend short document/section context when isolated chunks lose meaning [[177]](#ref-177).
- **Hybrid retrieval and reranking.** Combine dense semantic embeddings with lexical BM25 matching (merging candidates via Reciprocal Rank Fusion) so exact flag names, part numbers, and error codes still match [[177]](#ref-177) [[178]](#ref-178). Follow broad top-`K` retrieval with a cross-encoder reranker that jointly scores each query-passage pair before prompt assembly [[179]](#ref-179).
- **ACLs and lifecycle deletion.** Attach per-chunk permission metadata and enforce authorization at query time before results reach the prompt; propagate document edits and deletions across derived chunks, embeddings, and caches [[180]](#ref-180).

### 14.4 Instructions, prompts and skills

Prompts carry the current task, instructions carry scoped rules, and skills carry reusable procedures. What matters for any step in the loop is what the host actually put in the model's context (section [12.3](#123-input-time-determinants-prompt-and-context)). Check that before changing the model or rewriting a prompt. See [Compose an agent workflow](working-with-agents/compose.md#what-goes-where) for activation and loading, and [Appendix D](working-with-agents.md#appendix-d-writing-effective-prompts-instructions-and-skills) for writing and testing these components.

### 14.5 Limits, permissions and checkpoints

Keep the host’s permissions independent of retrieved text (section [15.3](security.md#153-applications-and-agents-prompt-injection-and-excessive-agency) works through this lookup). For longer workflows, verify results at checkpoints before passing them to the next step. To diagnose a change in behavior, compare those intermediate results with a baseline (section [12.5](#125-degradation-modes)).

For decisions beyond the loop, such as routing work to another model or stopping at a shared budget, see [Run and steer an agent workflow](working-with-agents/run-and-steer.md#steer-with-checks-and-budgets).

## References

<a id="ref-21"></a>[21] Kalai, Nachum, Vempala, and Zhang, "Why Language Models Hallucinate," OpenAI, September 2025. <https://arxiv.org/abs/2509.04664>

<a id="ref-22"></a>[22] Sclar, Choi, Tsvetkov, and Suhr, "Quantifying Language Models' Sensitivity to Spurious Features in Prompt Design," ICLR 2024. <https://arxiv.org/abs/2310.11324>

<a id="ref-23"></a>[23] Liu et al., "Lost in the Middle: How Language Models Use Long Contexts," Transactions of the ACL 12, 2024. <https://doi.org/10.1162/tacl_a_00638>

<a id="ref-24"></a>[24] He et al., "Defeating Nondeterminism in LLM Inference," Thinking Machines Lab, September 2025. <https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/>

<a id="ref-25"></a>[25] Chen, Zaharia, and Zou, "How Is ChatGPT's Behavior Changing over Time?" arXiv:2307.09009, 2023. <https://arxiv.org/abs/2307.09009>

<a id="ref-26"></a>[26] Shumailov et al., "AI models collapse when trained on recursively generated data," Nature 631, 2024. <https://doi.org/10.1038/s41586-024-07566-y>

<a id="ref-60"></a>[60] Model Context Protocol specification, revision 2026-07-28. <https://modelcontextprotocol.io/specification/2026-07-28>

<a id="ref-61"></a>[61] Anthropic, "Effective context engineering for AI agents," 2025. <https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents>

<a id="ref-62"></a>[62] Lewis et al., "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks," 2020. <https://arxiv.org/abs/2005.11401>

<a id="ref-170"></a>[170] Anthropic, "Demystifying evals for AI agents." <https://www.anthropic.com/research/demystifying-evals-for-ai-agents>

<a id="ref-171"></a>[171] Zheng et al., "Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena," 2023. <https://arxiv.org/abs/2306.05685>

<a id="ref-172"></a>[172] Yao et al., "tau-bench: A Benchmark for Tool-Agent-User Interaction in Real-World Domains" (`pass^k`), 2024. <https://arxiv.org/abs/2406.12045>

<a id="ref-173"></a>[173] ACL 2026 Anthology, benchmark contamination study (`2026.acl-long.2071`). <https://aclanthology.org/2026.acl-long.2071/>

<a id="ref-174"></a>[174] UK AISI, "Inspect AI" and metrics documentation. <https://inspect.aisi.org.uk/> and <https://inspect.aisi.org.uk/metrics.html>

<a id="ref-175"></a>[175] EleutherAI, "lm-evaluation-harness," README. <https://github.com/EleutherAI/lm-evaluation-harness/blob/main/README.md>

<a id="ref-176"></a>[176] MLCommons, "MLPerf Inference: Datacenter." <https://mlcommons.org/benchmarks/inference-datacenter/>

<a id="ref-177"></a>[177] Anthropic, "Contextual Retrieval" (hybrid BM25 + embeddings and chunking). <https://www.anthropic.com/research/contextual-retrieval>

<a id="ref-178"></a>[178] Qdrant documentation, "Hybrid Queries" (dense + sparse/BM25 fusion). <https://qdrant.tech/documentation/search/hybrid-queries/>

<a id="ref-179"></a>[179] Sentence Transformers documentation, "Cross-Encoders" (retrieve and rerank). <https://sbert.net/examples/cross_encoder/applications/README.html>

<a id="ref-180"></a>[180] OWASP Cheat Sheet Series, "RAG Security Cheat Sheet." <https://cheatsheetseries.owasp.org/cheatsheets/RAG_Security_Cheat_Sheet.html>

<a id="ref-123"></a>[123] OpenAI, "Conversation state," API guide. <https://developers.openai.com/api/docs/guides/conversation-state>

<a id="ref-124"></a>[124] Anthropic, "Working with the Messages API." <https://platform.claude.com/docs/en/build-with-claude/working-with-messages>

<a id="ref-125"></a>[125] Google, "Migrate to the Interactions API," Gemini API documentation. <https://ai.google.dev/gemini-api/docs/migrate-to-interactions>

<a id="ref-126"></a>[126] Anthropic, "Server tools." <https://platform.claude.com/docs/en/agents-and-tools/tool-use/server-tools>

<a id="ref-127"></a>[127] OpenAI, "MCP and connectors," API guide. <https://developers.openai.com/api/docs/guides/tools-connectors-mcp>

<a id="ref-128"></a>[128] Google, "Tools," Gemini API documentation. <https://ai.google.dev/gemini-api/docs/tools>

<a id="ref-129"></a>[129] OpenAI, "Prompt caching," API guide. <https://developers.openai.com/api/docs/guides/prompt-caching>

<a id="ref-130"></a>[130] Anthropic, "Prompt caching." <https://platform.claude.com/docs/en/build-with-claude/prompt-caching>

<a id="ref-131"></a>[131] vLLM project, "Automatic Prefix Caching" (`docs/features/automatic_prefix_caching.md`). <https://github.com/vllm-project/vllm/blob/main/docs/features/automatic_prefix_caching.md>

<a id="ref-132"></a>[132] vLLM project, "Tool Calling" (`docs/features/tool_calling.md`). <https://github.com/vllm-project/vllm/blob/main/docs/features/tool_calling.md>
