# Tracing and profiling

Use distributed tracing to track one request across service boundaries and continuous profiling to see which functions hold CPU or wait off-CPU inside a process.

Related pages: [Systems observability](README.md), [Signals and correlation](signals.md), [Collection and telemetry pipelines](pipelines.md), [Metrics and alerting](metrics-and-alerting.md), [Observing AI systems](../ai/observability.md#194-trace-one-request).

## OpenTelemetry context propagation and OTLP

[OpenTelemetry](https://opentelemetry.io/docs/concepts/signals/) defines traces, metrics, and logs as correlated signals (with profiles under development). Services export signals over OTLP on standard ports `4317` (gRPC) and `4318` (HTTP) ([OTLP exporter spec](https://opentelemetry.io/docs/specs/otel/protocol/exporter/)).

To stitch spans from edge proxies, workers, and storage into one tree, propagate the [W3C Trace Context](https://www.w3.org/TR/trace-context/) HTTP headers on every hop:

- `traceparent` carries the version, `trace-id`, `parent-id`, and sampling flags in a fixed vendor-neutral format.
- `tracestate` carries optional vendor-specific routing or tracing state alongside `traceparent`.
- `baggage` ([W3C Baggage](https://www.w3.org/TR/baggage/)) carries user-defined key-value pairs across hops; keep sensitive values and unbounded lists out of it because every downstream service receives it.

When a step crosses an asynchronous queue, store `traceparent` in message metadata and start linked spans on the consumer.

## Exemplars and sampling

Keeping 100% of traces at high request rates is expensive, while pure low-rate sampling drops the rare failures you actually need to debug.

- **Head sampling** (`probabilistic_sampler` in the Collector) decides whether to keep a trace at its entry point using a stateless decision on the trace ID before seeing errors or tail latency ([sampling concepts](https://opentelemetry.io/docs/concepts/sampling/), [probabilistic sampler](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/main/processor/probabilisticsamplerprocessor/README.md)).
- **Tail sampling** (`tail_sampling`) buffers spans briefly and keeps traces matching error codes, status flags, or high latency after completion. Every span of the same trace ID must route to the **same** Collector instance, which requires trace-ID-aware load balancing ahead of the tail-sampling tier ([tail sampling processor](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/main/processor/tailsamplingprocessor/README.md)).
- **Exemplars** attach a specific `trace_id` and `span_id` (plus timestamp and observed value) to a histogram bucket sample so engineers can jump straight from an elevated p99 metric chart to an affected trace ([OTel metrics data model](https://opentelemetry.io/docs/specs/otel/metrics/data-model/), [OpenMetrics](https://prometheus.io/docs/specs/om/open_metrics_spec/)).

## Continuous eBPF profiling

Tracing shows which RPC or phase was slow; profiling shows which code paths inside a binary burned CPU or blocked.

- **Low-overhead CPU sampling.** eBPF profilers such as [Parca Agent](https://www.parca.dev/docs/parca-agent/) sample kernel and user-space stack traces periodically across all cores (Parca documents always-on sampling at 19 samples per second per logical CPU), keeping overhead predictable in production.
- **On-demand off-CPU and scheduler profiling.** Tools such as BCC's `offcputime` trace scheduler context switches to reveal mutex locks, disk I/O waits, and futex stalls, though BCC warns that frequent scheduler tracing can introduce measurable overhead on busy workloads ([BCC offcputime](https://raw.githubusercontent.com/iovisor/bcc/master/tools/offcputime_example.txt)). Run high-frequency scheduler probes selectively during targeted investigations rather than assuming zero-cost always-on off-CPU capture.
- **Standardization status.** OpenTelemetry's [Profiles signal](https://opentelemetry.io/docs/concepts/signals/profiles/) is still marked **Alpha**, so verify collector and backend schema compatibility when adopting unified profile pipelines.

Next: [Investigate an unexpected host reset](host-reset.md), or [Observe AI requests](../ai/observability.md#194-trace-one-request).
