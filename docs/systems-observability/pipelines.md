# Collection and telemetry pipelines

A pipeline takes evidence from its source to somewhere you can query it. Give each source a delivery contract: what sends or scrapes it, whether it can replay, how long it retains data, and how you detect gaps.

| Component | Role |
|---|---|
| [OpenTelemetry Collector](https://opentelemetry.io/docs/collector/configuration/) | Receivers accept or pull supported signals, processors transform them, and exporters send them to a destination. Each signal pipeline has its own configuration. |
| [Prometheus](https://prometheus.io/docs/prometheus/latest/getting_started/) | Scrapes configured metrics endpoints and stores time series. Choose [scrape intervals and timeouts](https://prometheus.io/docs/prometheus/latest/configuration/configuration/) for the target and the timescale of the signal. |
| [Linux journal](https://www.freedesktop.org/software/systemd/man/latest/journald.conf.html) and [syslog](https://www.rfc-editor.org/rfc/rfc5424) | Collect host and daemon logs or forward them, depending on configuration. A volatile journal does not survive a reboot; persistent storage still does not guarantee that the last record was flushed. |
| [Redfish on a BMC](../bmc/redfish/implementations.md#update-logs-telemetry-and-tasks) | Exposes platform logs and, where supported, metric reports. [EventService](../bmc/redfish/implementations.md#event-service-path) provides notifications; it is not a durable queue. |

For example, subscribe to BMC events for prompt notification. Read the relevant Redfish `LogService` entries to reconcile after a disconnect. An adapter attaches inventory identity and source timestamps, then sends normalized records through a collector or directly to the log store. Independently scrape host and platform metrics on a bounded cadence. Now the incident query can distinguish what the BMC reported from what the host exporter or scraper observed.

## Recover after a break in delivery

1. **Inventory the source.** Verify which log services, event sources, and subscriptions the actual image exposes. Journal, D-Bus event logs, and forwarded syslog need not be duplicate copies of the same stream. The [OpenBMC logging guide](../bmc/Logging-and-Dump-Framework.md#bmcweb-log-services) owns the source and build-option details.
2. **Check subscription liveness.** On restart, confirm that the expected subscription still exists. Honor its delivery retry policy. Don't assume an SSE reconnect replays ordinary log events: the [documented bmcweb snapshot](../bmc/redfish/implementations.md#event-service-path) excludes them from its replay ring.
3. **Reconcile and deduplicate.** Poll the supported log collection with pagination and bounded concurrency. Persist a checkpoint scoped to the asset and log service. Use source entry identity and a log generation or other available discriminator if IDs can be reused after a clear or reboot. Read an overlap window if ordering is uncertain. Flag gaps that retention, clearing, or unavailable sources prevent you from filling.
4. **Protect the pipeline.** Use TLS and least-privilege collector credentials. Use the supported session or certificate authentication when appropriate, and set limits on scrape and polling load. Test delivery, deduplication, and retention during a collector outage. If dump completion has no notification on your image, poll task or dump state with an explicit timeout instead of waiting indefinitely.

Monitor the pipeline as well as the hosts: watch scrape failures, last successful event receipt or collection time, queue drops, subscription health, and gaps in retained records. A green dashboard with a dead collector is not evidence that the hardware is healthy.

Next: [Investigate an unexpected host reset](host-reset.md).
