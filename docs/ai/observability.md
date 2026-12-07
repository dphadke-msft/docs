# Observing AI Systems

*Last updated: November 28, 2026.*

Collect the signals that explain why a request was slow, wrong, expensive, or unsafe.

Related pages: [AI fundamentals](basics.md), [History of AI](history.md), [Hardware and scaling](hardware-and-scaling.md), [Models](models.md), [Serving and post-training](serving-and-post-training.md), [Quality and agents](quality-and-agents.md), [Securing AI systems](security.md), [Working with agents](working-with-agents.md), [Glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [19. Observability for AI systems](#19-observability-for-ai-systems)
  - [19.1 What to be able to answer](#191-what-to-be-able-to-answer)
  - [19.2 Latency and throughput definitions](#192-latency-and-throughput-definitions)
  - [19.3 Signals by layer](#193-signals-by-layer)
  - [19.4 Trace one request](#194-trace-one-request)
  - [19.5 Cost and energy per request](#195-cost-and-energy-per-request)
  - [19.6 Service level objectives](#196-service-level-objectives)
  - [19.7 Limits and pitfalls](#197-limits-and-pitfalls)
  - [19.8 Evaluation checklist](#198-evaluation-checklist)
- [References](#references)

</details>

## 19. Observability for AI systems

### 19.1 What to be able to answer

A system is *observable* when you can explain its behavior from the signals it emits, without adding new code first. An AI system needs this across every layer. A slow answer can come from a queue, a full KV cache, a throttled accelerator, or an agent that took six steps instead of two.

Before you choose tools, write the questions you must be able to answer for one request:

- Why was it slow?
- Why was it wrong?
- Why was it expensive?
- Why was it unsafe, or blocked?
- Is the hardware healthy?

Use [signals and correlation](../systems-observability/signals.md) for the general model. The SRE golden signals [[117]](#ref-117) look different for inference: latency includes time to first token and the pace of generation, and saturation can show up in the KV cache or the request queue. Sections 19.2 and 19.3 show what to measure.

### 19.2 Latency and throughput definitions

This section is the single place that defines how to measure these terms. Sections [6.1](basics.md#61-prefill-and-decode) and [9.2](hardware-and-scaling.md#92-utilization-metrics) explain why the values behave as they do.

| **Term** | **How to measure it** | **What a high value points to** |
|----|----|----|
| Queue time | From request arrival to the start of processing | Too little capacity, or a long request at the front of the line |
| Time to first token (TTFT) | From request arrival to the first output token | Queueing or a long prompt. Prefill is compute-heavy |
| Time per output token (TPOT) | The average gap between tokens after the first | Decode is limited by memory bandwidth, batch size, or KV-cache pressure |
| End-to-end latency | From request arrival to the last token | Any of the above, plus a long answer |
| Throughput | Tokens generated per second per accelerator | Report it together with the latency target it was measured at |

OpenTelemetry's GenAI conventions define TTFT and TPOT as histograms in seconds. In that convention, TPOT counts the time per token after the first token [[119]](#ref-119). Keep the same boundary when you compare systems. A tool that measures TPOT from the start of the request is measuring something different.

OpenTelemetry calls the application that calls the model the *client*, and the serving side the *server* [[119]](#ref-119). In this guide, those are the agent host and the model server.

Report percentiles, not averages (the SRE book discusses percentiles for service level indicators [[118]](#ref-118)). A few very slow requests change the experience of many users and barely move the mean.

### 19.3 Signals by layer

Correlate instrumented request spans and logs by trace or request ID. Join rack and hardware signals by asset and time window instead; see [cross-system correlation](../systems-observability/signals.md#join-evidence-without-inventing-order).

| **Layer** | **Signals to collect** | **Example sources** |
|----|----|----|
| Accelerator and node | Utilization, board power, temperature, memory errors, driver error codes | DCGM fields `DCGM_FI_DEV_GPU_UTIL_RATIO`, `DCGM_FI_DEV_BOARD_POWER_WATTS`, `DCGM_FI_DEV_GPU_TEMP_CELSIUS`, `DCGM_FI_DEV_ECC_SBE_VOL_TOTAL`, `DCGM_FI_DEV_ECC_DBE_VOL_TOTAL`, and `DCGM_FI_DEV_XID_ERROR` [[120]](#ref-120) |
| Rack and BMC | Power, temperature, energy, and cooling state from the management controller | Redfish `EnvironmentMetrics` properties `PowerWatts`, `TemperatureCelsius`, and `EnergykWh` [[122]](#ref-122). See [Redfish telemetry](../bmc/redfish/implementations.md#update-logs-telemetry-and-tasks) for how bmcweb exposes reports. |
| Model server | Queue time, TTFT, TPOT, running and waiting requests, KV-cache use, end-to-end latency | vLLM metrics `vllm:request_queue_time_seconds`, `vllm:time_to_first_token_seconds`, `vllm:inter_token_latency_seconds`, `vllm:num_requests_running`, `vllm:num_requests_waiting`, `vllm:kv_cache_usage_perc`, and `vllm:e2e_request_latency_seconds` [[121]](#ref-121) |
| Model and application | Input mix, refusal rate, output length, user corrections, sampled review results | The checks in section [12.6](quality-and-agents.md#126-measuring-and-controlling-quality) |
| Agent | Steps per task, tool requests and results, approvals and denials, stop reason | Traces (section 19.4) and the logs described in section [15.3](security.md#153-applications-and-agents-prompt-injection-and-excessive-agency) |
| Tokens and cost | Input, output, cached, and reasoning tokens per request | OpenTelemetry token metrics, for example `gen_ai.client.inference.usage.reasoning.output_tokens` [[119]](#ref-119) |

Metric names change. The OpenTelemetry GenAI pages mark the metrics and attributes cited here as Development, and the names above were read from the vLLM repository's main branch because its documentation site was not readable. Pin the version of each exporter and review its metric list when you upgrade.

The older Redfish `Power` and `Thermal` schemas are deprecated in favor of `PowerSubsystem` and `ThermalSubsystem` [[122]](#ref-122). Check which schema version your BMC implements. Sections [9.4](hardware-and-scaling.md#94-power-cooling-and-reliability) and [17](basics.md#17-implications-for-platform-and-firmware-engineering) describe why these signals matter.

### 19.4 Trace one request

A *trace* is a record of one request as a tree of timed steps. Each step is a *span*. The OpenTelemetry GenAI conventions name the operations `invoke_agent`, `chat`, and `execute_tool`, and they record them in the attribute `gen_ai.operation.name` [[119]](#ref-119).

Consider the manual-lookup agent from section [14.1](quality-and-agents.md#141-the-agent-loop). One request produces this trace:

| **Span** | **Operation** | **Record** |
|----|----|----|
| 1 | `invoke_agent` | Total time, number of steps, stop reason (answer, step limit, or spending limit) |
| 2 | `chat` | Model and version, input and output tokens, TTFT, TPOT |
| 3 | `execute_tool` | Tool name, time taken, number of results, the manual revision that was returned |
| 4 | `chat` | The same fields as span 2, for the model's second call |

A provider-hosted tool runs inside the model call, so the agent host records no `execute_tool` span for it. Look for the tool's call and result in the reply instead [[126]](#ref-126).

Provider docs: [OpenAI Agents SDK tracing](https://openai.github.io/openai-agents-python/tracing/), [Claude Agent SDK cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking), and [Google ADK observability](https://adk.dev/observability/). Cost tracking is not a distributed trace. Note two SDK defaults before enabling them in production: OpenAI's Agents SDK enables tracing by default (`OPENAI_AGENTS_DISABLE_TRACING=1` disables it, `RunConfig.trace_include_sensitive_data` controls payload export, and tracing is unavailable under Zero Data Retention); always add spans for steps the framework cannot see and [redact sensitive trace data](security.md#156-serving-tenant-isolation-and-data-leakage).

Now use the trace to answer each question.

- **Slow.** Find the longest span. If it is a `chat` span, compare queue time, TTFT, and TPOT. If it is `execute_tool`, the problem is the search, not the model.
- **Wrong.** Check span 3 first. If it returned the old manual revision, the model had no chance. If it returned the right passage, check span 4 and test the placement of the passage (section [12.3](quality-and-agents.md#123-input-time-determinants-prompt-and-context)).
- **Expensive.** Count the spans. Each `chat` span adds prefill and decode work, and the history grows with every step.

Record identifiers, sizes, and outcomes on spans. Do not put full prompts, tool arguments, or personal data in a span unless your retention rules allow it. Section [15.6](security.md#156-serving-tenant-isolation-and-data-leakage) owns that decision.

### 19.5 Cost and energy per request

Section [16](hardware-and-scaling.md#16-cost-and-energy-per-token) explains how to estimate energy per token. For the cost comparison itself, see [hosted versus self-hosted costs](models.md#compare-hosted-and-self-hosted-costs).

1. Record input, output, cached, and reasoning tokens for every request. OpenTelemetry defines separate token metrics for each, including reasoning output tokens [[119]](#ref-119). Reasoning tokens use decode capacity even when the user never sees them (section [13](basics.md#13-reasoning-models-and-test-time-compute)).
2. Record energy for the node or rack over a fixed interval. Use the power signals in section 19.3.
3. Divide as section 16 describes. State which tokens you counted, and say whether the energy includes idle time and cooling.
4. Add the number of steps per task. An agent's cost is the sum over its steps.

Provider usage fields are not always additive: a cached-input field can be a subset of total input, and reasoning tokens can already be included in output. Preserve those distinctions when normalizing metrics, and reconcile cost against billed usage rather than summing every field. Include hosted tools and retries where billed.

**Work through the two model calls in the manual-lookup trace.** Suppose the first call uses 2,000 input tokens and 100 output tokens. The second uses 3,000 input tokens (2,000 cached) and 400 output tokens (150 reasoning). If the endpoint reports cache hits and reasoning as subsets, the task used 3,000 uncached input tokens, 2,000 cached input tokens, and 500 output tokens total. Apply the rate for each billable category once. Add any separate search or hosted-tool charges. These counts are illustrative, not measured provider usage.

Check the source schema before normalizing. [OpenAI's reasoning guide](https://developers.openai.com/api/docs/guides/reasoning) shows reasoning as a detail of output tokens. [Claude prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) reports cache reads and cache creation separately from `input_tokens`; include both when calculating total prompt length. [Gemini GenerateContent usage metadata](https://ai.google.dev/api/generate-content#UsageMetadata) defines `promptTokenCount` as the effective prompt size including cached content. Don't use one provider's subtraction rule for another provider's counters.

When using an agent SDK rather than raw API responses, verify what its cost helper actually counts. In the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/cost-tracking), `total_cost_usd` is a client-side estimate from a bundled price table rather than authoritative billing, parallel tool calls emit multiple assistant blocks sharing the same `message.id` and `usage` (deduplicate by `message.id` before summing), per-turn streaming `usage` covers the main loop without subagents, and `max_budget_usd` does not count spend from prior resumed sessions.

A request's share of energy is an estimate, because many requests share one batch. Report cost per completed task, not only per token. If comparing workflows, also measure [cost per independently accepted task](working-with-agents/run-and-steer.md#route-models-by-task-not-by-a-global-ranking). Use the same evaluation across runs: [OpenAI evals](https://developers.openai.com/api/docs/guides/evals), [Anthropic test cases](https://platform.claude.com/docs/en/test-and-evaluate/develop-tests), and [ADK evaluation](https://adk.dev/evaluate/) describe different ways to organize it.

### 19.6 Service level objectives

A *service level indicator* (SLI) is a measured value, such as the 95th percentile of TTFT. A *service level objective* (SLO) is the target for that value over a period. The SRE book defines both [[118]](#ref-118).

Write objectives for the signals that users feel:

- TTFT at a chosen percentile, for a stated range of prompt lengths.
- TPOT at a chosen percentile, so that streaming output keeps up with reading speed.
- The fraction of requests that finish without an error or a refusal that you did not intend.
- For agents, the fraction of tasks that finish within the step and spending limits.

Set each target from measurements of your own workload, because prompt length and answer length change the result. Review them when the model, the quantization, or the serving configuration changes (sections [7](basics.md#7-numerical-precision) and [6.6](basics.md#66-faster-decoding-disaggregated-serving-and-structured-output)).

### 19.7 Limits and pitfalls

- **Counters can be off.** On an H100 in confidential-computing mode, performance counters are disabled (section [15.7](security.md#157-accelerators-and-platform-isolation-attestation-and-firmware)). Plan to measure from the server and the node, not from GPU counters.
- **Average values hide problems.** Use percentiles for latency (section 19.2).
- **High-cardinality labels cost money.** Do not use a request identifier, a user, or a prompt as a metric label. Put those on traces.
- **A metric is not a diagnosis.** A high TPOT tells you where to look. It does not tell you why.
- **Observability data is sensitive.** Logs and traces can hold prompts and results. Apply retention and access rules (section 15.6).
- **Quality does not show up in latency metrics.** A fast answer can be wrong. Sample and review answers (section 12.6).

### 19.8 Evaluation checklist

For each question, you should be able to point to the signal and show a recent example.

| **Question** | **Signal you should have** |
|----|----|
| Why was this request slow? | A trace with queue time, TTFT, TPOT, and a span for each tool call |
| Is the server near saturation? | Running and waiting requests, KV-cache use, and latency percentiles |
| Why was this answer wrong? | The retrieved passage and its source, the model version, and the sampling result |
| Why was this task expensive? | Tokens by type, the step count, and energy for the interval |
| Was an action blocked, or approved? | A log of tool requests, approvals, denials, and sandbox denials |
| Is the hardware healthy? | Temperature, power, memory-error, and driver-error signals per device |
| Did a change help? | The same signals before and after, on the same workload |

## References

<a id="ref-117"></a>[117] Beyer et al., "Monitoring Distributed Systems," in *Site Reliability Engineering*, Google. <https://sre.google/sre-book/monitoring-distributed-systems/>

<a id="ref-118"></a>[118] Beyer et al., "Service Level Objectives," in *Site Reliability Engineering*, Google. <https://sre.google/sre-book/service-level-objectives/>

<a id="ref-119"></a>[119] OpenTelemetry, "Semantic conventions for generative AI" (metrics, token metrics, and spans). <https://github.com/open-telemetry/semantic-conventions-genai/tree/main/docs/gen-ai>

<a id="ref-120"></a>[120] NVIDIA, "DCGM API: Field IDs." <https://docs.nvidia.com/datacenter/dcgm/latest/dcgm-api/dcgm-api-field-ids.html>

<a id="ref-121"></a>[121] vLLM project, metrics documentation (`docs/usage/metrics.md` and `docs/design/metrics.md`) and `vllm/v1/metrics/loggers.py`, main branch. <https://github.com/vllm-project/vllm/tree/main/docs>

<a id="ref-122"></a>[122] DMTF, Redfish schemas `EnvironmentMetrics`, `TelemetryService`, and `Power`. <https://redfish.dmtf.org/schemas/v1/EnvironmentMetrics.v1_7_0.json> and <https://redfish.dmtf.org/schemas/v1/TelemetryService.v1_4_1.json>

<a id="ref-126"></a>[126] Anthropic, "Server tools." <https://platform.claude.com/docs/en/agents-and-tools/tool-use/server-tools>
