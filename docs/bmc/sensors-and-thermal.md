# Sensors, inventory, and thermal control

OpenBMC separates hardware discovery (`entity-manager`), sensor polling (`dbus-sensors` and `phosphor-hwmon`), and closed-loop fan/thermal control (`phosphor-pid-control`).

Related pages: [Manageability](README.md), [Host and chassis state](host-and-chassis-state.md), [Redfish OpenBMC implementation](redfish/implementations.md), [IPMI](ipmi.md).

## Inventory and sensor discovery

| Component | Role | Operational detail |
|---|---|---|
| [`FruDevice`](https://github.com/openbmc/entity-manager/blob/master/README.md) | Scans I2C buses for FRU EEPROMs and publishes FRU D-Bus objects | Use [`blacklist.json`](https://github.com/openbmc/entity-manager/blob/master/docs/blacklist_configuration.md) to block entire buses or specific addresses carrying non-FRU chips (sensors, CPLDs, security chips) that could be misread or disrupted by probing |
| [`entity-manager`](https://github.com/openbmc/entity-manager/blob/master/CONFIG_FORMAT.md) | Matches JSON `Probe` rules against FRU/D-Bus properties and exposes `Exposes` board, sensor, and zone configurations | Threshold arrays (`upper critical`, `upper non critical`, `lower non critical`, `lower critical`) must stay strictly ordered (`UC > UNC > LNC > LC`) |
| [`dbus-sensors`](https://github.com/openbmc/dbus-sensors/blob/master/README.md) | Modular, dynamically reconfigurable daemons reading `hwmon`, D-Bus, or device drivers | Preferred dynamic path when configurations come from `entity-manager` |
| [`phosphor-hwmon`](https://github.com/openbmc/phosphor-hwmon/blob/master/README.md) | Exposes Linux `hwmon` sysfs sensors to D-Bus | Typically spawns one daemon instance per `hwmon` device |

## Thermal PID and failsafe cooling

[`phosphor-pid-control`](https://github.com/openbmc/phosphor-pid-control/blob/master/configure.md) (`swampd`) manages thermal zones containing input sensors (temperatures, power, fan tachs) and output actuators (fan PWMs or pumps):

- **PID vs. stepwise controllers.** Zones can combine continuous PID loops with discrete stepwise curves (mapping temperature steps directly to minimum PWM outputs) and take the maximum required output.
- **Sensor timeouts and failsafe.** When an input sensor exceeds its configured timeout or becomes unavailable (`unavailableAsFailed` defaults to `true`), the zone enters **failsafe** mode and drives fans/pumps to the configured failsafe PWM percentage. In upstream `swampd` configuration docs, fan timeouts default to `2` seconds and other sensor timeouts default to `0` (disabled unless explicitly configured).
- **What to verify:** ensure every critical temperature or liquid-cooling flow sensor has an explicit non-zero timeout or failsafe condition tested by stopping its sensor daemon in lab.

## Power telemetry and capping

[`phosphor-power`](https://github.com/openbmc/phosphor-power/blob/master/README.md) handles PSU PMBus monitoring, power sequencing, and PSU fault detection, exposing attributes over D-Bus. On the Redfish side, `bmcweb` maps `xyz.openbmc_project.Control.Power.Cap` through legacy `Power` and `EnvironmentMetrics`, while `PowerSubsystem` exposes read-only supply status ([Host and chassis state](host-and-chassis-state.md#where-to-look-in-openbmc)).
