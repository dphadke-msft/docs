# Signals and correlation

Choose signals by what they can establish, not by what a dashboard already collects. One incident often needs several types of evidence.

| Signal | Best for | Limit |
|---|---|---|
| Metrics | Trends, rates, thresholds, or counters across a fleet | Sampling can miss a short excursion. An aggregate can hide an individual fault. |
| Events and logs | Individual observations, such as a watchdog expiry or a service error | A record can be late, lost, or absent because the relevant source never emitted it. |
| Traces | Timing and relationships within an instrumented request | A trace does not cover work outside the instrumented path. A physical reset need not have a request trace ID. |
| Diagnostic dumps | Captured state such as memory, registers, or crash records | A dump records only what the collector captured. It can contain secrets and requires restricted access and retention. |

For service monitoring, start with the four [golden signals](https://sre.google/sre-book/monitoring-distributed-systems/): latency, traffic, errors, and saturation. Add platform-specific signals such as power, thermal margin, and hardware errors when they answer an operational question. See [OpenTelemetry signals](https://opentelemetry.io/docs/concepts/signals/) for the telemetry model, and [Observing AI systems](../ai/observability.md) for how these signals apply to model serving.

## Join evidence without inventing order

- **Identity:** Map the out-of-band BMC endpoint, host identity, and fleet target to a stable asset record. A resource URI such as `/redfish/v1/Systems/system` is scoped to its service and can recur on every node. Include host boot identity when comparing events across a restart. Use a trace ID for request tracing, not as the only way to join platform evidence.
- **Time:** Preserve the source timestamp and, when available, the time the collector observed it. [OpenTelemetry's log data model](https://opentelemetry.io/docs/specs/otel/logs/data-model/) distinguishes these. Estimate clock offset and its uncertainty; if two possible event intervals overlap, don't claim which happened first. A batch or replay can arrive later than the event occurred.
- **Continuity:** Record who emitted the signal, the source or stream, and whether its producer or collector restarted. Preserve gaps instead of converting them into zeros. Keep high-cardinality IDs in logs or traces rather than attaching a unique ID to every metric series.
- **Evidence:** Keep observed facts separate from inferences. A failed scrape says the collector could not scrape the endpoint. It does not by itself establish that the node lost power.

Next: [Build the collection pipeline](pipelines.md), or [walk through a reset](host-reset.md).
