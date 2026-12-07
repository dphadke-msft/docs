# Manageability glossary

Shared terms across the Manageability pages.

Related pages: [Manageability](README.md), [DMTF specifications](DMTF-Specifications.md), [Host and chassis state](host-and-chassis-state.md).

| Term | Meaning |
|---|---|
| **AEN** | Asynchronous Event Notification: unsolicited NC-SI status/link notification sent without acknowledgment |
| **BMC** | Baseboard Management Controller: dedicated management processor operating independently of the host OS |
| **CPER** | Common Platform Error Record: structured hardware error record format used by firmware, Linux, and BMC RAS daemons |
| **D-Bus** | Message bus used by OpenBMC services to expose properties, methods, and signals (`ObjectMapper` resolves service owners) |
| **EID** | Endpoint ID: 8-bit logical MCTP address (`0x00` null, `0xFF` broadcast); can change across resets, unlike Endpoint UUID |
| **FRU** | Field Replaceable Unit: inventory identity/EEPROM data (board, chassis, product) scanned by `FruDevice` |
| **KCS / BT / SSIF** | Host-to-BMC physical IPMI interfaces (Keyboard Controller Style, Block Transfer, SMBus System Interface) |
| **MCTP** | Management Component Transport Protocol (`DSP0236`): packet transport carrying PLDM, SPDM, NVMe-MI, and vendor messages |
| **NC-SI** | Network Controller Sideband Interface (`DSP0222`): shares a host NIC link (`0x88F8`) between host traffic and management controller |
| **PDR** | Platform Descriptor Record: PLDM Type 2 record describing sensors, effecters, and entity topology |
| **PLDM** | Platform Level Data Model (`DSP0240`): message/data model for sensors, FRU, BIOS, RDE (Type 6), and firmware update (Type 5) |
| **POST code** | Firmware boot milestone byte/word emitted during host startup and archived per boot cycle by `phosphor-post-code-manager` |
| **RDE** | Redfish Device Enablement (PLDM Type 6, `DSP0218`): device-side BEJ-encoded Redfish operations behind a BMC |
| **`RequestedHostTransition` vs `CurrentHostState`** | Desired transition vs. tracked host state; a requested transition can fail or persist across BMC AC cycles |
| **RMCP+ / RAKP** | IPMI 2.0 out-of-band session and key-exchange protocol over UDP port 623 |
| **SDR / SEL** | Sensor Data Record and System Event Log: IPMI sensor descriptor table and event log |
| **SPDM** | Security Protocol and Data Model (`DSP0274`): device identity authentication, measurement retrieval, and session keys |
| **TU / MTU** | MCTP Transmission Unit (64-byte baseline payload) vs. Linux interface MTU (includes 4-byte MCTP header, so 68 = baseline) |
