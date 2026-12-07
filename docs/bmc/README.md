# Manageability

<a id="bmc-protocols-and-frameworks"></a>

Reference notes on the protocols and software that a baseboard management controller (BMC) uses to manage a platform.

- [DMTF specifications](DMTF-Specifications.md): the MCTP, SPDM, PLDM, NC-SI, and Redfish specification family.
- [MCTP](MCTP-Framework.md): the Management Component Transport Protocol.
- [SPDM](SPDM-Framework.md): device authentication and measurement, transport bindings, and security.
- [PLDM](PLDM-Framework.md): the Platform Level Data Model, its standards, and protocol walkthroughs.
- [IPMI](ipmi.md): host KCS/BT/SSIF transports, RMCP+ LAN sessions, channel access, and security boundaries.
- [Sensors, inventory, and thermal control](sensors-and-thermal.md): `dbus-sensors`, `entity-manager`, `FruDevice`, thermal PID/failsafe, and power capping.
- [Firmware update and recovery](firmware-update.md): end-to-end Redfish `UpdateService`, `phosphor-bmc-code-mgmt`, PLDM Type 5, and flash recovery.
- [Logging and dump framework](Logging-and-Dump-Framework.md): how logs and dumps are collected.
- [Hardware RAS and crashdump](ras-and-crashdump.md): CE/UCE/Fatal severity tiers, CPER decoding, and crash capture preservation.
- [Host and chassis state](host-and-chassis-state.md): what power, reset, watchdog, and boot progress signals tell you.
- [Redfish](redfish/README.md): the Redfish protocol and data model, and the [OpenBMC bmcweb implementation](redfish/implementations.md).
- [Glossary](glossary.md): shared terminology across Manageability.

For cross-system collection and diagnosis rather than controller implementation, see [Systems observability](../systems-observability/README.md).
