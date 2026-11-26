# MCTP Framework

Living document. Snapshot dates are given per inventory.

Related pages: [DMTF specifications](DMTF-Specifications.md) · [SPDM](SPDM-Framework.md) · [PLDM](PLDM-Framework.md) · [Logging and dump](Logging-and-Dump-Framework.md).

## Overview

The Management Component Transport Protocol (MCTP, DMTF DSP0236) is a transport-independent message protocol between management controllers and managed devices inside a platform. It defines the packet format, logical endpoint addressing (EIDs), fragmentation, routing and bridging, and a small control-message set. Transport binding specifications define how MCTP packets are framed and physically addressed on each medium (SMBus/I2C, I3C, PCIe VDM, USB, serial, KCS, MMBI, PCC). PLDM, SPDM, NVMe-MI, NC-SI, CXL and vendor-defined messages are MCTP *message types* carried on top.

This page covers MCTP standards and protocol behavior, followed by upstream OpenBMC implementations, Linux kernel internals and public upstream proposals.

| Layer | Responsibility | Reference |
|:--|:--|:--|
| Physical transport binding | Medium framing, physical addressing, endpoint discovery on the medium, transport timing | [MCTP Transport Bindings](DMTF-Specifications.md) |
| MCTP base | Transport header, EID addressing, fragmentation and reassembly, message tags, routing and bridging | DSP0236 |
| MCTP control | EID assignment, version and capability discovery, routing-table distribution, recovery | DSP0236 control messages |
| Message types | Application payloads: PLDM, SPDM, NVMe-MI, vendor-defined | DSP0239; [PLDM Framework](PLDM-Framework.md), [SPDM Framework](SPDM-Framework.md) |
| OpenBMC transport | Kernel `AF_MCTP` sockets, per-medium network devices, netlink address and route configuration | [Kernel MCTP Framework](#linux-kernel-mctp) |
| OpenBMC control daemon | Bus-owner or endpoint role, discovery, EID assignment, D-Bus endpoint objects | [Implementations](#implementations-in-upstream-openbmc) |

## Standards

### Specification family

The base specification, the identifier registry and each binding are versioned independently. Check the revision a bus owner and its endpoints implement before relying on newer commands; an endpoint that does not implement a control command returns `ERROR_UNSUPPORTED_CMD` rather than negotiating. Publication dates and change notes are on [DMTF Specifications](DMTF-Specifications.md).

| Specification | Purpose | Revision reviewed |
|:--|:--|:--|
| DSP0236 MCTP Base | Packet format, EIDs, routing, bridging, control messages, completion codes | 1.4.0 |
| DSP0239 MCTP IDs and Codes | Registry of message types, physical media, transport bindings and device types | 1.12.0 |
| DSP0237 SMBus/I2C binding | SMBus block-write framing, 7-bit slave addresses, PEC, ARP interaction | 1.2.0 |
| DSP0233 I3C binding | I3C private transfers, dynamic addresses, IBI notification | 1.0.1 |
| DSP0238 PCIe VDM binding | PCIe Type 1 vendor-defined messages, BDF addressing, routing by ID | 1.4.0 |
| DSP0283 USB binding | USB bulk-endpoint transfers, interface index as physical address | 1.1.1 |
| DSP0253 / DSP0254 | Serial and KCS bindings | 1.0.0 |
| DSP0284 / DSP0282 | MCTP over the Memory-Mapped Buffer Interface, and MMBI itself | 1.0.1 / 1.1.0 |
| DSP0292 PCC binding | ACPI Platform Communication Channel | 1.0.0 |
| DSP0256 Host Interface | Host-software discovery of MCTP interfaces through ACPI | 2.0.0 |

### Message types

The 7-bit message type in the first byte of every message selects the upper-layer protocol. Bit 7 of that byte is the integrity-check (IC) flag.

| Type | Protocol | Defined by | Framework page |
|:--|:--|:--|:--|
| `0x00` | MCTP control | DSP0236 | This page |
| `0x01` | PLDM | DSP0241 | [PLDM Framework](PLDM-Framework.md) |
| `0x02` / `0x03` | NC-SI / Ethernet | DSP0261 | — |
| `0x04` | NVMe-MI | DSP0235 | — |
| `0x05` | SPDM | DSP0275 | [SPDM Framework](SPDM-Framework.md) |
| `0x06` | Secured messages using SPDM | DSP0276 | [SPDM Framework](SPDM-Framework.md) |
| `0x07` / `0x08` | CXL FM API / CXL CCI | DSP0234 / DSP0281 | — |
| `0x09` | PCIe-MI | DSP0291 | — |
| `0x7E` | Vendor defined, PCI vendor ID | DSP0236 | — |
| `0x7F` | Vendor defined, IANA enterprise number | DSP0236 | — |

### Roles and identifiers

| Term | Meaning | Important distinction |
|:--|:--|:--|
| Endpoint | An MCTP terminus that sends and receives messages | One device may expose several endpoints; DSP0236 1.4.0 also allows one device to hold several EIDs. |
| Endpoint ID (EID) | 8-bit logical address used for routing within an MCTP network | Assigned dynamically by a bus owner or configured statically. EIDs can change after a reset or re-enumeration; use the endpoint UUID for identity. |
| Special EIDs | `0x00` null destination, `0x01`–`0x07` reserved, `0xFF` broadcast | A message to EID 0 is physically addressed and is never bridged; it is used before an endpoint has an EID. Linux uses `MCTP_ADDR_NULL` (0) and `MCTP_ADDR_ANY` (`0xff`) for these. |
| Physical address | Medium-specific address: I2C slave address, I3C dynamic address, PCIe BDF, USB interface index | Meaningful only on one bus. Bridges translate between physical addresses; EIDs are end to end. |
| Bus owner | Controller that assigns EIDs and maintains routing information for a bus | The BMC is normally bus owner for its downstream buses. The topmost bus owner owns the EID space and allocates pools to bridges. |
| Bridge | Endpoint that routes MCTP packets between buses | A bridge receives an EID pool and assigns EIDs below it. Its routing table is distributed by the bus owner or learned. |
| MCTP network | A set of endpoints sharing one EID space | DSP0236 identifies a network with a UUID (Get Network ID). Linux identifies networks with a local integer (`smctp_network`, default 1); the two are not the same value. |
| Message tag and Tag Owner | 3-bit tag plus TO bit; with the source EID they identify a message | The requester sets TO=1 and picks a tag; the response carries the same tag with TO=0. Tags are a small shared resource per peer. |
| Instance ID | 5-bit field in control and some upper-layer headers that matches a response to its request | MCTP control uses its own Instance ID; PLDM and other types have independent instance-ID schemes. |

## Messages and Transactions

### Packet format

Every MCTP packet is wrapped in the medium-specific header and trailer of its binding. For SMBus/I2C that is the destination slave address, command code `0x0F`, byte count and source slave address, followed by PEC.

| Field | Size | Purpose |
|:--|:--|:--|
| Header version | 4 bits (after 4 reserved bits) | `0001b` for DSP0236 1.x |
| Destination EID | 8 bits | Logical destination; 0 for physically addressed traffic, `0xFF` for broadcast |
| Source EID | 8 bits | Logical source; not authenticated |
| SOM / EOM | 1 bit each | Start and end of message; both set for a single-packet message |
| Packet sequence | 2 bits | Increments modulo 4 within a message; detects lost packets |
| TO | 1 bit | Tag Owner; set when the source originated the tag |
| Message tag | 3 bits | Matches responses to requests and separates interleaved messages |
| IC and message type | 1 + 7 bits | First byte of the first packet of a message |

The baseline transmission unit is 64 bytes of MCTP payload, and every MCTP path must carry it. Larger transmission units are optional and must be supported by every hop on the path; DSP0236 Query Hop and binding-specific negotiation (for example I3C MRL/MWL) determine what is usable. Bridges do not re-fragment, so the source must size packets for the smallest hop; per-binding limits are in [Transmission unit and MTU by binding](#transmission-unit-and-mtu-by-binding). A receiver discards a message when a packet is lost, out of sequence or out of order, so upper layers retry at their own level. The message integrity check, when the IC bit is set, is defined by the message type, not by MCTP.

### Transmission unit and MTU by binding

DSP0236 sizes packets by transmission unit (TU): the packet payload after the 4-byte MCTP header, excluding binding framing. Every endpoint must accept the 64-byte baseline TU, and every packet of a message except the last carries the full TU. A larger TU is usable only when every hop on the path supports it. Linux expresses the same limit as the network-device MTU, which includes the 4-byte MCTP header but not binding framing, so Linux MTU 68 equals TU 64. MTU values in this section are Linux MTUs unless marked as TU.

| Binding | Specification limit | Linux driver | Default MTU | Min MTU | Max MTU |
|:--|:--|:--|:--|:--|:--|
| SMBus/I2C, DSP0237 1.2.0 | Byte count = TU + 5 (source address and MCTP header), 8-bit, PEC excluded; TU ≤ 250 | `mctp-i2c` (5.18) | 254 | 68 | 254 |
| I3C, DSP0233 1.0.1 | Baseline private write of 69 bytes (TU 64, header and PEC). Larger limits are set per target by SETMWL/GETMWL (controller to target) and SETMRL/GETMRL (target to controller), counted with header and PEC | `mctp-i3c` (6.7) | 65535 | 68 | 65535 |
| PCIe VDM, DSP0238 1.4.0 | Baseline TU 64 (16 dwords); larger TUs optional and dword aligned; the last packet is padded with 0–3 bytes | None in mainline | — | — | — |
| Serial, DSP0253 1.0.0 | Byte count = TU + 4, 8-bit, FCS and escapes excluded; baseline frame 74 bytes before escaping | `mctp-serial` (5.17) | 68 | 68 | 68 |
| KCS, DSP0254 1.0.0 | Byte count = TU + 4, PEC excluded; baseline message 72 bytes | None in mainline | — | — | — |
| USB 1.0 framing, DSP0283 | 8-bit length including the 4-byte USB transport header; a packet does not span bulk transfers, but several may share one | `mctp-usb` (6.15) | 68 | 68 | 251 |
| USB 1.1 packet spanning, DSP0283 1.1.1 | 13-bit length including the header; a packet may span bulk transfers; interface subclass `0x02` | `mctp-usb` with `mctp-usblib` (7.3) | 68 | 68 | 8187 |
| MMBI, DSP0284 1.0.1 | DSP0236 TU rules, bounded by the MMBI buffer size | None in mainline | — | — | — |
| PCC, DSP0292 1.0.0 | Shared-memory subspace of at least 84 bytes; maximum TU = subspace length − 20 | `mctp-pcc` ([v45 under review](#mctp-over-pcc), not in mainline) | 68 | 68 | min(outbox, inbox subspace size) − 16 |

- `mctp-i2c` drops a transmit larger than its maximum MTU. 254 is the largest value an 8-bit SMBus byte count allows.
- `mctp-i3c` advertises a 65535 device MTU but drops a transmit when the packet plus PEC exceeds the peer's MWL. Set the route MTU to at most the peer MWL − 1.
- `mctp-serial` fixes the MTU at the baseline.
- `mctp-usb` uses 1.0 framing (maximum 251) unless the interface subclass is `0x02`, in which case 7.3 and later enable spanning (maximum 8187). The 68 default keeps baseline interoperability until a larger MTU is configured.
- `mctp-pcc` values are from the unmerged v45 posting. Its maximum MTU is the DSP0292 maximum TU plus the 4-byte MCTP header, taken from the smaller of the two subspaces.

#### Effective MTU and runtime selection

- The device MTU is set with `mctp link set <dev> mtu <N>` (or `ip link set`) within the driver's minimum and maximum. A route MTU is set with `mctp route add <eid> via <dev> mtu <N>`; 0 means the device MTU.
- From Linux 6.17, local fragmentation uses the smaller of the device MTU and the route MTU. Gateway routes use the smallest MTU along the gateway chain.
- On earlier kernels, a route MTU larger than the device MTU sizes the fragments anyway, and the oversize fragments are then dropped by the device or driver. Keep route MTUs at or below the device MTU.
- The kernel requires only that an MTU exceed the MCTP header. It does not reject a route MTU below 68, which produces fragments smaller than the baseline TU.
- Forwarded packets are never re-fragmented. A packet larger than the egress MTU is dropped with `-EMSGSIZE`, so the usable path TU is the smallest hop, which DSP0236 Query Hop discovers.
- CodeConstruct `mctpd` adds peer routes at the interface's minimum MTU (68 for current drivers). `au.com.codeconstruct.MCTP.Endpoint1.SetMTU` replaces the route with a larger MTU once the peer and path are known to support it.

#### Open items

- PCIe VDM, KCS and MMBI have no mainline network driver, so their Linux MTU depends on the implementation chosen.
- The PCC row may change if the [`mctp-pcc` submission](#mctp-over-pcc) is revised before merge.

### Control messages

Control messages (type `0x00`) carry `Rq` (request), `D` (datagram) and a 5-bit Instance ID, then a command code. Responses add a completion code. Datagrams are unacknowledged requests.

| Group | Commands |
|:--|:--|
| Addressing | `0x01` Set Endpoint ID, `0x02` Get Endpoint ID, `0x03` Get Endpoint UUID, `0x0E` Get Network ID, `0x10` Resolve UUID |
| Capability discovery | `0x04` Get MCTP Version Support, `0x05` Get Message Type Support, `0x06` Get Vendor Defined Message Support, `0x14` Query Supported Interfaces, `0x15` Query Endpoint Advanced Capabilities, `0x1E` Query MCTP Device Type |
| Routing and bridging | `0x07` Resolve Endpoint ID, `0x08` Allocate Endpoint IDs, `0x09` Routing Information Update, `0x0A` Get Routing Table Entries, `0x0F` Query Hop, `0x1A` Request EID Pool, `0x1B` Release EID Pool |
| Discovery | `0x0B` Prepare for Endpoint Discovery, `0x0C` Endpoint Discovery, `0x0D` Discovery Notify |
| Rate limiting | `0x11` Query Rate Limit, `0x12` Request TX Rate Limit, `0x13` Update Rate Limit |
| Recovery | `0x1C` Query Supported Recovery Actions, `0x1D` Recovery Request |
| Transport specific | `0xF0`–`0xFF`, defined per binding; addressed only to endpoints on the same medium |

Commands `0x15` and `0x1A`–`0x1E` are new in DSP0236 1.4.0. Endpoints commonly implement only a small subset.

### Completion codes and timing

| Code | Name | Meaning |
|:--|:--|:--|
| `0x00` | SUCCESS | Request accepted and completed |
| `0x01` | ERROR | Generic failure |
| `0x02` | ERROR_INVALID_DATA | A parameter value is invalid |
| `0x03` | ERROR_INVALID_LENGTH | The request body is longer or shorter than expected |
| `0x04` | ERROR_NOT_READY | The receiver is in a transient state; retry later |
| `0x05` | ERROR_UNSUPPORTED_CMD | The command is not implemented |
| `0x06` | DELAYED_RESPONSE | Added in 1.4.0. The command cannot complete within the request-to-response time; wait at least 100 ms and retrieve the result with the returned handle |
| `0x80`–`0xFF` | Command specific | Defined by the individual command |

Request-to-response time, retry counts and instance-ID expiry are set by each transport binding specification, not by DSP0236. Implementations add their own limits: the Linux kernel holds a tag reservation for 6 seconds when no response arrives, and `mctpd` applies a configurable per-message timeout.

## Protocol Walkthrough

### 1. Bus owner discovery and EID assignment

1. The bus owner finds candidate endpoints with the binding's mechanism: probing known SMBus/I2C addresses, I3C dynamic address assignment, PCIe Prepare for Endpoint Discovery and Endpoint Discovery, USB enumeration, or a Discovery Notify from a hot-plugged endpoint.
2. It sends Get Endpoint ID to the physical address with destination EID 0. The response reports the current EID, whether the endpoint is a simple endpoint or a bridge, and whether its EID is static or dynamic.
3. It sends Set Endpoint ID (Set or Force). The response reports acceptance and, for a bridge, the size of the EID pool the bridge needs.
4. It sends Get Endpoint UUID and keys its endpoint record on the UUID so the same device is recognized after an EID change.
5. On the BMC, the bus owner then installs a local route to the new EID so applications can address it.

### 2. Capability discovery

1. Get MCTP Version Support with type `0xFF` returns the base-specification versions; with a message type it returns that type's versions.
2. Get Message Type Support returns the message types the endpoint accepts.
3. Get Vendor Defined Message Support is repeated with an increasing index to enumerate the vendor ID formats and command-set versions behind types `0x7E` and `0x7F`.
4. DSP0236 1.4.0 endpoints can additionally report advanced capabilities and device type.
5. Upper-layer services bind to an endpoint only when it advertises their message type. For example, the PLDM requester waits for endpoints that support type `0x01`, and the SPDM requester for type `0x05`.

### 3. Routing and bridging

1. For a bridge, the bus owner sends Allocate Endpoint IDs with a pool start and size. The bridge assigns EIDs from that pool to endpoints on its downstream buses.
2. The bus owner sends Routing Information Update to give the bridge routes to EIDs on other buses. It can read the bridge's table back with Get Routing Table Entries.
3. In DSP0236 1.4.0, a bridge that needs more EIDs sends Request EID Pool, and a bus owner can reclaim unused EIDs with Release EID Pool.
4. Query Hop discovers the bridges on a path and the transmission unit each passes. Bridges forward packets without re-fragmenting, so the usable TU is the smallest on the path; see [Transmission unit and MTU by binding](#transmission-unit-and-mtu-by-binding).
5. On Linux, the BMC adds one gateway route for the bridge's pool (`mctp route add <start>-<end> gw <bridge-eid>`) instead of a direct route per endpoint. Gateway routes are in mainline from 6.17; older kernels need per-EID routes on the bridge's interface.

### 4. Endpoint removal and recovery

1. MCTP has no connection state. A bus owner detects loss by polling (typically Get Endpoint ID) or by transport events, and detects return by Discovery Notify or rediscovery.
2. When an endpoint returns, the bus owner compares the UUID with its records. A different EID for the same UUID means routes, EID-to-device mappings and upper-layer state must all be updated.
3. Upper layers must treat an EID change or reset as the end of their state: PLDM terminus IDs and SPDM sessions must be re-established.
4. DSP0236 1.4.0 adds Query Supported Recovery Actions and Recovery Request, which let a bus owner ask an endpoint to recover its MCTP interface.
5. Removal of endpoints that sit behind a bridge is the least mature path in open-source bus owners; see [Active Upstream Review Inventory](#active-upstream-review-inventory).

## OpenBMC Integration

Upstream OpenBMC uses the in-kernel MCTP stack. Each transport driver creates a network device (`mctpi2cN`, `mctpi3cN`, `mctpusbN`, `mctpserialN`), local EIDs and routes are configured over netlink, and applications exchange whole messages through `AF_MCTP` datagram sockets. The older userspace `libmctp` demultiplexer design remains for bindings without a kernel driver, such as ASPEED LPC. The [Linux kernel MCTP](#linux-kernel-mctp) section covers the core, UAPI and network drivers.

```mermaid
graph TD;
    APP[pldmd, spdmd, nvme and VDM services] -->|AF_MCTP send and receive| CORE[Kernel MCTP core];
    APP -->|D-Bus endpoint discovery| MCTPD[mctpd];
    MCTPD -->|netlink addresses and routes| CORE;
    MCTPD -->|control messages over AF_MCTP| CORE;
    CORE --> NET[mctp-i2c, mctp-i3c, mctp-usb and mctp-serial netdevs];
    NET --> DEV[Endpoints and bridges];
```

### Message exchange

Applications open a socket, address a peer by network, EID and message type, and let the kernel allocate a tag:

```c
int sd = socket(AF_MCTP, SOCK_DGRAM, 0);
struct sockaddr_mctp addr = {
    .smctp_family = AF_MCTP,
    .smctp_network = MCTP_NET_ANY,   /* default network */
    .smctp_addr.s_addr = eid,
    .smctp_type = 1,                 /* PLDM */
    .smctp_tag = MCTP_TAG_OWNER,     /* kernel allocates the tag */
};
sendto(sd, req, req_len, 0, (struct sockaddr *)&addr, sizeof(addr));
recvfrom(sd, rsp, sizeof(rsp), 0, (struct sockaddr *)&addr, &addr_len);
```

- The kernel inserts the message-type byte from `smctp_type` on transmit and removes it on receive, so buffers hold only the payload after the type byte.
- The response comes back with the same tag and `MCTP_TAG_OWNER` clear. A requester that needs one tag across several messages preallocates it with `SIOCMCTPALLOCTAG` (Linux 5.18) or the network-scoped `SIOCMCTPALLOCTAG2` (Linux 6.9).
- Responders `bind()` to a message type (and optionally a network and EID) to receive requests.

### Control plane

`mctpd` performs the bus-owner or endpoint role on each interface. As bus owner it runs the walkthrough above, sets local addresses and routes over netlink, and publishes one D-Bus object per endpoint under `/au/com/codeconstruct/mctp1/networks/<net>/endpoints/<eid>` with the `xyz.openbmc_project.MCTP.Endpoint` interface. Consumers find endpoints through the object mapper by that interface and its `SupportedMessageTypes`, then use sockets directly; message payloads never cross D-Bus. Manual configuration uses the `mctp` tool:

```bash
mctp link set mctpi2c1 up
mctp addr add 8 dev mctpi2c1
mctp route add 9 via mctpi2c1
mctp route add 20-29 gw 9            # Linux 6.17 or later
```

## Security and Operational Boundaries

| Concern | Required integration behavior |
|:--|:--|
| No authentication or confidentiality | MCTP is a trusted-bus transport. Authenticate devices with SPDM and protect payloads with secured messages (type `0x06`) where the threat model includes the bus. |
| Source EID is not authenticated | Do not authorize requests by source EID alone. Bind privileged vendor or management commands to an authenticated SPDM session, or restrict them to interfaces that cannot carry untrusted traffic. |
| Local privilege | The kernel requires `CAP_NET_BIND_SERVICE` to `bind()` and `CAP_NET_RAW` to send on `AF_MCTP`, and address or route changes need `CAP_NET_ADMIN`. Grant each service only the capabilities it needs, and restrict `mctpd` methods that assign EIDs or change routes through D-Bus policy. |
| Tag exhaustion | There are 8 tag values for requests to each peer. Unanswered requests hold a tag for 6 seconds in Linux, so a burst of timeouts can block new requests to that peer. Bound concurrency per endpoint and release preallocated tags. |
| EID reuse | A reused EID can reach a different device. Key endpoint state on UUID and invalidate upper-layer sessions when the UUID behind an EID changes. |
| Physically addressed and transport-specific traffic | Messages to EID 0 are not bridged, and commands `0xF0`–`0xFF` are addressed only to endpoints on the same medium. Use them only for discovery and setup on a directly attached bus. |
| Vendor-defined messages | Types `0x7E` and `0x7F` carry arbitrary vendor command sets. Register handlers explicitly and allowlist vendor IDs and commands per endpoint. |
| Shared physical buses | SMBus/I2C buses may be shared with non-MCTP devices and multiple masters. Mux selection and arbitration belong in the binding driver; FRU scans and other I2C users must not probe MCTP endpoints. |

## Implementations in upstream OpenBMC

Linux `AF_MCTP` handles message transport; CodeConstruct `mctpd` handles discovery, EIDs and endpoint inventory; applications use sockets directly. `openbmc/libmctp` remains an option for bindings without a kernel driver.

**Inventory refresh: 2026-11-08 (UTC).** Revisions below are the branch heads reviewed on that date. Source presence is not a conformance result, an enabled image configuration, a successful interoperability test or hardware qualification. Open review items are proposals, not implemented behavior.

| Project | Reviewed branch / revision | Role |
|:--|:--|:--|
| [Linux kernel](https://github.com/torvalds/linux/tree/fa4ad798f6f681031775266044ba1b0cf3c670bd/net/mctp) | `master` / `fa4ad798` (v7.4-rc1) | In-kernel MCTP core, `AF_MCTP` sockets, netlink configuration and transport drivers |
| [CodeConstruct `mctp`](https://github.com/CodeConstruct/mctp/tree/e48506b0c1a82a279f07127ed4761f2f4e77227e) | `main` / `e48506b0`; latest release v2.7 / `eca0e9a7` | `mctp` configuration tool and `mctpd` control daemon; upstream OpenBMC choice |
| [OpenBMC `libmctp`](https://github.com/openbmc/libmctp/tree/ab58506f08dbda562fccaa66340faad9c2e96fa4) | `master` / `ab58506f` | Portable C userspace MCTP stack with ASPEED LPC, I2C and serial bindings |

### Linux kernel MCTP

#### Kernel architecture

Linux implements the [MCTP base protocol](DMTF-Specifications.md) in the [core](#core) and transport bindings in [network drivers](#network-drivers). Applications implement upper-layer protocols such as SPDM, PLDM and NVMe-MI in userspace and may expose higher-level Redfish or IPMI interfaces.

![mctp-app-topology.svg](assets/mctp/mctp-app-topology-pcc.svg)

#### Kernel version timeline

Verified against mainline `torvalds/linux` with `git describe --contains` on 2026-11-08 (mainline head `fa4ad798f6f6`, v7.4-rc1+). Only changes with a confirmed first release tag are listed.

| Kernel | Release | MCTP changes |
|:--|:--|:--|
| 5.15 | Oct 2021 | MCTP core (`net/mctp`), `AF_MCTP` sockets, address/route/neighbour netlink APIs, packet forwarding between interfaces in the same MCTP network |
| 5.16 | Jan 2022 | Tag flows (`CONFIG_MCTP_FLOWS`), extended addressing (`MCTP_OPT_ADDR_EXT`), KUnit tests |
| 5.17 | Mar 2022 | MCTP-over-serial driver (`mctp-serial.c`, DSP0253) |
| 5.18 | May 2022 | MCTP-over-I2C/SMBus driver (`mctp-i2c.c`, DSP0237, including I2C mux topologies); explicit tag ioctls `SIOCMCTPALLOCTAG` / `SIOCMCTPDROPTAG` |
| 6.7 | Jan 2024 | MCTP-over-I3C driver (`mctp-i3c.c`, DSP0233) |
| 6.9 | May 2024 | Network-scoped tag allocation ioctls (`SIOCMCTPALLOCTAG2` / `SIOCMCTPDROPTAG2`) |
| 6.13 | Jan 2025 | `IFLA_MCTP_PHYS_BINDING` link attribute reports the DSP0239 physical binding to userspace |
| 6.15 | May 2025 | MCTP-over-USB host driver (`mctp-usb.c`, DSP0283) |
| 6.17 | Sep 2025 | Gateway routes (`route ... gw <eid>`), routing-database split and route tests; local fragmentation uses the smaller of the device and route MTU |
| 7.3 | Oct 2026 | MCTP-over-USB common library (`mctp-usblib.c`) with KUnit tests; DSP0283 1.1 packet spanning for interface subclass `0x02` (MTU up to 8187); multiple URBs in flight |

Later fixes in the 7.x series cover route reference counting, reassembly start-of-message handling, I2C length and skb leaks, serial zero-length overflow and I3C probe/locking. There is no mainline PCIe-VDM, MMBI or KCS netdev and no USB gadget-side MCTP function. An MCTP-over-PCC driver (`mctp-pcc`) has been submitted to netdev but is not merged as of 2026-11-13 (v45 under review); see [MCTP over PCC](#mctp-over-pcc).

#### Core

The MCTP core in `net/mctp` connects the userspace socket API to the transport drivers. MCTP uses connectionless `SOCK_DGRAM` sockets.

**Key Concepts**

| Concept | Description |
|---------|-------------|
| Endpoint ID (EID) | L3 address that identifies an MCTP endpoint within a network. |
| Network | Isolated address space; multiple networks can coexist with overlapping EIDs. |
| Message tag | Correlates requests and responses; the kernel allocates tags and tracks tag ownership. |
| Message integrity check | Optional message integrity check footer (DSP0236 section 4.3). |
| Fragmentation | Locally sent messages are split into packets no larger than the route's effective MTU, and received packets are reassembled. Forwarded packets are not re-fragmented. |

**Core source files**

- `af_mctp.c`: Implements Linux socket support for `PF_MCTP` protocol family, the code is invoked from core socket framework when an application opens `socket()` with `AF_MCTP`/`PF_MCTP`. The code implements callbacks for various system calls on MCTP socket, these are similar to IP networking socket entrypoints.

-  `device.c`: Implements the glue for MCTP network interface. MCTP drivers create network interface (`netdev`) for each HW bus supporting MCTP and register with MCTP core using `mctp_register_netdev()`. This file also implements netlink device address API - `RTM_NEWADDR` (assign EID i.e. address to netdev), `RTM_DELADDR` (delete EID), `RTM_GETADDR` (dump address), similar to IP networking.

-  `neigh.c`: Implements neighbor lookup table similar to IP networking, which translates L3 address (EID) to L2 address (I2C / I3C address). It also implements netlink API for neighbor table management by userspace - `RTM_NEWNEIGH` (new neigh table entry), `RTM_DELNEIGH` (delete entry), `RTM_GETNEIGH` (dump neigh table).

-  `route.c`: This implements MCTP routing table, which provides lookup of destination EID to determine next hop and interface. It also implements netlink API to manage routing table entries - `RTM_NEWROUTE`, `RTM_DELROUTE`, `RTM_GETROUTE` (dump routing info).

   Additional functionality provided by `route.c`:
   - MCTP fragmentation on egress (splitting locally sent messages larger than the MTU into packets)
   - Fragment reassembly on ingress (combining fragmented messages)
   - Per-route and per-network configuration

   MCTP routing lookup is performed in both inbound and outbound paths. Unlike IP networking, MCTP route entries are not autonomously learned by the kernel; they must be configured using netlink API from userspace by `mctpd` or the [`mctp`](#implementations-in-upstream-openbmc) tool, similar to the [`ip`](https://www.man7.org/linux/man-pages/man8/ip-route.8.html) tool.

**Transmit Flow**

When an application sends an MCTP message:
1. `mctp_sendmsg()` validates destination EID and performs route lookup
2. If local delivery, message is queued to receiving socket(s)
3. If external delivery:
   - Neighbor lookup translates EID to L2 address
   - Message is fragmented into packets no larger than the route's effective MTU (see [MTU](#transmission-unit-and-mtu-by-binding))
   - Each fragment is enqueued for transmission via driver
4. Driver transmits fragment(s) over the transport medium

**Receive Flow**

When MCTP driver receives a message:
1. Driver delivers packet to MCTP I2C/I3C/USB core for preprocessing
2. MCTP core performs route lookup on destination EID; a packet for a non-local EID is forwarded unmodified (see Bridging & Forwarding below)
3. If packet is fragmented, it is queued in reassembly buffer (`sk_key` structure)
4. When all fragments are received, reassembly completes the message
5. `mctp_local_input()` queues complete message to receiving socket(s) by matching EID and message type
6. Application retrieves message via `recvmsg()` or `recvfrom()`

#### Bridging and forwarding

The kernel forwards a received packet whose destination EID is not local. Forwarding has existed since 5.15 and works only between interfaces in the same MCTP network, because the route lookup uses the network of the ingress interface. It lets the BMC act as an MCTP bridge between transport segments (e.g., I2C ↔ USB, I2C ↔ I3C). Linux 6.17 added gateway routes, which reach a range of EIDs through an intermediate bridge endpoint rather than a directly attached interface.

**Route Types**

| Route | Since | `mctp` syntax | Next hop |
|:--|:--|:--|:--|
| Direct | 5.15 | `mctp route add <eid>[-<eid>] via <ifname> [mtu <mtu>]` | The destination EID on `<ifname>`, mapped to a physical address by the neighbour table (none needed on point-to-point links) |
| Gateway | 6.17 | `mctp route add <eid>[-<eid>] gw <eid> [net <net>] [mtu <mtu>]` | The gateway EID, resolved recursively to a direct route (up to 32 levels) |

A direct route takes its network from the interface, so `net` cannot be combined with `via`.

```sh
# Example: BMC bridges an I2C segment (mctpi2c0) and a USB segment (mctpusb0).
# Interfaces start in network 1; both must stay in the same network to forward.

# Assign local EIDs
mctp addr add 8 dev mctpi2c0
mctp addr add 9 dev mctpusb0

# Direct route: EID 0x20 is the USB peer (point-to-point, no neighbour entry)
mctp route add 0x20 via mctpusb0

# Direct route: EID 0x30 is the I2C device at 7-bit address 0x62 (lladdr is hex)
mctp route add 0x30 via mctpi2c0
mctp neigh add 0x30 dev mctpi2c0 lladdr 62

# Gateway route (6.17+): EIDs 0x40-0x4f sit behind bridge EID 0x20; limit to TU 64
mctp route add 0x40-0x4f gw 0x20 mtu 68
```

**Forwarding Path**

When a message arrives on one interface destined for an EID on another:
1. MCTP core looks up the destination EID in the routing table of the ingress interface's network
2. The packet is not delivered locally; it is sent unmodified on the egress route, keeping its source EID, tag and flags
3. A gateway route resolves to the direct route of its gateway EID, and the neighbour table maps the next-hop EID to an L2 address on the egress interface
4. The packet is transmitted if it fits the egress MTU; a larger packet is dropped with `-EMSGSIZE`

**Key Considerations**

- **Network scope**: The kernel forwards only within one MCTP network. Put bridged interfaces in the same network and use separate networks only for segments that must stay isolated
- **MTU**: Forwarded packets are never re-fragmented. The originator must fragment to the smallest MTU on the path, which DSP0236 Query Hop discovers, and route MTUs should reflect that path. See [Transmission unit and MTU by binding](#transmission-unit-and-mtu-by-binding)
- **Userspace coordination**: `mctpd` or equivalent must configure the routes/neighbors; the kernel does not discover topology
- **Tag preservation**: Forwarded packets are unmodified, so the tag and tag-owner bit pass through and the endpoints correlate requests and responses end to end

#### Network drivers

MCTP drivers are located in `drivers/net/mctp`. Each of the drivers create a network interface (`netdev`) for every HW interface (enabled for MCTP) and work with the respective HW subsystem (bus drivers) for receiving and transmitting over HW bus.

Each driver sets the default, minimum and maximum MTU of its network device from the limits of its bus. Protocol transmission-unit limits by binding are summarized in [Transmission unit and MTU by binding](#transmission-unit-and-mtu-by-binding); driver MTUs and runtime selection are implementation details covered on this page.

**Source**

- `mctp-i2c.c`: I2C/SMBus transport binding driver (since v5.18).
- `mctp-i3c.c`: I3C transport binding driver (since v6.7).
- `mctp-serial.c`: MCTP over UART/serial implementation (since v5.17).
- `mctp-usb.c`: MCTP over USB host implementation (since v6.15, per DMTF DSP0283).
- `mctp-usblib.c`: MCTP-over-USB common library for host- and gadget-side drivers, adding DSP0283 1.1 packet spanning (since v7.3).
- `mctp-pcc.c`: MCTP over ACPI Platform Communication Channel (DSP0292); submitted, not merged (v45 under review), see [below](#mctp-over-pcc).
- There are currently no upstream drivers for PCIe VDM, MMBI or KCS, and no USB gadget-side function.

#### MCTP over I2C

**Device Tree Binding**

Source: `Documentation/devicetree/bindings/net/mctp-i2c-controller.yaml`

To enable any I2C bus for MCTP, it must contain `mctp-controller` property. I2C devices behind I2C mux are also supported.

`compatible = "mctp-i2c-controller"` property specifies local I2C slave address to listen to. This can be only at the root I2C node, not subordinate bus behind I2C mux.

```C
i2c1: i2c {
        #address-cells = <1>;
        #size-cells = <0>;
        mctp-controller;

        mctp@50 {
                compatible = "mctp-i2c-controller";
                reg = <(0x50 | I2C_OWN_SLAVE_ADDRESS)>;
        };
};

i2c-mux {
        #address-cells = <1>;
        #size-cells = <0>;
        i2c-parent = <&i2c1>;

        i2c6: i2c@1 {
                #address-cells = <1>;
                #size-cells = <0>;
                reg = <1>;
                mctp-controller;
        };
};
```

MCTP I2C driver creates a new `i2c_client` to interact with I2C core.

**Receive / Transmit Flow**

```mermaid
sequenceDiagram
    participant Userspace
    participant Socket
    participant MCTPCore as MCTP Core
    participant MCTPI2C as MCTP I2C
    participant I2CCore as I2C Core
    participant I2CBusDriver as I2C Bus Driver

    %% Transmit Flow
    Userspace->>Socket: sendto(), sendmsg(), send()
    Socket-->>MCTPCore: mctp_sendmsg()
    MCTPCore-->>MCTPCore: mctp_route_lookup()
    Note over MCTPCore,Socket: Local transmission
    MCTPCore-->>Socket: mctp_local_output()
    MCTPCore-->>MCTPCore: mctp_neigh_lookup()
    Note over MCTPCore,MCTPI2C: External transmission
    MCTPCore-->>MCTPI2C: ndo_start_xmit() [mctp_i2c_start_xmit()]
    MCTPI2C-->>I2CCore: i2c_transfer()
    I2CCore-->>I2CBusDriver: adapter->master_xfer()

    %% Receive Flow
    I2CBusDriver-->>I2CCore: Interrupt / Polling
    I2CCore-->>MCTPI2C: i2c_transfer() complete
    MCTPI2C-->>MCTPCore: mctp_i2c_rx_complete()
    MCTPCore-->>MCTPCore: mctp_route_input()
    Note over MCTPCore,Socket: Local delivery
    MCTPCore-->>Socket: mctp_local_input()
    Socket-->>Userspace: recvmsg(), recvfrom(), read()
```

**MTU**

`mctp-i2c` sets a default and maximum MTU of 254 and a minimum of 68. 254 is the largest packet an 8-bit SMBus byte count allows (TU 250), since the count also covers the source address byte; the MCTP core rejects larger packets with `-EMSGSIZE`. See [Transmission unit and MTU by binding](#transmission-unit-and-mtu-by-binding).

#### MCTP over I3C
[Kernel I3C Subsystem Documentation](https://docs.kernel.org/driver-api/i3c/index.html)

**Device Tree Binding**

Source: `Documentation/devicetree/bindings/i3c/i3c.yaml`

To enable any I3C bus for MCTP, it must contain `mctp-controller` property. An MCTP I3C interface will be created for each I3C bus with this property.

```C
&i3c2 {
	status = "okay";
	mctp-controller;
};
```

**Receive / Transmit Flow**

```mermaid
sequenceDiagram
    participant Userspace
    participant Socket
    participant MCTPCore as MCTP Core
    participant MCTPI3C as MCTP I3C
    participant I3CCore as I3C Core
    participant I3CBusDriver as I3C Bus Driver

    %% Transmit Flow
    Userspace->>Socket: sendto(), sendmsg(), send()
    Socket-->>MCTPCore: mctp_sendmsg()
    MCTPCore-->>MCTPCore: mctp_route_lookup()
    Note over MCTPCore,Socket: Local transmission
    MCTPCore-->>Socket: mctp_local_output()
    MCTPCore-->>MCTPCore: mctp_neigh_lookup()
    Note over MCTPCore,MCTPI3C: External transmission
    MCTPCore-->>MCTPI3C: ndo_start_xmit() [mctp_i3c_start_xmit()]
    MCTPI3C-->>I3CCore: i3c_device_do_priv_xfers()
    I3CCore-->>I3CBusDriver: ops->priv_xfers()

    %% Receive Flow
    I3CBusDriver-->>I3CCore: Interrupt / Polling
    I3CCore-->>MCTPI3C: Transfer complete
    MCTPI3C-->>MCTPCore: mctp_i3c_rx_complete()
    MCTPCore-->>MCTPCore: mctp_route_input()
    Note over MCTPCore,Socket: Local delivery
    MCTPCore-->>Socket: mctp_local_input()
    Socket-->>Userspace: recvmsg(), recvfrom(), read()
```

**MTU**

`mctp-i3c` sets a default and maximum MTU of 65535 and a minimum of 68. Each peer's maximum write length (MWL) and maximum read length (MRL) are read from the I3C core. A transmit is dropped when the packet plus PEC exceeds the peer's MWL, so set the route MTU for each peer to at most MWL − 1.

#### MCTP over PCC

MCTP over PCC ([DSP0292 1.0.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0292_1.0.0_0.pdf)) carries MCTP packets between host software (OSPM) and an Auxiliary Management Controller (AMC) or platform firmware. It uses ACPI [Platform Communication Channel](https://uefi.org/htmlspecs/ACPI_Spec_6_4_html/14_Platform_Communications_Channel/Platform_Comm_Channel.html) Extended subspaces: shared memory plus doorbell and completion registers described by the PCCT. The `mctp-pcc` driver, from Adam Young (Ampere Computing), runs on the host side of ACPI servers and uses the PCC mailbox controller (`drivers/mailbox/pcc.c`). It is not a BMC device-tree transport.

**Status (2026-11-13):** submitted to netdev, but not in mainline, net-next or linux-next. The latest posting is v45 (2026-07-21), whose driver patch depends on PCC mailbox changes in the same series. The details below describe v45 and may change before merge.

Kconfig `MCTP_TRANSPORT_PCC` is tristate and depends on `ACPI`, `PCC` and `CPU_LITTLE_ENDIAN`; the module is `mctp-pcc`.

**ACPI Description**

| Item | v45 behaviour |
|:--|:--|
| Device match | `acpi_driver` `mctp_pcc` binds DSDT/SSDT devices with `_HID` `DMT0001` |
| Channels | `_CRS` must contain exactly two `Address32` resources whose `Minimum` is a PCCT subspace index. The first is the outbox (host transmit, Extended PCC type 3), the second the inbox (host receive, type 4). Anything else fails probe with `-EINVAL` |
| Channel check | `pcc_mbox_query_channel()`, added by patch 4/7, checks subspace types and sizes without opening the channels, so the platform cannot send before the driver is ready |
| Network device | `mctppcc<inbox index>`, `ARPHRD_MCTP`, `IFF_NOARP`, `hard_header_len` 16, default TX queue length |
| Binding ID | `MCTP_PHYS_BINDING_PCC` (`0x08`) through `IFLA_MCTP_PHYS_BINDING`; the DSP0292 physical media identifier is `0x1A` |
| Physical address | DSP0292: PCCT Parent ID (4 bytes), In Channel Subspace ID (2) and Out Channel Subspace ID (2). The driver itself uses no link-layer address |
| Topology | Strictly peer-to-peer between two parties. The AMC side is the bus owner and assigns EIDs when dynamic EIDs are used |

The series has no ASL example; platform firmware defines the PCCT subspaces and the `DMT0001` device.

**Wire Format**

Each subspace starts with the 16-byte Extended PCC shared-memory header (`struct acpi_pcct_ext_pcc_shared_memory`), followed by the MCTP packet. Fields are little-endian.

| Offset | Field | Content |
|:--|:--|:--|
| 0 | Signature | `0x50434300` ("PCC") ORed with the subspace ID |
| 4 | Flags | Bit 0 `PCC_CMD_COMPLETION_NOTIFY`; the driver sets it on transmit |
| 8 | Length | Bytes from Command to the end of the MCTP packet (4 + packet length) |
| 12 | Command | ASCII `MCTP` |
| 16 | MCTP transport header | 4 bytes |
| 20 | MCTP message body | Up to subspace length − 20 |

On receive the driver drops a message, counting `rx_dropped`, if Length is shorter than Command plus the MCTP header (8 bytes), longer than the subspace size − 12, or Command is not `MCTP`.

**Receive / Transmit Flow**

```mermaid
sequenceDiagram
    participant Userspace
    participant Socket
    participant MCTPCore as MCTP Core
    participant MCTPPCC as MCTP PCC
    participant PCCMailbox as PCC Mailbox
    participant Platform

    %% Transmit Flow
    Userspace->>Socket: sendto(), sendmsg(), send()
    Socket-->>MCTPCore: mctp_sendmsg()
    MCTPCore-->>MCTPCore: mctp_route_lookup()
    MCTPCore-->>MCTPCore: mctp_local_output(), mctp_dst_output()
    MCTPCore-->>MCTPPCC: dev_queue_xmit(), ndo_start_xmit() [mctp_pcc_tx()]
    Note over MCTPPCC: Push PCC header, netif_stop_queue()
    MCTPPCC-->>PCCMailbox: mbox_send_message()
    PCCMailbox-->>MCTPPCC: tx_prepare [mctp_pcc_tx_prepare()]
    Note over MCTPPCC,PCCMailbox: memcpy_toio() into type 3 shared memory
    PCCMailbox-->>Platform: Ring type 3 doorbell
    Platform-->>PCCMailbox: Command-complete interrupt
    PCCMailbox-->>MCTPPCC: pcc_mbox_irq(), tx_done [mctp_pcc_tx_done()]
    Note over MCTPPCC: Consume skb, netif_wake_queue()

    %% Receive Flow
    Note over Platform: Write type 4 shared memory
    Platform-->>PCCMailbox: Type 4 doorbell interrupt
    PCCMailbox-->>MCTPPCC: pcc_mbox_irq(), rx_callback [mctp_pcc_client_rx_callback()]
    Note over MCTPPCC: Validate header, memcpy_fromio() into skb
    MCTPPCC-->>MCTPCore: netif_rx()
    PCCMailbox-->>Platform: pcc_chan_acknowledge()
    MCTPCore-->>MCTPCore: mctp_pkttype_receive(), mctp_route_lookup()
    Note over MCTPCore,Socket: Local delivery
    MCTPCore-->>Socket: mctp_dst_input(), sock_queue_rcv_skb()
    Socket-->>Userspace: recvmsg(), recvfrom(), read()
```

- **Transmit:** `mctp_pcc_tx()` stops the queue before `mbox_send_message()` and wakes it once the message is queued. If the mailbox's software queue is full, it returns `NETDEV_TX_BUSY` and the queue stays stopped until a completion wakes it. A packet larger than the type 3 shared memory is dropped (`tx_dropped`). The skb is held until the completion interrupt, or polled completion when the PCCT has no interrupt, calls `mctp_pcc_tx_done()` in hard-IRQ context.
- **Receive:** the callback copies the packet out of type 4 shared memory before returning. `pcc_mbox_irq()` then calls `pcc_chan_acknowledge()`, which rings the platform doorbell when the platform set `PCC_CMD_COMPLETION_NOTIFY`.
- **Lifecycle:** `ndo_open` requests the outbox and then the inbox channel; each must be at least 84 bytes, else `-EINVAL`. Messages are received only while the interface is up. `ndo_stop` frees the inbox, drops the in-flight and queued mailbox messages (counted as `tx_dropped`), frees the outbox and wakes the queue.

**MTU**

`mctp-pcc` sets a default and minimum MTU of 68 and a maximum of min(outbox, inbox shared-memory size) − 16. This equals the DSP0292 maximum TU (subspace length − 20) plus the 4-byte MCTP header. Each subspace must be at least 84 bytes (16 + 68). DSP0292 recommends subspaces large enough for whole application messages to avoid fragmentation, noting that 128 or 256 bytes of message space suits most uses; SPDM and PLDM transfers may need more or rely on their own chunking. The default stays at 68; raise it with `mctp link set mctppcc<N> mtu <size>` when both subspaces and the peer support it.

**Security**

The v45 commit message records these constraints:
- PCC shared memory and doorbell registers exist whether or not the driver is loaded; the driver does not create them.
- The interface appears only when ACPI exposes the PCC subspaces and the `DMT0001` device.
- The interface is exposed through `AF_MCTP`, so local userspace can send arbitrary MCTP packets. The remote controller must validate all traffic.
- Platform vendors should give users a way to disable MCTP over PCC.

**Upstream Status**

The series was first posted as [v1](https://lore.kernel.org/all/20240513173546.679061-1-admiyo@os.amperecomputing.com/) on 2024-05-13. As of the 2026-11-13 snapshot, the latest posting, [v45](https://lore.kernel.org/all/20260721175258.87600-1-admiyo@os.amperecomputing.com/) (2026-07-21), has 7 patches; the driver is [5/7](https://lore.kernel.org/all/20260721175258.87600-6-admiyo@os.amperecomputing.com/). The series covers PCC mailbox lifecycle, error reporting and channel validation as prerequisites for the MCTP driver.

<details>
<summary>All 7 patches in the PCC v45 series and related kernel changes (2026-11-13 snapshot)</summary>

| Patch | Change |
|:--|:--|
| 1/7 | PCC: map and unmap shared memory at channel startup and teardown |
| 2/7 | PCC: ignore errors on type 4 channels |
| 3/7 | PCC: report errors to PCC clients |
| 4/7 | PCC: add `pcc_mbox_query_channel()` |
| 5/7 | `mctp pcc: Implement MCTP over PCC Transport`: MAINTAINERS, Kconfig, Makefile and new `drivers/net/mctp/mctp-pcc.c` (466 lines) |
| 6/7 | PCC: synchronize the IRQ before releasing shared memory |
| 7/7 | PCC: wrap `chan_in_use` in `READ_ONCE` / `WRITE_ONCE`; mainline 7.3 has a similar change in `3360b088175d` |

Related PCC changes in mainline:

| Kernel | Commits |
|:--|:--|
| 6.17 | `5378bdf6a611` (Adam Young) PCC shared-buffer management for clients; reverted in 7.0 by `f82c3e62b6b8` |
| 7.0 | Sudeep Holla: `a5695dedb766` `->last_tx_done()`, `3349f800609e` txdone IRQ or polling from PCCT flags, `9c753f7c953c` Tx completion in the IRQ, `9f3bbbb72ad0` initialize shared memory before binding the client, `c2b69f71ffd0` clear pending responder IRQs. Mark Brown: `673327028cd6` remove spurious `IRQF_ONESHOT` |
| 7.3 | `1b7fd7229558` notify clients on polled completion, `0ffc8ef66122` check the shared-memory signature, `3360b088175d` fix command timeout from a missed interrupt |
| 7.4 | `4ac21f3fac3e` free the channel before unmapping shared memory, `c5064ac26650` serialize channel updates with shared-memory teardown |

Pending PCC patches (October 2026) include "Release probe resources on failure" (Sudeep Holla), "Complete the transfer when the platform flags an error" v2 (Breno Leitao) and "validate PCCT subspaces" v3 (Jiale Yao). A downstream kernel that wants MCTP over PCC before merge would need the driver, `pcc_mbox_query_channel()` and the PCC fixes it depends on.

</details>

#### MCTP over USB

**Receive / Transmit Flow**

```mermaid
sequenceDiagram
    participant Userspace
    participant Socket
    participant MCTPCore as MCTP Core
    participant MCTPUSB as MCTP USB
    participant USBCore as USB Core
    participant USBDeviceDriver as USB Device Driver

    %% Transmit Flow
    Userspace->>Socket: sendto(), sendmsg(), send()
    Socket-->>MCTPCore: mctp_sendmsg()
    MCTPCore-->>MCTPCore: mctp_route_lookup()
    Note over MCTPCore,Socket: Local transmission
    MCTPCore-->>Socket: mctp_local_output()
    MCTPCore-->>MCTPCore: mctp_neigh_lookup()
    Note over MCTPCore,MCTPUSB: External transmission
    MCTPCore-->>MCTPUSB: ndo_start_xmit() [mctp_usb_start_xmit()]
    MCTPUSB-->>USBCore: usb_submit_urb()
    USBCore-->>USBDeviceDriver: .submit()

    %% Receive Flow
    USBDeviceDriver-->>USBCore: Interrupt / URB completion
    USBCore-->>MCTPUSB: usb_complete()
    MCTPUSB-->>MCTPCore: mctp_usb_rx_complete()
    MCTPCore-->>MCTPCore: mctp_route_input()
    Note over MCTPCore,Socket: Local delivery
    MCTPCore-->>Socket: mctp_local_input()
    Socket-->>Userspace: recvmsg(), recvfrom(), read()
```

**MTU**

`mctp-usb` defaults to MTU 68 with a minimum of 68 and a maximum of 251 under DSP0283 1.0 framing, whose 8-bit length includes the 4-byte USB transport header. From 7.3, an interface with subclass `0x02` uses DSP0283 1.1 packet spanning and allows up to 8187. The default stays at 68 for baseline interoperability; raise it with `mctp link set <dev> mtu <N>` once the peer supports a larger TU.

#### UAPI

**Datapath: AF_MCTP sockets**

Applications open `socket(AF_MCTP, SOCK_DGRAM, 0)` and exchange complete messages with `sendto()` / `sendmsg()` and `recvfrom()` / `recvmsg()`. Blocking and non-blocking operation are supported. See [Message exchange](#message-exchange) for a `sockaddr_mctp` example.

| Field | Role |
|:--|:--|
| `smctp_family` | `AF_MCTP` |
| `smctp_network` | Local MCTP network identifier; `MCTP_NET_ANY` selects the default network |
| `smctp_addr.s_addr` | Peer EID for send operations |
| `smctp_type` | Message type; the kernel inserts the type byte on transmit and removes it on receive |
| `smctp_tag` | Requesters set `MCTP_TAG_OWNER` for kernel tag allocation; the response carries the same tag with ownership clear |

Responders bind to a message type and optionally a network and EID. Tags correlate requests and responses. Applications that need a tag across multiple messages can reserve it with `SIOCMCTPALLOCTAG` / `SIOCMCTPDROPTAG` (5.18), or use the network-scoped `SIOCMCTPALLOCTAG2` / `SIOCMCTPDROPTAG2` (6.9). Local EIDs and routes must be configured before ordinary EID-addressed traffic can flow.

`MCTP_OPT_ADDR_EXT` enables extended addressing (5.16). Socket receive/send buffers and timeouts bound queued messages and waiting time. Grant only the [capabilities required by the service](#security-and-operational-boundaries).

**Control: AF_NETLINK and rtnetlink**

The MCTP core exposes configuration through rtnetlink. `mctpd` and the `mctp` tool configure addresses, routes and neighbours; the kernel does not autonomously discover or learn the topology.

| Configuration | Operations | Purpose |
|:--|:--|:--|
| Local addresses | `RTM_NEWADDR`, `RTM_DELADDR`, `RTM_GETADDR` | Assign, remove or list local EIDs on a network device |
| Neighbours | `RTM_NEWNEIGH`, `RTM_DELNEIGH`, `RTM_GETNEIGH` | Map a next-hop EID to a medium-specific physical address |
| Routes | `RTM_NEWROUTE`, `RTM_DELROUTE`, `RTM_GETROUTE` | Configure direct and gateway routes and inspect routing state |
| Links | Network-device configuration; `IFLA_MCTP_PHYS_BINDING` from 6.13 | Configure link/network properties and report the physical binding |

Address, route, neighbour and link-state monitoring lets userspace react to configuration changes. See the [control-plane example](#control-plane) and [bridging and forwarding](#bridging-and-forwarding) for `mctp` commands, and the [Netlink Handbook](https://docs.kernel.org/userspace-api/netlink/index.html) for the general socket interface.

#### I/O path

![Kernel MCTP I2C and I3C stack](assets/mctp/kernel-mctp-stack.svg)

The diagram shows the kernel I2C/I3C layers alongside a historical D-Bus-to-daemon application path. In the upstream `AF_MCTP` model described here, applications send and receive directly through sockets; `mctpd` supplies control-plane discovery and routing, not application-payload forwarding.

**Outbound: application to device**

1. The application sends a message through `sendto()` or `sendmsg()` with the destination network, EID and message type.
2. The MCTP socket/core path performs route and neighbour lookup and fragments a locally originated message to the effective MTU.
3. Packets reach the network interface through `dev_queue_xmit()` and the binding driver's `ndo_start_xmit()`.
4. The binding driver frames each packet and submits it to the physical transport's bus driver.
5. The low-level driver transmits the packet to the device.

**Inbound: device to application**

1. The physical transport receives a packet and invokes the binding driver's callback.
2. The binding driver delivers it through `netif_rx()` to the `ETH_P_MCTP` protocol handler.
3. The core looks up the destination in the ingress network. Non-local packets are forwarded without re-fragmentation.
4. For local delivery the core reassembles fragments, matches the socket using endpoint, message type and tag context, and queues the message.
5. The application receives the payload and source address through `recvmsg()` or `recvfrom()`.

### CodeConstruct mctp and mctpd

[`CodeConstruct/mctp`](https://github.com/CodeConstruct/mctp) contains the `mctp` netlink tool, the `mctpd` control daemon, test clients and `mctp-bench`. `mctpd` performs MCTP control only; applications exchange payloads directly over `AF_MCTP`.

#### D-Bus model

`mctpd` owns `au.com.codeconstruct.MCTP1` with root `/au/com/codeconstruct/mctp1`.

| Object | Interfaces | Purpose |
|:--|:--|:--|
| `/au/com/codeconstruct/mctp1` | `au.com.codeconstruct.MCTP1` | `RegisterTypeSupport` and `RegisterVDMTypeSupport` let local responders advertise message types and vendor command sets. Registrations are dropped when the caller leaves the bus. |
| `.../interfaces/<name>` | `MCTP.Interface1`, `MCTP.BusOwner1` | `NetworkId` and `Role` (bus owner, endpoint or unknown). Bus-owner methods: `SetupEndpoint`, `AssignEndpoint`, `AssignEndpointStatic`, `AssignBridgeStatic`, `LearnEndpoint`. |
| `.../networks/<net>` | `MCTP.Network1` | `LearnEndpoint` for an EID already reachable on that network |
| `.../networks/<net>/endpoints/<eid>` | `xyz.openbmc_project.MCTP.Endpoint`, `xyz.openbmc_project.Common.UUID`, `MCTP.Endpoint1`, `MCTP.Bridge1` | Endpoint EID, network, supported message types and UUID; `SetMTU` and `Remove`; bridge `PoolStart` and `PoolEnd` |

`MCTP.*` names above are under `au.com.codeconstruct`. Consumers should depend on the `xyz.openbmc_project.MCTP.Endpoint` interface and its `SupportedMessageTypes` property, not on the CodeConstruct object path.

#### Configuration

`/etc/mctpd.conf` is TOML:

| Setting | Default | Purpose |
|:--|:--|:--|
| `role` | `bus-owner` | `bus-owner`, `endpoint`, or `unknown` for per-interface roles |
| `[mctp] message_timeout_ms` | Implementation default | Control-message response timeout |
| `[mctp] uuid` | None | Local endpoint UUID |
| `[bus-owner] dynamic_eid_range` | `[8, 254]` | EIDs available for dynamic assignment |
| `[bus-owner] max_pool_size` | 15 | Largest pool granted to a bridge |
| `[bus-owner] endpoint_poll_ms` | 0 (disabled) | Polling interval for endpoints behind bridges |
| `[[interface]] match` | — | Per-interface overrides selected by `"all"`, physical type or sysfs path |

`mctpd` needs `CAP_NET_BIND_SERVICE`, `CAP_NET_ADMIN` and `CAP_NET_RAW`. A non-root service grants them as ambient capabilities, and `mctpd` drops `CAP_NET_BIND_SERVICE` once it is no longer needed when `libcap` is available.

#### Releases

| Release | Date | Highlights |
|:--|:--|:--|
| v2.7 | 2026-09-18 | CXL CCI client, peer MTU fix, `CAP_NET_RAW` requirement |
| v2.6 | 2026-07-21 | Vendor-defined message type registration, per-interface configuration, static bridges, `BusOwner1`, endpoint role, non-root operation |
| v2.5 | 2026-02-17 | Get Vendor Defined Message Support, retries, polling of bridged endpoints |
| v2.2 | 2025-07-28 | `Network1`, `mctp-bench` |
| Unreleased `main` | — | PCIe-MI message type `0x09` |

### OpenBMC libmctp

[`openbmc/libmctp`](https://github.com/openbmc/libmctp) is a portable C implementation of the MCTP base protocol for userspace and non-Linux targets. It provides ASPEED LPC (`astlpc`), I2C and serial bindings, a control-message helper, and utilities including `mctp-demux-daemon`, `mctp-astlpc-daemon`, `mctp-in`, `mctp-pipe` and `mctp-capture`. The latest tags are v0.10 and v0.11.

In an `AF_MCTP` system, use it only for a binding with no kernel driver. Applications using `mctp-demux-daemon` talk to it over a Unix socket, and their EIDs and routing are not visible to the kernel stack or to `mctpd`.

### Selecting an Implementation

| Need | Use | Avoid |
|:--|:--|:--|
| BMC transport for I2C, I3C, USB or serial | Kernel `AF_MCTP` driver | New userspace bindings for media with kernel drivers |
| Bus-owner discovery, EID assignment and endpoint inventory | CodeConstruct `mctpd` | Duplicating bus-owner discovery in each application |
| Application send and receive | `AF_MCTP` sockets, with `mctpd` D-Bus only for discovery | Carrying payloads over D-Bus |
| Binding without a kernel driver | Upstream the kernel driver, or `openbmc/libmctp` for an interim userspace binding | A parallel EID space hidden from `mctpd` |

## Active Upstream Review Inventory

**Snapshot: 2026-11-09 (UTC).** CodeConstruct `mctp` has 7 open pull requests on GitHub. Kernel MCTP changes are reviewed on the netdev mailing list and are not tracked here, except the pending [MCTP-over-PCC driver](#mctp-over-pcc) (status as of 2026-11-13). Titles summarize proposals, not merged behavior.

| Area | Active work | Dependency or distinction |
|:--|:--|:--|
| Discovery Notify | [#15](https://github.com/CodeConstruct/mctp/pull/15), [#159](https://github.com/CodeConstruct/mctp/pull/159), [#165](https://github.com/CodeConstruct/mctp/pull/165) | #15 and #159 overlap: both send Discovery Notify in the endpoint role, which I3C and PCIe VDM need before enumeration. #165 handles a received Discovery Notify as bus owner. |
| Bridged endpoints | [#116](https://github.com/CodeConstruct/mctp/pull/116), [#128](https://github.com/CodeConstruct/mctp/pull/128), [#175](https://github.com/CodeConstruct/mctp/pull/175) | Removal, routing-table polling and recovery of endpoints behind bridges. |
| Point-to-point discovery | [#177](https://github.com/CodeConstruct/mctp/pull/177) | Bus-owner polling with Get Endpoint ID on links without presence detection, such as serial, USB or KCS. |

<details>
<summary>All 7 open CodeConstruct/mctp pull requests (2026-11-09 snapshot)</summary>

| PR | Title | Author | Created | Updated | Draft |
|:--|:--|:--|:--|:--|:--|
| [#177](https://github.com/CodeConstruct/mctp/pull/177) | mctpd: add autonomous periodic discovery for point-to-point links | chajasmine-bit | 2026-09-01 | 2026-09-11 | No |
| [#175](https://github.com/CodeConstruct/mctp/pull/175) | Fix downstream endpoint recovery | faizana-nvidia | 2026-08-24 | 2026-10-13 | No |
| [#165](https://github.com/CodeConstruct/mctp/pull/165) | mctpd: Support MCTP Discovery Notify command | chajasmine-bit | 2026-07-30 | 2026-09-01 | No |
| [#159](https://github.com/CodeConstruct/mctp/pull/159) | mctpd: Automatic Discovery Notify for endpoint role | msnidhin | 2026-06-29 | 2026-11-02 | No |
| [#128](https://github.com/CodeConstruct/mctp/pull/128) | mctpd: implement routing table polling | khangng-ampere | 2025-10-29 | 2026-10-21 | Yes |
| [#116](https://github.com/CodeConstruct/mctp/pull/116) | mctpd: remove remote MCTP endpoints behind MCTP bridge | jinliangw | 2025-09-24 | 2025-10-14 | No |
| [#15](https://github.com/CodeConstruct/mctp/pull/15) | mctpd: Send Discovery Notify on Endpoint role set | khangng-ampere | 2023-10-06 | 2025-12-05 | No |

</details>

## Evaluation and Bring-Up

| Area | Minimum evidence to collect |
|:--|:--|
| Revisions | Kernel, MCTP drivers, control daemon, `mctp` tool and endpoint firmware revisions |
| Link setup | Interface names, physical binding, MTU, local EIDs and network IDs (`mctp link`, `mctp addr`) |
| Discovery | EID assignment, UUID, message types and vendor command sets for every endpoint; static and dynamic EIDs |
| Routing | Direct and gateway routes, bridge pools, endpoints behind bridges and Query Hop results (`mctp route`) |
| Lifecycle | Endpoint reset, hot-plug, EID change, removal and recovery; upper-layer reaction |
| Robustness | Unanswered requests, tag exhaustion, malformed and out-of-sequence packets, bus errors and mux switching |
| Security | Service capabilities, D-Bus policy on `mctpd` methods, vendor-message allowlists and non-MCTP I2C users on shared buses |

Use `mctp` and `busctl tree au.com.codeconstruct.MCTP1` for read-only inspection. Treat `AssignEndpoint`, `Remove`, route changes and vendor-defined commands as state-changing. No builds or target-hardware tests were performed for this documentation snapshot.

## References

- [DSP0236 MCTP Base Specification 1.4.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0236_1.4.0.pdf)
- [DSP0239 MCTP IDs and Codes 1.12.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0239_1.12.0.pdf)
- [DSP0237 MCTP SMBus/I2C Transport Binding 1.2.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0237_1.2.0.pdf)
- [DSP0233 MCTP I3C Transport Binding 1.0.1](https://www.dmtf.org/sites/default/files/standards/documents/DSP0233_1.0.1.pdf)
- [DSP0238 MCTP PCIe VDM Transport Binding 1.4.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0238_1.4.0.pdf)
- [DSP0253 MCTP Serial Transport Binding 1.0.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0253_1.0.0.pdf)
- [DSP0254 MCTP KCS Transport Binding 1.0.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0254_1.0.0.pdf)
- [DSP0283 MCTP USB Transport Binding 1.1.1](https://www.dmtf.org/sites/default/files/standards/documents/DSP0283_1.1.1.pdf)
- [DSP0284 MCTP over MMBI Transport Binding 1.0.1](https://www.dmtf.org/sites/default/files/standards/documents/DSP0284_1.0.1.pdf)
- [DSP0292 MCTP PCC Transport Binding 1.0.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0292_1.0.0_0.pdf)
- [Linux kernel MCTP documentation](https://docs.kernel.org/networking/mctp.html)
- [OpenBMC MCTP userspace design](https://github.com/openbmc/docs/blob/master/designs/mctp/mctp-userspace.md)
- [OpenBMC in-kernel MCTP design](https://github.com/openbmc/docs/blob/master/designs/mctp/mctp-kernel.md)
- [CodeConstruct mctp and mctpd](https://github.com/CodeConstruct/mctp)
- [CodeConstruct `mctpd` documentation](https://github.com/CodeConstruct/mctp/blob/e48506b0c1a82a279f07127ed4761f2f4e77227e/docs/mctpd.md)
- [OpenBMC `libmctp`](https://github.com/openbmc/libmctp)
