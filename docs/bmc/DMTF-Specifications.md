# DMTF Specifications — MCTP, SPDM, PLDM, and Redfish

Living document. Snapshot dates are given per inventory.

Related pages: [MCTP](MCTP-Framework.md), [SPDM](SPDM-Framework.md), [PLDM](PLDM-Framework.md), [Logging and Dump](Logging-and-Dump-Framework.md).

## Contents

- [Overview](#overview)
  - [Working groups and forums](#working-groups-and-forums)
  - [How to read the tables](#how-to-read-the-tables)
  - [Specification map](#specification-map)
- [MCTP](#mctp)
- [MCTP Transport Bindings](#mctp-transport-bindings)
- [SPDM](#spdm)
- [PLDM](#pldm)
  - [PLDM modeling documents](#pldm-modeling-documents)
- [NC-SI](#nc-si)
- [Other MCTP Message Types](#other-mctp-message-types)
- [White Papers and Tools](#white-papers-and-tools)
- [Work in Progress and Upcoming Deliverables](#work-in-progress-and-upcoming-deliverables)
  - [Public Work in Progress documents](#public-work-in-progress-documents)
  - [Working group targets (2026-11-08 snapshot)](#working-group-targets-2026-11-08-snapshot)
- [Open-Source Reference Implementations](#open-source-reference-implementations)
- [Redfish](#redfish)
- [References](#references)

## Overview

This page indexes the DMTF standards that OpenBMC management and device-security designs build on: MCTP and its transport bindings, SPDM and its secured-message bindings, PLDM, Redfish, and the other message types carried over MCTP. It is a publication snapshot. It does not explain the protocols or claim that any implementation conforms to a listed revision; the framework pages do that.

| Framework | Protocol reference | Implementation coverage |
|:--|:--|:--|
| MCTP | [MCTP Framework](MCTP-Framework.md) | [Userspace and kernel implementations](MCTP-Framework.md) |
| SPDM | [SPDM Framework](SPDM-Framework.md) | [Implementations](SPDM-Framework.md) |
| PLDM | [PLDM Framework](PLDM-Framework.md) | [Implementations](PLDM-Framework.md) |
| Redfish | [Redfish protocol and data model](redfish/README.md) | [OpenBMC bmcweb](redfish/implementations.md) |

### Working groups and forums

| Working group | Chairs | Scope relevant here |
|:--|:--|:--|
| [Platform Management Communications Infrastructure (PMCI)](https://www.dmtf.org/standards/pmci) | Hemal Shah (Broadcom), Patrick Caporale (Lenovo) | MCTP, PLDM, FRU (DSP0257, DSP0220), MMBI (DSP0284, DSP0282), NC-SI (DSP0222, DSP0261, DSP0296), PMCI test tools (DSP0280), and the MCTP bindings of other protocols. The SPDM-over-MCTP bindings (DSP0275, DSP0276) are PMCI documents developed with the SPDM WG. |
| [Security Protocol and Data Model (SPDM)](https://www.dmtf.org/standards/spdm) | Brett Henning (Broadcom) | SPDM (DSP0274), secured messages (DSP0277), non-MCTP bindings (DSP0286, DSP0287), authorization (DSP0289, DSP0294), and related white papers. |
| [Redfish Forum](https://www.dmtf.org/standards/redfish) | DMTF Redfish Forum | Redfish service protocol, data model, schemas, registries, and developer tools. |

DMTF's PCI-SIG Vendor ID `0x1AB4` identifies MCTP messages carried in PCIe Vendor Defined Messages (DSP0238). The full catalogue is the [DMTF published documents index](https://www.dmtf.org/standards/published_documents).

### How to read the tables

- **Version** and **Published** come from each PDF cover page, verified on **2026-11-08**. The posting date on the DMTF index can differ by days; for example, the index lists DSP0274 1.4.1 as 2026-07-02, while its cover and change log say 2026-06-26.
- The **DSP#** links to that document's revision history (`https://www.dmtf.org/dsp/DSPnnnn`). The **Title** links to the PDF of the listed revision. PDF URLs embed the version, so update a link and its version together.
- A listed revision is the latest published standard, not a statement of what OpenBMC implements. Pin and qualify revisions per product.
- **Work in Progress (WIP)** documents state on their cover that they are not a standard and may change without notice. Use them for planning and prototyping only.
- Change logs are summaries and occasionally inconsistent. The DSP0248 1.4.0 log attributes the move of PDR definitions to 1.3.1, but the 1.3.1 PDF still contains them; the DSP0240 logs give different dates for 1.2.0 than its cover. The notes below follow each PDF's content and cover date.

### Specification map

Dotted arrows show a message type bound to MCTP Base; solid arrows below MCTP Base show physical transport bindings. Registries (DSP0239, DSP0245, DSP0293) are used throughout and are omitted.

```mermaid
 graph TD;
 SPDM[DSP0274: SPDM] -->|sessions| SM[DSP0277: Secured Messages];
 SPDM -->|MCTP| S1[DSP0275: SPDM over MCTP];
 SM -->|MCTP| S2[DSP0276: Secured Messages over MCTP];
 SPDM -->|TCP| S3[DSP0287: SPDM over TCP];
 SPDM -->|Storage| S4[DSP0286: SPDM to Storage];
 PT[PLDM types: DSP0218, DSP0242, DSP0246, DSP0247, DSP0248, DSP0257, DSP0267] --> PB[DSP0240: PLDM Base];
 PB -->|MCTP| P1[DSP0241: PLDM over MCTP];
 NC[DSP0222: NC-SI] -->|MCTP| N1[DSP0261: NC-SI over MCTP];
 NC -->|Ethernet over USB| N2[DSP0296: NC-SI over USB];
 S1 -.-> A[DSP0236: MCTP Base];
 S2 -.-> A;
 P1 -.-> A;
 N1 -.-> A;
 X1[DSP0235: NVMe-MI] -.-> A;
 X2[DSP0234: CXL FM API] -.-> A;
 X3[DSP0281: CXL Type 3 CCI] -.-> A;
 X4[DSP0291: PCIe-MI] -.-> A;
 A -->|I2C/SMBus| B[DSP0237];
 A -->|I3C| C[DSP0233];
 A -->|PCIe VDM| D[DSP0238];
 A -->|Serial| E[DSP0253];
 A -->|KCS| F[DSP0254];
 A -->|USB| G[DSP0283];
 A -->|MMBI| H[DSP0284];
 H --> H2[DSP0282: MMBI];
 A -->|PCC| I[DSP0292];
 A -->|Host IF| J[DSP0256];
```

The DMTF [PMCI infographic](https://www.dmtf.org/sites/default/files/DMTF_PMCI_Infographic_October2026.png) and [SPDM infographic](https://www.dmtf.org/sites/default/files/DMTF_SPDM_infographic_April2026.png) show the same families from DMTF's perspective.

## MCTP

Core MCTP: the base protocol, which includes the MCTP control messages, and the registry of identifiers and codes.

| DSP# | Title | Version | Published |
|:--|:--|:--|:--|
| [DSP0236](https://www.dmtf.org/dsp/DSP0236) | [Management Component Transport Protocol (MCTP) Base Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0236_1.4.0.pdf) | 1.4.0 | 2026-07-31 |
| [DSP0239](https://www.dmtf.org/dsp/DSP0239) | [Management Component Transport Protocol (MCTP) IDs and Codes](https://www.dmtf.org/sites/default/files/standards/documents/DSP0239_1.12.0.pdf) | 1.12.0 | 2026-02-24 |

<details markdown="1">
<summary>Notable changes</summary>

- **DSP0236 1.4.0** (2026-07-31):
  - New control commands: Query Endpoint Advanced Capabilities, Request EID pool, Release EID pool, Query Supported Recovery Actions, Recovery Request, and Query MCTP Device Type. The last three belong to a new resiliency and recovery section.
  - A device can have multiple EIDs; EID pools can come from multiple bus owners.
  - Adds a hot-inserted endpoint discovery flow, the `DELAYED_RESPONSE` completion code, and a defined NTU term.
  - Prepare for Endpoint Discovery is described as typical rather than required.
- **DSP0239 1.12.0** (2026-02-24): adds the MCTP Device Type identifiers (used by Query MCTP Device Type and FRU specifications) and the PCIe 7.x / CXL 4.x physical-medium identifier, and notes that a physical-medium table entry can cover several specification revisions. 1.11.0 added the PCC, UCIe, and USB identifiers.

Check the DSP0236 revision your bus owner and endpoints support before relying on the 1.4.0 commands; endpoints that do not implement a command return an error rather than negotiating it.

</details>

## MCTP Transport Bindings

Specifications for carrying MCTP over physical interfaces. DSP0282 is the MMBI interface itself, which DSP0284 binds MCTP to. Each binding's baseline and maximum transmission unit, and the Linux driver MTU defaults, are in [Transmission unit and MTU by binding](MCTP-Framework.md).

| DSP# | Title | Version | Published |
|:--|:--|:--|:--|
| [DSP0233](https://www.dmtf.org/dsp/DSP0233) | [Management Component Transport Protocol (MCTP) I3C Transport Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0233_1.0.1.pdf) | 1.0.1 | 2024-03-25 |
| [DSP0237](https://www.dmtf.org/dsp/DSP0237) | [Management Component Transport Protocol (MCTP) SMBus/I2C Transport Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0237_1.2.0.pdf) | 1.2.0 | 2020-04-06 |
| [DSP0238](https://www.dmtf.org/dsp/DSP0238) | [Management Component Transport Protocol (MCTP) PCIe® VDM Transport Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0238_1.4.0.pdf) | 1.4.0 | 2026-01-16 |
| [DSP0253](https://www.dmtf.org/dsp/DSP0253) | [Management Component Transport Protocol (MCTP) Serial Transport Binding](https://www.dmtf.org/sites/default/files/standards/documents/DSP0253_1.0.0.pdf) | 1.0.0 | 2010-07-21 |
| [DSP0254](https://www.dmtf.org/dsp/DSP0254) | [Management Component Transport Protocol (MCTP) KCS Transport Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0254_1.0.0.pdf) | 1.0.0 | 2010-07-21 |
| [DSP0256](https://www.dmtf.org/dsp/DSP0256) | [Management Component Transport Protocol (MCTP) Host Interface Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0256_2.0.0.pdf) | 2.0.0 | 2025-03-04 |
| [DSP0283](https://www.dmtf.org/dsp/DSP0283) | [Management Component Transport Protocol (MCTP) Universal Serial Bus (USB) Transport Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0283_1.1.1.pdf) | 1.1.1 | 2026-09-18 |
| [DSP0284](https://www.dmtf.org/dsp/DSP0284) | [Management Component Transport Protocol (MCTP) Memory-Mapped Buffer Interface (MMBI) Transport Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0284_1.0.1.pdf) | 1.0.1 | 2024-10-09 |
| [DSP0282](https://www.dmtf.org/dsp/DSP0282) | [Memory-Mapped Buffer Interface (MMBI) Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0282_1.1.0.pdf) | 1.1.0 | 2025-12-17 |
| [DSP0292](https://www.dmtf.org/dsp/DSP0292) | [Management Component Transport Protocol (MCTP) PCC Transport Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0292_1.0.0_0.pdf) | 1.0.0 | 2025-08-21 |

<details markdown="1">
<summary>Notable changes</summary>

- **DSP0283 1.1.1** (2026-09-18): errata to 1.1.0. Fixes the interface descriptor fields in Tables 1 and 4, the USB endpoint count, and `TRECLAIM` in Table 10.
  - 1.1.0 (March 2026) added Full-Speed transfers and a packet-spanning transfer mode, requires USB 1.1 or later, uses the interface index as the physical address, describes discovery as an example, and adds `bInterval` and the `MN1` parameter.
- **DSP0238 1.4.0** (2026-01-16): covers PCIe 7.x and CXL 4.0, aligns its timing table with the other bindings, and describes the possible bus-owner locations, including the flow when the PCIe bus owner is not the topmost bus owner.
- **DSP0282 1.1.0** (2025-12-17): adds multi-channel MMBI devices for concurrent applications and protocols; supersedes 1.0.2, which defined MMBI discovery within a PCIe endpoint.
- **DSP0256 2.0.0** (2025-03-04): **not backward compatible** with 1.0. It removes the SMBIOS, PCI/PCIe, and static ACPI MCHI-table discovery methods and keeps only ACPI namespace discovery, extended to I2C/SMBus and I3C.
- **DSP0292 1.0.0** (2025-08-21): initial release.
- **UCIe:** DSP0239 assigns an identifier to an MCTP UCIe binding (DSP0290), but no DSP0290 revision is published on dmtf.org as of 2026-11-08.

</details>

DMTF has no MCTP Ethernet binding; SPDM over TCP (DSP0287) is the published alternative for SPDM.

## SPDM

The SPDM protocol, its secured-message format, transport bindings, and authorization.

| DSP# | Title | Version | Published |
|:--|:--|:--|:--|
| [DSP0274](https://www.dmtf.org/dsp/DSP0274) | [Security Protocol and Data Model (SPDM) Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.4.1.pdf) | 1.4.1 | 2026-06-26 |
| [DSP0275](https://www.dmtf.org/dsp/DSP0275) | [Security Protocol and Data Model (SPDM) over MCTP Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0275_1.0.2.pdf) | 1.0.2 | 2023-10-08 |
| [DSP0276](https://www.dmtf.org/dsp/DSP0276) | [Secured Messages using SPDM over MCTP Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0276_2.0.0.pdf) | 2.0.0 | 2025-10-31 |
| [DSP0277](https://www.dmtf.org/dsp/DSP0277) | [Secured Messages using SPDM Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0277_2.0.0.pdf) | 2.0.0 | 2025-10-30 |
| [DSP0286](https://www.dmtf.org/dsp/DSP0286) | [SPDM to Storage Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0286_1.0.0.pdf) | 1.0.0 | 2025-05-15 |
| [DSP0287](https://www.dmtf.org/dsp/DSP0287) | [SPDM over TCP Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0287_1.0.0.pdf) | 1.0.0 | 2024-07-18 |
| [DSP0289](https://www.dmtf.org/dsp/DSP0289) | [Security Protocol and Data Model (SPDM) Authorization Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0289_1.0.0.pdf) | 1.0.0 | 2025-10-17 |
| [DSP0294](https://www.dmtf.org/dsp/DSP0294) | [DMTF Authorization Policy](https://www.dmtf.org/sites/default/files/standards/documents/DSP0294_1.0.0.pdf) | 1.0.0 | 2026-07-23 |
| [DSP0293](https://www.dmtf.org/dsp/DSP0293) | [Standards Body and Vendor Header Registry](https://www.dmtf.org/sites/default/files/standards/documents/DSP0293_1.0.0.pdf) | 1.0.0 | 2025-08-14 |

<details markdown="1">
<summary>Notable changes</summary>

- **DSP0274 1.4.1** (2026-06-26): clarifications and errata to 1.4.0.
  - Defines a Generic Leaf Certificate and clarifies multi-key operation and `KeyPairID`.
  - Allows `SLOT_MANAGEMENT` in the Application Phase and restores `SET_CERTIFICATE` in the CT timing examples.
  - `CHUNK_CAP` requires both `CHUNK_SEND` and `CHUNK_GET`; `LARGE_RESP_CAP` applies to `VENDOR_DEFINED_REQUEST`; `ALIAS_CERT_CAP` is a per-slot or model capability.
  - Relaxes the basic-constraints requirements, and makes `CHALLENGE_AUTH` before `GET_MEASUREMENTS` conditional on `CHAL_CAP`.
- **DSP0274 1.4.0** (2025-05-15): post-quantum algorithms (ML-DSA, SLH-DSA, ML-KEM), slot management, and Extended Flags; "OEM" terminology became "vendor-defined".
- **DSP0276 and DSP0277 2.0.0** (October 2025): the change logs of both 2.0.0 documents begin at "Initial release" and do not summarize differences from 1.x. Check the secured-message version requirements in these documents and in DSP0274 before assuming interoperability with 1.x peers.
- **DSP0294 1.0.0** (2026-07-23): initial release; the policy format used by DSP0289 SPDM Authorization.
- DSP0274 1.5.0 is in progress; see [Work in Progress](#work-in-progress-and-upcoming-deliverables) and the [SPDM 1.5 snapshot](SPDM-Framework.md) on SPDM Framework.

</details>

## PLDM

PLDM Base, its MCTP binding, the shared registries and data models, the PLDM type specifications, and the FRU data format.

| DSP# | Title | Version | Published |
|:--|:--|:--|:--|
| [DSP0240](https://www.dmtf.org/dsp/DSP0240) | [Platform Level Data Model (PLDM) Base Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0240_1.2.1.pdf) | 1.2.1 | 2026-09-10 |
| [DSP0241](https://www.dmtf.org/dsp/DSP0241) | [Platform Level Data Model (PLDM) over MCTP Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0241_1.0.0.pdf) | 1.0.0 | 2009-04-23 |
| [DSP0245](https://www.dmtf.org/dsp/DSP0245) | [Platform Level Data Model (PLDM) IDs and Codes Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0245_1.4.0.pdf) | 1.4.0 | 2024-05-22 |
| [DSP0249](https://www.dmtf.org/dsp/DSP0249) | [Platform Level Data Model (PLDM) State Set Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0249_1.4.0.pdf) | 1.4.0 | 2025-09-12 |
| [DSP0251](https://www.dmtf.org/dsp/DSP0251) | [Platform Level Data Model (PLDM) Platform Descriptor Record (PDR) Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0251_1.0.0.pdf) | 1.0.0 | 2026-09-13 |
| [DSP0246](https://www.dmtf.org/dsp/DSP0246) | [Platform Level Data Model (PLDM) for SMBIOS Data Transfer Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0246_1.0.1.pdf) | 1.0.1 | 2009-12-11 |
| [DSP0248](https://www.dmtf.org/dsp/DSP0248) | [Platform Level Data Model (PLDM) for Platform Monitoring and Control Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0248_1.4.0.pdf) | 1.4.0 | 2026-09-10 |
| [DSP0247](https://www.dmtf.org/dsp/DSP0247) | [Platform Level Data Model (PLDM) for BIOS Control and Configuration Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0247_1.0.0.pdf) | 1.0.0 | 2009-04-23 |
| [DSP0257](https://www.dmtf.org/dsp/DSP0257) | [Platform Level Data Model (PLDM) for FRU Data Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0257_2.0.0.pdf) | 2.0.0 | 2025-05-19 |
| [DSP0220](https://www.dmtf.org/dsp/DSP0220) | [Field Replaceable Unit (FRU) Data Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0220_1.0.1.pdf) | 1.0.1 | 2025-09-05 |
| [DSP0267](https://www.dmtf.org/dsp/DSP0267) | [Platform Level Data Model (PLDM) for Firmware Update Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0267_1.3.0.pdf) | 1.3.0 | 2023-12-13 |
| [DSP0218](https://www.dmtf.org/dsp/DSP0218) | [Platform Level Data Model (PLDM) for Redfish Device Enablement](https://www.dmtf.org/sites/default/files/standards/documents/DSP0218_1.2.0.pdf) | 1.2.0 | 2024-06-21 |
| [DSP0242](https://www.dmtf.org/dsp/DSP0242) | [Platform Level Data Model (PLDM) for File Transfer Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0242_1.0.1.pdf) | 1.0.1 | 2026-01-07 |

DSP0220 is not a PLDM type: it defines raw-format FRU content using the DSP0257 definitions, and PLDM access to FRU data remains through DSP0257. PLDM type numbers are listed on [PLDM Framework](PLDM-Framework.md).

<details markdown="1">
<summary>Notable changes</summary>

- **DSP0248 1.4.0** (2026-09-10):
  - **PDR definitions moved to DSP0251**, and `FindPDR` is deprecated. Cite DSP0251 for PDR structures when targeting DSP0248 1.4.0 or later.
  - Adds `GetAllPDRs`, scalable entity associations, Clone PDRs, group sensor and effecter reads and writes, and Structured Attributes.
  - Defines Initialization Agent procedures for numeric and state effecters and Structured Attributes, and `PlatformEventMessage` behavior when an event is not acknowledged after retries.
  - Adds the `THRESHOLDS_NOT_SUPPORTED` completion code, fixes the manual re-arm EventState description, and adds EffecterSemanticID examples.
  - 1.3.1 (2026-05-21): uint16 `RangeFieldFormat` in the Numeric Effecter PDR, File Descriptor PDR `FileCapabilities` and `MaxFDCount`, and a `PollForPlatformEventMessage` clarification. 1.3.1 still defines the PDRs, despite the 1.4.0 change log.
  - 1.3.0 (2024-06-20): CPER events, 64-bit sensors, File Descriptor PDR, Redfish Parallel Resource PDR, and `CompactNumericSensor` `RateUnit`.
- **DSP0251 1.0.0** (2026-09-13): initial release, carrying the PDRs previously defined in DSP0248 and adding the Clone PDR, Structured Attribute PDR, and Structured Attribute Auxiliary Names PDR.
- **DSP0240 1.2.1** (2026-09-10):
  - Packed PLDM messages and data structures.
  - Clarifies Instance ID tracking and adds a subsection on dropped PLDM messages.
  - Fixes `MultipartSend` (Data and DataIntegrityChecksum offsets, `DataTransferHandle` format, `SectionLengthBytes`) and `SelectPLDMVersion` (not used for Type 0; terminus-reset text).
  - Allows supporting multiple versions of a type after initialization.
  - Fixes string-type labels and header and payload terms, and corrects `PLDMCommands[0]` to `0xEF` in Figures 7 and 8.
  - 1.2.0 (cover 2024-06-20) deferred the `MultipartSend` / `MultipartReceive` TransferContext and DataTransferHandle definitions to each PLDM type, and added an informative PLDM initialization example.
- **DSP0257 2.0.0** (2025-05-19): **not backward compatible** with 1.x; adds FRU Data Items and Files.
- **DSP0220 1.0.1** (2025-09-05): FRU data format based on DSP0257 definitions.

</details>

### PLDM modeling documents

Modeling documents describe how a class of device should expose itself through the PLDM types; they are informational, not new PLDM types.

| DSP# | Title | Version | Published |
|:--|:--|:--|:--|
| [DSP2054](https://www.dmtf.org/dsp/DSP2054) | [PLDM NIC Modeling](https://www.dmtf.org/sites/default/files/standards/documents/DSP2054_1.0.0.pdf) | 1.0.0 | 2019-12-18 |
| [DSP2061](https://www.dmtf.org/dsp/DSP2061) | [PLDM Accelerator Modeling](https://www.dmtf.org/sites/default/files/standards/documents/DSP2061_1.0.1.pdf) | 1.0.1 | 2024-09-19 |
| [DSP2067](https://www.dmtf.org/dsp/DSP2067) | [PLDM CXL Memory Modeling](https://www.dmtf.org/sites/default/files/standards/documents/DSP2067_1.0.0.pdf) | 1.0.0 | 2024-06-04 |

## NC-SI

The Network Controller Sideband Interface and its bindings. NC-SI lets a management controller share a host NIC's network link and manage the controller sideband using EtherType `0x88F8` frames on RBT (or a separate MCTP binding). The protocol allows up to eight packages with up to 31 channels per package, while the RBT electrical specification targets up to four physical packages. Commands such as `Select Package` (`0x01`) manage active packages, and Asynchronous Event Notifications (AENs) send unsolicited link or status events without acknowledgments, so lost AENs require polling or rediscovery [[DSP0222](https://www.dmtf.org/sites/default/files/standards/documents/DSP0222_1.2.1.pdf)].

| DSP# | Title | Version | Published |
|:--|:--|:--|:--|
| [DSP0222](https://www.dmtf.org/dsp/DSP0222) | [Network Controller Sideband Interface (NC-SI) Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0222_1.2.1.pdf) | 1.2.1 | 2026-07-21 |
| [DSP0261](https://www.dmtf.org/dsp/DSP0261) | [NC-SI over MCTP Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0261_1.3.1.pdf) | 1.3.1 | 2024-07-24 |
| [DSP0296](https://www.dmtf.org/dsp/DSP0296) | [Network Controller Sideband Interface (NC-SI) over Ethernet over USB Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0296_1.0.0.pdf) | 1.0.0 | 2026-06-11 |

<details markdown="1">
<summary>Notable changes</summary>

- **DSP0222 1.2.1** (2026-07-21): the change log records only the standard release; compare with 1.2.0 (2023-08-25) before relying on specific differences.
- **DSP0261 1.3.1** (2024-07-24): specifies MCTP control behavior on medium transitions and response destination addresses. 1.3.0 (2023-08-25) added medium-specific AENs, a binding state table, and byte-ordering rules.
- **DSP0296 1.0.0** (2026-06-11): initial release; carries NC-SI over Ethernet over USB, not over MCTP.

</details>

## Other MCTP Message Types

Bindings of non-DMTF management protocols to MCTP.

| DSP# | Title | Version | Published |
|:--|:--|:--|:--|
| [DSP0234](https://www.dmtf.org/dsp/DSP0234) | [CXL™ Fabric Manager API over MCTP Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0234_1.0.0.pdf) | 1.0.0 | 2021-05-25 |
| [DSP0281](https://www.dmtf.org/dsp/DSP0281) | [CXL™ Type 3 Device Component Command Interface over MCTP Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0281_1.0.0_0.pdf) | 1.0.0 | 2021-12-28 |
| [DSP0235](https://www.dmtf.org/dsp/DSP0235) | [NVMe™ (NVM Express™) Management Messages over MCTP Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0235_1.0.1.pdf) | 1.0.1 | 2018-08-03 |
| [DSP0291](https://www.dmtf.org/dsp/DSP0291) | [PCIe® Management Interface (PCIe-MI®) over MCTP Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0291_1.0.0.pdf) | 1.0.0 | 2025-06-12 |

The message formats themselves are defined by the CXL Consortium, NVM Express, and PCI-SIG; these documents define only the MCTP carriage.

## White Papers and Tools

| DSP# | Title | Version | Published |
|:--|:--|:--|:--|
| [DSP0280](https://www.dmtf.org/dsp/DSP0280) | [PMCI Test Tools Interface and Design Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0280_1.1.0.pdf) | 1.1.0 | 2026-05-29 |
| [DSP2015](https://www.dmtf.org/dsp/DSP2015) | [Platform Management Communications Infrastructure (PMCI) Architecture White Paper](https://www.dmtf.org/sites/default/files/standards/documents/DSP2015_2.3.0.pdf) | 2.3.0 | 2025-06-06 |
| [DSP2016](https://www.dmtf.org/dsp/DSP2016) | [Management Component Transport Protocol (MCTP) Overview White Paper](https://www.dmtf.org/sites/default/files/standards/documents/DSP2016.pdf) | 1.0.0a | 2007-07 |
| [DSP2037](https://www.dmtf.org/dsp/DSP2037) | [MCTP Packets and NC-SI over MCTP Overview](https://www.dmtf.org/sites/default/files/standards/documents/DSP2037_1.0.0.pdf) | 1.0.0 | 2014-02-20 |
| [DSP2058](https://www.dmtf.org/dsp/DSP2058) | [Security Protocol and Data Model (SPDM) Architecture White Paper](https://www.dmtf.org/sites/default/files/standards/documents/DSP2058_1.3.0.pdf) | 1.3.0 | 2024-06-05 |
| [DSP2072](https://www.dmtf.org/dsp/DSP2072) | [Security Protocol and Data Model (SPDM) Post-Quantum Cryptography White Paper](https://www.dmtf.org/sites/default/files/standards/documents/DSP2072_1.0.0.pdf) | 1.0.0 | 2026-08-27 |
| Technical Note | [Platform Management Communications Infrastructure (PMCI) – Scalable Architecture for Modern Platforms](https://www.dmtf.org/sites/default/files/standards/documents/PMCI_Tech_Note_FINAL_January_2025.pdf) | — | 2025-01-13 |

DSP2015 is the best starting point for how MCTP, PLDM, SPDM, and NC-SI fit together; DSP2058 is the SPDM equivalent.

## Work in Progress and Upcoming Deliverables

### Public Work in Progress documents

These are released for public review and are explicitly **not standards**.

| DSP# | Title | Version | Dated | Notes |
|:--|:--|:--|:--|:--|
| [DSP0274](https://www.dmtf.org/dsp/DSP0274) | [Security Protocol and Data Model (SPDM) Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.5.0WIP80.pdf) | 1.5.0WIP80 | 2026-10-02 | Hybrid traditional and post-quantum algorithms, partial certificate chains, and `GET_ATTESTATION`. |
| [DSP0297](https://www.dmtf.org/dsp/DSP0297) | [Signing Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0297_1.0.0WIP80.pdf) | 1.0.0WIP80 | 2026-10-02 | Reusable signed-data and signature structures; the SPDM WG roadmap calls it "DMTF Common Signature". |
| [DSP0295](https://www.dmtf.org/dsp/DSP0295) | [OBMF over MCTP Binding Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0295_1.0.0WIP80.pdf) | 1.0.0WIP80 | 2026-03-27 | MCTP binding for OCP's Open Boot and Management Framework. |
| [DSP2091](https://www.dmtf.org/dsp/DSP2091) | [PLDM Bulk Telemetry Modeling](https://www.dmtf.org/sites/default/files/standards/documents/DSP2091_1.0.0WIP80.pdf) | 1.0.0WIP80 | 2026-09-18 | Modeling document. |
| [DSP2092](https://www.dmtf.org/dsp/DSP2092) | [PLDM Crash Dump Modeling](https://www.dmtf.org/sites/default/files/standards/documents/DSP2092_1.0.0WIP80.pdf) | 1.0.0WIP80 | 2026-09-24 | The PMCI roadmap calls it "Crash Log Modeling". |
| [DSP2093](https://www.dmtf.org/dsp/DSP2093) | [PLDM Watchdog Timer Modeling](https://www.dmtf.org/sites/default/files/standards/documents/DSP2093_1.0.0WIP80.pdf) | 1.0.0WIP80 | 2026-10-02 | Modeling document. |
| [DSP2094](https://www.dmtf.org/dsp/DSP2094) | [PLDM RAS API Modeling](https://www.dmtf.org/sites/default/files/standards/documents/DSP2094_1.0.0WIP80.pdf) | 1.0.0WIP80 | 2026-10-02 | Modeling document; not on the PMCI roadmap table. |
| DSP-IS0023 | SPDM Conformance Test Suite Guidance | 1.0.0WIP50 | — | Listed by the [SPDM WG](https://www.dmtf.org/standards/spdm); guidance for SPDM conformance testing. |

### Working group targets (2026-11-08 snapshot)

Targets are planning signals from the working-group pages and often slip; the 2026-09-14 snapshot on this page targeted 2026Q2 for most of the PMCI items below. Do not schedule product work against them.

| Working group | DSP# | Title | Target version | Target |
|:--|:--|:--|:--|:--|
| PMCI | DSP0248 | PLDM for Platform Monitoring and Control | 1.4.0 | 2026Q4; already published 2026-09-10, not yet reflected on the WG page |
| PMCI | DSP0267 | PLDM for Firmware Update | 1.4.0 | 2026Q4 |
| PMCI | DSP2070 | PLDM for SoC Modeling | 1.0.0 | 2027Q1 |
| PMCI | DSP0242 | PLDM for File Transfer | 1.1.0 | 2027Q1 |
| PMCI | DSP2091 | PLDM Bulk Telemetry Modeling | 1.0.0 | 2027Q1 |
| PMCI | DSP2092 | PLDM Crash Log Modeling | 1.0.0 | 2027Q1 |
| PMCI | DSP2093 | PLDM Watchdog Timer Modeling | 1.0.0 | 2027Q1 |
| SPDM | DSP0274 | Security Protocol and Data Model (SPDM) Specification | 1.5.0 | 2026Q4 |
| SPDM | DSP0297 | DMTF Common Signature | 1.0.0 | 2026Q4 |
| SPDM | DSP2071 | SPDM Authorization White Paper | 1.0.0 | 2026Q4 |
| SPDM | DSP2058 | SPDM Architecture White Paper | 1.4.0 | 2026Q4 |

Recently published by PMCI, per its WG page: DSP0283 1.1.1, DSP0236 1.4.0, and DSP0240 1.2.1.

## Open-Source Reference Implementations

DMTF publishes open-source reference code for SPDM only. There is no DMTF reference implementation of MCTP or PLDM; OpenBMC uses the Linux kernel MCTP stack with userspace daemons, and `libpldm` with the `pldm` daemon. See [MCTP Framework](MCTP-Framework.md) for userspace and kernel implementations, and [PLDM Framework](PLDM-Framework.md) for PLDM implementations.

| Project | Latest stable | Latest pre-release | Purpose |
|:--|:--|:--|:--|
| [libspdm](https://github.com/DMTF/libspdm) | 3.8.3 (2026-09-29) | 4.0.0-rc3 (2026-10-19) | SPDM requester and responder library |
| [spdm-emu](https://github.com/DMTF/spdm-emu) | 3.8.0 | 4.0.0-rc3 | Requester and responder emulator built on libspdm |
| [spdm-dump](https://github.com/DMTF/spdm-dump) | 3.8.0 | 4.0.0-rc3 | Decoder for captured SPDM traffic |
| [SPDM-Responder-Validator](https://github.com/DMTF/SPDM-Responder-Validator) | 3.8.0 | 4.0.0-rc3 | Responder conformance test suite |

Release state verified on GitHub on 2026-11-08. How these are used in OpenBMC is on [SPDM Implementations](SPDM-Framework.md).

## Redfish

The [DMTF Redfish Developer Essentials](https://redfish.dmtf.org/essentials) identifies the current specification and data-model releases. The entries below are a publication snapshot, not an implementation or conformance claim.

| Document | Revision / resource | Purpose |
|:--|:--|:--|
| [DSP0266](https://www.dmtf.org/sites/default/files/standards/documents/DSP0266_1.25.0.pdf) | Redfish Specification 1.25.0 | Service protocol, HTTP behavior, resource access, authentication, tasks, events, and error responses |
| [DSP0268](https://www.dmtf.org/sites/default/files/standards/documents/DSP0268_2026.2.pdf) | Redfish Data Model Specification 2026.2 | Common resource definitions and data-model rules |
| [DSP2046](https://www.dmtf.org/sites/default/files/standards/documents/DSP2046_2026.2.pdf) | Redfish Resource and Schema Guide 2026.2 | Consolidated, reader-oriented view of the Redfish schema model |
| [Redfish Schema Index](https://redfish.dmtf.org/redfish/schema_index) | Published schemas and registries | Machine-readable schema and registry files |

See the [Redfish protocol page](redfish/README.md) for the protocol and data model, and [Redfish implementations in OpenBMC](redfish/implementations.md) for bmcweb. See [DMTF Redfish Developer Essentials](https://redfish.dmtf.org/essentials) for protocol resources and [OpenBMC bmcweb](https://github.com/openbmc/bmcweb) for the upstream implementation.

## References

- [DMTF published documents](https://www.dmtf.org/standards/published_documents)
- [DMTF PMCI Working Group](https://www.dmtf.org/standards/pmci) and [SPDM Working Group](https://www.dmtf.org/standards/spdm)
- [DMTF Redfish Developer Essentials](https://redfish.dmtf.org/essentials)
- [DMTF on GitHub](https://github.com/DMTF)
