# Host and chassis state

The baseboard management controller (BMC), chassis power, and host firmware have different states. A BMC can respond while the host is off or stalled. Keep a request to change state separate from evidence that the hardware changed state.

Related pages: [Manageability](README.md), [OpenBMC Redfish implementation](redfish/implementations.md), [Logging and dump](Logging-and-Dump-Framework.md), [Unexpected host reset](../systems-observability/host-reset.md).

## What each signal tells you

| Signal | Evidence it provides | What it does not prove |
|---|---|---|
| A Redfish `ComputerSystem.Reset` action with a `ResetType` | The caller requested an advertised operation. The HTTP response or task monitor reports what the service did with that request. | A successful submission is not proof of a physical reset or of OS recovery. |
| OpenBMC `RequestedHostTransition` and `CurrentHostState` | The former records a desired host transition; the latter reports the host state as tracked by the implementation. | A state property is not a history of all transitions. A requested transition can fail. |
| Chassis power state and host `PowerState` | A snapshot of the managed power state. | Power on does not mean firmware or the OS finished booting. |
| OpenBMC `RestartCause`; Redfish `LastResetCause` or `LastResetTime` when present | A reported reason or time for the most recent restart or reset. | An `Unknown` or missing value does not rule out a reset. These fields do not establish the underlying fault or a universal D-Bus-to-Redfish mapping. |
| Boot progress and POST codes | Milestones or platform-defined codes reported by firmware. They can show how far boot got. | The last code is not necessarily the cause of the stall. Decode it against documentation for the exact firmware revision. |
| Host watchdog expiry | A watchdog expired; its configured action can request recovery or a power transition. | The expiry does not tell you why the host stopped servicing it, or prove that the configured action succeeded. |

[DMTF's ComputerSystem schema](https://redfish.dmtf.org/schemas/v1/ComputerSystem.v1_25_0.json) defines the Redfish properties and action. Discover the system through the service root and follow its advertised action target and allowable values rather than inventing a fixed URI or assuming every reset type is supported. See [Redfish tasks](redfish/README.md#asynchronous-operations-and-tasks) for how to check an asynchronous result.

## Where to look in OpenBMC

[phosphor-state-manager](https://github.com/openbmc/phosphor-state-manager) supplies common host, chassis, and BMC state-management services. The [Host](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/State/Host.interface.yaml), [Chassis](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/State/Chassis.interface.yaml), [Boot Progress](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/State/Boot/Progress.interface.yaml), and [Watchdog](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/State/Watchdog.interface.yaml) interfaces define distinct contracts. Platform power control and image configuration determine which providers and transitions are present.

[phosphor-post-code-manager](https://github.com/openbmc/phosphor-post-code-manager) consumes raw POST codes and archives them by boot cycle. Some images expose them through Redfish LogService. Check the actual image, resource inventory, and retention rather than assuming a previous boot is still available.

When diagnosing a reset, start with read-only evidence: capture the current state and available logs, note their timestamps and the source of each value, and look for the transition in independent records such as host boot identity or BMC power events. Do not send a new reset to test the original incident on a production host.
