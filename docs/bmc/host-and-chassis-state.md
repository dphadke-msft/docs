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

### State, watchdog, and ResetType semantics

| Signal or field | Values and defaults to know | Operational warning |
|---|---|---|
| `Host` `CurrentHostState` and `RequestedHostTransition` | Includes `Quiesced`, `DiagnosticMode`, and `GracefulWarmReboot` / `ForceWarmReboot` transitions alongside chassis-cycling `Reboot` | `RequestedHostTransition` persists across BMC AC power cycles. Powering off the system while `CurrentHostState` is `DiagnosticMode` can prevent debug data capture. |
| `Chassis` `CurrentPowerStatus` | `Good`, `BrownOut`, `UninterruptiblePowerSupply`, `Undefined` | Reports incoming power health separately from `CurrentPowerState`. `PowerCycle` enforces a 5-second delay between power-off and power-on. |
| `Watchdog` `Interval` and `ExpiredTimerUse` | Defaults to `30000` ms interval and `HardReset` `ExpireAction`. `ExpiredTimerUse` values include `BIOSFRB2`, `BIOSPOST`, `OSLoad`, `SMSOS`, and `OEM` | `ExpiredTimerUse` identifies which boot phase stopped servicing the watchdog; `BootProgressLastUpdate` (epoch microseconds) tracks how long boot stayed at the milestone. |
| Redfish `ResetType` (15 values) | Distinguishes graceful vs. immediate (`GracefulShutdown`/`ForceOff`, `GracefulRestart`/`ForceRestart`), `PushPowerButton`, `PowerCycle` vs. `FullPowerCycle` (AC utility-line cycle), and `Nmi` | `PushPowerButton` emulates an ACPI power-button press, whereas `ForceOff` acts like a four-second override hold on ACPI systems. Confirm supported values in `@Redfish.AllowableValues`. |

## Where to look in OpenBMC

[phosphor-state-manager](https://github.com/openbmc/phosphor-state-manager) supplies common host, chassis, and BMC state-management services using D-Bus and systemd targets. On x86 platforms using [x86-power-control](https://github.com/openbmc/x86-power-control), an on-transition request starts a `PowerOK` watchdog and drives power sequencing; `PowerOK` (and, where enabled, SIO power-good) confirms the transition, while a timeout returns state to off and logs failure. The [Host](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/State/Host.interface.yaml), [Chassis](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/State/Chassis.interface.yaml), [Boot Progress](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/State/Boot/Progress.interface.yaml), and [Watchdog](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/State/Watchdog.interface.yaml) interfaces define distinct contracts.

For power capping, note where controls actually sit in `bmcweb`: [PowerSubsystem](https://github.com/openbmc/bmcweb/blob/master/redfish-core/lib/power_subsystem.hpp) exposes status and power supplies rather than a cap setter, while `bmcweb` maps `xyz.openbmc_project.Control.Power.Cap` through legacy [Power](https://github.com/openbmc/bmcweb/blob/master/redfish-core/lib/power.hpp) and [EnvironmentMetrics](https://github.com/openbmc/bmcweb/blob/master/redfish-core/lib/environment_metrics.hpp). See [Sensors and thermal control](sensors-and-thermal.md) for PSU/PMBus monitoring and cooling loops.

[phosphor-post-code-manager](https://github.com/openbmc/phosphor-post-code-manager) consumes raw POST codes and archives them by boot cycle. Some images expose them through Redfish LogService. Check the actual image, resource inventory, and retention rather than assuming a previous boot is still available.

When diagnosing a reset, start with read-only evidence: capture the current state and available logs, note their timestamps and the source of each value, and look for the transition in independent records such as host boot identity or BMC power events. Do not send a new reset to test the original incident on a production host.
