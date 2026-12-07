# Collection and telemetry pipelines

A pipeline takes evidence from its source to somewhere you can query it. Give each source a delivery contract: what sends or scrapes it, whether it can replay, how long it retains data, and how you detect gaps.

| Component | Role |
|---|---|
| [OpenTelemetry Collector](https://opentelemetry.io/docs/collector/configuration/) | Receivers accept or pull supported signals, processors transform them, and exporters send them to a destination. Each signal pipeline has its own configuration. |
| [Prometheus](https://prometheus.io/docs/prometheus/latest/getting_started/) | Scrapes configured metrics endpoints and stores time series. Choose [scrape intervals and timeouts](https://prometheus.io/docs/prometheus/latest/configuration/configuration/) for the target and the timescale of the signal. |
| [Linux journal](https://www.freedesktop.org/software/systemd/man/latest/journald.conf.html) and [syslog](https://www.rfc-editor.org/rfc/rfc5424) | Collect host and daemon logs or forward them, depending on configuration. A volatile journal does not survive a reboot; persistent storage still does not guarantee that the last record was flushed. |
| [Redfish on a BMC](../bmc/redfish/implementations.md#update-logs-telemetry-and-tasks) | Exposes platform logs and, where supported, metric reports. [EventService](../bmc/redfish/implementations.md#event-service-path) provides notifications; it is not a durable queue. |

### Defaults, limits, and failure modes

| Component | Key defaults and limits | What breaks if you ignore it |
|---|---|---|
| OpenTelemetry Collector | Components in `receivers`, `processors`, and `exporters` are inactive until enabled in `service.pipelines`. Processor order in a pipeline is execution order (place `memory_limiter` first). OTLP binds `localhost` on ports `4317` (gRPC) and `4318` (HTTP) | Declaring a processor without adding it to `service.pipelines` leaves it unused; putting batching ahead of memory limiting lets spikes OOM the collector. |
| Prometheus | Defaults: `scrape_interval: 1m`, `scrape_timeout: 10s` (must not exceed `scrape_interval`), `evaluation_interval: 1m`. `sample_limit`, `label_limit`, and `body_size_limit` default to unlimited (`0`) | Exceeding a non-zero `sample_limit` or `label_limit` fails the **entire** target scrape rather than dropping extra series. |
| `systemd-journald` | Starts volatile (`/run/log/journal`) during early boot until flushed (`systemd-journal-flush.service`). Persistent sync defaults to every 5 minutes (and runs immediately on `CRIT`, `ALERT`, or `EMERG`). Default rate limit is `10,000` messages per `30s` per service (scaled by free space) | During log bursts, messages past the per-service rate limit are dropped at the source before forwarding; up to 5 minutes of non-critical buffered entries can vanish on sudden power loss. |
| Syslog (RFC 5424 / 5425 / 5426) | RFC 5424 defines the structured format (`PRIVAL` 0–191 = `Facility*8 + Severity`). [RFC 5425](https://www.rfc-editor.org/rfc/rfc5425) maps syslog over TLS (port 6514); [RFC 5426](https://www.rfc-editor.org/rfc/rfc5426) maps UDP (port 514). Receivers MUST accept at least 480 octets and SHOULD accept 2,048 octets | Larger payloads (such as stack traces or JSON records) may be truncated or discarded, breaking UTF-8 or structured-data parsing. Test oversized delivery explicitly. |

For example, subscribe to BMC events for prompt notification. Read the relevant Redfish `LogService` entries to reconcile after a disconnect. An adapter attaches inventory identity and source timestamps, then sends normalized records through a collector or directly to the log store. Independently scrape host and platform metrics on a bounded cadence. Now the incident query can distinguish what the BMC reported from what the host exporter or scraper observed.

## Recover after a break in delivery

1. **Inventory the source.** Verify which log services, event sources, and subscriptions the actual image exposes. Journal, D-Bus event logs, and forwarded syslog need not be duplicate copies of the same stream. The [OpenBMC logging guide](../bmc/Logging-and-Dump-Framework.md#bmcweb-log-services) owns the source and build-option details.
2. **Check subscription liveness.** On restart, confirm that the expected subscription still exists. Honor its delivery retry policy. Don't assume an SSE reconnect replays ordinary log events: the [documented bmcweb snapshot](../bmc/redfish/implementations.md#event-service-path) excludes them from its replay ring.
3. **Reconcile and deduplicate.** Poll the supported log collection with pagination and bounded concurrency. Persist a checkpoint scoped to the asset and log service. Use source entry identity and a log generation or other available discriminator if IDs can be reused after a clear or reboot. Read an overlap window if ordering is uncertain. Flag gaps that retention, clearing, or unavailable sources prevent you from filling.
4. **Protect the pipeline.** Use TLS and least-privilege collector credentials. Use the supported session or certificate authentication when appropriate, and set limits on scrape and polling load. Test delivery, deduplication, and retention during a collector outage. If dump completion has no notification on your image, poll task or dump state with an explicit timeout instead of waiting indefinitely.

Monitor the pipeline as well as the hosts: watch scrape failures, last successful event receipt or collection time, queue drops, subscription health, and gaps in retained records. A green dashboard with a dead collector is not evidence that the hardware is healthy.

## Log forwarders and platform feeds

Host forwarders differ in how they buffer and drop under backpressure:

| Tool | Buffering and backpressure behavior | Delivery caveat |
|---|---|---|
| [rsyslog](https://www.rsyslog.com/doc/concepts/queues.html) | Uses main, ruleset, and per-action queues (memory, disk, or disk-assisted) | `omfwd` supports UDP, TCP, and TLS; its documentation recommends RELP when reliable delivery is required ([omfwd](https://www.rsyslog.com/doc/configuration/modules/omfwd.html)) |
| [Fluent Bit](https://docs.fluentbit.io/manual/administration/buffering-and-storage) | Buffers chunks in memory or on the filesystem | Memory-only backpressure can drop data on some inputs; a full filesystem queue can discard its oldest chunk ([backpressure](https://docs.fluentbit.io/manual/administration/backpressure)) |
| [Vector](https://vector.dev/docs/architecture/buffering-model/) | Uses memory or disk buffers with configurable block or drop behavior when full | At-least-once delivery across restarts requires disk buffers and introduces possible duplicates; exact guarantees vary by sink ([guarantees](https://vector.dev/docs/architecture/guarantees/)) |

For hardware and legacy platform feeds alongside host agents:

- **Redfish `TelemetryService`.** `MetricReportDefinition` and `MetricReport` expose structured platform telemetry, while triggers fire on threshold crossings ([TelemetryService schema](https://redfish.dmtf.org/schemas/v1/TelemetryService.v1_4_0.json), [MetricReport schema](https://redfish.dmtf.org/schemas/v1/MetricReport.v1_3_0.json)).
- **IPMI SEL.** On OpenBMC, `phosphor-sel-logger` records SEL entries in the journal and can log sensor-threshold and watchdog events ([phosphor-sel-logger](https://github.com/openbmc/phosphor-sel-logger)).
- **SNMP.** Use SNMPv3 `authPriv` rather than unauthenticated v1/v2c community strings ([snmpcmd](https://www.net-snmp.org/docs/man/snmpcmd.html)). Traps are unacknowledged notifications ([RFC 3416](https://www.rfc-editor.org/rfc/rfc3416.html)); pair traps with periodic GET polling so missed traps don't leave blind spots.

Next: [Metrics and alerting](metrics-and-alerting.md), [Tracing and profiling](tracing-and-profiling.md), or [Investigate an unexpected host reset](host-reset.md).
