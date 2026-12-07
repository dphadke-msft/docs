# Investigate an unexpected host reset

Start by confirming which host rebooted and what the surviving evidence can establish. A watchdog can explain why recovery began without explaining why the host stopped responding.

Read first: [Signals and correlation](signals.md) and [Host and chassis state](../bmc/host-and-chassis-state.md).

## Reconstruct the window

The following timeline is illustrative. All times are relative to the last successful fleet scrape.

| Evidence | Observation | What you can infer |
|---|---|---|
| Fleet metrics | The scrape at `0 s` succeeded; the one at `+15 s` failed. | The polling observations bracket a change in reachability. They don't rule out a two-second thermal or power excursion between scrapes. |
| Host log | The last preserved record is at `−4 s`, under boot A. Later records show boot B. | The host booted again. The old log's tail may have been lost before disk flush or forwarding. |
| BMC event | A watchdog expiry is stamped `−6 s` on the BMC. An independent clock check bounds the BMC clock at `18 ± 2 s` slow. | The expiry could have occurred around `+10 s` to `+14 s` in collector time. Sorting the raw timestamp would put it before the last host log and invert the apparent order. |
| Boot progress after recovery | The BMC records boot milestones; no earlier fault dump survives. | Boot resumed, but the remaining observations do not distinguish a kernel hang, hardware fault, or another cause of the missed watchdog heartbeat. |

Join the rows using the inventory mapping from BMC endpoint and system resource to host asset. Split host events by boot identity. Preserve original timestamps alongside adjusted time bounds and collection times. If you have no trustworthy offset, don't infer the BMC and host ordering from wall-clock timestamps alone.

## Find evidence that survived the reboot

- Check [BMC event logs, serial logs, and dumps](../bmc/Logging-and-Dump-Framework.md) when enabled. Compare any requested reset with recorded state transitions and boot milestones. Check for dropped or evicted events before treating a silent source as negative evidence.
- Look for host evidence that can survive a reboot: a persistent journal, logs received off-host, or kernel records saved by [pstore with a configured backend such as ramoops](https://docs.kernel.org/admin-guide/ramoops.html). A dump facility must have been configured and able to run before the reset.
- Treat gaps as findings about the evidence. A missed scrape, an interrupted log stream, and an unavailable dump are different observations. Record which hypotheses you can rule out and which remain possible.

An evidence-backed conclusion for the example is: **the host booted again, and the BMC reported a watchdog expiry in the failure window. The initiating fault is unknown.** To improve attribution next time, retain crash-surviving host evidence and monitor [collection recovery](pipelines.md#recover-after-a-break-in-delivery).
