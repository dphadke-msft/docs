# Systems observability

Use the evidence a system emits to explain what happened across firmware, hosts, and services. Start with the question you need to answer, then choose the signals and collection path that can answer it.

| Page | Start here when you need to… |
|---|---|
| [Signals and correlation](signals.md) | Choose between metrics, logs, traces, and dumps, or join evidence from different clocks and systems. |
| [Collection and telemetry pipelines](pipelines.md) | Decide what to scrape, subscribe to, forward, retain, or reconcile after an outage, and compare forwarders and platform feeds. |
| [Metrics and alerting](metrics-and-alerting.md) | Pick Prometheus metric types, write safe PromQL queries, bound cardinality, and design burn-rate SLO alerts. |
| [Tracing and profiling](tracing-and-profiling.md) | Propagate OTLP/W3C trace context, balance head vs. tail sampling, link exemplars, and apply eBPF profiling safely. |
| [Investigate an unexpected host reset](host-reset.md) | Build a timeline from BMC events, host logs, and fleet metrics without overstating what they prove. |

[Manageability](../bmc/README.md) explains how controllers expose platform state and diagnostics. [Observing AI systems](../ai/observability.md) applies these principles to inference latency, token usage, and agent traces. [Security](../security/README.md) covers the trust boundaries and controls behind access to the data.
