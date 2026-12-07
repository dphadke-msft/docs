# Metrics and alerting

Choose metric types that survive aggregation across instances, keep label cardinality bounded, and alert on user-facing error budgets instead of raw symptom spikes.

Related pages: [Systems observability](README.md), [Signals and correlation](signals.md), [Collection and telemetry pipelines](pipelines.md), [Tracing and profiling](tracing-and-profiling.md), [Investigate an unexpected host reset](host-reset.md).

## Metric types and query semantics

| Type | Behavior | Query and aggregation rule |
|---|---|---|
| Counter | Strictly increases or resets to zero on process restart | Apply `rate()` or `irate()` **before** aggregating (`sum by (...) (rate(metric[5m]))`) so counter resets are handled per series ([Prometheus functions](https://prometheus.io/docs/prometheus/latest/querying/functions/), [metric types](https://prometheus.io/docs/concepts/metric_types/)) |
| Gauge | Arbitrary current measurement that rises and falls (temperature, queue depth, bytes in use) | Aggregate with `avg`, `max`, `min`, or `sum`; never wrap a gauge in `rate()` |
| Histogram | Counts observations into cumulative buckets plus `_sum` and `_count` | Sum `_bucket` series across instances first, then compute percentiles with `histogram_quantile(0.99, sum by (le) (rate(lat_bucket[5m])))` ([histograms](https://prometheus.io/docs/practices/histograms/)) |
| Summary | Computes quantiles on the client over a sliding window | Quantiles are pre-computed per process and **cannot** be aggregated across replicas |
| Native histograms | Sparse dynamic-resolution buckets without fixed bucket explosion | Stable in Prometheus since version 3.8; scraping them still requires explicit configuration ([native histograms](https://prometheus.io/docs/specs/native_histograms/)) |

Use `rate()` for alerting and capacity graphs because it averages over the full window, whereas `irate()` uses only the last two samples and spikes on noisy scrapes ([Prometheus functions](https://prometheus.io/docs/prometheus/latest/querying/functions/)). Keep high-cardinality IDs (`request_id`, `user_id`, trace IDs, raw paths) out of metric labels; link metric spikes to individual traces with [exemplars](tracing-and-profiling.md#exemplars-and-sampling) instead. Configure `sample_limit` on scrape jobs to catch runaway label explosions before they exhaust TSDB memory.

## SLOs, burn-rate alerts, and Alertmanager

A *service level indicator* (SLI) measures good events over valid events, and a *service level objective* (SLO) sets its target over a rolling compliance window (for example, 99.9% over 30 days) ([SRE Workbook](https://sre.google/workbook/alerting-on-slos/)). The remainder (`0.1%`) is the **error budget**.

Thresholding every brief spike creates alert fatigue, while slow multi-day averages detect outages too late. Google's SRE Workbook recommends **multi-window, multi-burn-rate** alerts paired on short and long windows so an alert fires only when an outage is actively burning budget right now ([alerting on SLOs](https://sre.google/workbook/alerting-on-slos/)):

| Severity | Burn rate | Budget consumed | Paired windows (example) |
|---|---|---|---|
| Page (critical) | 14.4× | 2% of 30-day budget in 1 hour | 1 hour **and** 5 minutes |
| Page (sustained) | 6× | 5% of 30-day budget in 6 hours | 6 hours **and** 30 minutes |
| Ticket (slow burn) | 1× | 10% of 30-day budget in 3 days | 3 days **and** 6 hours |

In [Alertmanager](https://prometheus.io/docs/alerting/latest/alertmanager/), apply three routing controls so an outage produces one actionable signal:

- **Grouping** combines multiple alerts of the same incident (for example, all failing instances in one rack) into one notification.
- **Inhibition** suppresses downstream symptom alerts when a root cause alert is already firing (such as hiding host scrape alerts while the rack switch is down).
- **Silences** temporarily mute matching alerts during planned maintenance windows with an explicit expiry and owner.

Next: [Tracing and profiling](tracing-and-profiling.md), or [Observing AI systems](../ai/observability.md#196-service-level-objectives) for inference SLIs.
