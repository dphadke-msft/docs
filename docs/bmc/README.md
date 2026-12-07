# Manageability

<a id="bmc-protocols-and-frameworks"></a>

Reference notes on the protocols and software that a baseboard management controller (BMC) uses to manage a platform.

- [DMTF specifications](DMTF-Specifications.md): the MCTP, SPDM, PLDM, and Redfish specification family.
- [MCTP](MCTP-Framework.md): the Management Component Transport Protocol.
- [SPDM](SPDM-Framework.md): device authentication and measurement, transport bindings, and security.
- [PLDM](PLDM-Framework.md): the Platform Level Data Model, its standards, and protocol walkthroughs.
- [Logging and dump framework](Logging-and-Dump-Framework.md): how logs and dumps are collected.
- [Host and chassis state](host-and-chassis-state.md): what power, reset, watchdog, and boot progress signals tell you.
- [Redfish](redfish/README.md): the Redfish protocol and data model, and the [OpenBMC bmcweb implementation](redfish/implementations.md).

For cross-system collection and diagnosis rather than controller implementation, see [Systems observability](../systems-observability/README.md).
