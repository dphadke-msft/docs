# Hardware RAS and crashdump

Hardware Reliability, Availability, and Serviceability (RAS) captures processor, memory, PCIe, and accelerator errors so operators can isolate failing parts instead of blindly rebooting nodes.

Related pages: [Manageability](README.md), [Logging and dump framework](Logging-and-Dump-Framework.md), [Host and chassis state](host-and-chassis-state.md), [Unexpected host reset](../systems-observability/host-reset.md).

## Error severity and CPER

Hardware errors fall into three operational tiers:

- **Corrected (CE):** Hardware/ECC corrected the bit error (for example, single-bit DRAM ECC). Track rates per DIMM/HBM bank; rising CE slopes warn of impending device failure.
- **Uncorrected recoverable (UCE / SRAR):** Error could not be corrected, though containment prevented immediate platform-wide collapse.
- **Fatal:** Uncontained error forcing an immediate reset, machine check, or host hang.

Platform firmware and OS/BMC RAS stacks commonly exchange **Common Platform Error Records (CPER)** defined by UEFI. In Linux, [`include/linux/cper.h`](https://github.com/openbmc/linux/blob/dev-6.18/include/linux/cper.h) defines the CPER record header (including severity and section count) followed by section descriptors for processor, memory, and PCIe errors.

## OpenBMC CPER and dump handling

- **CPER decoding.** OpenBMC provides [`libcper`](https://github.com/openbmc/libcper/blob/main/README.md) to convert binary CPER payloads to and from structured JSON. When enabled, [`phosphor-cper-processor`](https://github.com/openbmc/phosphor-logging/blob/master/cper/processor.cpp) reads a CPER file descriptor, decodes it with `libcper`, and commits a structured `phosphor-logging` entry with raw bytes attached (up to the configured size cap).
- **Dump collection.** [`phosphor-debug-collector`](Logging-and-Dump-Framework.md#phosphor-debug-collector) (`dreport`) collects BMC dumps, `pstore`/`ramoops` records, and system dumps exposed under Redfish `LogServices`. Keep two operational quirks in mind: failed `dreport` runs can leave dump entries stuck in `InProgress`, and `phosphor-debug-collector` does not emit a Redfish event on dump completion or failure.
- **Preservation hazard.** If the host enters `DiagnosticMode` for crash collection, powering off the chassis early destroys capture state ([Host and chassis state](host-and-chassis-state.md#state-watchdog-and-resettype-semantics)). Preserve dump/POST-code retention across recovery reboots and offload archives off-controller over authenticated HTTPS.
