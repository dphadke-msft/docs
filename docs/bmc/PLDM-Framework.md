# PLDM Framework — Standards, Data Model, and Protocol Walkthrough

Living document. Snapshot dates are given per inventory.

Related pages: [DMTF specifications](DMTF-Specifications.md) · [SPDM](SPDM-Framework.md) · [MCTP](MCTP-Framework.md) · [Logging and dump](Logging-and-Dump-Framework.md)

## Contents

- [Overview](#overview)
- [Standards](#standards)
  - [Specification family](#specification-family)
  - [Roles and identifiers](#roles-and-identifiers)
- [Messages and Transactions](#messages-and-transactions)
  - [Wire format](#wire-format)
  - [Concurrency, timing, and errors](#concurrency-timing-and-errors)
  - [Multipart data](#multipart-data)
- [Protocol Walkthrough](#protocol-walkthrough)
  - [1. Transport and PLDM discovery](#1-transport-and-pldm-discovery)
  - [2. Platform Monitoring and Control](#2-platform-monitoring-and-control)
  - [3. FRU inventory](#3-fru-inventory)
  - [4. BIOS, SMBIOS, RDE, and File Transfer](#4-bios-smbios-rde-and-file-transfer)
  - [5. Firmware Update](#5-firmware-update)
- [Redfish and bmcweb Integration](#redfish-and-bmcweb-integration)
- [Security and Operational Boundaries](#security-and-operational-boundaries)
- [Implementations](#implementations)
  - [Implementation overview](#implementation-overview)
  - [OpenBMC libpldm](#openbmc-libpldm)
  - [OpenBMC PLDM Daemon](#openbmc-pldm-daemon)
- [Review Inventory](#review-inventory)
  - [Integration work to track](#integration-work-to-track)
  - [Complete OpenBMC Gerrit queues](#complete-openbmc-gerrit-queues)
  - [GitHub implementation queues](#github-implementation-queues)
- [Evaluation and Bring-Up](#evaluation-and-bring-up)
- [References](#references)

## Overview

**Platform Level Data Model (PLDM)** defines messages and data models for platform discovery, sensors, effecters, inventory, BIOS configuration, firmware update, and device management. It separates the management protocol from the transport carrying it. On OpenBMC, PLDM commonly runs over MCTP; PLDM is neither an MCTP routing service nor a replacement for Redfish.

This page explains the standards, protocol, generic OpenBMC integration, and [implementation boundaries](#implementations).

| Layer | Responsibility | Reference |
|:--|:--|:--|
| Management API and policy | User authorization, inventory presentation, update scheduling, and product policy | OpenBMC D-Bus/Redfish integration |
| PLDM | Typed management commands, discovery, data models, and command-specific state machines | This page |
| MCTP | Endpoint addressing, message routing, fragmentation, and physical bindings | [MCTP Framework](MCTP-Framework.md) |
| Device security | Endpoint identity, attestation, protected channels where implemented, and firmware authentication | [SPDM Framework](SPDM-Framework.md) and device security design |

## Standards

### Specification family

Use the DMTF document identifiers below to resolve published revisions. Specifications evolve independently: a PLDM Base revision does not imply support for the latest Firmware Update, FRU, or RDE revision. The published-version indexes are preferable to a permanently hard-coded "latest" version.

| Specification | Purpose | PLDM type |
|:--|:--|:--|
| [DSP0240](https://www.dmtf.org/dsp/DSP0240) | PLDM Base: common message format, discovery, completion codes, timing, and multipart mechanisms | Base `0x00` |
| [DSP0241](https://www.dmtf.org/dsp/DSP0241) | PLDM over MCTP binding | Binding, not a PLDM type |
| [DSP0245](https://www.dmtf.org/dsp/DSP0245) | PLDM IDs and Codes registry | Shared identifiers |
| [DSP0246](https://www.dmtf.org/dsp/DSP0246) | SMBIOS Data Transfer | `0x01` |
| [DSP0248](https://www.dmtf.org/dsp/DSP0248) | Platform Monitoring and Control: sensors, effecters, events, and PDR repository commands. PDR definitions moved to DSP0251 in 1.4.0 | `0x02` |
| [DSP0251](https://www.dmtf.org/dsp/DSP0251) | Platform Descriptor Record (PDR) definitions, split from DSP0248 | Shared data model |
| [DSP0247](https://www.dmtf.org/dsp/DSP0247) | BIOS Control and Configuration | `0x03` |
| [DSP0257](https://www.dmtf.org/dsp/DSP0257) | FRU Data | `0x04` |
| [DSP0220](https://www.dmtf.org/dsp/DSP0220) | Raw-format FRU content using DSP0257 definitions; PLDM access to FRU data remains through DSP0257 | Not a PLDM type |
| [DSP0267](https://www.dmtf.org/dsp/DSP0267) | Firmware Update | `0x05` |
| [DSP0218](https://www.dmtf.org/dsp/DSP0218) | Redfish Device Enablement (RDE) | `0x06` |
| [DSP0242](https://www.dmtf.org/dsp/DSP0242) | File Transfer | `0x07` |
| [DSP0249](https://www.dmtf.org/dsp/DSP0249) | State Set definitions used by state sensors and effecters | Shared data model |
| Vendor specification | OEM commands, records, or event formats; identify the vendor and schema explicitly | OEM type `0x3F`, or specification-defined OEM extension points |

In particular, **DSP0241 is the MCTP binding, not FRU; DSP0245 is the IDs/Codes registry, not the platform protocol; DSP0249 defines State Sets, not BIOS configuration**. Those distinctions matter when comparing source support with standards.

Protocol examples here are grounded in [DSP0240 1.2.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0240_1.2.0.pdf), [DSP0267 1.3.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0267_1.3.0.pdf), and [DSP0242 1.0.1](https://www.dmtf.org/sites/default/files/standards/documents/DSP0242_1.0.1.pdf). Current revisions and change summaries are on [DMTF Specifications](DMTF-Specifications.md). Select the required revisions and optional features for each product; this is not a claim of full conformance by any implementation.

### Roles and identifiers

| Term | Meaning | Important distinction |
|:--|:--|:--|
| Terminus | A PLDM communication endpoint | Its capabilities are discovered, not inferred from a device class |
| Terminus ID (TID) | PLDM identity within the applicable management domain | Not an MCTP EID |
| MCTP EID | Transport address within an MCTP network | An EID alone is ambiguous across multiple networks |
| Requester / responder | Roles for one PLDM command exchange | A single device can perform both roles |
| Management controller | Discovers and manages platform resources | A BMC commonly requests readings while also responding to device events |
| Update Agent (UA) / Firmware Device (FD) | Firmware-update roles | The FD itself issues requests during the update |

Maintain an explicit mapping from the transport endpoint, including MCTP network, to the PLDM terminus. Endpoint removal, firmware restart, and EID reassignment invalidate cached transport/capability state. A TID or EID is not a cryptographically authenticated device identity.

## Messages and Transactions

### Wire format

The common PLDM header is three bytes. Command-specific data follows it.

| Header byte | Fields | Meaning |
|:--|:--|:--|
| 0 | Request bit, datagram bit, reserved bit, 5-bit Instance ID | Direction/response expectation and request correlation |
| 1 | 2-bit Header Version, 6-bit PLDM Type | Header format and command namespace |
| 2 | 8-bit command | Operation within the type |

A normal response echoes the request's Instance ID, type, and command, clears the request bit, and starts its payload with a completion code. A transport send succeeding does **not** mean a PLDM command succeeded: validate the response header, minimum length, completion code, and command-specific fields before using the result.

PLDM over MCTP uses **MCTP message type `0x01`**. The MCTP message-type byte is outside the three-byte PLDM header; whether a transport API exposes or strips it is an API detail. MCTP message tags and PLDM Instance IDs are separate correlation mechanisms. Physical packet fragmentation and reassembly are MCTP responsibilities, not PLDM multipart transfer.

### Concurrency, timing, and errors

There are only 32 Instance ID values. Allocate them within the correct peer context, correlate responses with the endpoint and command as well as the ID, and release/quarantine IDs according to the applicable timing rules. Late responses must not satisfy a newer transaction that reused the same ID.

The requester must handle timeout, endpoint disappearance, unsupported commands, invalid state, busy/retry conditions, malformed payloads, and command-specific failures. Use the selected specification's timeout/retry rules rather than treating one library's defaults as universal protocol constants. State-changing commands require particular care: blindly repeating a request after a lost response can duplicate an operation.

An asynchronous implementation must support requests arriving while its own requests are outstanding. This is essential for event delivery and firmware update. A blocking "send all requests, then listen" design cannot implement those flows reliably.

### Multipart data

PLDM uses command-defined transfer handles, transfer-operation flags, transfer flags, and integrity checks for data too large for a single protocol response. DSP0240 also defines generic multipart mechanisms used by newer specifications. Their existence in Base does not mean every peer supports them for every type.

Generic `MultipartSend` / `MultipartReceive` require `NegotiateTransferParameters` first; `GetMultipartTransferSupport` discovers support in a type/version context. Keep this Base-level negotiation distinct from older command-specific multipart flows such as `GetPDR`.

For PDRs, FRU tables, BIOS tables, and other transferred objects, validate offsets, total lengths, transfer progression, end markers, and any required checksum. Bound the total assembly buffer and restart when the repository changes. Do not concatenate arbitrary partial responses or confuse a command's transfer handle with an MCTP tag.

## Protocol Walkthrough

### 1. Transport and PLDM discovery

The exact initialization sequence depends on the terminus and supported Base version; the following is a typical management-controller flow, not a universal mandatory ordering.

| Step | Exchange or action | Result |
|:--|:--|:--|
| 1 | Discover an MCTP endpoint and its supported message types | Establish transport reachability and PLDM eligibility |
| 2 | `GetTID`; use `SetTID` where supported and appropriate | Establish the terminus mapping without assigning conflicting TIDs |
| 3 | `GetPLDMTypes` | Learn the type bitmap |
| 4 | `GetPLDMVersion` for each required type | Retrieve that type's supported versions, including multipart version data where applicable |
| 5 | `GetPLDMCommands` for a mutually usable type/version; `SelectPLDMVersion` where supported/required | Learn command coverage and establish the type-specific version context |
| 6 | Discover type-specific repositories and capabilities | Select sensor, inventory, BIOS, or update workflows |
| 7 | Publish usable resources and enable monitoring | Expose only successfully initialized resources |

`GetPLDMCommands` takes a type/version context; it does not itself select the operating version. DSP0240 1.2.0 requires `SelectPLDMVersion` when a terminus advertises multiple versions of a type. Before selection, or after a PLDM reset, the endpoint uses its highest supported version for that type. PLDM does not negotiate one global connection version in the same manner as SPDM's `GET_VERSION` flow. Supporting Type 2 or Type 5 is also not a guarantee that every command or optional feature of that type is implemented.

| Base command | Code | Purpose |
|:--|:--|:--|
| `SetTID` | `0x01` | Assign a terminus ID where supported |
| `GetTID` | `0x02` | Read the current terminus ID |
| `GetPLDMVersion` | `0x03` | Discover versions for a type |
| `GetPLDMTypes` | `0x04` | Discover supported types |
| `GetPLDMCommands` | `0x05` | Discover commands for a type/version |
| `SelectPLDMVersion` | `0x06` | Select the operating version of a type |
| `NegotiateTransferParameters` | `0x07` | Establish generic multipart parameters |
| `MultipartSend` | `0x08` | Send multipart data |
| `MultipartReceive` | `0x09` | Receive multipart data |
| `GetMultipartTransferSupport` | `0x0A` | Discover type/version multipart support |

This is the DSP0240 1.2.0 command map, not a requirement that every deployed terminus implement all commands. Conditional requirements, optional support, and legacy behavior follow the selected revision.

![Typical MCTP and PLDM discovery flow, including endpoint-removal cleanup](assets/pldm/discovery-flow.png)

On terminus removal, stop polling, cancel pending transactions, release request state, and remove or mark associated D-Bus objects unavailable. Rediscovery must not leave duplicate sensors or silently reuse stale FRU/update inventory.

### 2. Platform Monitoring and Control

#### PDR discovery and topology

**Platform Descriptor Records (PDRs)** describe resources and relationships. They are metadata, not sensor readings. A controller commonly calls `GetPDRRepositoryInfo`, walks `GetPDR` using record/transfer handles, validates repository consistency, and builds its managed-resource model. From DSP0248 1.4.0, PDR structures are defined in [DSP0251](https://www.dmtf.org/dsp/DSP0251), and `FindPDR` is deprecated; the repository commands remain in DSP0248.

| PDR or concept | Used for |
|:--|:--|
| Terminus locator | Locating a terminus |
| Entity association | Physical/logical containment and entity relationships |
| Numeric sensor / compact numeric sensor | Sensor identifiers, units, value representation, and supported capabilities |
| State sensor | One or more state-set components |
| Numeric / state effecter | Controls and the values/states they accept |
| Sensor/effecter auxiliary names | Human-readable labels and language information |
| FRU Record Set | Association between entity topology and FRU records |

Do not assume IDs are contiguous or names are globally unique. Include terminus identity when resolving sensor/effecter IDs. Interpret numeric data size, signedness, units, resolution/offset, operational state, and threshold support according to the PDR and command revision. Composite state sensors/effecters contain multiple components; a single boolean cannot represent them generally.

#### Readings and control

| Operation | Representative commands | Consumer responsibility |
|:--|:--|:--|
| Numeric reading | `GetSensorReading` | Decode engineering value and operational state; do not turn unavailable data into a valid zero |
| State reading | `GetStateSensorReadings` | Decode each component against its advertised State Set |
| Numeric control | `SetNumericEffecterValue`, `GetNumericEffecterValue` | Check range, size, units, authorization, and whether the requested value was actually applied |
| State control | `SetStateEffecterStates`, `GetStateEffecterStates` | Validate component count and supported states |
| Threshold/hysteresis management | Type 2 sensor threshold/hysteresis commands, where advertised | Keep device thresholds, BMC alert policy, and persistence requirements distinct |

Wire command names are not necessarily identical to source helper/class names; for example, a handler named "numeric sensor" does not define a separate `GetNumericSensorReading` wire command.

#### Events

Event setup can include `EventMessageSupported`, `EventMessageBufferSize`, and `SetEventReceiver`, subject to the selected version and advertised support. With asynchronous delivery, the device sends `PlatformEventMessage` and the BMC responds. With supported event polling, the controller uses `PollForPlatformEventMessage` and the required acknowledgement/transfer sequence.

Track event IDs, multipart state, receiver identity, buffer limits, and repository-change notifications. A PDR repository change requires invalidating/retrieving affected metadata. Preserve the producer's event class and data: mapping an event to an SEL or Redfish log is an implementation policy, not a universal PLDM wire behavior. Avoid duplicate logs when polling and event delivery describe the same transition.

### 3. FRU inventory

The FRU flow typically reads `GetFRURecordTableMetadata`, obtains the table through `GetFRURecordTable`, and uses `GetFRURecordByOption` where supported. Validate record counts, lengths, encoding, multipart completion, and the required integrity information.

FRU Record Set identifiers tie inventory back to the PDR/entity model. Standard and OEM fields must remain distinguishable. An OEM byte sequence must be decoded using the matching vendor schema; a field named "firmware version" in an OEM record does not automatically have the same semantics as Type 5 active/pending component versions.

### 4. BIOS, SMBIOS, RDE, and File Transfer

| Type | Typical flow | Boundary |
|:--|:--|:--|
| BIOS `0x03` | Retrieve string, attribute, and attribute-value tables; read/set advertised attributes | Honor table handles, constraints, checksums, and pending-versus-active settings |
| SMBIOS `0x01` | Discover SMBIOS metadata and transfer the advertised structures | This transports SMBIOS information; it is not BIOS attribute configuration |
| RDE `0x06` | Negotiate RDE capabilities, discover resources/dictionaries, and perform supported operations using BEJ-encoded data | The device does not thereby become a full HTTP Redfish server; the BMC performs the management-API integration |
| File Transfer `0x07` | Discover File PDRs; open/read/close a file session using commands such as `DfOpen` and `DfRead` | Distinct from Type 5 firmware transfer and vendor-specific file I/O commands |

DSP0242 distinguishes a **File Host** from a **File Client**. Regular reads normally move data Host-to-Client; streaming FIFO/pushed operation can use Host-initiated `DfFIFOSend`. File descriptors, transfer context, heartbeat, preservation behavior, and allowed file attributes follow that specification. It is not an unrestricted remote filesystem.

### 5. Firmware Update

#### Roles and component selection

The **Update Agent** manages the update, and the **Firmware Device** receives component images. A firmware package contains device descriptors, component metadata, applicability information, and image data. Use `QueryDeviceIdentifiers` and `GetFirmwareParameters` to match the target and inspect active/pending component state before entering update mode.

Check device compatibility, component classification/identifier, version policy, security-version/rollback rules, dependencies, activation requirements, and the package's authorized origin. Package selection and host power policy cannot be delegated to an EID or filename.

#### Bidirectional update sequence

| Phase | Initiator → recipient | Exchange |
|:--|:--|:--|
| Enter update mode | UA → FD | `RequestUpdate`; handle optional package/metadata exchanges when required |
| Learn components | UA → FD | `PassComponentTable` for the applicable components |
| Start a component | UA → FD | `UpdateComponent`; inspect compatibility response and negotiated limits |
| Transfer | **FD → UA** | Repeated `RequestFirmwareData`; UA responds with the requested offset/length of image data |
| Transfer completion | **FD → UA** | `TransferComplete`; UA acknowledges |
| Verification completion | **FD → UA** | `VerifyComplete`; UA acknowledges and checks the result |
| Application completion | **FD → UA** | `ApplyComplete`; UA acknowledges and records activation requirements |
| Next component | UA → FD | Repeat component update as needed |
| Activation | UA → FD | `ActivateFirmware` when policy permits; handle reset/self-contained activation requirements |
| Observe result | UA → FD | `GetStatus` where applicable, rediscovery, and active-version confirmation |

![Bidirectional PLDM firmware update: UA-initiated setup and activation, with FD-initiated data and completion requests](assets/pldm/firmware-update-sequence.png)

The diagram shows a simplified successful update. Solid arrows are requests and dashed arrows are responses; color distinguishes UA-initiated from FD-initiated exchanges. Component transfer repeats before activation. Optional exchanges and failure, cancellation, and reset recovery paths are omitted.

An FD is a **PLDM requester** for data and completion notifications while remaining the firmware-update target. Treating all update commands as UA-initiated is a common implementation error.

The DSP0267 FD state machine includes `IDLE`, `LEARN COMPONENTS`, `READY XFER`, `DOWNLOAD`, `VERIFY`, `APPLY`, and `ACTIVATE`. Successful application returns to `READY XFER` for another component; activation completes the update cycle. Failure, cancellation, timeout, and reset paths have separate requirements; this summary does not replace the normative transition tables. For the end-to-end host/Redfish orchestration and recovery context, see [Firmware update and recovery](firmware-update.md).

The 32-byte baseline transfer size is not a universal maximum. Transfer size, outstanding-request limits, alignment, timing, and device memory constraints must be handled as specified and advertised. The transport MTU is not the firmware component size or the maximum assembled update payload.

Use `CancelUpdateComponent` or `CancelUpdate` as appropriate when recovery is possible; report transfer, verification, application, and activation failures separately. Completion of byte transfer is not proof of successful verification or activation. Reset/disconnection during activation must be reconciled through the device's documented behavior and post-update inventory.

Downstream-device update adds Firmware Device Proxy (FDP) roles and downstream discovery/update commands. It is an optional, separately qualified capability, not implied by a basic Type 5 Update Agent.

## Redfish and bmcweb Integration

Redfish is the client-facing management API; PLDM is a device-facing management protocol below it. In an OpenBMC integration, bmcweb exposes D-Bus resources through Redfish while the PLDM service exchanges commands with remote termini over MCTP. There is no direct bmcweb-to-MCTP path in this model. See [bmcweb](https://github.com/openbmc/bmcweb) for how `bmcweb` maps D-Bus state to Redfish resources.

![Redfish and bmcweb integration with D-Bus resources, PLDM requester/responder roles, and MCTP devices](assets/pldm/redfish-integration.png)

| Flow | Management API and D-Bus path | PLDM transaction |
|:--|:--|:--|
| Read sensor data | Redfish GET → bmcweb → published sensor properties → Redfish response | The PLDM requester independently refreshes readings with commands such as `GetSensorReading`; a GET can return cached D-Bus values without issuing a new wire request |
| Control or update intent | Authorized Redfish action → bmcweb → applicable D-Bus service and policy provider | The provider invokes the supported PLDM workflow; the exact effecter/update bridge and service ownership are deployment-specific |
| Device event | Optional mapping of device data into D-Bus properties or logs → bmcweb resources or EventService delivery | The device requests `PlatformEventMessage`; the PLDM responder returns a response and processes the event according to platform policy |
| Firmware data transfer | Update orchestration supplies image data to the UA; individual chunks are not Redfish events | The FD requests `RequestFirmwareData`; the UA acts as responder and returns the requested bytes |

Requester and responder describe **individual PLDM transactions**, not separate mandatory daemons. A service can poll sensors as requester while accepting device events or FD-originated update commands as responder. Redfish subscriptions and PLDM event-receiver configuration are separate mechanisms; publishing one does not automatically configure the other.

Firmware-update integration commonly uses software inventory, activation, progress, and update-provider contracts rather than a direct bmcweb call to a PLDM opcode. A particular Redfish URI, D-Bus interface, or image-upload path does not imply that every platform routes it to PLDM. See [implementations](#implementations) for software boundaries.

## Security and Operational Boundaries

PLDM Base and ordinary PLDM-over-MCTP do not themselves authenticate a peer or encrypt messages. Transport reachability, a TID assignment, a valid PDR, and a successful command completion are not trust decisions.

| Concern | Required integration behavior |
|:--|:--|
| Device identity | Bind discovered resources to the expected physical/logical endpoint; apply the product's authentication and attestation policy |
| Control authorization | Restrict effecter writes, BIOS changes, activation, and OEM operations at the management boundary |
| Firmware authenticity | Require the FD/downstream device's image-authentication checks; separately validate package provenance and product update policy |
| Untrusted data | Bound records, transfers, event buffers, counts, offsets, and strings; reject malformed state transitions |
| Availability | Bound retries and polling, prioritize critical monitoring, and clean up removed termini |
| Evidence and logs | Preserve source identity, command/status detail, and meaningful error reporting without logging secrets or unrestricted binary dumps |

SPDM attestation does not automatically protect all subsequent PLDM traffic. Any secured-message transport or session binding must be explicitly implemented and qualified. Likewise, a Redfish allowlist controls management API exposure; it does not authenticate a raw PLDM sender on the device fabric.

## Implementations

### Implementation overview

The stack separates the portable `libpldm` protocol library from the `pldm` daemon's event-loop, D-Bus, monitoring, and update integration.

**Merged-design snapshot: 2026-11-09 (UTC).** The original implementation review was 2026-10-24, with a first refresh on 2026-10-29. The daemon/library revisions and merged behavior below reflect the 2026-11-09 refresh. Active-review tables are a separate snapshot, not evidence that proposals are implemented. Source presence is not a conformance result, enabled image configuration, successful interoperability test, or hardware qualification.

| Project | Reviewed branch / revision | Role |
|:--|:--|:--|
| [OpenBMC `libpldm`](https://github.com/openbmc/libpldm/tree/6e5a172ca42764ea5892edc14d9d154c61e041cf) | `main` / `6e5a172c` (refreshed 2026-11-09) | Portable C protocol library, C++ package bindings, requester/responder helpers, transports, and firmware-device support |
| [OpenBMC `pldm`](https://github.com/openbmc/pldm/tree/d84ebbc64cdefb6ae47c6c86f6f000f72624a338) | `master` / `d84ebbc6` (refreshed 2026-11-09) | OpenBMC daemon, requester/responder integration, platform management, firmware Update Agent, and CLI |

### OpenBMC libpldm

#### Protocol library, not a management service

[`openbmc/libpldm`](https://github.com/openbmc/libpldm) is a separate repository from the OpenBMC daemon. It provides C encode/decode routines, header/data-model helpers, and selected transport/state-machine facilities without requiring OpenBMC-specific D-Bus integration.

| API direction | Typical functions | Caller owns |
|:--|:--|:--|
| Requester | `encode_*_req`, `decode_*_resp` | Peer selection, request lifecycle, completion handling, and application policy |
| Responder | `decode_*_req`, `encode_*_resp` | Command dispatch, resource access, authorization, and response lifecycle |
| Transport | AF_MCTP and MCTP-demux backends | Endpoint mapping, event-loop integration, receive dispatch, and platform configuration |
| Firmware Device | `firmware_fd.h`, `src/firmware_device/fd.c` | Storage and platform callbacks for transfer, verify, apply, and activation |

The inspected tree contains Base, SMBIOS, Platform, BIOS, FRU, Firmware Update, RDE, and OEM-related headers. A header or codec is not evidence of a complete daemon workflow for that type. In particular, do not describe Type 1 or Type 6 as fully implemented in `pldmd` merely because `libpldm` can encode some of their messages.

The AF_MCTP API includes TID-to-endpoint mapping and polling/send/receive integration. Select the API that represents the required network-qualified endpoint; never assume EIDs are globally unique. Legacy MCTP-demux and AF_MCTP backends are not interchangeable service contracts.

#### ABI and upgrades

The [library README](https://github.com/openbmc/libpldm/blob/6b2867e0795c402eee50d175518756c94f5d59b9/README.md) distinguishes **stable**, **testing**, and **deprecated** APIs. It recommends stable APIs and successive-release upgrades. Treat the standalone-library split as a dependency/API migration, not proof that every exported symbol has an indefinitely stable ABI.

Pin and validate the daemon/library combination, generated configuration, enabled OEM codecs, and consumer APIs together. A local tree that still bundles an older `libpldm` must not be described as equivalent to today's standalone repository.

#### Merged package-parser and release changes

The [v0.18.0 release](https://github.com/openbmc/libpldm/releases/tag/v0.18.0), dated 2026-10-29, includes C++ package parsing through DSP0267 package format 1.3.0 and descriptor validation. In particular, [96236](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96236) rejects unconsumed bytes after the counted descriptors in firmware-device and downstream-device records. Package metadata is validated rather than accepting a valid prefix with trailing descriptor data.

The subsequent `main` change [94159](https://gerrit.openbmc.org/c/openbmc/libpldm/+/94159) preserves multiple descriptors of the same type using `std::multimap` for `recordDescriptors` and `downstreamDeviceRecordDescriptors`. Equality ignores insertion order within a descriptor type but preserves multiplicity. This is an **API/ABI break in the C++ bindings**: rebuild consumers and use `equal_range()` rather than `at()` when retrieving a descriptor type. The [pinned changelog](https://github.com/openbmc/libpldm/blob/6e5a172ca42764ea5892edc14d9d154c61e041cf/CHANGELOG.md) places it under **Unreleased**, not v0.18.0.

[96571](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96571), merged 2026-10-30 as [`64041553`](https://github.com/openbmc/libpldm/commit/64041553341c6eb3b6a575854b5472e6a1338b99), fixes the C++ `Package` copy constructor and equality operator, which had not been updated when downstream device ID records were added. Before it, a copied package silently lost its downstream targets, and packages differing only in downstream records compared equal. It is also **Unreleased**: v0.18.0 consumers that copy or compare packages carrying downstream records are affected. The only other changes since `be4f63e3` are contributor-documentation updates.

Library package parsing does not automatically upgrade the daemon's parser: the daemon migration [92352](https://gerrit.openbmc.org/c/openbmc/pldm/+/92352) (marked WIP since 2026-10-30) and package-format extension [93835](https://gerrit.openbmc.org/c/openbmc/pldm/+/93835) are still open. Keep the library release, C++ ABI, and daemon feature enablement separate.

### OpenBMC PLDM Daemon

#### Architecture

[`openbmc/pldm`](https://github.com/openbmc/pldm) integrates PLDM into the OpenBMC event loop and D-Bus model. It supports **both requester and responder roles**. The historical label "responder-first" is insufficient for the current code: `platform-mc` and `fw-update` provide substantial requester workflows.

| Component | Responsibility | Qualification |
|:--|:--|:--|
| Daemon/transport | Receive and dispatch PLDM traffic; connect the selected transport to the event loop | Build and image configuration determine the active backend |
| `requester` | Async transactions, response handlers, Instance ID lifecycle, timeout/retry handling | Must coexist with incoming device requests and endpoint churn |
| `libpldmresponder` | Type-specific inbound handlers and platform/D-Bus integration | Enabled handlers and OEM providers vary by build |
| `platform-mc` | Terminus discovery, PDRs, sensors/effecters, events, and D-Bus resources | Evaluate the exact supported PDRs, events, and operational-state behavior |
| `fw-update` | Firmware inventory, package processing, and UA workflows against remote FDs | Does not imply every optional downstream-update or activation mode works with every device |
| `pldmtool` | CLI requester and message debugging | A CLI command is not proof that the daemon provides the same responder or polling behavior |

The [stack design](https://github.com/openbmc/docs/blob/master/designs/pldm-stack.md) separates protocol/transport mechanics from higher-level management workflows. Discovery and removal need lifecycle handling; D-Bus resources must reflect terminus availability rather than retaining stale readings indefinitely.

#### Transport and build selection

The inspected [Meson options](https://github.com/openbmc/pldm/blob/42532e4f8085d264c36c0c1eafad15306c7f3e42/meson.options) select `transport-implementation` as `mctp-demux` or `af-mctp`. For a kernel-MCTP deployment, select and qualify `af-mctp` explicitly rather than assuming it from the repository name. MCTP endpoint discovery/control and routing remain outside the PLDM protocol engine.

Other options control responders, utilities, systemd integration, timing, recording, and OEM features. The presence of a source directory does not establish that the product recipe enables it. Match the service unit, D-Bus ownership, endpoint-discovery interface, and library ABI to the target image.

#### Coverage must be role-specific

| Capability | Evidence in current code | What still needs checking |
|:--|:--|:--|
| Base discovery | Daemon/requester infrastructure plus library codecs | TID assignment, selected type versions, advertised commands, removal/restart behavior |
| Platform management | `platform-mc`, responder handlers, and Type 2 codecs | Exact numeric/state/composite PDRs, event polling, thresholds, units, and alert publication |
| BIOS | BIOS codecs, responder integration, and CLI support | Attribute tables, persistence, host integration, and deployment requirements |
| FRU | FRU codecs and daemon integration | Record Set mapping and product-specific/OEM fields |
| Firmware Update UA | `fw-update` requester workflow | Packages, device compatibility, transfer concurrency, activation, cancellation, and post-reset recovery |
| Firmware Device | Separate `libpldm` FD state machine | Platform callback/storage integration; not automatically the BMC daemon's role |
| SMBIOS/RDE/File Transfer | Evaluate the corresponding library and provider modules | No full product support claim from a type enum, header, CLI, or OEM file-I/O implementation alone |

Avoid undifferentiated checkmarks for "supports Type 2" or "supports Type 5." Record requester, responder, codec, and platform-policy support separately, with command/PDR coverage and the tested device firmware.

The [Redfish and bmcweb integration](#redfish-and-bmcweb-integration) section describes the generic architecture and transaction flows. See [bmcweb](https://github.com/openbmc/bmcweb) for the management API implementation. The implementation coverage above must be qualified separately for each deployment.

#### Merged design updates since 2026-10-24

These changes are in the refreshed `master` baseline, so they are not outstanding work in the active inventory.

| Area | Current behavior | Remaining boundary |
|:--|:--|:--|
| Terminus naming | [87275](https://gerrit.openbmc.org/c/openbmc/pldm/+/87275) appends the overall entity's instance number to its auxiliary name, distinguishing instances that share a name. | Consumers of derived inventory paths must account for the naming change; a display name is still not an authenticated identity. |
| Sensor units and polling | [92068](https://gerrit.openbmc.org/c/openbmc/pldm/+/92068) accepts the bits base unit through the metric interface under `/xyz/openbmc_project/metric/bytes/`. [95855](https://gerrit.openbmc.org/c/openbmc/pldm/+/95855), [95856](https://gerrit.openbmc.org/c/openbmc/pldm/+/95856), and [95857](https://gerrit.openbmc.org/c/openbmc/pldm/+/95857) correct null-timer bookkeeping and streamline terminus/polling lookups. | The bits metric path is the implementation's namespace, not a claim of automatic Redfish exposure or unit conversion; bmcweb support remains separate. |
| Update discovery and object lifetime | [94194](https://gerrit.openbmc.org/c/openbmc/pldm/+/94194) snapshots component info by value so endpoint removal cannot invalidate an updater's reference. [96231](https://gerrit.openbmc.org/c/openbmc/pldm/+/96231) retains parent-device descriptors on downstream-query timeout. | These changes protect in-flight metadata and package matching; they do not establish complete rediscovery or reset recovery. |
| Partially discovered update targets | [94276](https://gerrit.openbmc.org/c/openbmc/pldm/+/94276) skips matched endpoints with missing/empty component info, excludes them from transfer counts, and allows healthy targets to proceed. Any skipped target makes the overall update fail; all targets skipped makes the activation invalid. | Do not report the package successful merely because the remaining devices completed. |
| Update events | [94762](https://gerrit.openbmc.org/c/openbmc/pldm/+/94762) emits `xyz.openbmc_project.Software.Update` events with firmware-inventory target and image identifiers for the single-device/component `ItemUpdateManager` path, enabling phosphor-logging's Redfish Update registry mapping. | Bundled-update and per-component reporting remain open in [96249](https://gerrit.openbmc.org/c/openbmc/pldm/+/96249) and [96248](https://gerrit.openbmc.org/c/openbmc/pldm/+/96248); the merged change does not cover every update path. |
| Requester cancellation | [96364](https://gerrit.openbmc.org/c/openbmc/pldm/+/96364) (merged 2026-10-30) makes `unregisterRequest` erase from the endpoint queue it searched, instead of a copy; erasing with an iterator from the copy could crash the daemon when a queued request was cancelled. A unit test checks that the following request is preserved. | This fixes a crash path only. Completing queued and active requests on endpoint cancellation and dropping stale discovery work remain open in [95349](https://gerrit.openbmc.org/c/openbmc/pldm/+/95349) and [95350](https://gerrit.openbmc.org/c/openbmc/pldm/+/95350). |
| Activation diagnostics | [96235](https://gerrit.openbmc.org/c/openbmc/pldm/+/96235) adds `pldmtool` strings for self-contained activation failures. | The matching library decoder change [96234](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96234) is still open; CLI labels alone do not deliver end-to-end support. |

## Review Inventory

**Snapshot: 2026-11-09 (UTC).** OpenBMC uses Gerrit, not GitHub mirror PRs, as its review queue. The complete project queues contain **226 open `pldm` changes** (51 marked WIP) and **85 open `libpldm` changes** (20 marked WIP). Since the 2026-10-29 snapshot of 217 and 79: in `pldm`, 96364 merged, 92175, 96185 and 96199 were abandoned, 12 changes were added, and 92352 and 93850 were marked WIP; in `libpldm`, 96571 merged (plus two documentation changes), and six changes were added (96533, 96556, 96557, 96572, 96657, 96693). The expandable tables include older still-open proposals as well as new work; age, `NEW` status, or a non-WIP flag does not imply approval, applicability, or merge readiness. Subjects and the *Gap addressed* column summarize each change's commit message: proposed intent, not verified behavior. Merged changes are incorporated into the design sections above; closed/abandoned changes are not active implementation work.

### Integration work to track

| Area | Active work | Dependency or distinction |
|:--|:--|:--|
| Update completion and recovery | `pldm` [96365](https://gerrit.openbmc.org/c/openbmc/pldm/+/96365) post-apply `GetStatus`, [96366](https://gerrit.openbmc.org/c/openbmc/pldm/+/96366) self-contained activation, [96367](https://gerrit.openbmc.org/c/openbmc/pldm/+/96367) inventory refresh, [96290](https://gerrit.openbmc.org/c/openbmc/pldm/+/96290) watchdog handling | Keep transfer, apply, activation, and observed active-version success separate. |
| State/numeric control | `pldm` [93308](https://gerrit.openbmc.org/c/openbmc/pldm/+/93308) state-sensor polling, [96159](https://gerrit.openbmc.org/c/openbmc/pldm/+/96159)/[96160](https://gerrit.openbmc.org/c/openbmc/pldm/+/96160) numeric effecters; `libpldm` state-sensor/effecter codec and API-stabilization series | New codecs alone do not create D-Bus resources or polling/control workflows. |
| File Transfer and RDE | `pldm` [82471](https://gerrit.openbmc.org/c/openbmc/pldm/+/82471) File Transfer commands and [96501](https://gerrit.openbmc.org/c/openbmc/pldm/+/96501) socket handling; `libpldm` [93685](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93685) File Device, [91179](https://gerrit.openbmc.org/c/openbmc/libpldm/+/91179) transfer negotiation, and the RDE codec series | Type 7, Base multipart support, and Type 6 RDE are separate capabilities; none implies a complete management service. |
| Downstream device update tooling | `pldm` `pldmtool` series [96549](https://gerrit.openbmc.org/c/openbmc/pldm/+/96549) QueryDownstreamDevices, [96550](https://gerrit.openbmc.org/c/openbmc/pldm/+/96550) QueryDownstreamIdentifiers, [96551](https://gerrit.openbmc.org/c/openbmc/pldm/+/96551) GetDownstreamFirmwareParameters, [96555](https://gerrit.openbmc.org/c/openbmc/pldm/+/96555) RequestDownstreamDeviceUpdate; `libpldm` [96557](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96557) API stabilization, [96533](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96533) response lengths, [96556](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96556) reserved-flag rejection | 96555 depends on 96557. CLI commands aid inspection; they do not make the daemon Update Agent drive downstream updates. |
| Peer-input bounds checking | `pldm` [96580](https://gerrit.openbmc.org/c/openbmc/pldm/+/96580) FRU TLV and [96807](https://gerrit.openbmc.org/c/openbmc/pldm/+/96807) PDR size in `platform-mc`; [96616](https://gerrit.openbmc.org/c/openbmc/pldm/+/96616) and [96706](https://gerrit.openbmc.org/c/openbmc/pldm/+/96706) `pldmtool` PDR printers | The `platform-mc` changes harden the daemon against malformed terminus data; the `pldmtool` changes affect diagnostics only. |
| Endpoint lifecycle and transport identity | `pldm` [95350](https://gerrit.openbmc.org/c/openbmc/pldm/+/95350) stale discovery cleanup, [95349](https://gerrit.openbmc.org/c/openbmc/pldm/+/95349) queued-request cancellation (the merged 96364 fixes only the erase crash), [85952](https://gerrit.openbmc.org/c/openbmc/pldm/+/85952) network IDs, [86776](https://gerrit.openbmc.org/c/openbmc/pldm/+/86776) UUID deduplication | Verify the selected transport backend and network-qualified endpoint mapping; open changes are not deployed fixes. |

### Complete OpenBMC Gerrit queues

Subjects are summarized; vendor-specific OEM labels are generalized where appropriate. Change links identify the original proposals.

<details markdown="1">
<summary>All 226 open openbmc/pldm changes, including WIP (2026-11-09 snapshot)</summary>

| Change | Subject | Updated (UTC) | Review state | Gap addressed |
|---|---|---|---|---|
| [94460](https://gerrit.openbmc.org/c/openbmc/pldm/+/94460) | common: move PDR range field helper to utils | 2026-11-09 03:54 | NEW | Move the PDR range-field decoder to common utils with tests. |
| [94402](https://gerrit.openbmc.org/c/openbmc/pldm/+/94402) | platform-mc: use the shared getSensorDataValue | 2026-11-09 03:39 | NEW | Use the shared sensor-value helper in platform-mc to prevent divergent copies. |
| [94403](https://gerrit.openbmc.org/c/openbmc/pldm/+/94403) | pldmtool: use the shared getSensorDataValue | 2026-11-09 03:39 | NEW | Use the shared sensor-value helper in pldmtool. |
| [94462](https://gerrit.openbmc.org/c/openbmc/pldm/+/94462) | pldmtool: use shared PDR range field helper | 2026-11-09 03:37 | NEW | Use the shared PDR range-field helper in pldmtool, fixing REAL32 and signed output. |
| [94401](https://gerrit.openbmc.org/c/openbmc/pldm/+/94401) | common/utils: add getSensorDataValue helper | 2026-11-09 03:32 | NEW | Add a shared helper for decoding numeric sensor data values. |
| [96903](https://gerrit.openbmc.org/c/openbmc/pldm/+/96903) | oem-ibm: Add powerstate effecters for pcieslots | 2026-11-06 17:33 | NEW | Add IBM OEM powerstate effecters for PCIe slots. |
| [96072](https://gerrit.openbmc.org/c/openbmc/pldm/+/96072) | oem-meta: validate Meta event size and offset before parsing | 2026-11-06 09:23 | NEW | Validate Meta OEM event size, offset, and table indices before parsing. |
| [91908](https://gerrit.openbmc.org/c/openbmc/pldm/+/91908) | fw-update: add UpdateManager error-path unit tests | 2026-11-06 09:22 | NEW | Add UpdateManager error-path unit tests. |
| [96160](https://gerrit.openbmc.org/c/openbmc/pldm/+/96160) | platform-mc: Read numeric effecter values while polling | 2026-11-06 08:47 | NEW | Read numeric effecter values during polling so D-Bus reflects initial effecter state. |
| [96159](https://gerrit.openbmc.org/c/openbmc/pldm/+/96159) | platform-mc: Create numeric effecters from PDRs | 2026-11-06 08:40 | NEW | Create numeric effecter D-Bus objects under /xyz/openbmc_project/control from PDRs. |
| [96158](https://gerrit.openbmc.org/c/openbmc/pldm/+/96158) | platform-mc: Parse effecter auxiliary names PDRs | 2026-11-06 08:30 | NEW | Parse Effecter Auxiliary Names PDRs to name numeric effecters. |
| [96658](https://gerrit.openbmc.org/c/openbmc/pldm/+/96658) | common: Add a helper to convert PDR names to UTF-8 | 2026-11-06 08:29 | NEW | Add a common helper converting UTF-16BE PDR names to UTF-8. |
| [96547](https://gerrit.openbmc.org/c/openbmc/pldm/+/96547) | oem-ibm: use lg2 logging instead of std::cout/cerr | 2026-11-06 08:08 | NEW | Replace std::cout/cerr with lg2 logging in IBM OEM code; no functional change. |
| [95014](https://gerrit.openbmc.org/c/openbmc/pldm/+/95014) | pldmd: validate message length before parsing PLDM header | 2026-11-06 08:00 | NEW | Validate received length before parsing the PLDM header (out-of-bounds read). |
| [95787](https://gerrit.openbmc.org/c/openbmc/pldm/+/95787) | host-bmc: fix OOB read in setHostSensorState | 2026-11-06 07:57 | NEW | Bounds-check host-provided sensor offsets for all composite sizes (out-of-bounds read). |
| [96807](https://gerrit.openbmc.org/c/openbmc/pldm/+/96807) | platform-mc: Validate PDR size before parsing | 2026-11-06 07:25 | NEW | Skip PDR records smaller than a PDR header before parsing them. |
| [96860](https://gerrit.openbmc.org/c/openbmc/pldm/+/96860) | tools: fw-update: put IANA descriptor first in example metadata | 2026-11-06 06:06 | NEW | Put the IANA descriptor first in the example fw-update metadata, as libpldm now requires. |
| [96797](https://gerrit.openbmc.org/c/openbmc/pldm/+/96797) | oem-meta: santabarbara: add new event logs for Arke MMC | 2026-11-06 05:06 | NEW | Add Santa Barbara OEM event logs for Arke clock and MFIO faults. |
| [94533](https://gerrit.openbmc.org/c/openbmc/pldm/+/94533) | fw-update: map the StartUpdate image instead of copying it | 2026-11-05 20:01 | NEW | Map the update image instead of keeping two in-memory package copies. |
| [95476](https://gerrit.openbmc.org/c/openbmc/pldm/+/95476) | libpldmresponder: add StateSensorHandler error-path test coverage | 2026-11-05 02:50 | NEW | Add StateSensorHandler error-path tests. |
| [96206](https://gerrit.openbmc.org/c/openbmc/pldm/+/96206) | host-bmc: guard variant mismatch in sensor compare | 2026-11-05 02:48 | NEW | Avoid an exception when a D-Bus property type differs from the configured type. |
| [94552](https://gerrit.openbmc.org/c/openbmc/pldm/+/94552) | platform-mc:cper: submit events for processing | 2026-11-05 00:20 | NEW | Forward CPER payloads from platform events to the CPER processing service. |
| [93497](https://gerrit.openbmc.org/c/openbmc/pldm/+/93497) | platform-mc: Add configured_by association to EM config path | 2026-11-04 22:08 | NEW | Link terminus inventory objects to their Entity Manager configuration with a configured_by association. |
| [96503](https://gerrit.openbmc.org/c/openbmc/pldm/+/96503) | tools: Reorder firmware example descriptors | 2026-11-04 15:48 | NEW | Put the vendor descriptor first in examples, as DSP0267 requires with vendor-defined descriptors. |
| [93776](https://gerrit.openbmc.org/c/openbmc/pldm/+/93776) | pldmtool: fru: print OEM fields on non-IBM builds | 2026-11-04 05:28 | NEW | Print OEM FRU fields in pldmtool on non-IBM builds. |
| [93800](https://gerrit.openbmc.org/c/openbmc/pldm/+/93800) | fw-update: wait for manual activation | 2026-11-04 04:31 | NEW | Report Staged instead of Active when firmware needs manual activation. |
| [93773](https://gerrit.openbmc.org/c/openbmc/pldm/+/93773) | pldmtool: fru: decode Manufacture Date timestamp104 | 2026-11-04 04:30 | NEW | Decode the FRU Manufacture Date timestamp in pldmtool instead of printing TODO. |
| [96706](https://gerrit.openbmc.org/c/openbmc/pldm/+/96706) | pldmtool: bound the PDR printers that walk record data | 2026-11-03 18:06 | NEW | Bound pldmtool printers for state effecter, auxiliary-name, terminus-locator and FRU record-set PDRs against record length. |
| [93831](https://gerrit.openbmc.org/c/openbmc/pldm/+/93831) | fw-update: sort descriptors before comparing | 2026-11-03 15:16 | NEW | Compare descriptors order-independently when several share a type. |
| [93095](https://gerrit.openbmc.org/c/openbmc/pldm/+/93095) | pldmtool: Add SetNumericSensorEnable command | 2026-11-03 09:58 | NEW | Add a pldmtool SetNumericSensorEnable command. |
| [93835](https://gerrit.openbmc.org/c/openbmc/pldm/+/93835) | fw-update: support package format revisions up to 1.3.0 | 2026-11-03 08:21 | NEW / WIP | Accept firmware packages up to format revision 1.3.0 by raising the libpldm++ parser pin. |
| [93833](https://gerrit.openbmc.org/c/openbmc/pldm/+/93833) | fw-update: hold component images as spans | 2026-11-03 08:21 | NEW / WIP | Hold component images as spans from libpldm++ instead of recomputing offsets. |
| [93834](https://gerrit.openbmc.org/c/openbmc/pldm/+/93834) | fw-update: restore component image validation | 2026-11-03 08:20 | NEW / WIP | Restore zero-size and comparison-stamp validation lost with the libpldm iterators. |
| [93498](https://gerrit.openbmc.org/c/openbmc/pldm/+/93498) | platform-mc: Update TerminusName logic to improve distinguishability | 2026-11-03 07:45 | NEW | Prefix terminus names with the Entity Manager name to distinguish identical devices. |
| [92158](https://gerrit.openbmc.org/c/openbmc/pldm/+/92158) | host-bmc: isolate temporary PDR state per fetch cycle | 2026-11-03 06:47 | NEW | Clear temporary host-PDR state per fetch cycle so failed fetches cannot leak stale records. |
| [85434](https://gerrit.openbmc.org/c/openbmc/pldm/+/85434) | platform-mc: Add a class for numeric effecters | 2026-11-02 14:29 | NEW | Add a numeric-effecter class implementing Get/Set value and enable commands with unit conversion. |
| [85852](https://gerrit.openbmc.org/c/openbmc/pldm/+/85852) | platform-mc: Implement the power cap D-Bus interface | 2026-11-02 14:29 | NEW | Expose watt-unit numeric effecters through the Control.Power.Cap interface. |
| [93532](https://gerrit.openbmc.org/c/openbmc/pldm/+/93532) | fw-update: advance components in one place | 2026-11-02 08:59 | NEW | Consolidate component-advance logic shared by decline, ApplyComplete, and cancel handlers. |
| [96616](https://gerrit.openbmc.org/c/openbmc/pldm/+/96616) | pldmtool: bound entity association PDR parsing | 2026-10-31 20:53 | NEW | Bound pldmtool entity-association PDR parsing against record length. |
| [96580](https://gerrit.openbmc.org/c/openbmc/pldm/+/96580) | platform-mc: bounds-check FRU TLV parsing | 2026-10-31 00:18 | NEW | Bounds-check FRU record TLV parsing in platform-mc. |
| [85039](https://gerrit.openbmc.org/c/openbmc/pldm/+/85039) | platform-mc: create entity D-Bus objects | 2026-10-30 11:35 | NEW | Create one D-Bus object per entity recorded in Entity Association PDRs. |
| [96366](https://gerrit.openbmc.org/c/openbmc/pldm/+/96366) | fw-update: support self-contained activation | 2026-10-30 10:26 | NEW | Support self-contained activation and Immediate apply time from component capabilities. |
| [94885](https://gerrit.openbmc.org/c/openbmc/pldm/+/94885) | pldmtool: Add SetStateEffecterEnables command | 2026-10-30 09:59 | NEW | Add a pldmtool SetStateEffecterEnables command. |
| [96555](https://gerrit.openbmc.org/c/openbmc/pldm/+/96555) | pldmtool: add RequestDownstreamDeviceUpdate | 2026-10-30 09:56 | NEW | Add pldmtool RequestDownstreamDeviceUpdate; depends on libpldm 96557. |
| [93646](https://gerrit.openbmc.org/c/openbmc/pldm/+/93646) | platform-mc: add the performance state set | 2026-10-30 07:53 | NEW | Reflect performance state-set sensors as Throttled and Degraded properties. |
| [93603](https://gerrit.openbmc.org/c/openbmc/pldm/+/93603) | platform-mc: add the presence state set interface | 2026-10-30 07:45 | NEW | Reflect presence state-set sensors on Inventory.Item Present. |
| [93604](https://gerrit.openbmc.org/c/openbmc/pldm/+/93604) | platform-mc: add the link state set interface | 2026-10-30 07:43 | NEW | Reflect link state-set sensors on Inventory.Connector.Port LinkStatus. |
| [92407](https://gerrit.openbmc.org/c/openbmc/pldm/+/92407) | fw-update: add association definitions to item update manager | 2026-10-30 07:41 | NEW | Add association definitions to the item update manager per the code-update design. |
| [94243](https://gerrit.openbmc.org/c/openbmc/pldm/+/94243) | platform-mc: separate the Board fallback from entity creation | 2026-10-30 07:26 | NEW | Separate the Board fallback from entity creation so entity objects can recognize types without an inventory interface. |
| [96550](https://gerrit.openbmc.org/c/openbmc/pldm/+/96550) | pldmtool: add QueryDownstreamIdentifiers | 2026-10-30 06:59 | NEW | Add pldmtool QueryDownstreamIdentifiers, including multipart response assembly. |
| [96549](https://gerrit.openbmc.org/c/openbmc/pldm/+/96549) | pldmtool: add QueryDownstreamDevices | 2026-10-30 06:44 | NEW | Add pldmtool QueryDownstreamDevices. |
| [96551](https://gerrit.openbmc.org/c/openbmc/pldm/+/96551) | pldmtool: add GetDownstreamFirmwareParameters | 2026-10-30 06:36 | NEW | Add pldmtool GetDownstreamFirmwareParameters. |
| [92352](https://gerrit.openbmc.org/c/openbmc/pldm/+/92352) | migrate to libpldm++ PackageParser | 2026-10-30 03:42 | NEW / WIP | Migrate package parsing to the libpldm++ PackageParser. |
| [93307](https://gerrit.openbmc.org/c/openbmc/pldm/+/93307) | platform-mc: add network entity types | 2026-10-30 03:36 | NEW | Expose network controller, OSFP, and related network entity types on entity objects. |
| [85050](https://gerrit.openbmc.org/c/openbmc/pldm/+/85050) | platform-mc: add the health state set interface | 2026-10-30 03:36 | NEW | Reflect health state-set sensors on OperationalStatus Functional. |
| [95351](https://gerrit.openbmc.org/c/openbmc/pldm/+/95351) | platform-mc: share D-Bus interfaces of state sets | 2026-10-30 03:33 | NEW | Share D-Bus interfaces between state sets so two sets on one interface do not collide. |
| [85040](https://gerrit.openbmc.org/c/openbmc/pldm/+/85040) | platform-mc: enable state sensors on entities | 2026-10-30 03:31 | NEW | Parse State Sensor PDRs and bind component sensors to entity D-Bus interfaces. |
| [93308](https://gerrit.openbmc.org/c/openbmc/pldm/+/93308) | platform-mc: enable and poll state sensors | 2026-10-30 03:08 | NEW | Enable state sensors that request it and poll their present state. |
| [94534](https://gerrit.openbmc.org/c/openbmc/pldm/+/94534) | fw-update: drop responses for a released DeviceUpdater | 2026-10-29 18:12 | NEW | Drop late responses addressed to a released DeviceUpdater. |
| [96249](https://gerrit.openbmc.org/c/openbmc/pldm/+/96249) | fw-update: report events for bundled updates | 2026-10-29 17:25 | NEW | Report Software.Update events for bundled package updates. |
| [92387](https://gerrit.openbmc.org/c/openbmc/pldm/+/92387) | fw-update: fix name conflict | 2026-10-29 15:11 | NEW | Resolve namespace and type-name conflicts with the libpldm++ package parser. |
| [93850](https://gerrit.openbmc.org/c/openbmc/pldm/+/93850) | fw-update: simplify package parsing flow | 2026-10-29 14:31 | NEW / WIP | Simplify the package-parsing call flow after the libpldm++ migration. |
| [96507](https://gerrit.openbmc.org/c/openbmc/pldm/+/96507) | tools: Drop invalid example reference manifests | 2026-10-29 11:31 | NEW | Remove example reference manifests that lack the DSP0267-required header. |
| [96506](https://gerrit.openbmc.org/c/openbmc/pldm/+/96506) | tools: Stop advertising unsupported opaque data | 2026-10-29 11:22 | NEW | Stop the package-creator examples advertising opaque data that is never serialized. |
| [96508](https://gerrit.openbmc.org/c/openbmc/pldm/+/96508) | tools: Align unused example comparison stamps | 2026-10-29 11:21 | NEW | Use the recommended 0xFFFFFFFF comparison stamp where examples do not use stamps. |
| [96504](https://gerrit.openbmc.org/c/openbmc/pldm/+/96504) | tools: Fix v1.0 example component classification | 2026-10-29 11:21 | NEW | Replace an unassigned component classification in the v1.0 example with Software Bundle. |
| [96509](https://gerrit.openbmc.org/c/openbmc/pldm/+/96509) | tools: Drop unused downstream version strings | 2026-10-29 11:21 | NEW | Drop downstream version strings that DSP0267 requires to be absent in the examples. |
| [96505](https://gerrit.openbmc.org/c/openbmc/pldm/+/96505) | tools: Fix downstream example image mappings | 2026-10-29 11:19 | NEW | Fix example downstream image mappings to one image per device with 0xFFFF identifiers. |
| [96501](https://gerrit.openbmc.org/c/openbmc/pldm/+/96501) | platform-mc: harden PLDM file transfer socket handling | 2026-10-29 10:00 | NEW | Harden file-transfer socket writes (FD_SETSIZE, partial writes, SIGPIPE, task errors). |
| [96500](https://gerrit.openbmc.org/c/openbmc/pldm/+/96500) | oem: arm: run internal crashlog transfer on event thread | 2026-10-29 09:54 | NEW | Run Arm crashlog transfers on pldmd's event thread to avoid races with discovery and timers. |
| [96167](https://gerrit.openbmc.org/c/openbmc/pldm/+/96167) | oem: arm: accept events from indexed PHX termini | 2026-10-29 09:47 | NEW | Accept Arm OEM events from indexed PHX termini (PHX0, PHX-1, and similar). |
| [93724](https://gerrit.openbmc.org/c/openbmc/pldm/+/93724) | oem: arm: collect crashlog files as a system dump | 2026-10-29 09:40 | NEW | Collect Arm OEM crashlog files over PLDM File Transfer into a system dump. |
| [93723](https://gerrit.openbmc.org/c/openbmc/pldm/+/93723) | oem: arm: parse PLDM Device File state events | 2026-10-29 09:40 | NEW | Decode Arm OEM Device File state events used as crashlog-ready notifications. |
| [94274](https://gerrit.openbmc.org/c/openbmc/pldm/+/94274) | pldmtool: add SetStateSensorEnables command | 2026-10-29 08:44 | NEW | Add a pldmtool SetStateSensorEnables command. |
| [93507](https://gerrit.openbmc.org/c/openbmc/pldm/+/93507) | platform-mc: Fix terminus name lookup | 2026-10-29 08:00 | NEW | Find the terminus entity correctly when a SYSTEM container holds multiple termini. |
| [86228](https://gerrit.openbmc.org/c/openbmc/pldm/+/86228) | terminus: replace inventory and sensor configuration | 2026-10-29 03:09 | NEW | Use Entity Manager configuration for inventory and sensor names when devices lack auxiliary names. |
| [96401](https://gerrit.openbmc.org/c/openbmc/pldm/+/96401) | platform-mc: Skip FRU data based on DiscoverFRU property | 2026-10-28 15:32 | NEW / WIP | Skip PLDM FRU publication when configuration says another service owns device inventory. |
| [84672](https://gerrit.openbmc.org/c/openbmc/pldm/+/84672) | pldmtool: Add 64-bit numeric sensor support | 2026-10-28 14:45 | NEW | Support 64-bit numeric sensor readings and PDR fields in pldmtool. |
| [96054](https://gerrit.openbmc.org/c/openbmc/pldm/+/96054) | platform-mc: Add option to control terminus D-Bus objects | 2026-10-28 12:41 | NEW | Add a build option to disable terminus sensor and inventory D-Bus objects. |
| [88234](https://gerrit.openbmc.org/c/openbmc/pldm/+/88234) | platform-mc: Skip sensor creation based on CreateSensors property | 2026-10-28 11:05 | NEW | Skip PLDM sensor creation for termini whose sensors are owned by dbus-sensors. |
| [95033](https://gerrit.openbmc.org/c/openbmc/pldm/+/95033) | oem-ibm: pldm-create-phyp-security service | 2026-10-28 08:37 | NEW | Fix the IBM pldm-create-phyp-security unit's invalid condition key. |
| [95908](https://gerrit.openbmc.org/c/openbmc/pldm/+/95908) | fw-update: retry QueryDeviceIdentifiers on completion code failure | 2026-10-28 07:42 | NEW | Retry QueryDeviceIdentifiers on error completion codes, not only on timeout. |
| [93531](https://gerrit.openbmc.org/c/openbmc/pldm/+/93531) | fw-update: track per-component update status until activation | 2026-10-28 07:30 | NEW | Track per-component update status accurately until activation. |
| [92595](https://gerrit.openbmc.org/c/openbmc/pldm/+/92595) | fw-update: support ForceUpdate and skip identical components | 2026-10-28 07:29 | NEW | Treat identical-stamp declines as skipped, and add ForceUpdate to override them. |
| [95350](https://gerrit.openbmc.org/c/openbmc/pldm/+/95350) | platform-mc: drop stale discovery work on endpoint removal | 2026-10-28 03:00 | NEW | Drop stale discovery work and cancel requests when MCTP endpoints are removed. |
| [92797](https://gerrit.openbmc.org/c/openbmc/pldm/+/92797) | fw-update: Fix redundant inventory entries for single-component FDs | 2026-10-28 02:07 | NEW | Remove duplicate firmware inventory entries for single-component devices. |
| [96367](https://gerrit.openbmc.org/c/openbmc/pldm/+/96367) | fw-update: refresh inventory after updates | 2026-10-27 23:52 | NEW | Refresh firmware inventory versions after aggregate updates, including failures. |
| [96365](https://gerrit.openbmc.org/c/openbmc/pldm/+/96365) | fw-update: check GetStatus after component apply | 2026-10-27 23:46 | NEW | Check GetStatus after each component apply before advancing or activating. |
| [95942](https://gerrit.openbmc.org/c/openbmc/pldm/+/95942) | fw-update: validate applicable component indices against component count | 2026-10-27 15:31 | NEW | Reject package ApplicableComponents bits beyond the component count (crafted-package hardening). |
| [96340](https://gerrit.openbmc.org/c/openbmc/pldm/+/96340) | platform-mc: Remove numeric effecter value caching | 2026-10-27 13:56 | NEW | Stop caching the first numeric effecter update so it is actually sent to the terminus. |
| [96290](https://gerrit.openbmc.org/c/openbmc/pldm/+/96290) | fw-update: keep watchdog on malformed completion | 2026-10-26 19:36 | NEW | Keep the update watchdog running when a TransferComplete request is malformed. |
| [96248](https://gerrit.openbmc.org/c/openbmc/pldm/+/96248) | fw-update: report events per component | 2026-10-26 09:49 | NEW | Report Software.Update events per component with component versions. |
| [96247](https://gerrit.openbmc.org/c/openbmc/pldm/+/96247) | fw-update: honor component update targets | 2026-10-26 09:38 | NEW | Limit a component StartUpdate to the targeted component. |
| [96232](https://gerrit.openbmc.org/c/openbmc/pldm/+/96232) | fw-update: exclude padding from transfer progress | 2026-10-26 08:42 | NEW | Exclude padding bytes from transfer progress so progress cannot exceed component size. |
| [90018](https://gerrit.openbmc.org/c/openbmc/pldm/+/90018) | terminus: support firmware parameter refresh | 2026-10-26 05:42 | NEW | Refresh firmware parameters for existing endpoints without rerunning endpoint discovery. |
| [96186](https://gerrit.openbmc.org/c/openbmc/pldm/+/96186) | oem/ibm: validate the LID header read and the header-size subtraction | 2026-10-22 18:40 | NEW | Validate IBM LID header reads and size subtraction for truncated files. |
| [91864](https://gerrit.openbmc.org/c/openbmc/pldm/+/91864) | platform-mc: add helper to get terminus name | 2026-10-22 10:19 | NEW | Add a helper that maps an event TID to its terminus name for OEM handlers. |
| [83782](https://gerrit.openbmc.org/c/openbmc/pldm/+/83782) | platform-mc: Receive File Size Monitoring sensor from entity info | 2026-10-22 09:48 | NEW | Associate File Size Monitoring sensors with their File PDR entity (DSP0242). |
| [91246](https://gerrit.openbmc.org/c/openbmc/pldm/+/91246) | pldmtool: Add pldm file parsing | 2026-10-22 09:47 | NEW | Add pldmtool commands to parse and read PLDM files. |
| [82471](https://gerrit.openbmc.org/c/openbmc/pldm/+/82471) | platform-mc: Support PLDM File Transfer commands | 2026-10-22 09:47 | NEW | Implement PLDM File Transfer commands (DfOpen, DfClose, MultipartReceive, and related). |
| [82342](https://gerrit.openbmc.org/c/openbmc/pldm/+/82342) | platform-mc: Parse File Descriptor PDR | 2026-10-22 09:46 | NEW | Parse File Descriptor PDRs into a per-terminus file hierarchy. |
| [83780](https://gerrit.openbmc.org/c/openbmc/pldm/+/83780) | platform-mc: NumericSensor: Support File Size Monitoring sensors | 2026-10-22 09:46 | NEW | Create internal File Size Monitoring numeric sensors without D-Bus objects. |
| [93722](https://gerrit.openbmc.org/c/openbmc/pldm/+/93722) | platform-mc: Fix file transfer FD lifetime | 2026-10-22 09:46 | NEW | Fix file-transfer descriptor ownership so the caller's socket is not closed early. |
| [93721](https://gerrit.openbmc.org/c/openbmc/pldm/+/93721) | platform-mc: Increase file transfer socket wait tolerance | 2026-10-22 09:46 | NEW | Tolerate brief socket back-pressure during large file transfers. |
| [87818](https://gerrit.openbmc.org/c/openbmc/pldm/+/87818) | platform-mc: NumericSensor: Introduce non-DBus implementation | 2026-10-22 09:46 | NEW | Allow numeric sensors without a D-Bus representation for units D-Bus cannot model. |
| [93720](https://gerrit.openbmc.org/c/openbmc/pldm/+/93720) | platform-mc: Expose internal PLDM file transfer API | 2026-10-22 09:46 | NEW | Expose an internal file-transfer start API used by OEM collectors. |
| [87817](https://gerrit.openbmc.org/c/openbmc/pldm/+/87817) | platform-mc: NumericSensor: Remove useMetricInterface member | 2026-10-22 09:46 | NEW | Remove the redundant useMetricInterface flag from NumericSensor. |
| [87816](https://gerrit.openbmc.org/c/openbmc/pldm/+/87816) | platform-mc: NumericSensor: Don't update thresholds for metric objects | 2026-10-22 09:44 | NEW | Skip threshold checks for metric objects, which have no threshold interfaces. |
| [82472](https://gerrit.openbmc.org/c/openbmc/pldm/+/82472) | platform-mc: Create File Descriptor class | 2026-10-22 09:44 | NEW | Represent File Descriptor PDRs on D-Bus with the PLDM.File interface. |
| [91115](https://gerrit.openbmc.org/c/openbmc/pldm/+/91115) | oem: arm: handle boot progress sensor events | 2026-10-22 09:43 | NEW | Handle Arm PHX boot-progress sensor events as POST codes. |
| [93890](https://gerrit.openbmc.org/c/openbmc/pldm/+/93890) | pldmtool: add file descriptor pdr parsing | 2026-10-22 04:39 | NEW | Parse File Descriptor PDRs in pldmtool. |
| [86624](https://gerrit.openbmc.org/c/openbmc/pldm/+/86624) | pldmtool: Add mctp network flag in pldmtool | 2026-10-22 04:39 | NEW | Add an MCTP network flag to pldmtool for multi-network systems. |
| [90954](https://gerrit.openbmc.org/c/openbmc/pldm/+/90954) | fw-update: dynamically allocate SelfContainedActivationRequest | 2026-10-22 04:39 | NEW | Request self-contained activation only for components that support it. |
| [86776](https://gerrit.openbmc.org/c/openbmc/pldm/+/86776) | mctp-discovery: af-mctp: use UUID to prevent duplicate terminus | 2026-10-22 04:39 | NEW | Use endpoint UUID to avoid duplicate termini for one device on several networks. |
| [85952](https://gerrit.openbmc.org/c/openbmc/pldm/+/85952) | mctp-discovery: af-mctp: add support for Network ID | 2026-10-22 04:39 | NEW | Support multiple MCTP networks in AF_MCTP mode with dynamic TID-to-(network, EID) mapping. |
| [91754](https://gerrit.openbmc.org/c/openbmc/pldm/+/91754) | requester: split error handling in searchConfigurationFor | 2026-10-21 15:59 | NEW | Separate error handling for the two D-Bus calls in configuration lookup. |
| [95763](https://gerrit.openbmc.org/c/openbmc/pldm/+/95763) | pldmtool: fix crash on non-utf8 strings in DisplayInJson | 2026-10-21 10:11 | NEW | Prevent pldmtool crashes on non-UTF-8 strings in JSON output. |
| [95349](https://gerrit.openbmc.org/c/openbmc/pldm/+/95349) | requester: complete queued requests on endpoint cancellation | 2026-10-21 09:23 | NEW | Complete queued and active requests when an endpoint is cancelled. |
| [94449](https://gerrit.openbmc.org/c/openbmc/pldm/+/94449) | oem: forward inventory JSON received via OEM event | 2026-10-20 05:48 | NEW | Forward vendor OEM-event inventory JSON to the owning inventory service. |
| [91785](https://gerrit.openbmc.org/c/openbmc/pldm/+/91785) | host-bmc: use decoder in listenSensorEvent | 2026-10-20 04:17 | NEW / WIP | Use the libpldm State Sensor PDR decoder in host sensor event listening. |
| [91784](https://gerrit.openbmc.org/c/openbmc/pldm/+/91784) | common/utils: use decoder in sensor ID lookups | 2026-10-20 04:16 | NEW / WIP | Use the libpldm State Sensor PDR decoder in sensor-ID lookups. |
| [91786](https://gerrit.openbmc.org/c/openbmc/pldm/+/91786) | pldmtool: use decoder in state sensor PDR | 2026-10-20 04:15 | NEW / WIP | Use the bounds-checked State Sensor PDR decoder in pldmtool. |
| [91788](https://gerrit.openbmc.org/c/openbmc/pldm/+/91788) | host-bmc: use decoder in setHostSensorState | 2026-10-20 04:15 | NEW / WIP | Use the libpldm State Sensor PDR decoder in setHostSensorState. |
| [91787](https://gerrit.openbmc.org/c/openbmc/pldm/+/91787) | softoff: use decoder in getSensorInfo | 2026-10-20 04:15 | NEW / WIP | Use the libpldm State Sensor PDR decoder in soft power-off. |
| [93599](https://gerrit.openbmc.org/c/openbmc/pldm/+/93599) | common/utils: use decoder in findStateSensorPDR | 2026-10-20 04:15 | NEW / WIP | Use the libpldm State Sensor PDR decoder in findStateSensorPDR. |
| [93645](https://gerrit.openbmc.org/c/openbmc/pldm/+/93645) | common/utils: use decoder in findStateSensorId | 2026-10-20 04:14 | NEW / WIP | Use the libpldm State Sensor PDR decoder in findStateSensorId. |
| [85672](https://gerrit.openbmc.org/c/openbmc/pldm/+/85672) | Numeric sensors boundary values conversionFormula | 2026-10-19 09:30 | NEW | Apply the conversion formula to numeric sensor threshold boundary values. |
| [94398](https://gerrit.openbmc.org/c/openbmc/pldm/+/94398) | bios: bound string attribute value copy to its allocated size | 2026-10-19 09:27 | NEW | Fix a heap overflow when BIOS string attributes are 64 KiB or longer. |
| [94640](https://gerrit.openbmc.org/c/openbmc/pldm/+/94640) | pldmtool: add SetNumericEffecterEnable command | 2026-10-16 04:52 | NEW | Add a pldmtool SetNumericEffecterEnable command. |
| [95030](https://gerrit.openbmc.org/c/openbmc/pldm/+/95030) | pldm: bound trusted wire lengths/counts to prevent OOB reads | 2026-10-15 00:17 | NEW | Bound wire-declared counts and lengths in host PDR and BIOS paths (out-of-bounds reads). |
| [93664](https://gerrit.openbmc.org/c/openbmc/pldm/+/93664) | fw_update: stop sensor polling during update when configured | 2026-10-12 11:21 | NEW | Stop sensor polling during firmware update for devices configured to require it. |
| [85941](https://gerrit.openbmc.org/c/openbmc/pldm/+/85941) | pldmtool: Add 64-bit numeric effecter support | 2026-10-09 13:25 | NEW | Support 64-bit numeric effecters in pldmtool. |
| [85940](https://gerrit.openbmc.org/c/openbmc/pldm/+/85940) | platform-mc: Add 64-bit numeric sensor event support | 2026-10-09 12:56 | NEW | Decode 64-bit numeric sensor events. |
| [95332](https://gerrit.openbmc.org/c/openbmc/pldm/+/95332) | softoff: Create PEL before initiating BMC dump on timeout | 2026-10-09 11:27 | NEW | Create a PEL before starting a BMC dump on soft power-off timeout. |
| [93029](https://gerrit.openbmc.org/c/openbmc/pldm/+/93029) | oem-meta: Add FRB2 POST code SEL logging | 2026-10-08 08:48 | NEW / WIP | Log Meta FRB2 watchdog events with POST-code history. |
| [89509](https://gerrit.openbmc.org/c/openbmc/pldm/+/89509) | Add back sensor polling time configuration | 2026-10-06 05:25 | NEW | Restore the sensor polling-time build option used by Facebook platforms. |
| [93832](https://gerrit.openbmc.org/c/openbmc/pldm/+/93832) | fw-update: widen RequestFirmwareData offsets | 2026-10-06 03:17 | NEW / WIP | Widen RequestFirmwareData offset arithmetic to prevent 32-bit wraparound. |
| [94027](https://gerrit.openbmc.org/c/openbmc/pldm/+/94027) | Prevent PLDM crash and optimize processing | 2026-10-01 08:44 | NEW | Fix a crash during runtime cleanup and PDR processing. |
| [94852](https://gerrit.openbmc.org/c/openbmc/pldm/+/94852) | Add PLDM flight recorder data to error logs | 2026-09-30 09:04 | NEW / WIP | Add PLDM flight-recorder data to error logs. |
| [86553](https://gerrit.openbmc.org/c/openbmc/pldm/+/86553) | fw-update: add firmware inventory support | 2026-09-29 07:22 | NEW | Pull MCTP-over-USB firmware inventory from Entity Manager configuration. |
| [94746](https://gerrit.openbmc.org/c/openbmc/pldm/+/94746) | pldmd: toggle verbosity at runtime with SIGHUP | 2026-09-21 22:14 | NEW | Toggle pldmd log verbosity at runtime with SIGHUP. |
| [94654](https://gerrit.openbmc.org/c/openbmc/pldm/+/94654) | pldm: Create PLDM Sensors and Effecters for Boot Side | 2026-09-18 12:45 | NEW | Add IBM boot-side OEM sensors and effecters for host firmware. |
| [94304](https://gerrit.openbmc.org/c/openbmc/pldm/+/94304) | pldm: Sensor event ffdc improvement | 2026-09-17 05:22 | NEW | Improve FFDC tracing for out-of-range sensor event actions. |
| [94543](https://gerrit.openbmc.org/c/openbmc/pldm/+/94543) | requester: associate routed MCTP endpoints | 2026-09-15 08:39 | NEW / WIP | Associate routed MCTP endpoints described by Entity Manager. |
| [78774](https://gerrit.openbmc.org/c/openbmc/pldm/+/78774) | Add support for operator panel | 2026-09-09 06:37 | NEW | Retrieve and expose IBM operator-panel information. |
| [84380](https://gerrit.openbmc.org/c/openbmc/pldm/+/84380) | Add 64 bit effecter support | 2026-09-07 05:21 | NEW | Add 64-bit numeric effecter support. |
| [93789](https://gerrit.openbmc.org/c/openbmc/pldm/+/93789) | pldmtool: fru: add SetFruRecordTable command | 2026-09-03 15:01 | NEW | Add a pldmtool SetFruRecordTable command driven by JSON. |
| [94022](https://gerrit.openbmc.org/c/openbmc/pldm/+/94022) | platform-mc: add the memory controller entity type | 2026-09-02 04:10 | NEW / WIP | Expose memory-controller entities as Inventory.Item.Dimm objects. |
| [94102](https://gerrit.openbmc.org/c/openbmc/pldm/+/94102) | oem-ibm: add state sensors for pgood system power state for Huygens machine | 2026-08-31 08:53 | NEW | Add IBM system and chassis pgood power-state sensors. |
| [93287](https://gerrit.openbmc.org/c/openbmc/pldm/+/93287) | oem/arm: support UINT64 boot progress events | 2026-08-25 09:11 | NEW | Publish full 64-bit Arm boot-progress codes. |
| [89514](https://gerrit.openbmc.org/c/openbmc/pldm/+/89514) | Add back maximum transfer size configuration | 2026-08-25 06:28 | NEW | Restore the maximum transfer-size build option used by Facebook platforms. |
| [92343](https://gerrit.openbmc.org/c/openbmc/pldm/+/92343) | pldm: platform-mc: handle state sensor events | 2026-08-24 08:09 | NEW / WIP | Handle state sensor events with D-Bus signals and Redfish event-log entries. |
| [93236](https://gerrit.openbmc.org/c/openbmc/pldm/+/93236) | pldm: add support for reconfiguration loop notifications | 2026-08-24 05:51 | NEW | Record IBM reconfiguration-loop notifications from NewFileAvailable. |
| [93300](https://gerrit.openbmc.org/c/openbmc/pldm/+/93300) | oem-ibm: Handle get subtree failure gracefully | 2026-08-19 09:22 | NEW | Handle GetSubTree failures in the IBM chassis-off path. |
| [93649](https://gerrit.openbmc.org/c/openbmc/pldm/+/93649) | fw_update: trace the pre/post update condition flow | 2026-08-18 08:13 | NEW / WIP | Log whether pre- and post-update conditions ran and their outcome. |
| [92866](https://gerrit.openbmc.org/c/openbmc/pldm/+/92866) | utils: include EID in verbose logs from pldmd | 2026-08-17 09:07 | NEW / WIP | Include the endpoint EID in verbose message logs. |
| [93288](https://gerrit.openbmc.org/c/openbmc/pldm/+/93288) | platform-mc: use tagged numeric sensor decode | 2026-08-11 07:19 | NEW | Keep numeric sensor data types and 64-bit readings without truncation. |
| [89617](https://gerrit.openbmc.org/c/openbmc/pldm/+/89617) | platform-mc: Bounds-check Sensor Auxiliary Names PDR parsing | 2026-08-10 04:19 | NEW | Bounds-check Sensor Auxiliary Names PDR parsing from remote termini. |
| [92653](https://gerrit.openbmc.org/c/openbmc/pldm/+/92653) | oem-ibm: Consolidate PDR builder functions | 2026-07-23 07:42 | NEW / WIP | Consolidate near-identical IBM OEM PDR builder functions. |
| [88007](https://gerrit.openbmc.org/c/openbmc/pldm/+/88007) | platform-mc: Replace deprecated wstring_convert with iconv | 2026-07-14 08:14 | NEW | Replace deprecated wstring_convert with an iconv UTF-16 conversion helper. |
| [90514](https://gerrit.openbmc.org/c/openbmc/pldm/+/90514) | ibm_oem: update delete FRU VPD API name | 2026-06-30 11:25 | NEW | Follow the IBM VPD manager's DeleteFRUVPD method rename. |
| [91084](https://gerrit.openbmc.org/c/openbmc/pldm/+/91084) | oem-meta: Use specific fault names in event log | 2026-06-26 09:06 | NEW | Log specific Meta fault names instead of a generic label. |
| [91384](https://gerrit.openbmc.org/c/openbmc/pldm/+/91384) | responder: Support checking for retried requests | 2026-06-17 10:12 | NEW | Detect retried requests and replay the prior response (DSP0242 responder rules). |
| [85142](https://gerrit.openbmc.org/c/openbmc/pldm/+/85142) | oem-meta: Implement special event handling | 2026-06-11 06:06 | NEW | Log Meta CXL heartbeat, POST status, and platform-reset events. |
| [91154](https://gerrit.openbmc.org/c/openbmc/pldm/+/91154) | tools: fw-update: Add analyze subcommand | 2026-06-10 10:34 | NEW | Add an analyze subcommand to the firmware-package tool. |
| [91153](https://gerrit.openbmc.org/c/openbmc/pldm/+/91153) | tools: fw-update: Add extract subcommand | 2026-06-10 10:34 | NEW | Add an extract subcommand to the firmware-package tool. |
| [87986](https://gerrit.openbmc.org/c/openbmc/pldm/+/87986) | oem-ibm: Processor core presence support | 2026-06-05 15:30 | NEW | Add IBM processor-core presence sensors and effecters. |
| [87886](https://gerrit.openbmc.org/c/openbmc/pldm/+/87886) | oem-ibm: System specific PDR and other updates | 2026-06-05 15:29 | NEW | Add IBM Huygens power-supply, VRM, and chassis PDR updates. |
| [89400](https://gerrit.openbmc.org/c/openbmc/pldm/+/89400) | oem-ibm: New PDR support in Huygens | 2026-06-05 15:27 | NEW | Add IBM Huygens presence, pgood, and enable PDRs. |
| [80487](https://gerrit.openbmc.org/c/openbmc/pldm/+/80487) | common: Add blocking instance ID allocation | 2026-06-04 20:37 | NEW | Allow blocking instance-ID allocation with a timeout for critical paths. |
| [89879](https://gerrit.openbmc.org/c/openbmc/pldm/+/89879) | fw-update: enforce DSP0267 Sec. 12.6-12.9 phase sequencing | 2026-06-03 00:44 | NEW | Enforce DSP0267 phase sequencing for device-initiated update messages. |
| [89880](https://gerrit.openbmc.org/c/openbmc/pldm/+/89880) | fw-update: add phase-tracking test suite | 2026-06-03 00:34 | NEW | Test firmware-update phase tracking against out-of-sequence attack paths. |
| [90867](https://gerrit.openbmc.org/c/openbmc/pldm/+/90867) | platform-mc: return completionCode on terminus error response | 2026-06-02 16:28 | NEW | Return the terminus completion code instead of PLDM_SUCCESS on error responses. |
| [90126](https://gerrit.openbmc.org/c/openbmc/pldm/+/90126) | fw-update: enable both inotify and non-inotify path | 2026-05-25 06:49 | NEW | Support both inotify and non-inotify firmware-package monitoring. |
| [89989](https://gerrit.openbmc.org/c/openbmc/pldm/+/89989) | remove const from member data | 2026-05-19 14:01 | NEW | Remove const members that prevent move assignment. |
| [90311](https://gerrit.openbmc.org/c/openbmc/pldm/+/90311) | oem-ibm: Huygens eight node support | 2026-05-17 18:57 | NEW | Add IBM Huygens eight-node PDR support. |
| [89219](https://gerrit.openbmc.org/c/openbmc/pldm/+/89219) | oem-ibm: Multi node BIOS attributes support | 2026-05-17 18:56 | NEW | Add IBM Huygens multi-node BIOS attributes. |
| [87519](https://gerrit.openbmc.org/c/openbmc/pldm/+/87519) | fix cppcoreguidelines-special-member-functions | 2026-05-08 16:17 | NEW / WIP | Satisfy clang-tidy special-member-function guidelines. |
| [87835](https://gerrit.openbmc.org/c/openbmc/pldm/+/87835) | tidy: enable cppcoreguidelines-prefer-member-initializer | 2026-05-08 16:03 | NEW / WIP | Enable clang-tidy prefer-member-initializer. |
| [88403](https://gerrit.openbmc.org/c/openbmc/pldm/+/88403) | requester: refresh MCTP endpoints after host reaches running state | 2026-05-08 03:45 | NEW | Refresh I2C/I3C MCTP endpoints after the host reaches running state. |
| [78702](https://gerrit.openbmc.org/c/openbmc/pldm/+/78702) | platform-mc: Add option for discovering FRU data | 2026-05-06 09:47 | NEW / WIP | Add an option to discover terminus FRU data into inventory. |
| [89477](https://gerrit.openbmc.org/c/openbmc/pldm/+/89477) | oem: ibm: fileTable: Add lids for Huygens system | 2026-04-21 21:04 | NEW | Add IBM Huygens LID entries to the file table. |
| [88049](https://gerrit.openbmc.org/c/openbmc/pldm/+/88049) | Sanitize sensor auxiliary name | 2026-04-08 10:04 | NEW | Sanitize sensor auxiliary names that contain characters invalid in D-Bus paths. |
| [82143](https://gerrit.openbmc.org/c/openbmc/pldm/+/82143) | oem-meta: Add file IO responder for crashdump from BIC | 2026-04-08 03:42 | NEW | Handle Meta crashdump file I/O from the BIC. |
| [88272](https://gerrit.openbmc.org/c/openbmc/pldm/+/88272) | oem-meta: Add retry event deduplication for unified BIOS events | 2026-04-08 03:42 | NEW | Deduplicate retried Meta unified BIOS events and use spans for bounds safety. |
| [84388](https://gerrit.openbmc.org/c/openbmc/pldm/+/84388) | platform-mc: Make fallback terminus name optional | 2026-03-12 08:06 | NEW / WIP | Make the Terminus_{tid} fallback name optional. |
| [83864](https://gerrit.openbmc.org/c/openbmc/pldm/+/83864) | fru: Function to add the individual FRU Record | 2025-12-15 06:41 | NEW / WIP | Add FRU records and related PDRs during concurrent maintenance. |
| [85918](https://gerrit.openbmc.org/c/openbmc/pldm/+/85918) | [WIP] platform-mc: Add state sensor event handling support | 2025-12-11 08:58 | NEW | Handle state sensor events in platform monitoring. |
| [48906](https://gerrit.openbmc.org/c/openbmc/pldm/+/48906) | oem-ibm: Add Real SAI sensor and effecter PDR support | 2025-09-08 04:41 | NEW | Add IBM System Attention Indicator sensor and effecter PDRs. |
| [82551](https://gerrit.openbmc.org/c/openbmc/pldm/+/82551) | oem-meta: Support command for get/set boot order | 2025-08-26 08:41 | NEW / WIP | Handle Meta boot-order get and set file I/O. |
| [52264](https://gerrit.openbmc.org/c/openbmc/pldm/+/52264) | fw-update: Create RF message registries for firmware update | 2025-08-12 06:08 | NEW | Log firmware-update events with Redfish Update registry messages. |
| [82565](https://gerrit.openbmc.org/c/openbmc/pldm/+/82565) | Pldm memory optimization during update | 2025-08-05 19:53 | NEW / WIP | Reduce PLDM memory use during firmware update. |
| [72338](https://gerrit.openbmc.org/c/openbmc/pldm/+/72338) | pldm: Improve logging in PDR exchange path | 2025-07-02 13:29 | NEW | Add tracing to the PDR exchange path. |
| [80607](https://gerrit.openbmc.org/c/openbmc/pldm/+/80607) | Extend inotify monitoring for IN_MOVED_TO events | 2025-05-29 10:33 | NEW | Watch IN_MOVED_TO for firmware images to support bmcweb upload optimization. |
| [79947](https://gerrit.openbmc.org/c/openbmc/pldm/+/79947) | libpldmresponder: Add OemNumericEffecter support | 2025-05-19 02:58 | NEW | Dispatch OEM-range numeric effecters to OEM handlers. |
| [80250](https://gerrit.openbmc.org/c/openbmc/pldm/+/80250) | common: Add RAII InstanceID class | 2025-05-14 04:33 | NEW / WIP | Add an RAII instance-ID class. |
| [78230](https://gerrit.openbmc.org/c/openbmc/pldm/+/78230) | platform-mc: Support configuring Terminus Name black list | 2025-04-23 10:08 | NEW / WIP | Support a terminus-name blocklist for pluggable cards. |
| [79567](https://gerrit.openbmc.org/c/openbmc/pldm/+/79567) | soft-off: Handle error case | 2025-04-09 11:18 | NEW | Exit soft power-off cleanly when the remote effecter PDR is missing. |
| [79367](https://gerrit.openbmc.org/c/openbmc/pldm/+/79367) | oem-ibm: Increased wait for connection during dump offload | 2025-04-09 09:51 | NEW | Increase the IBM dump-offload socket wait. |
| [78228](https://gerrit.openbmc.org/c/openbmc/pldm/+/78228) | platform-mc: Get `LocalEids` from "MCTP.Network1" interface | 2025-03-17 10:02 | NEW | Read BMC EIDs from the mctpd Network1 LocalEids property. |
| [78229](https://gerrit.openbmc.org/c/openbmc/pldm/+/78229) | platform-mc: Use first BMC Eid from MCTP D-Bus in SetEventReceiver | 2025-03-17 10:02 | NEW | Use the first BMC EID in SetEventReceiver. |
| [72012](https://gerrit.openbmc.org/c/openbmc/pldm/+/72012) | pldm: Revise image path for update | 2025-03-13 05:42 | NEW | Make the update image path configurable to avoid conflicts with the software manager. |
| [78490](https://gerrit.openbmc.org/c/openbmc/pldm/+/78490) | platform-mc: Add BIOSHandler for BIOS Terminus | 2025-02-26 09:28 | NEW | Apply BIOS control and configuration to BIOS termini beyond the configured host EID. |
| [62067](https://gerrit.openbmc.org/c/openbmc/pldm/+/62067) | platform-mc: discovery: SetDateTime to terminus | 2025-02-13 13:59 | NEW / WIP | Set terminus date and time during discovery. |
| [70713](https://gerrit.openbmc.org/c/openbmc/pldm/+/70713) | platform-mc: Support multiple medium interfaces | 2025-02-13 13:59 | NEW / WIP | Support termini reachable over multiple medium interfaces. |
| [76525](https://gerrit.openbmc.org/c/openbmc/pldm/+/76525) | libpldmresponder: Add TerminusName to StateSensorEntry | 2025-02-11 02:59 | NEW | Add terminus name to state-sensor JSON matching. |
| [76524](https://gerrit.openbmc.org/c/openbmc/pldm/+/76524) | EventManager: Handle more platform sensor events | 2025-02-11 02:48 | NEW | Handle more platform sensor events in EventManager. |
| [77192](https://gerrit.openbmc.org/c/openbmc/pldm/+/77192) | Support OEM-META command for crashdump from BIC | 2025-01-13 07:11 | NEW / WIP | Handle Meta crashdump file I/O from the BIC (earlier proposal). |
| [67050](https://gerrit.openbmc.org/c/openbmc/pldm/+/67050) | Support OEM-META write file request for post code history | 2024-11-28 05:42 | NEW / WIP | Store Meta multi-host POST-code history from write-file requests. |
| [71889](https://gerrit.openbmc.org/c/openbmc/pldm/+/71889) | oem: meta: Support command for getting Http boot certification | 2024-11-26 03:50 | NEW / WIP | Return the Meta HTTP boot certificate through file I/O. |
| [72447](https://gerrit.openbmc.org/c/openbmc/pldm/+/72447) | Support OEM-META command for NIC power cycle | 2024-11-26 03:34 | NEW / WIP | Allow the Meta host to request NIC power cycles. |
| [71457](https://gerrit.openbmc.org/c/openbmc/pldm/+/71457) | Support OEM-META command for power control | 2024-11-26 03:28 | NEW / WIP | Allow the Meta host to request sled, 12 V, and DC power cycles. |
| [70734](https://gerrit.openbmc.org/c/openbmc/pldm/+/70734) | Support OEM-META command for host BIOS version | 2024-11-26 03:02 | NEW / WIP | Update Meta host BIOS version from write-file requests. |
| [69246](https://gerrit.openbmc.org/c/openbmc/pldm/+/69246) | platform-mc: Add OEM Meta event handler | 2024-11-26 02:40 | NEW / WIP | Handle Meta OEM 0xFB events as BIOS SEL logs. |
| [72017](https://gerrit.openbmc.org/c/openbmc/pldm/+/72017) | Support OEM-META command for Event Logs from BIC | 2024-11-14 00:41 | NEW / WIP | Add SEL entries from Meta BIC event-log file writes. |
| [75660](https://gerrit.openbmc.org/c/openbmc/pldm/+/75660) | pldm: Fix the incorrect processor core count | 2024-11-13 04:38 | NEW | Fix the processor core count calculation. |
| [72667](https://gerrit.openbmc.org/c/openbmc/pldm/+/72667) | Add event log type for PMIC error/VR alert | 2024-07-11 09:06 | NEW / WIP | Add event-log types for PMIC errors and VR alerts. |
| [71036](https://gerrit.openbmc.org/c/openbmc/pldm/+/71036) | hotplug: subscribe for fan and powersupply presence | 2024-05-09 06:25 | NEW / WIP | Subscribe to fan and power-supply presence for hotplug. |
| [64763](https://gerrit.openbmc.org/c/openbmc/pldm/+/64763) | pldm: Add PLDM Base requester state machine getTypes, Commands and Version | 2023-07-10 20:46 | NEW / WIP | Add base requester GetTypes, GetCommands, and GetVersion states for RDE. |
| [64522](https://gerrit.openbmc.org/c/openbmc/pldm/+/64522) | Add PLDM Base requester state machine and getTID PLDM Base requester | 2023-07-10 20:42 | NEW / WIP | Add a base requester state machine and GetTID for RDE. |
| [64459](https://gerrit.openbmc.org/c/openbmc/pldm/+/64459) | Add RDE Reactor code with MCTP setup | 2023-07-10 20:42 | NEW / WIP | Add an RDE reactor with MCTP setup. |
| [64652](https://gerrit.openbmc.org/c/openbmc/pldm/+/64652) | Add MCTP Kernel support | 2023-07-10 20:42 | NEW / WIP | Add kernel MCTP support for RDE. |
| [64293](https://gerrit.openbmc.org/c/openbmc/pldm/+/64293) | Add RDE Daemon support to commuicate over MCTP | 2023-07-10 20:42 | NEW / WIP | Add an RDE daemon over MCTP. |
| [48491](https://gerrit.openbmc.org/c/openbmc/pldm/+/48491) | PLDM: delete remote entity association PDRs | 2021-11-01 11:55 | NEW / WIP | Delete remote Entity Association PDRs. |
| [47022](https://gerrit.openbmc.org/c/openbmc/pldm/+/47022) | PLDM: API's to delete the state effecter and sensor PDR | 2021-10-07 10:10 | NEW / WIP | Add APIs to delete state effecter and sensor PDRs. |
| [39322](https://gerrit.openbmc.org/c/openbmc/pldm/+/39322) | PLDM: softoff: Issue graceful shutdown only if the PHYP is not shutdown | 2021-02-02 09:17 | NEW / WIP | Skip graceful shutdown when the host hypervisor is already shutting down. |

</details>

<details markdown="1">
<summary>All 85 open openbmc/libpldm changes, including WIP (2026-11-09 snapshot)</summary>

| Change | Subject | Updated (UTC) | Review state | Gap addressed |
|---|---|---|---|---|
| [96055](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96055) | dsp: fru: validate completion code payload length | 2026-11-06 11:29 | NEW | Check FRU response length before reading the completion code. |
| [95861](https://gerrit.openbmc.org/c/openbmc/libpldm/+/95861) | oem: ibm: file_io: Preserve exact response length validation | 2026-11-06 09:09 | NEW | Keep exact length validation for IBM file-I/O memory responses. |
| [92378](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92378) | rde: Add RDEOperationEnumerate command | 2026-11-06 06:15 | NEW | Add RDE RDEOperationEnumerate codecs for operation recovery. |
| [92293](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92293) | firmware_update: Add GetMetaData command | 2026-11-06 06:15 | NEW | Add responder codecs for firmware-update GetMetaData. |
| [92376](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92376) | rde: Add RDEOperationComplete command | 2026-11-06 06:03 | NEW | Add RDE RDEOperationComplete codecs. |
| [92328](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92328) | rde: Add GetResourceETag command | 2026-11-06 06:00 | NEW | Add RDE GetResourceETag codecs. |
| [92379](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92379) | rde: Add RDEMultipartSend command | 2026-11-06 05:55 | NEW | Add RDE RDEMultipartSend codecs for chunked uploads to devices. |
| [92294](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92294) | firmware_update: Add GetDeviceMetaData command | 2026-11-06 05:55 | NEW | Add Update Agent codecs for firmware-update GetDeviceMetaData. |
| [92380](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92380) | rde: Add RDEMultipartReceive command | 2026-11-06 05:54 | NEW | Add RDE RDEMultipartReceive codecs for chunked reads from devices. |
| [92377](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92377) | rde: Add RDEOperationStatus command | 2026-11-06 05:54 | NEW | Add RDE RDEOperationStatus codecs. |
| [94584](https://gerrit.openbmc.org/c/openbmc/libpldm/+/94584) | dsp: pdr: Add correctly spelled containment types | 2026-11-06 05:54 | NEW | Add correctly spelled entity-association containment types and deprecate the misspelled ones. |
| [92326](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92326) | rde: Add GetSchemaDictionary command | 2026-11-06 05:53 | NEW | Add RDE GetSchemaDictionary codecs. |
| [92318](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92318) | rde: Add NegotiateMediumParameters command | 2026-11-06 05:53 | NEW | Add RDE NegotiateMediumParameters codecs for chunk-size agreement. |
| [92300](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92300) | rde: Add NegotiateRedfishParameters command | 2026-11-06 05:53 | NEW | Add RDE NegotiateRedfishParameters codecs. |
| [92290](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92290) | platform: Add GetPDRRepositorySignature command | 2026-11-06 05:53 | NEW | Add GetPDRRepositorySignature codecs to detect PDR repository changes. |
| [92327](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92327) | rde: Add GetSchemaURI command | 2026-11-06 05:53 | NEW | Add RDE GetSchemaURI codecs. |
| [94585](https://gerrit.openbmc.org/c/openbmc/libpldm/+/94585) | dsp: pdr: Use correctly spelled containment types | 2026-11-06 05:50 | NEW | Switch in-tree users to correctly spelled containment-type enum names. |
| [92375](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92375) | rde: Add RDEOperationInit command | 2026-11-06 05:50 | NEW | Add RDE RDEOperationInit codecs. |
| [92292](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92292) | firmware_update: Add GetPackageData command | 2026-11-06 05:49 | NEW | Add responder codecs for firmware-update GetPackageData. |
| [95574](https://gerrit.openbmc.org/c/openbmc/libpldm/+/95574) | dsp: fru: Define OEM Vendor IANA field type | 2026-11-06 05:09 | NEW | Define the generic OEM Vendor IANA FRU field type. |
| [96693](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96693) | msgbuf: Avoid pointer-to-pointer aliasing in RW initialization | 2026-11-05 10:41 | NEW | Avoid pointer-to-pointer aliasing when initializing read/write message buffers. |
| [96234](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96234) | dsp: firmware_update: Decode self-contained activation failures | 2026-11-04 12:11 | NEW | Decode self-contained activation failure status in GetStatus instead of rejecting it. |
| [85430](https://gerrit.openbmc.org/c/openbmc/libpldm/+/85430) | dsp: platform: Add iterators for effecter auxiliary names | 2026-11-04 10:51 | NEW | Add iterators for Effecter Auxiliary Names PDRs. |
| [96557](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96557) | dsp: firmware_update: Stabilise downstream requester APIs | 2026-11-04 09:51 | NEW | Stabilise the downstream-device requester APIs used by pldmtool 96555. |
| [96533](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96533) | dsp: firmware_update: Fix downstream update response lengths | 2026-11-04 09:51 | NEW | Fix RequestDownstreamDeviceUpdate response lengths for the optional transfer-size field. |
| [96556](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96556) | dsp: firmware_update: Reject reserved downstream package-data flags | 2026-11-04 09:50 | NEW | Reject reserved DDWillSendGetPackageDataCommand values in downstream update requests. |
| [95570](https://gerrit.openbmc.org/c/openbmc/libpldm/+/95570) | fd: Reset request state when entering idle | 2026-11-04 09:23 | NEW | Reset firmware-device request state on return to idle so stale state is not reported. |
| [95360](https://gerrit.openbmc.org/c/openbmc/libpldm/+/95360) | dsp: platform: Stabilise SetNumericSensorEnable APIs | 2026-11-04 06:17 | NEW | Stabilize SetNumericSensorEnable APIs for pldmtool. |
| [92926](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92926) | platform: Add SetStateSensorEnables req decoder | 2026-11-04 05:37 | NEW | Replace the SetStateSensorEnables request decoder with a new-style API. |
| [92816](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92816) | platform: Add SetStateSensorEnables resp encoder | 2026-11-04 05:28 | NEW | Add the SetStateSensorEnables response encoder. |
| [92817](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92817) | platform: Stabilise SetStateSensorEnables APIs | 2026-11-04 05:26 | NEW / WIP | Stabilize the SetStateSensorEnables requester APIs. |
| [93647](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93647) | stateset: Add the enum for performance state set | 2026-11-04 05:22 | NEW | Add performance state-set enum values from DSP0249 v1.4.0. |
| [92815](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92815) | platform: Add SetStateSensorEnables resp decoder | 2026-11-04 05:19 | NEW | Add the SetStateSensorEnables response decoder. |
| [93699](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93699) | dsp: platform: Add encoder for state sensor PDR | 2026-11-04 05:18 | NEW | Add State Sensor PDR encoders. |
| [92814](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92814) | platform: Add SetStateSensorEnables req encoder | 2026-11-04 05:18 | NEW | Add the SetStateSensorEnables request encoder. |
| [90952](https://gerrit.openbmc.org/c/openbmc/libpldm/+/90952) | dsp: platform: Add decoder for state sensor PDR | 2026-11-04 05:18 | NEW | Add a State Sensor PDR fixed-field decoder. |
| [92309](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92309) | dsp: platform: Stabilise State Sensor PDR encode, decode and iterators | 2026-11-04 05:18 | NEW / WIP | Stabilize State Sensor PDR encode, decode, and iterator APIs. |
| [91583](https://gerrit.openbmc.org/c/openbmc/libpldm/+/91583) | dsp: platform: Iterator for State Sensor PDR | 2026-11-04 05:12 | NEW | Add bounds-checked iterators for State Sensor PDR possible states. |
| [93787](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93787) | dsp: fru: Add SetFruRecordTable requester APIs | 2026-11-04 04:58 | NEW | Add SetFruRecordTable requester APIs. |
| [85425](https://gerrit.openbmc.org/c/openbmc/libpldm/+/85425) | platform: Add SetNumericEffecterEnable related APIs | 2026-11-04 04:22 | NEW | Add SetNumericEffecterEnable codecs. |
| [96572](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96572) | bindings: cpp: Expose package header information | 2026-11-03 18:34 | NEW | Expose package header version string, UUID-derived pin and timestamp through the C++ package bindings. |
| [96657](https://gerrit.openbmc.org/c/openbmc/libpldm/+/96657) | platform: Change decode_numeric_effecter_pdr_data() error | 2026-11-03 13:51 | NEW | Make decode_numeric_effecter_pdr_data() return negative errno values. |
| [85435](https://gerrit.openbmc.org/c/openbmc/libpldm/+/85435) | Stabilise effecter related APIs | 2026-11-02 13:57 | NEW / WIP | Stabilize numeric effecter APIs. |
| [94681](https://gerrit.openbmc.org/c/openbmc/libpldm/+/94681) | platform: Add SetStateEffecterEnables codecs | 2026-10-28 06:14 | NEW | Add SetStateEffecterEnables codecs. |
| [95474](https://gerrit.openbmc.org/c/openbmc/libpldm/+/95474) | platform: Use sensor data sizes in encode_get_sensor_reading_resp() | 2026-10-12 08:51 | NEW | Validate get-sensor-reading data size with sensor rather than effecter enums. |
| [84665](https://gerrit.openbmc.org/c/openbmc/libpldm/+/84665) | platform: Add 64-bit numeric sensor support | 2026-10-09 11:44 | NEW | Support 64-bit numeric sensor readings and thresholds from DSP0248 v1.3.0. |
| [86125](https://gerrit.openbmc.org/c/openbmc/libpldm/+/86125) | platform: Refactor encode_get_sensor_reading_resp to use msgbuf APIs | 2026-10-09 10:58 | NEW | Refactor the GetSensorReading response encoder onto msgbuf. |
| [93691](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93691) | platform: Reject a compositeEffecterCount of zero | 2026-09-25 07:05 | NEW | Reject a zero compositeEffecterCount in SetStateEffecterStates. |
| [94650](https://gerrit.openbmc.org/c/openbmc/libpldm/+/94650) | state_set: Add NEXT_BOOT_SIDE and CURRENT_BOOT_SIDE state set | 2026-09-23 05:54 | NEW | Add IBM boot-side OEM state-set values. |
| [84378](https://gerrit.openbmc.org/c/openbmc/libpldm/+/84378) | platform: Add 64 bit numeric effecter support | 2026-09-07 08:44 | NEW | Support 64-bit numeric effecters. |
| [93694](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93694) | platform: Use the sensor data-size constants | 2026-09-02 16:48 | NEW | Use sensor data-size constants in GetSensorReading encoding. |
| [93692](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93692) | platform: Reject a NULL field argument | 2026-09-02 16:48 | NEW | Reject a NULL field argument in the state sensor readings encoder. |
| [93693](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93693) | platform: Avoid unaligned loads in value encoders | 2026-09-02 16:48 | NEW | Avoid unaligned loads in numeric value encoders. |
| [93303](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93303) | dsp: platform: Add tagged numeric sensor decode API | 2026-08-26 00:45 | NEW | Add a tagged numeric sensor decode that preserves data size and 64-bit values. |
| [93141](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93141) | oem-ibm: Add new file type support | 2026-08-24 05:23 | NEW | Add the IBM reconfiguration-loop file type. |
| [91020](https://gerrit.openbmc.org/c/openbmc/libpldm/+/91020) | dsp: platform: Introduce struct pldm_platform_numeric_sensor_pdr | 2026-08-20 05:22 | NEW | Introduce a well-named numeric sensor PDR struct. |
| [93685](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93685) | file_device: Add pldm_file_fd responder | 2026-08-18 19:10 | NEW | Add a reusable PLDM File Transfer responder (pldm_file_fd). |
| [91057](https://gerrit.openbmc.org/c/openbmc/libpldm/+/91057) | platform_device: Add pldm_platform_pd responder | 2026-08-18 18:44 | NEW | Add a reusable Platform Monitoring and Control responder (pldm_platform_pd). |
| [92833](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92833) | dsp: platform: Introduce struct pldm_platform_compact_numeric_sensor_pdr | 2026-08-18 18:44 | NEW | Add a compact numeric sensor PDR struct and codecs. |
| [93684](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93684) | msgbuf: Use memmove for insert_array_void | 2026-08-18 18:44 | NEW | Use memmove in msgbuf array insertion to avoid undefined aliasing. |
| [93683](https://gerrit.openbmc.org/c/openbmc/libpldm/+/93683) | dsp: file: Introduce enum pldm_file_df_open_attribute | 2026-08-18 18:43 | NEW | Name the DfOpen attribute bits. |
| [91179](https://gerrit.openbmc.org/c/openbmc/libpldm/+/91179) | control: Handle NegotiateTransferParameters | 2026-08-18 18:43 | NEW | Handle NegotiateTransferParameters in the control responder. |
| [90318](https://gerrit.openbmc.org/c/openbmc/libpldm/+/90318) | platform: Stabilise iterator APIs for state effecter PDR | 2026-08-12 09:49 | NEW | Stabilize state effecter PDR iterators for CI ABI builds. |
| [91911](https://gerrit.openbmc.org/c/openbmc/libpldm/+/91911) | dsp: platform: Do not expect checksum on single part events | 2026-07-28 07:07 | NEW / WIP | Stop requiring a checksum on single-part polled events. |
| [92177](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92177) | dsp: platform: Stabilise {en,de}code_pldm_platform_numeric_sensor_pdr() | 2026-07-08 17:40 | NEW / WIP | Stabilize numeric sensor PDR encode and decode. |
| [92178](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92178) | dsp: platform: Deprecate decode_numeric_sensor_pdr_data() | 2026-07-08 17:39 | NEW / WIP | Deprecate decode_numeric_sensor_pdr_data(). |
| [92179](https://gerrit.openbmc.org/c/openbmc/libpldm/+/92179) | dsp: platform: Remove decode_numeric_sensor_pdr_data() and associated types | 2026-07-08 17:24 | NEW / WIP | Remove decode_numeric_sensor_pdr_data() and its legacy types. |
| [91948](https://gerrit.openbmc.org/c/openbmc/libpldm/+/91948) | dsp: base: Add encode_pldm_bios_get_date_time_resp | 2026-07-07 01:18 | NEW | Add a new-style GetDateTime response encoder. |
| [91952](https://gerrit.openbmc.org/c/openbmc/libpldm/+/91952) | dsp: base: Stabilise decode_pldm_base_multipart_receive_req | 2026-07-02 16:37 | NEW / WIP | Stabilize decode_pldm_base_multipart_receive_req(). |
| [90461](https://gerrit.openbmc.org/c/openbmc/libpldm/+/90461) | proposed: changes from code review | 2026-05-22 00:19 | NEW / WIP | Apply proposed code-review changes (no commit description). |
| [85583](https://gerrit.openbmc.org/c/openbmc/libpldm/+/85583) | dsp: platform Add numeric sensor PDR encode API | 2026-01-13 11:08 | NEW / WIP | Add a numeric sensor PDR encoder. |
| [81020](https://gerrit.openbmc.org/c/openbmc/libpldm/+/81020) | dsp: firmware_update: Deprecate old package parsing APIs | 2025-06-14 03:26 | NEW | Deprecate old firmware-package parsing APIs in favor of iterators. |
| [80343](https://gerrit.openbmc.org/c/openbmc/libpldm/+/80343) | libpldm: Use internal instance allocation | 2025-05-14 23:51 | NEW / WIP | Let the transport allocate and free instance IDs. |
| [74496](https://gerrit.openbmc.org/c/openbmc/libpldm/+/74496) | oem: ibm: PCIE slot sensor/effecter state ID update | 2025-02-19 02:19 | NEW | Change IBM PCIe slot state-set IDs to free old IDs for code update. |
| [74043](https://gerrit.openbmc.org/c/openbmc/libpldm/+/74043) | pdr: Add pldm_pdr_find_entity_container_id() | 2025-02-19 02:18 | NEW | Add a PDR API to find an entity's container ID. |
| [74173](https://gerrit.openbmc.org/c/openbmc/libpldm/+/74173) | pdr: Find parent entity of contained entity | 2025-02-18 01:55 | NEW | Add a PDR API to find a contained entity's parent. |
| [75730](https://gerrit.openbmc.org/c/openbmc/libpldm/+/75730) | dsp: firmware_update: Mark `struct pldm_descriptor_tlv` unavailable | 2024-11-08 08:00 | NEW / WIP | Make struct pldm_descriptor_tlv unavailable to library consumers. |
| [75728](https://gerrit.openbmc.org/c/openbmc/libpldm/+/75728) | dsp: firmware_update: Include compiler header for attribute macros | 2024-11-08 07:58 | NEW / WIP | Include the compiler header ahead of descriptor deprecation. |
| [75727](https://gerrit.openbmc.org/c/openbmc/libpldm/+/75727) | compiler: Define LIBPLDM_CC_UNAVAILABLE | 2024-11-08 07:55 | NEW / WIP | Define LIBPLDM_CC_UNAVAILABLE for removed API types. |
| [75729](https://gerrit.openbmc.org/c/openbmc/libpldm/+/75729) | dsp: firmware_update: Replace use of struct pldm_descriptor_tlv | 2024-11-08 07:54 | NEW / WIP | Replace internal uses of struct pldm_descriptor_tlv. |
| [72517](https://gerrit.openbmc.org/c/openbmc/libpldm/+/72517) | dsp: bios_table: Rename pldm_bios_table_attr_entry_integer_info_check() | 2024-08-09 13:24 | NEW / WIP | Rename the BIOS integer attribute info-check API. |
| [72514](https://gerrit.openbmc.org/c/openbmc/libpldm/+/72514) | dsp: bios_table: Rename pldm_bios_table_attr_entry_string_info_check() | 2024-08-09 13:22 | NEW / WIP | Rename the BIOS string attribute info-check API. |
| [65531](https://gerrit.openbmc.org/c/openbmc/libpldm/+/65531) | rde: Add NegotiateRedfishParameters resp encoding | 2023-08-29 07:35 | NEW / WIP | Add the RDE NegotiateRedfishParameters response encoder. |
| [63684](https://gerrit.openbmc.org/c/openbmc/libpldm/+/63684) | [wip] UT for get_fru_record_by_options | 2023-07-12 18:52 | NEW / WIP | Add unit tests for get_fru_record_by_options. |
| [63685](https://gerrit.openbmc.org/c/openbmc/libpldm/+/63685) | [wip] Add iter for fru records | 2023-07-12 18:52 | NEW / WIP | Add an iterator for FRU records. |

</details>

### GitHub implementation queues

The source's 2026-11-09 inventory contains no GitHub pull-request rows against `openbmc/*` or DMTF repositories. OpenBMC implementation proposals are tracked in the complete Gerrit queues above.

## Evaluation and Bring-Up

| Area | Minimum evidence to collect |
|:--|:--|
| Revisions | Daemon, library, transport daemon/kernel, OEM providers, and device firmware revisions |
| Discovery | Multiple networks, TID mapping, endpoint restart/removal, and unsupported type/version handling |
| Monitoring | PDR retrieval/change, units and thresholds, unavailable/stale data, event receiver/polling behavior |
| Inventory | Standard/OEM FRU fields, entity association, and management API consumers |
| Firmware update | Matching packages, FD-initiated requests, verification/application failure, cancel, activation/reset, and final versions |
| Robustness | Truncated messages, transfer bounds, timeout/late response, Instance ID exhaustion, and duplicate events |
| Integration | D-Bus paths/interfaces, Redfish/IPMI exposure, logs, service dependencies, and permissions |

Use `pldmtool` for advertised discovery and targeted protocol inspection. Run unit/codec tests and device interoperability scenarios for the enabled build; do not experiment with effecter writes, BIOS changes, or update activation as though they were read-only discovery commands. No builds or target-hardware tests were performed for this documentation snapshot.

## References

- [DMTF PMCI standards](https://www.dmtf.org/standards/pmci) and [published documents](https://www.dmtf.org/standards/published_documents)
- [OpenBMC PLDM stack design](https://github.com/openbmc/docs/blob/master/designs/pldm-stack.md)
- [Linux MCTP documentation](https://docs.kernel.org/networking/mctp.html)
- [OpenBMC libpldm README](https://github.com/openbmc/libpldm/blob/main/README.md)
- [OpenBMC PLDM README](https://github.com/openbmc/pldm/blob/master/README.md) and [pldmtool guide](https://github.com/openbmc/pldm/blob/master/pldmtool/README.md)
- [MCTP framework](MCTP-Framework.md)
