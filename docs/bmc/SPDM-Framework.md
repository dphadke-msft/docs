# SPDM — Protocol, Standards, Transport Bindings, and Security

Living document. Snapshot dates are given per inventory.

Related pages: [DMTF Specifications](DMTF-Specifications.md) · [MCTP](MCTP-Framework.md) · [PLDM](PLDM-Framework.md) · [Logging and Dump](Logging-and-Dump-Framework.md).

## Contents

- [Abstract](#abstract)
- [Scope and conventions](#scope-and-conventions)
- [Background and standards](#background-and-standards)
  - [SPDM specification family](#spdm-specification-family)
  - [SPDM version landscape](#spdm-version-landscape)
  - [Algorithm negotiation](#algorithm-negotiation)
  - [Transcript model](#transcript-model)
- [Protocol walkthrough](#protocol-walkthrough)
  - [Connection, session, and concurrency](#connection-session-and-concurrency)
  - [Phase 1 — Version, capabilities, algorithms](#phase-1--version-capabilities-algorithms)
  - [Phase 2 — Identity](#phase-2--identity)
  - [Phase 3 — Measurements](#phase-3--measurements)
  - [Optional session establishment](#optional-session-establishment)
  - [Freshness, replay, and TOCTOU](#freshness-replay-and-toctou)
  - [Illustrative requester and attestation path](#illustrative-requester-and-attestation-path)
- [Transport bindings](#transport-bindings)
- [Redfish `ComponentIntegrity` resource](#redfish-componentintegrity-resource)
  - [Observed OpenBMC read-only GET mapping](#observed-openbmc-read-only-get-mapping)
- [Threat model and security considerations](#threat-model-and-security-considerations)
- [Implementations](#implementations)
  - [At a glance](#at-a-glance)
  - [SPDM 1.5 readiness and tooling (2026-10-14 snapshot)](#spdm-15-readiness-and-tooling-2026-10-14-snapshot)
  - [DMTF `libspdm`](#dmtf-libspdm)
  - [OpenBMC `spdm`](#openbmc-spdm)
- [Open Gerrit changes — 2026-11-22 snapshot](#open-gerrit-changes--2026-11-22-snapshot)
- [Adoption guidance](#adoption-guidance)
- [Evidence limits and revalidation checklist](#evidence-limits-and-revalidation-checklist)
- [Glossary](#glossary)
- [References](#references)
  - [Standards](#standards)
  - [Related OpenBMC references](#related-openbmc-references)

## Abstract

This page describes **SPDM (Security Protocol and Data Model)**: relevant DMTF specifications, version negotiation, identity and measurement flows, transcripts, sessions, transport bindings, and security considerations. It also evaluates DMTF `libspdm` and the OpenBMC `spdm` daemon, distinguishing merged behavior from open proposals.

---

## Scope and conventions

SPDM is a transport-independent protocol for endpoint authentication, measurement collection, and (optionally) session establishment. This page focuses on the normative protocol concepts and the properties an implementation or system design must preserve.

The protocol defines messages, connection state, transcripts, and cryptographic requirements. Separate binding specifications define carriage over MCTP, TCP, storage, and other interfaces. Device endorsements and platform acceptance policy are external to the wire protocol.

- “Requester” and “Responder” refer to SPDM roles; “Attester”, “Verifier”, and “Relying Party” refer to IETF RATS roles (RFC 9334). These role pairs are related but not interchangeable.
- “MCTP message type 0x05” denotes SPDM-over-MCTP as specified by DSP0275.
- “Certificate slot” is a Responder-selected certificate chain slot; the Requester must validate the chain against a trust anchor obtained through an approved out-of-band trust process.
- Version-specific behavior must be based on the negotiated SPDM version, not inferred from implementation defaults.

---

## Background and standards

### SPDM specification family

| DSP / standard | Title / purpose |
|:--|:--|
| [DSP0274](https://www.dmtf.org/dsp/DSP0274) | Security Protocol and Data Model (SPDM) core specification |
| [DSP0289](https://www.dmtf.org/dsp/DSP0289) | SPDM Authorization specification |
| [DSP0294](https://www.dmtf.org/dsp/DSP0294) | DMTF Authorization Policy specification; policy format used by SPDM Authorization |
| [DSP0293](https://www.dmtf.org/dsp/DSP0293) | Standards Body and Vendor Header Registry |
| [DSP0275](https://www.dmtf.org/dsp/DSP0275) | SPDM over MCTP binding |
| [DSP0276](https://www.dmtf.org/dsp/DSP0276) | Secured messages using SPDM over MCTP |
| [DSP0277](https://www.dmtf.org/dsp/DSP0277) | Secured messages using SPDM |
| [DSP0286](https://www.dmtf.org/dsp/DSP0286) | SPDM to Storage binding (including storage protocol mappings) |
| [DSP0287](https://www.dmtf.org/dsp/DSP0287) | SPDM over TCP binding |
| [PCI-SIG DOE](https://pcisig.com/specifications) | Data Object Exchange mailbox binding used by PCIe endpoints; specification access may require PCI-SIG membership |
| [DSP0236](https://www.dmtf.org/dsp/DSP0236) | MCTP Base specification, used by MCTP-carried SPDM |
| [DSP0268](https://www.dmtf.org/dsp/DSP0268) | Redfish data model including ComponentIntegrity and TrustedComponent resources |
| [RFC 9334](https://www.rfc-editor.org/rfc/rfc9334.html) | Remote Attestation Procedures (RATS) architecture and role model |
| [RFC 9711](https://www.rfc-editor.org/rfc/rfc9711.html) | Entity Attestation Token (EAT) format |
| [TCG DICE Evidence Binding for SPDM](https://trustedcomputinggroup.org/resource/tcg-dice-concise-evidence-binding-for-spdm/) | Defines carriage of DICE-derived evidence in SPDM measurement data |

Check the [DMTF published specifications](https://www.dmtf.org/standards/published_documents) and the [DMTF Specifications index](DMTF-Specifications.md) for current revisions; revision numbers change independently of this page.

### SPDM version landscape

| Version | Major additions |
|:--|:--|
| [1.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.0.3.pdf) | Version/capability/algorithm negotiation, certificate digests and retrieval, challenge authentication, signed measurements |
| [1.1](https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.1.5.pdf) | Secure-session establishment (`KEY_EXCHANGE` / `FINISH`, PSK exchange), session lifecycle, heartbeat, key update, requester mutual authentication capabilities |
| [1.2](https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.2.4.pdf) | VCA messages included in the transcript; chunking for large messages; updated opaque-data and requester-capability handling |
| [1.3](https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.3.3.pdf) | Endpoint information, Measurement Extension Log, event subscription, certificate/key lifecycle operations and expanded vendor-defined requests |
| [1.4](https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.4.1.pdf) | Multi-key, authorization, and post-quantum cryptography extensions; consult the exact DSP0274 revision for feature-specific requirements |
| [1.5 (WIP)](https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.5.0WIP80.pdf) | Public DSP0274 1.5.0WIP80 includes hybrid signatures/key exchange, partial certificate chains, and profile-defined `GET_ATTESTATION` evidence. Not a published standard; roadmap target 2026Q4. See the dated status below. |

During `GET_VERSION` / `VERSION`, the Requester and Responder exchange supported versions and select a mutually supported version. The selected version governs subsequent message formats, transcript construction, capabilities, and state transitions for that connection; it must not be silently changed mid-connection.

#### SPDM 1.5 progress (2026-10-14 snapshot)

The [DMTF SPDM Working Group](https://www.dmtf.org/standards/spdm) lists **DSP0274 1.5.0WIP80** as public Work in Progress and targets **2026Q4** for 1.5.0. The [WIP80 document](https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.5.0WIP80.pdf) is dated 2026-10-02; the index entry is dated 2026-10-04. Its cover explicitly states that it is **not a standard**. The latest standard in the [published-version index](https://www.dmtf.org/dsp/DSP0274) is **1.4.1** (index date 2026-07-02; cover dated 2026-06-26). The 2026-11-08 [DMTF Specifications](DMTF-Specifications.md) snapshot shows no change: WIP80 remains the latest public draft. Implementations must not claim final 1.5 conformance from this draft.

**Hybrid cryptography**

SPDM 1.4 permits traditional or post-quantum algorithms for a given cryptographic function. The 1.5 WIP adds hybrid mechanisms combining traditional and PQC operations, with corresponding negotiation, certificate/CSR, and signature changes. Its hybrid session key exchange independently performs DHE and ML-KEM and concatenates the shared secrets before the SPDM key schedule (section 10.17.3).

The earlier [June public-feedback presentation](https://www.dmtf.org/sites/default/files/SPDM1.5_PQC_Hybrid_public_review_WIP.pdf) proposed a small predefined set of combinations rather than arbitrary endpoint-selected pairings, minimal changes to 1.4 flows, and alignment with TLS hybrid approaches. That presentation is design background, not the current protocol definition; its feedback deadline was 2026-08-31. Use the selected WIP's algorithm tables, and eventually the published standard, for exact identifiers, permitted combinations, layouts, and transcript requirements.

Hybrid capability is not implied by a crypto backend supporting ML-DSA or ML-KEM individually. Both endpoints, the negotiated protocol, provisioning model, and crypto backend must implement the required combination.

**Profile-defined attestation evidence**

WIP80 section 10.33 introduces **`GET_ATTESTATION` / `ATTESTATION`** to retrieve self-contained attestation data. This explicitly accommodates external verifiers that may not be able to evaluate an SPDM message transcript.

The evidence format is defined by an external **attestation profile**, not by a universal SPDM evidence encoding. That profile defines the evidence layout, signature requirements, nonce constraints, optional request parameters, and whether a certificate slot is used. `ATTESTATION` has no universal outer signature field; the profile's evidence structure can contain its own signature. A verifier must not assume every returned blob is signed, fresh, or trusted without applying the profile's rules.

WIP80 also adds `GET_ENDPOINT_INFO` discovery subcodes for supported subcodes and attestation profiles. The requester selects an advertised profile where this discovery is supported; unsupported requests/profiles are errors. SPDM version negotiation alone does not establish profile compatibility.

These are **draft wire-protocol capabilities**, not an existing OpenBMC D-Bus contract, a new Redfish action, or a guarantee of EAT/DICE support. Mapping a particular evidence profile to a management API requires a separately verified implementation and data-model contract.

**Companion-document status**

The following is a dated DMTF publication/roadmap snapshot, not a claim that all documents are prerequisites for every SPDM connection.

| Document | Status on 2026-10-14 | Relationship |
|:--|:--|:--|
| [DSP0274 1.5.0WIP80](https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.5.0WIP80.pdf) | Public WIP; final 1.5.0 targeted for 2026Q4 | Draft SPDM protocol |
| [DSP0297 1.0.0WIP80](https://www.dmtf.org/sites/default/files/standards/documents/DSP0297_1.0.0WIP80.pdf) | Public WIP, cover dated 2026-10-02; roadmap target 2026Q4 | Separate Signing Specification; reusable signed-data/signature structures, not an SPDM transport or trust-policy definition |
| [DSP2072 1.0.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP2072_1.0.0.pdf) | Published informational white paper; cover dated 2026-08-27 | Explains 1.4 PQC and discusses future directions; not the normative 1.5 definition |
| [DSP0289 1.0.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0289_1.0.0.pdf) | Published standard | SPDM Authorization specification |
| [DSP0294 1.0.0](https://www.dmtf.org/sites/default/files/standards/documents/DSP0294_1.0.0.pdf) | Published standard | Authorization Policy specification |
| [DSP2071 1.0.0 (planned)](https://www.dmtf.org/standards/spdm) | Roadmap target 2026Q4 | Authorization White Paper; link points to the roadmap, not an unpublished document |
| [DSP2058 1.4.0 (planned)](https://www.dmtf.org/standards/spdm) | Roadmap target 2026Q4 | SPDM architecture white-paper update; link points to the roadmap, not an unpublished revision |

Source: [DMTF WG document and roadmap tables](https://www.dmtf.org/standards/spdm), [DSP0297 WIP80](https://www.dmtf.org/sites/default/files/standards/documents/DSP0297_1.0.0WIP80.pdf), and [DSP2072](https://www.dmtf.org/sites/default/files/standards/documents/DSP2072_1.0.0.pdf).

### Algorithm negotiation

The Requester offers supported algorithm bitmasks and the Responder selects algorithms in `NEGOTIATE_ALGORITHMS` / `ALGORITHMS`. The effective set must satisfy both protocol requirements and the platform's security policy.

| Algorithm field | Purpose | Examples |
|:--|:--|:--|
| `BaseHashAlgo` | Transcript, signatures, key derivation | SHA-256, SHA-384, SHA-512 |
| `BaseAsymAlgo` | Responder certificate/signature algorithms | RSA-PSS, ECDSA, EdDSA; ML-DSA where supported |
| `ReqBaseAsymAlg` | Requester signature for mutual authentication | Policy-approved asymmetric algorithms |
| `MeasurementSpec` | Measurement-block format | DMTF measurement format |
| `MeasurementHashAlgo` | Measurement digest | Supported hash algorithm or raw bitstream where negotiated |
| `DHENamedGroup` | Session key exchange | ECDHE groups and supported post-quantum groups |
| `AEADCipherSuite` | Session protection | AES-GCM and other mutually supported suites |
| `KeySchedule` | Session-key derivation | DMTF-defined key schedule |

Do not assume an algorithm is usable just because it is defined by a SPDM revision: both peers, their crypto backends, and applicable certificates must support it. The negotiated selection is security-sensitive and must be checked against local policy.

### Transcript model

SPDM transcript hashes bind protocol negotiation, identity, and measurements to the signatures that authenticate them. Transcript composition depends on the negotiated version and message flow. In SPDM 1.2 and later, Version, Capabilities, and Algorithms negotiation (VCA) messages are included as specified by the protocol, protecting the negotiation from substitution without invalidating the signed evidence.

`CHALLENGE_AUTH` authenticates the challenge transcript. A signed `GET_MEASUREMENTS` response authenticates measurement evidence and the Requester-supplied nonce. Implementations must hash the exact protocol bytes in canonical order, once. A Verifier that receives transcript or measurement bytes from a separate process must validate the same immutable bytes it parses; parsing one buffer and hashing another creates a time-of-check/time-of-use risk.

---

## Protocol walkthrough

A typical connection has negotiation, identity authentication, measurement collection, and optionally session establishment. The precise flow is constrained by the negotiated version, capabilities, and policy.

### Connection, session, and concurrency

- A **connection** holds negotiated version, capabilities, algorithms, certificate state, and transport context for one Requester/Responder relationship.
- A **session** is an optional keyed channel established within a connection, with negotiated keys and per-session sequence state.
- A **certificate slot** identifies a Responder certificate chain; a selected slot must be consistently bound into authentication and measurement operations.
- A Requester must serialize outstanding operations to the same Responder connection as required by DSP0274. Parallel operations to different Responder connections are separate protocol state.

### Phase 1 — Version, capabilities, algorithms

1. `GET_VERSION` / `VERSION`: exchange supported SPDM versions and select a common version.
2. `GET_CAPABILITIES` / `CAPABILITIES`: exchange support for certificate chains, challenge, measurements/signatures, chunking, sessions, encryption, mutual authentication, heartbeat, key update, events, and other version-defined features.
3. `NEGOTIATE_ALGORITHMS` / `ALGORITHMS`: select the algorithms to use for the connection.

After negotiation, the selected version and algorithms are fixed for the connection. Re-running negotiation without a protocol-defined reset is invalid.

### Phase 2 — Identity

1. `GET_DIGESTS` returns the populated certificate-slot mask and the digest for each available chain.
2. `GET_CERTIFICATE` retrieves the selected certificate chain, potentially in multiple chunks. The Requester validates the chain and its binding to the expected device identity using a trusted anchor and explicit policy.
3. `CHALLENGE` / `CHALLENGE_AUTH` may establish fresh proof of possession of the certificate private key using a Requester-generated nonce and signed transcript.

Chain retrieval is not itself proof that the peer owns the corresponding private key. Certificate validation, signature validation, device identity mapping, revocation/expiry policy, and endorsement checks are separate required steps.

### Phase 3 — Measurements

`GET_MEASUREMENTS` requests one or more measurement blocks. A signed response includes a signature over the relevant transcript when requested and supported. The Requester supplies a fresh nonce and verifies it is covered by the authenticated response to prevent replay. The Verifier compares accepted measurements and security-version data against an endorsement or reference manifest; SPDM transports evidence but does not decide whether the measured state is acceptable.

Measurement values can describe immutable ROM, mutable firmware, hardware or firmware configuration, manifests, device mode, version, security-version numbers, or vendor-defined data. The format and interpretation must follow DSP0274 and the applicable measurement specification.

### Optional session establishment

For subsequent protected operations, SPDM 1.1+ provides certificate-authenticated `KEY_EXCHANGE` / `FINISH` and PSK-based exchange flows. On successful completion, the peers derive directional session keys and use the secured-message binding for protected traffic. Heartbeat, key update, and session teardown are governed by the negotiated capabilities and protocol state. A session does not replace the platform's authorization policy or certificate trust decisions.

### Freshness, replay, and TOCTOU

- Generate nonces from a cryptographically secure random source, and verify the nonce in the signed result.
- Bind response validation to the connection's negotiated transcript and selected certificate slot; do not reuse stale measurements as fresh evidence.
- When a Requester forwards evidence to a separate Verifier, copy it into Verifier-controlled memory before parsing and verification. Compute the transcript hash over those same copied bytes and ensure the certificate chain used for signature verification is the chain bound by the transcript.
- SPDM cannot enforce platform policy such as withholding device use until verification succeeds; the platform must gate use of the device on an explicit policy decision.

### Illustrative requester and attestation path

A generic end-to-end requester flow, for orientation only. Exact message order, which steps are used (for example `CHALLENGE` versus signed measurements, or a secure session), and the verification and result semantics depend on the negotiated version, capabilities and platform policy; see DSP0274.

```mermaid
sequenceDiagram
    participant req as Requester
    participant resp as Responder
    participant ver as Verifier
    req->>resp: GET_VERSION, GET_CAPABILITIES, NEGOTIATE_ALGORITHMS
    resp-->>req: Negotiated version, capabilities, algorithms
    req->>resp: GET_DIGESTS, GET_CERTIFICATE
    resp-->>req: Digests and certificate chain
    req->>ver: Validate certificate chain under trust policy
    req->>resp: CHALLENGE (nonce)
    resp-->>req: Signed challenge response
    req->>resp: GET_MEASUREMENTS (nonce, signature requested)
    resp-->>req: Signed measurement blocks
    req->>ver: Evidence, transcript and nonce
    ver-->>req: Verify signature, nonce and measurements against references
```

---

## Transport bindings

| Binding | Specification / mechanism | Considerations |
|:--|:--|:--|
| MCTP | DSP0275; SPDM message type 0x05 | MCTP packet fragmentation/reassembly and SPDM chunking are distinct. Endpoint discovery and EID assignment belong to MCTP control, not the SPDM core. |
| PCIe DOE | PCIe Data Object Exchange | Mailbox-specific readiness, polling, size and access-control constraints apply. |
| TCP | DSP0287 | Stream framing and peer discovery are binding/application concerns; validate the peer endpoint and network trust boundary. |
| Storage | DSP0286 | SPDM is carried through storage management commands; command payload and device-specific constraints apply. |
| Secured MCTP | DSP0276 | Applies SPDM-established session protection to MCTP messages; follow both the core and binding requirements. |

Physical transports such as SMBus/I2C, I3C, PCIe-VDM, USB, or storage links have their own addressing, MTU, fragmentation, timing, and concurrency constraints. The binding determines how SPDM messages are carried; it does not change the core attestation or endorsement semantics. For OpenBMC endpoint discovery and implementation-specific transport support, see [SPDM Implementations](#implementations) and the [MCTP Framework](MCTP-Framework.md).

---

## Redfish `ComponentIntegrity` resource

DMTF Redfish DSP0268 defines `ComponentIntegrity` as a management API representation of a component's security information; it is not an SPDM transport binding. For an SPDM-backed resource, `TargetComponentURI` identifies the SPDM Responder, `ComponentIntegrityType` is `SPDM`, and `ComponentIntegrityTypeVersion` reports the selected SPDM version. `ComponentIntegrityEnabled` controls whether SPDM communication is allowed; when disabled, the service omits the SPDM data and rejects actions. The `SPDM` object can report the Requester, identity authentication, component communication, and a `MeasurementSet`.

Identity and measurement reporting are distinct. `IdentityAuthentication.ResponderAuthentication.VerificationStatus` reports identity-verification status (`Success` or `Failed`); it is not a universal endorsement or measurement-appraisal result. A successful SPDM signature authenticates the evidence and nonce, but acceptance against reference values and policy remains a verifier/platform responsibility.

The `SPDMGetSignedMeasurements` action is invoked through the action `target` advertised by the resource. Its parameters map to SPDM `GET_MEASUREMENTS`:

| Parameter | DMTF behavior |
|:--|:--|
| `MeasurementIndices` | Unique indices `0`–`254`, or the single value `255`. If omitted, the default is `[255]`. |
| `Nonce` | Optional 32-byte nonce encoded as 64 hexadecimal characters. If omitted, the SPDM Requester generates it. The Requester sends it in the last `GET_MEASUREMENTS` request and requests a signature in that request. |
| `SlotId` | Certificate slot used for the signature; defaults to `0`. |
| `RawBitstream` | Added in schema v1.5.0. Sets `RawBitStreamRequested` in `GET_MEASUREMENTS`; defaults to `false` and is ignored for SPDM 1.0/1.1. The Responder may still return a digest. |

The action response's `SignedMeasurements` is a Base64-encoded signed SPDM statement, separate from the resource's parsed `SPDM.MeasurementSet`. For SPDM 1.2 and later, the statement includes the VCA and `GET_MEASUREMENTS` request/response transcript; for SPDM 1.0/1.1, it includes the `GET_MEASUREMENTS` transcript. The response also reports the SPDM version and negotiated hashing and signing algorithms (v1.4.0 adds `AdditionalSigningAlgorithms`), and links the certificate used to validate the signature (or reports a pre-provisioned public key for slot 15).

`SPDM.MeasurementSet.Measurements` is a structured Redfish projection. Measurement values are Base64-encoded digests; the standard property does not carry raw bitstreams. A Requester receiving a raw bitstream may hash it before reporting it, so a raw block requested with `RawBitstream` is available only in the signed statement. Do not treat the parsed measurement projection as a substitute for the signed statement when independent verification of the transcript is required.

SPDM 1.5 WIP80's profile-defined `GET_ATTESTATION` is a different evidence path from Redfish `SPDMGetSignedMeasurements` and SPDM `GET_MEASUREMENTS` transcripts. Do not substitute an arbitrary profile blob for the standard action's `SignedMeasurements` response or infer that an existing ComponentIntegrity implementation supports the draft command. A future mapping needs explicit schema, profile, producer, and verifier support.

### Observed OpenBMC read-only GET mapping

The following diagram shows the audited `bmcweb` collection/instance GET path. It is an implementation mapping, not normative Redfish or SPDM behavior. `bmcweb` resolves endpoint objects through the D-Bus ObjectMapper and reads `xyz.openbmc_project.RootOfTrust.Endpoint` properties to build the Redfish representation.

```mermaid
sequenceDiagram
    actor client as Redfish client
    participant web as bmcweb
    participant mapper as D-Bus ObjectMapper
    participant endpoint as RootOfTrust.Endpoint
    client->>web: GET ComponentIntegrity collection or instance
    web->>mapper: GetSubTreePaths (collection) / GetSubTree (instance)
    mapper-->>web: Endpoint object path(s)
    loop for each endpoint
        web->>endpoint: Properties.GetAll(xyz.openbmc_project.RootOfTrust.Endpoint)
        endpoint-->>web: Name, Version, EID, SledIndex, Instance, EidAvailable
    end
    web-->>client: ComponentIntegrity JSON
```

This is a read-only property mapping: it does not show `bmcweb` issuing SPDM wire requests. The audited `bmcweb` snapshot does not implement the `SPDMGetSignedMeasurements` Redfish action; the action behavior described above is the DMTF data-model contract, not a claim that this implementation path supports it. See [SPDM Implementations](#implementations) for the OpenBMC D-Bus and `bmcweb` mapping and its current implementation status.

See the [DMTF ComponentIntegrity schema v1.5.0](https://redfish.dmtf.org/schemas/v1/ComponentIntegrity.v1_5_0.json) and [DSP0268 Redfish Data Model Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0268_2026.2.pdf).

---

## Threat model and security considerations

SPDM provides protocol mechanisms; secure deployment depends on the Responder, Requester, Verifier, trust anchors, crypto implementation, transport, and platform policy.

| Threat | Protocol mechanism / required system control |
|:--|:--|
| Device identity spoofing | Validate the certificate chain to an approved trust anchor, validate proof of private-key possession, and bind the identity to the expected inventory device. |
| Measurement forgery | Verify the signed measurement transcript and compare measurements to a trusted endorsement. |
| Replay | Use fresh Requester nonces and validate that they are covered by the signed response; enforce session sequence numbers for protected traffic. |
| Message alteration / injection | Authenticate transcripts and establish secured sessions when confidentiality/integrity of post-handshake traffic is required. |
| Downgrade or algorithm substitution | Validate negotiated version, capabilities and algorithms against policy and verify their transcript binding. |
| Stale but valid firmware | Apply endorsement and anti-rollback policy to security-version measurements; a valid signature alone does not establish that firmware is acceptable. |
| Compromised Requester | Keep verification policy and trust-anchor decisions in the designated Verifier where the architecture requires separation; protect evidence handoff from mutation. |
| Transport or endpoint spoofing | Authenticate endpoint identity independently of routing/address discovery; constrain physical and network access to the transport. |

The SPDM core does not prevent vulnerable firmware from executing before attestation, establish endorsement freshness, certify a crypto module, or protect against silicon compromise and side channels. Systems must define boot/use gating, trust-anchor provisioning and rotation, revocation/expiry, key protection, audit, failure behavior, and update policy.

Cryptographic agility, including post-quantum algorithms, must be enabled only when the protocol version, implementation, crypto backend, peer, certificate chain, and policy all support the required suite. See [SPDM Implementations](#implementations) for current library/backend assessments and security-update status.

---

## Implementations

This section evaluates DMTF `libspdm` and the OpenBMC community `spdm` daemon. It is a public-source snapshot and decision aid, not a certification, security audit, interoperability result, or product qualification.

**Inventory refreshed: 2026-11-22 (UTC).** Current source heads are DMTF `libspdm` `main` [`eb6f84a4`](https://github.com/DMTF/libspdm/commit/eb6f84a450b1c6cff21290676b40dbc797ad80e6) and OpenBMC `spdm` `main` [`29ea6cb2`](https://github.com/openbmc/spdm/commit/29ea6cb2aa09d5b6e20ff725e10f1b9f28873691). Merged changes are incorporated into the implementation descriptions below; active inventories contain only open reviews. Closed-without-merge proposals are not treated as implemented. Protocol concepts, standards, message flows, bindings, and the threat model are covered above.

The projects are not like-for-like artifacts: `libspdm` is a protocol library, while OpenBMC `spdm` provides daemon/service integration. A feature visible in a branch or a test/tool present in a repository does not establish that the feature is merged into a product branch, that tests pass in the target configuration, or that hardware has been qualified. Gerrit counts and GitHub PR status are activity signals, not quality or readiness scores.

### At a glance

| Project | Primary role | Strengths | Main qualification |
|---|---|---|---|
| [DMTF `libspdm`](https://github.com/DMTF/libspdm) | C SPDM protocol library / reference implementation | Broad protocol and binding coverage, crypto backends, CI, fuzzing and tests | It is a library, not an OpenBMC daemon; integrators own transport, policy, lifecycle and platform integration. Latest stable and prerelease differ from `main`. |
| [OpenBMC `spdm`](https://github.com/openbmc/spdm) | OpenBMC SPDM requester daemon and service integration | OpenBMC D-Bus/policy/discovery model, OpenBMC contracts, active integration work | Significant requester and attestation features remain under review in Gerrit; do not equate open changes with merged/released behavior. |

---

### SPDM 1.5 readiness and tooling (2026-10-14 snapshot)

The [public SPDM 1.5 WIP](https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.5.0WIP80.pdf) is ahead of the implementation claims verified below. Existing SPDM 1.4 PQC support does **not** imply hybrid 1.5 support. No complete 1.5 implementation or conformance result was established by this repository/documentation review; tools were not built or executed.

| Project/tool | Purpose | Observed support and qualification |
|:--|:--|:--|
| [DMTF libspdm](https://github.com/DMTF/libspdm) | Protocol implementation; unit and fuzz tests | README references DSP0274 through 1.4.1; individual features remain incomplete. Latest inspected stable release 3.8.3 and prerelease 4.0.0-rc2 are both dated 2026-09-29. No verified complete 1.5 claim. |
| [DMTF spdm-emu](https://github.com/DMTF/spdm-emu) | Requester/responder emulation; device-validator and attester samples | Useful protocol/interop scaffolding; samples explicitly are not production-quality implementations. No verified 1.5 coverage. |
| [DMTF SPDM-Responder-Validator](https://github.com/DMTF/SPDM-Responder-Validator) | Responder protocol/conformance testing | Documentation lists through 1.4.1 and references WIP conformance guidance. Tests do not cover every vendor-defined, raw-public-key, or provisioning-dependent behavior; not evidence of 1.5 conformance. |
| [DMTF spdm-dump](https://github.com/DMTF/spdm-dump) | Decode/dump SPDM traffic, including offline PCAP analysis | Sample analysis tool linked with libspdm; README gives no complete 1.5 coverage guarantee and warns about robustness/production use. |
| [ccc-spdm-tools spdm-rs](https://github.com/ccc-spdm-tools/spdm-rs) | Rust protocol implementation; requester/responder emulators, PQC self-tests and DMTF-emulator cross-tests | README claims 1.4.0; v0.6.0 adds 1.4 ML-DSA/ML-KEM via aws-lc-rs. No verified 1.5 hybrid claim; not a drop-in OpenBMC D-Bus service. |
| [Western Digital spdm-utils](https://github.com/westerndigitalcorporation/spdm-utils) | Rust CLI/frontend using libspdm; documented DOE, MCTP, socket/TCP, storage, and QEMU workflows | Integration and test tooling, not an independent protocol engine. Supported behavior depends on its libspdm revision, backend, and build configuration; no verified 1.5 claim. |

Public GitHub discussion must be interpreted narrowly. [libspdm issue 3258](https://github.com/DMTF/libspdm/issues/3258) labels encapsulated `VENDOR_DEFINED_REQUEST` as a future 1.5 feature; the issue does not prove implementation. [PR 3341](https://github.com/DMTF/libspdm/pull/3341), merged 2025-11-11, documents measurement transcripts scoped to 1.2-1.4; it is neither pending work nor a 1.5 implementation. [Issue 2456](https://github.com/DMTF/libspdm/issues/2456) discusses non-DMTF measurement formats/EAT; it is not evidence that WIP80's profile-defined attestation path is implemented.

#### OpenBMC integration implications

Treat 1.5 enablement as a capability matrix, not a version-string update. Qualify the exact library commit, responder, selected crypto backend, certificate provisioning, hybrid combination, and transport. Exercise larger certificates, signatures, evidence, chunking, memory limits, and timeout/error behavior on the target BMC.

Keep raw evidence, negotiated version/algorithms, verification result, and platform appraisal policy distinct in the daemon/D-Bus/Redfish boundary. Any future profile-defined attestation API must identify the profile, preserve the exact returned evidence bytes, carry the profile-required freshness context, and report unsupported profiles or verification failures explicitly. These are integration requirements, not claims about APIs already merged.

Use emulators/cross-tests for early interop, responder validators for their documented test scope, packet decoding for diagnosis, and target-hardware negative tests for qualification. None alone proves full protocol conformance, safe downgrade policy, or Redfish/D-Bus integration.

### DMTF `libspdm`

**Repository:** [DMTF/libspdm](https://github.com/DMTF/libspdm) · [releases](https://github.com/DMTF/libspdm/releases) · [README](https://github.com/DMTF/libspdm/blob/main/README.md)

#### Current state

As of 2026-11-22, the latest stable release is **3.8.3** (published 2026-09-29), and the latest prerelease is [**4.0.0-rc3**](https://github.com/DMTF/libspdm/releases/tag/4.0.0-rc3) (2026-10-19); no release was published since the previous snapshot. The default `main` head is `eb6f84a4` (2026-11-21). `VERSION.md` still identifies 4.0.0 as a release candidate; do not treat the development branch or RC as equivalent to the stable release.

#### Capabilities and integration surface

The project README lists SPDM 1.0–1.4 support, with additional 1.4 messages still work in progress; this should not be read as complete 1.4 feature coverage. It documents:

- Requester and Responder protocol code, message encoding/decoding, state handling, certificate processing, and session support.
- MCTP (DSP0275), secured SPDM over MCTP (DSP0276), Storage (DSP0286), TCP (DSP0287), PCIe DOE, and CXL-related bindings/targets. The library exposes transport implementations and callbacks; a platform daemon still has to discover endpoints, open/route transport, handle retries and timeouts, and map results onto platform interfaces.
- Hash algorithms SHA-2, SHA-3 and SM3; RSA, ECDSA, EdDSA and SM2 signing; FFDHE/ECDHE/SM2 key exchange; and AES-GCM, ChaCha20-Poly1305 and SM4-GCM suites.
- ML-DSA and SLH-DSA signatures and ML-KEM key encapsulation. Actual availability depends on the selected crypto backend and configuration.
- Mbed TLS and OpenSSL wrappers. The README calls out algorithm gaps per backend: the Mbed TLS wrapper lacks SMx, EdDSA, ML-DSA, SLH-DSA and ML-KEM support; the OpenSSL wrapper lacks SM2 key exchange and SM4-GCM. Verify the specific backend/build configuration rather than assuming every advertised algorithm is available in a given image.

#### Quality, security, and fit

The repository maintains cross-platform CI, unit/integration tests, coverage, fuzzing, static analysis, threat-model and FIPS-mode documentation. The presence of these assets is not a statement that a particular workflow passed for the selected commit or target configuration. Release 3.8.3 fixes DMTF-2026-0004, concerning certificate `nameConstraints` / `pathLenConstraint` validation; GitHub also lists other 2026 security advisories. Use a supported fixed release and review the current [security advisories](https://github.com/DMTF/libspdm/security/advisories) before integration.

FIPS mode and crypto self-tests do **not** mean `libspdm` itself is CMVP/CAVP certified. Its FIPS documentation leaves validated-module selection and certification responsibility to the integrator.

#### Merged behavior and integration changes

The following work has left the active inventory and is part of the development baseline, not a claim that stable 3.8.3 contains these changes:

| Area | Merged behavior | Integration consequence |
|---|---|---|
| Capability configuration | [#3999](https://github.com/DMTF/libspdm/pull/3999) checks that a raw-public-key Responder does not advertise SPDM 1.0; [#4101](https://github.com/DMTF/libspdm/pull/4101) adds assertions matching local capability flags to build switches; [#4113](https://github.com/DMTF/libspdm/pull/4113) gates heartbeat code and negotiated heartbeat periods on `LIBSPDM_ENABLE_CAPABILITY_HBEAT_CAP`. | Keep build-time features, advertised capabilities, and the version policy consistent; assertions are not a substitute for runtime input validation. |
| Scratch-buffer boundary | [#4105](https://github.com/DMTF/libspdm/pull/4105) returns usable scratch space only up to the fixed offset of internal state, even when the allocation is larger. | Transport callbacks must honor the returned span rather than treating the entire allocation as receive space. This library fix does not establish that the pending OpenBMC transport is correct. |
| Certificate configuration and lifetime | [#4109](https://github.com/DMTF/libspdm/pull/4109) makes root-certificate configuration conditional on certificate parsing; [#4072](https://github.com/DMTF/libspdm/pull/4072) frees the previously installed per-slot chain in the sample secret library. | Align provisioning with the selected build and preserve ownership of certificate buffers; sample-library behavior is not a production keystore design. |
| Fuzzing infrastructure | [#4116](https://github.com/DMTF/libspdm/pull/4116) adds replay across fuzz harnesses and seeds. | The infrastructure is merged; this refresh did not execute it. |
| Leaf-certificate validation | [#4263](https://github.com/DMTF/libspdm/pull/4263) (merged 2026-11-02, fixes [#4260](https://github.com/DMTF/libspdm/issues/4260)) makes the leaf Basic Constraints extension optional at every SPDM version, following the DSP0274 1.4.1 reversion; if present, `cA` must still be `FALSE`. | Development-branch acceptance is broader than 3.8.x, which rejected such leaf certificates at SPDM 1.3 (and in `SET_CERTIFICATE` at 1.2). Keep platform trust policy explicit rather than relying on the library version. |
| Sample certificate persistence | [#4258](https://github.com/DMTF/libspdm/pull/4258) (merged 2026-11-03, fixes [#4145](https://github.com/DMTF/libspdm/issues/4145)) fixes NVM write ordering and truncation in the sample library's `libspdm_update_local_cert_chain()`; [#4268](https://github.com/DMTF/libspdm/pull/4268) makes the sample secret library use the default key for KeyPairID 0. | Sample-library fixes only; a production `SET_CERTIFICATE` store still needs its own atomic-update design. |
| TCP binding | [#4253](https://github.com/DMTF/libspdm/pull/4253) (merged 2026-11-10) rejects TCP binding versions other than 1, returns an error instead of asserting on short TCP messages, removes the binding header from secured TCP messages, and drops application-message support from the TCP transport. | Any daemon TCP transport written against the previous framing must be re-checked; the open OpenBMC TCP series (85916 and dependants) predates this change. |
| Chunking and certificate size | [#4298](https://github.com/DMTF/libspdm/pull/4298) computes the chunk transfer limit in 64 bits so it cannot overflow a 32-bit `size_t`; [#4315](https://github.com/DMTF/libspdm/pull/4315) and [#4317](https://github.com/DMTF/libspdm/pull/4317) (merged 2026-11-16) accept SPDM 1.4 large certificate-chain data while keeping pre-1.4 length checks. | Relevant to 32-bit BMC builds and to PQC certificate chains; daemon buffers and transport limits must still be sized to match. |
| Transcript and session signatures | [#4310](https://github.com/DMTF/libspdm/pull/4310) removes unconditional VCA from the SPDM 1.0/1.1 `M1/M2` transcript; [#4313](https://github.com/DMTF/libspdm/pull/4313) uses the session's peer slot for the `FINISH` signature; [#4304](https://github.com/DMTF/libspdm/pull/4304) clarifies mutual-authentication policy. | Verifiers that rebuild a transcript must follow the version-specific contents; mutual-authentication integrations should re-check slot selection. |
| FIPS self-tests and backends | [#4259](https://github.com/DMTF/libspdm/pull/4259), [#4261](https://github.com/DMTF/libspdm/pull/4261), [#4262](https://github.com/DMTF/libspdm/pull/4262) switch the self-tests to NIST/ACVP vectors; [#4280](https://github.com/DMTF/libspdm/pull/4280) builds OpenSSL ML-DSA/SLH-DSA without certificate parsing; [#4318](https://github.com/DMTF/libspdm/pull/4318) updates Mbed TLS to 3.6.8. | Self-test vectors do not confer FIPS certification. Re-check the crypto backend version pinned in the image. |
| Samples and definitions | [#4300](https://github.com/DMTF/libspdm/pull/4300) makes the sample secret library read the Requester's slot 1 chain; [#4290](https://github.com/DMTF/libspdm/pull/4290) defines the `IDE_KM` `KEY_PROG` Use Initial IV bit. | Sample code and PCIe IDE only; no effect on an MCTP requester's production keystore. |

[#4016](https://github.com/DMTF/libspdm/pull/4016) (reject oversized `CHUNK_SEND`, closed 2026-10-21), [#4283](https://github.com/DMTF/libspdm/pull/4283) (gate `get_public_key_from_der_bio`, closed 2026-11-09) and [#4214](https://github.com/DMTF/libspdm/pull/4214) (reject duplicate `smdataid`, closed 2026-11-11) were **closed without merge**. They are removed from the active list, but their proposals are not recorded as delivered functionality.

#### Pending DMTF pull requests

Snapshot **2026-11-22**: **20 open [pull requests](https://github.com/DMTF/libspdm/pulls)**, including two drafts. All are represented below. Since the 2026-11-09 snapshot, eight entries merged (#4253, #4259, #4261, #4262, #4280, #4290, #4298, #4300; see above), two closed without merge (#4214, #4283), and three new entries were added (#4320, #4343, #4345). #3808 is no longer a draft. Other merges in the interval are CI, Coverity, test, and documentation changes. Descriptions summarize proposed intent, not verified or released behavior.

<details markdown="1">
<summary>All 20 open DMTF libspdm pull requests (2026-11-22 snapshot)</summary>

| Theme | Pull requests | Relevance to a BMC requester |
|---|---|---|
| Negotiation/state robustness | [#4122](https://github.com/DMTF/libspdm/pull/4122), [#4088](https://github.com/DMTF/libspdm/pull/4088) restore negotiated algorithms after failed negotiation; [#4244](https://github.com/DMTF/libspdm/pull/4244) sequence-number/RNG failure reset; [#4320](https://github.com/DMTF/libspdm/pull/4320) allows `ResponseNotReady` to `GET_CAPABILITIES` and `NEGOTIATE_ALGORITHMS` | Retry and failed-negotiation paths need clean connection state. #4320 changes which responses a Requester must tolerate during VCA. |
| Session and mutual-authentication lifecycle | [#4345](https://github.com/DMTF/libspdm/pull/4345) fixes mutual-authentication and encapsulated-flow issues; [#4343](https://github.com/DMTF/libspdm/pull/4343) reads received session IDs without assuming alignment; [#4050](https://github.com/DMTF/libspdm/pull/4050) Responder session-state callbacks during teardown (**draft**) | #4345 is directly relevant to the open OpenBMC mutual-authentication change (94771); #4343 matters for strict-alignment targets. |
| Certificates and slots | [#3668](https://github.com/DMTF/libspdm/pull/3668), [#3637](https://github.com/DMTF/libspdm/pull/3637), [#3670](https://github.com/DMTF/libspdm/pull/3670), [#3671](https://github.com/DMTF/libspdm/pull/3671) slot management/HAL; [#3629](https://github.com/DMTF/libspdm/pull/3629) certificate banks; [#3717](https://github.com/DMTF/libspdm/pull/3717) per-slot `DIGESTS` consistency | Multi-slot/bank and provisioning behavior remain under review. #3671 changes the cert-chain HAL signature. |
| Measurements and opaque data | [#3595](https://github.com/DMTF/libspdm/pull/3595) measurement transaction-data parsing; [#3531](https://github.com/DMTF/libspdm/pull/3531) AODS opaque data parsing | Result handling for signed measurements. |
| Build, documentation, backports | [#4192](https://github.com/DMTF/libspdm/pull/4192) debug-switch builds; [#3808](https://github.com/DMTF/libspdm/pull/3808) `memlib` docs and reference code; [#3886](https://github.com/DMTF/libspdm/pull/3886) 3.8.3 backports (**draft**); [#3720](https://github.com/DMTF/libspdm/pull/3720) `AGENTS.md`; [#2790](https://github.com/DMTF/libspdm/pull/2790) SPDX headers | An open backport PR does not establish that development fixes are present in the stable release. |

</details>

**Implication:** the open work is mostly hardening plus SPDM 1.3/1.4 slot/bank management. Anything depending on slot management or the changed cert-chain HAL should be treated as unavailable in a stable release until merged and released. Re-check the list before pinning a version.

**Assessment:** `libspdm` is a DMTF-maintained protocol-library option; this is not a finding that it is automatically the best system architecture or a drop-in common foundation. It does not by itself provide an OpenBMC service, D-Bus contract, endpoint discovery, durable policy, Redfish resources, device endorsement database, or systemd packaging. The integrator must pin a release/commit, choose a compatible crypto backend and algorithm policy, provide transport glue, and track libspdm security fixes. For compatibility-sensitive BMC deployments, pin a stable release rather than following `main` or an RC without qualification.

**Sources:** [README](https://raw.githubusercontent.com/DMTF/libspdm/main/README.md), [VERSION.md](https://raw.githubusercontent.com/DMTF/libspdm/main/VERSION.md), [FIPS notes](https://github.com/DMTF/libspdm/blob/main/doc/fips.md), [test guide](https://github.com/DMTF/libspdm/blob/main/doc/test.md), [release 3.8.3](https://github.com/DMTF/libspdm/releases/tag/3.8.3), [security advisories](https://github.com/DMTF/libspdm/security/advisories).

---

### OpenBMC `spdm`

**Repository:** [openbmc/spdm](https://github.com/openbmc/spdm) · [Gerrit open changes](https://gerrit.openbmc.org/q/project:openbmc/spdm+status:open) · [GitHub main](https://github.com/openbmc/spdm/tree/main)

#### Current implementation state

The latest inspected GitHub `main` commit is [`29ea6cb2`](https://github.com/openbmc/spdm/commit/29ea6cb2aa09d5b6e20ff725e10f1b9f28873691), merged 2026-11-17 through [Gerrit 80272](https://gerrit.openbmc.org/c/openbmc/spdm/+/80272). Three changes landed after [`ec4c45ae`](https://github.com/openbmc/spdm/commit/ec4c45ae2693c47f960497f081e4049921ecf249) (2026-11-05, mapper exception class):

- [Gerrit 92880](https://gerrit.openbmc.org/c/openbmc/spdm/+/92880) (`1fd022aa`, 2026-11-10) watches `NameOwnerChanged` for `au.com.codeconstruct.MCTP1`. When `mctpd` loses its bus name, all MCTP responders are removed, because `mctpd` does not emit `InterfacesRemoved` per endpoint; TCP responders stay. Startup discovery skips endpoints that become unreadable instead of terminating `spdmd`.
- [Gerrit 97223](https://gerrit.openbmc.org/c/openbmc/spdm/+/97223) (`ad4b3b81`, 2026-11-12) builds the GoogleTest subproject fallback with CMake. Test infrastructure only.
- [Gerrit 80272](https://gerrit.openbmc.org/c/openbmc/spdm/+/80272) (`29ea6cb2`, 2026-11-17) makes each responder holder publish a `ComponentIntegrity` object under the ComponentIntegrity namespace, named `<network>_<eid>` for MCTP or from the escaped address and port for TCP. One server implements `Attestation.ComponentIntegrity` (type `SPDM`, `Enabled` true), `IdentityAuthentication` and `MeasurementSet`. The `SPDMGetSignedMeasurements` method is a stub that always raises `InternalFailure`; no property is populated from an SPDM exchange.

The merged tree contains a C++23 Meson-built `spdmd` service, D-Bus policy management/persistence, MCTP and TCP endpoint discovery, a systemd unit, and tests for discovery and policy behavior. The policy surface includes enablement, certificate verification, secure-session controls, supported SPDM versions and algorithm choices.

Discovery add/remove callbacks create and destroy an `SPDMDBusResponder` holder per responder, retaining MCTP **network ID plus EID** and optional UUID, or TCP address and port. Since 80272 the holder owns the responder's `ComponentIntegrity` object, so the D-Bus object now follows the responder's lifetime. The object is a placeholder: `spdmd` still performs no SPDM exchange, and trusted-component and certificate objects remain pending.

The protocol requester and attestation path are actively being developed in Gerrit. The open series covers `libspdm`/device-secret dependencies, MCTP transport, discovery and cleanup, digest and certificate handling, challenge authentication, signed measurements, secure and mutual-authentication sessions, D-Bus component-integrity and trusted-component objects, and TCP transport. Consequently, the merged `main` snapshot is not a reliable proxy for everything proposed in the open changes. Treat each Gerrit change as unmerged until it lands and confirm the exact integrated revision before claiming a feature is available.

**Architecture, discovery, and object model**

The source walkthrough below uses `openbmc/spdm` mainline commit [`9cf09013`](https://github.com/openbmc/spdm/commit/9cf09013c0c4fcfefc2850a616f8debda211bdfc). Later merges add the `mctpd` service-loss path (92880) and the placeholder `ComponentIntegrity` object per responder (80272); they are reflected below. This merged snapshot discovers candidates and manages responder-holder lifetimes; it does **not** yet execute a requester SPDM exchange or publish an attestation result. Dashed diagram edges denote proposed work, not current daemon behavior.

#### Merged service and discovery lifecycle

`spdmd` creates an asynchronous D-Bus context, an ObjectManager under the ComponentIntegrity namespace, and a `Control.Security.SPDM.Policy` object. It registers responder-holder add/remove callbacks before starting MCTP and TCP discovery concurrently. Both transports arm add/remove monitors before their initial ObjectMapper snapshots; MCTP endpoints are retained only if `SupportedMessageTypes` includes SPDM message type `0x05`. MCTP discovery retains `NetworkId` and `EID`; UUID lookup is best-effort. TCP responder configuration supplies `Hostname` and `Port`. `SPDMDiscovery` deduplicates records by D-Bus object path and holds them as in-memory `ResponderInfo` values. Add/remove callbacks create or erase matching holders. After initial discovery completes, the daemon requests the `xyz.openbmc_project.spdmd` bus name; signal monitors keep the records and holders current.

```mermaid
sequenceDiagram
    participant Systemd
    participant Spdmd
    participant DBus
    participant Mctpd
    participant EntityManager
    Systemd->>Spdmd: Start service
    Spdmd->>DBus: Create ObjectManager and Policy object
    Spdmd->>DBus: Arm endpoint and configuration monitors
    Spdmd->>DBus: Enumerate MCTP.Endpoint and SpdmTcpResponder
    DBus-->>Spdmd: MCTP path, NetworkId, EID, SupportedMessageTypes, optional UUID
    Spdmd->>Spdmd: Keep endpoint when message type 0x05 is advertised
    DBus-->>Spdmd: TCP config path, Hostname, Port
    Spdmd->>Spdmd: Deduplicate by path, store ResponderInfo, create holder
    Spdmd->>DBus: Request xyz.openbmc_project.spdmd after initial discovery
    Mctpd-->>Spdmd: Runtime MCTP InterfacesAdded or InterfacesRemoved
    EntityManager-->>Spdmd: Runtime TCP config added or removed
    Spdmd->>Spdmd: Add or remove matching record and responder holder
    Spdmd->>DBus: Publish or remove placeholder ComponentIntegrity object
    Mctpd-->>Spdmd: NameOwnerChanged with empty owner
    Spdmd->>Spdmd: Remove all MCTP responders and keep TCP responders
```

This is a discovery and service-startup flow, **not** an attestation flow: the inspected `SPDMDiscovery::run()` waits for initial discovery and logs found paths. The merged requester code does not call `libspdm`, issue `GET_*` SPDM requests, or validate responder certificates. The `ComponentIntegrity` objects it publishes carry default values only.

#### Requester and attestation path status

See the [illustrative requester and attestation path](#illustrative-requester-and-attestation-path) above for the generic message flow. In the inspected `main` commit only discovery, responder-holder lifecycle, placeholder `ComponentIntegrity` objects, and policy scaffolding are merged; requester, evidence collection and result publication are open Gerrit work.

The review series still has open changes for MCTP transport ([80358](https://gerrit.openbmc.org/c/openbmc/spdm/+/80358)), digests ([81123](https://gerrit.openbmc.org/c/openbmc/spdm/+/81123)), certificates ([83058](https://gerrit.openbmc.org/c/openbmc/spdm/+/83058)), challenge authentication ([94634](https://gerrit.openbmc.org/c/openbmc/spdm/+/94634)), signed measurements ([84019](https://gerrit.openbmc.org/c/openbmc/spdm/+/84019), including transcript work in [95272](https://gerrit.openbmc.org/c/openbmc/spdm/+/95272)), and D-Bus certificate and trusted-component objects ([83094](https://gerrit.openbmc.org/c/openbmc/spdm/+/83094), [80274](https://gerrit.openbmc.org/c/openbmc/spdm/+/80274)). These are open as of 2026-11-22; the merged holder (80264) and placeholder `ComponentIntegrity` object (80272) are only their lifecycle foundation. An SPDM signature or successful exchange is evidence to evaluate, not by itself an endorsement decision or device-use authorization.

#### Current D-Bus and in-memory model

| Element | Role in the inspected mainline snapshot |
|---|---|
| `xyz.openbmc_project.spdmd` | Well-known D-Bus service name, requested after initial discovery. |
| ObjectManager at the ComponentIntegrity namespace root | Provides the ObjectManager registration point. Its path does not mean that a populated attestation result object is already exposed there. |
| `xyz.openbmc_project.Control.Security.SPDM.Policy` | Policy interface at the daemon's ObjectManager path. Properties cover `Enabled`, `SecureSessionEnabled`, `VerifyCertificate`, `AllowExtendedAlgorithms`, `AllowedVersions`, and AEAD/base-hash/base-asymmetric algorithm allowlists. The daemon loads and saves the property set in a versioned JSON state file. |
| `xyz.openbmc_project.MCTP.Endpoint` | Input object owned by MCTP services. Discovery reads `NetworkId`, `EID` and `SupportedMessageTypes`; `xyz.openbmc_project.Common.UUID` is queried when available. |
| `xyz.openbmc_project.Configuration.SpdmTcpResponder` | Entity Manager configuration input attached to an inventory object; discovery reads the read-only `Hostname` and `Port` properties. |
| `ResponderInfo` / `SPDMDBusResponder` | Discovery record plus lifecycle-managed holder. They retain MCTP network/EID/optional UUID or TCP address/port and are removed by discovered object path. The holder is not an exported per-responder SPDM interface in this snapshot. |
| `ComponentIntegrity` object per responder | Merged in 80272 at `<namespace>/<name>`, implementing `Attestation.ComponentIntegrity`, `IdentityAuthentication` and `MeasurementSet`. Only `Type` (`SPDM`) and `Enabled` are set; `SPDMGetSignedMeasurements` always fails with `InternalFailure`. |
| Trusted-component and certificate objects, populated attestation results | Proposed in open Gerrit changes listed above; do not treat their interfaces or lifecycle as merged mainline contracts yet. |

```mermaid
graph LR
    MCTP["mctpd MCTP.Endpoint"] --> daemon["spdmd discovery"]
    UUID["Optional Common.UUID"] --> daemon
    inventory["Entity Manager inventory"] --> tcp["SpdmTcpResponder Hostname Port"]
    tcp --> daemon
    daemon --> records["In-memory ResponderInfo"]
    records --> holders["Lifecycle-managed responder holders"]
    holders --> ci["Placeholder ComponentIntegrity objects"]
    daemon --> policy["SPDM Policy interface"]
    daemon --> manager["ObjectManager namespace root"]
    daemon -.-> proposed["Proposed responder and attestation objects"]
    policy --> cache["Versioned JSON policy cache"]
```

The ObjectManager and Policy interface share the path selected from the ComponentIntegrity namespace; the proposed attestation objects are separate, review-time work. The public interface definitions are in [SPDM Policy](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/Control/Security/SPDM/Policy.interface.yaml) and [SPDM TCP responder configuration](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/Configuration/SpdmTcpResponder.interface.yaml).

**Code references at `9cf09013`:** [`spdmd.cpp`](https://github.com/openbmc/spdm/blob/9cf09013c0c4fcfefc2850a616f8debda211bdfc/requester/spdmd.cpp), [`spdm_dbus_responder.cpp`](https://github.com/openbmc/spdm/blob/9cf09013c0c4fcfefc2850a616f8debda211bdfc/requester/spdm_dbus_responder.cpp), [`spdm_dbus_responder.hpp`](https://github.com/openbmc/spdm/blob/9cf09013c0c4fcfefc2850a616f8debda211bdfc/requester/spdm_dbus_responder.hpp), [`spdm_discovery.hpp`](https://github.com/openbmc/spdm/blob/9cf09013c0c4fcfefc2850a616f8debda211bdfc/requester/spdm_discovery.hpp), [`spdm_discovery.cpp`](https://github.com/openbmc/spdm/blob/9cf09013c0c4fcfefc2850a616f8debda211bdfc/requester/spdm_discovery.cpp), [`mctp_transport_discovery.cpp`](https://github.com/openbmc/spdm/blob/9cf09013c0c4fcfefc2850a616f8debda211bdfc/requester/mctp_transport_discovery.cpp), [`tcp_transport_discovery.cpp`](https://github.com/openbmc/spdm/blob/9cf09013c0c4fcfefc2850a616f8debda211bdfc/requester/tcp_transport_discovery.cpp), and [`policy_manager.cpp`](https://github.com/openbmc/spdm/blob/9cf09013c0c4fcfefc2850a616f8debda211bdfc/requester/policy_manager.cpp).

#### Redfish `ComponentIntegrity` mapping

DMTF DSP0268 defines the Redfish contract; it does not define an OpenBMC D-Bus interface or require that the SPDM daemon itself implement Redfish. The `ComponentIntegrity` resource points to the SPDM Responder through `TargetComponentURI`. Its `SPDM` object separates identity authentication, the reporting Requester, communication/session information, and the structured `MeasurementSet`. The `SPDMGetSignedMeasurements` action returns a signed SPDM transcript for the requested indices, nonce, and certificate slot; schema v1.5.0 adds an optional `RawBitstream` request. These Redfish details and parameter rules are documented in the [Redfish resource section](#redfish-componentintegrity-resource) above and in the [DMTF schema](https://redfish.dmtf.org/schemas/v1/ComponentIntegrity.v1_5_0.json).

For OpenBMC, this is a projection across service boundaries, not a one-to-one serialization of D-Bus objects. The SPDM service owns endpoint discovery, protocol exchanges, and the evidence/measurement data exposed over D-Bus; `bmcweb` must map that data to the DMTF resource, advertise the action target, invoke signed measurement collection, and return the defined action response. The mapping must preserve the distinction between the signed transcript and the parsed measurement properties, and must not present identity verification as endorsement appraisal.

In `openbmc/spdm` `main` at `29ea6cb2`, the ComponentIntegrity namespace, policy/discovery scaffolding, responder holders, and placeholder `ComponentIntegrity` objects are merged; requester exchanges and result interfaces remain review-time work. Redfish therefore remains separate `bmcweb` integration work; neither those holders nor the placeholder objects establish a completed Redfish contract.

General `bmcweb` request handling and the mapping of D-Bus state to Redfish resources are described in [OpenBMC bmcweb](https://github.com/openbmc/bmcweb). A complete path needs `bmcweb` `ComponentIntegrity` routes and the `SPDMGetSignedMeasurements` action, Redfish Tasks and certificate links for long-running requests, and an SPDM service interface that returns a separate result for each request rather than only the latest per-endpoint properties.

#### Evaluation

**Strengths**
- Native OpenBMC service shape and D-Bus policy/discovery integrations; the work is designed around OpenBMC interfaces rather than a stand-alone vendor API.
- Current Gerrit work targets the requester, MCTP transport, signed measurements, certificate/measurement objects, and service cleanup needed for an end-to-end service.
- The Gerrit series exposes project direction and review activity. The existence of review iterations and tests is not equivalent to approval, mergeability, or passing CI for every change.

**Gaps and risks**
- Core capabilities are split between merged infrastructure and a sizeable open Gerrit stack. Open patches do not constitute a deployable/released implementation; dependency and API choices may still change.
- The inspected GitHub tree is centered on service, policy, and endpoint discovery; it does not show a completed Redfish implementation. Redfish projection and D-Bus interface landing/integration remain separate dependencies.
- No tagged product release or end-to-end production qualification was established by this review. Validate protocol version/algorithm coverage, certificate trust and revocation policy, transport behavior, failure cleanup, upgrade/rollback, and complete Redfish-to-device attestation on the target platform before adoption.

**Assessment:** Best strategic fit when the goal is an OpenBMC-native requester/service and community convergence. It is not a ready-to-deploy whole stack in the inspected merged-tree snapshot, because major protocol and object-model pieces remain in review. Prefer contributing to and tracking this path for convergence; do not pin a production deployment until the required series has merged, integrated, and passed end-to-end qualification for the target platform.

## Open Gerrit changes — 2026-11-22 snapshot

The complete [open `openbmc/spdm` queue](https://gerrit.openbmc.org/q/project:openbmc/spdm+status:open) contains **58 changes**, all status `NEW`, including **18 marked WIP**. Compared with the 2026-11-09 61-entry inventory, **92880 and 80272 merged** (described above), **89647 was abandoned**, and no open change was added. 97223 was opened and merged within the interval. The final column summarizes the gap each change says it addresses, taken from its commit message; it is proposed intent, not verified behavior. Changes in a stacked series may depend on one another.

The IBM requester series received new patchsets on 2026-11-19 to 2026-11-21 and is now rebased on `main` in this order: 80274 → 80267 → 80311 → 80355 → 80358 → 82350 → 81123 → 83058 → 83094 → 84019 → 94240 → 95271 → 95272. 80274 now places TrustedComponent objects in a namespace that [phosphor-dbus-interfaces 97530](https://gerrit.openbmc.org/c/openbmc/phosphor-dbus-interfaces/+/97530) has yet to define (open). The flosor1 series (95247 → 95249 → 95251 → 96805 → 95252 → 95253 → 95254 → 95256 → 95257 → 95258) and the Jino26 WIP series (85916 → … → 96900) still sit on outdated parents and need a rebase onto the new `main`; several older standalone changes are also based on pre-2026-11 `main` commits. The TCP series predates the libspdm TCP-binding changes in #4253. These are proposals, not merged implementation behavior.

<details markdown="1">
<summary>All 58 open SPDM changes, including WIP (2026-11-22 snapshot)</summary>

| Change | Subject | Updated (UTC) | Review state | Gap addressed |
|---|---|---|---|---|
| [81123](https://gerrit.openbmc.org/c/openbmc/spdm/+/81123) | spdmd: Implement Digest | 2026-11-21 12:54 | NEW | Expose responder certificate digests needed for identity and measurement verification. |
| [80358](https://gerrit.openbmc.org/c/openbmc/spdm/+/80358) | spdmd: Implement SPDM MCTP transport layer | 2026-11-21 11:35 | NEW | Connect libspdm requester traffic to MCTP framing, buffers, errors, and logging. |
| [80355](https://gerrit.openbmc.org/c/openbmc/spdm/+/80355) | spdmd: Add MCTP helper functions for SPDM MCTP transport | 2026-11-21 10:52 | NEW | Supply MCTP framing, socket I/O, timeout, and cleanup primitives for SPDM transport. |
| [80267](https://gerrit.openbmc.org/c/openbmc/spdm/+/80267) | spdmd: Add libspdm dependency and device secret lib | 2026-11-19 14:52 | NEW | Bring in the protocol engine and provide required device-secret callbacks/stubs. |
| [95272](https://gerrit.openbmc.org/c/openbmc/spdm/+/95272) | spdmd: return the signed measurement transcript | 2026-11-19 14:51 | NEW | Return the recorded SPDM transcript as SignedMeasurements so a verifier can check the signature and caller nonce. |
| [82350](https://gerrit.openbmc.org/c/openbmc/spdm/+/82350) | spdmd: Add test cases for mctp_helper | 2026-11-19 14:51 | NEW | Cover MCTP encode/decode, socket behavior, errors, and cleanup in unit tests. |
| [95271](https://gerrit.openbmc.org/c/openbmc/spdm/+/95271) | tests: wrap mocked libspdm functions | 2026-11-19 14:51 | NEW | Avoid duplicate-symbol link errors with static libspdm by wrapping mocked functions in tests. |
| [94240](https://gerrit.openbmc.org/c/openbmc/spdm/+/94240) | spdm: Fix version response for getSignedMeasurements | 2026-11-19 14:51 | NEW | Report the negotiated SPDM version in the signed-measurement response. |
| [80311](https://gerrit.openbmc.org/c/openbmc/spdm/+/80311) | spdmd: Add SpdmTransport class for common functions | 2026-11-19 14:51 | NEW | Centralize requester negotiation, algorithm configuration, and buffer handling. |
| [83094](https://gerrit.openbmc.org/c/openbmc/spdm/+/83094) | spdmd: Add support for certificate D-Bus object | 2026-11-19 14:51 | NEW | Publish parsed certificate-chain and leaf-certificate properties to D-Bus. |
| [84019](https://gerrit.openbmc.org/c/openbmc/spdm/+/84019) | spdm: Implement Get Signed Measurements functionality | 2026-11-19 14:50 | NEW | Expose indexed/bulk signed measurement retrieval and validation via D-Bus. |
| [80274](https://gerrit.openbmc.org/c/openbmc/spdm/+/80274) | spdmd: Add Trusted Component D-Bus object | 2026-11-19 14:50 | NEW | Publish a TrustedComponent object for each responder under the TrustedComponent namespace and move the ObjectManager to `/xyz/openbmc_project`; depends on [phosphor-dbus-interfaces 97530](https://gerrit.openbmc.org/c/openbmc/phosphor-dbus-interfaces/+/97530) (open). |
| [83058](https://gerrit.openbmc.org/c/openbmc/spdm/+/83058) | spdmd: Implement Certificate | 2026-11-19 14:50 | NEW | Retrieve responder certificates and provide PEM chains to the D-Bus/evidence layer. |
| [96900](https://gerrit.openbmc.org/c/openbmc/spdm/+/96900) | spdmd: Take the requester identity from TPM cert slot 0 | 2026-11-06 15:31 | NEW / WIP | Take the trust anchor, local cert chain and FINISH signing key from TPM requester cert slot 0 (NV index and key handle as Meson options) instead of the spdm-emu sample-key tree. |
| [96554](https://gerrit.openbmc.org/c/openbmc/spdm/+/96554) | spdmd: Close the TCP socket when a receive times out | 2026-11-06 15:31 | NEW / WIP | Close the TCP socket on a receive timeout or invalid header length so a late response is not read as the reply to the next request. |
| [95924](https://gerrit.openbmc.org/c/openbmc/spdm/+/95924) | spdmd: Fix the certificate object path of TCP responders | 2026-11-06 15:30 | NEW / WIP | Fix certificate object paths for TCP responders, which failed because the unescaped name contained dots. |
| [96899](https://gerrit.openbmc.org/c/openbmc/spdm/+/96899) | spdmd: Refuse a responder that does not chain to the trust anchor | 2026-11-06 15:30 | NEW / WIP | Fail certificate retrieval on LIBSPDM_STATUS_VERIF_NO_AUTHORITY so no secure session is established with a chain that does not reach the trust anchor. |
| [95925](https://gerrit.openbmc.org/c/openbmc/spdm/+/95925) | spdmd: Follow the SPDM policy in SPDMGetSignedMeasurements | 2026-11-06 15:30 | NEW / WIP | Make signed-measurement requests honor the Enabled policy and run outside any open secure session. |
| [95356](https://gerrit.openbmc.org/c/openbmc/spdm/+/95356) | spdmd: Act on runtime changes of the policy Enabled property | 2026-11-06 15:30 | NEW / WIP | Close or reopen secure sessions when the policy Enabled property changes at runtime. |
| [95354](https://gerrit.openbmc.org/c/openbmc/spdm/+/95354) | spdmd: Print hex values in lg2 messages | 2026-11-06 15:30 | NEW / WIP | Log actual hex values instead of literal lg2 format placeholders. |
| [95714](https://gerrit.openbmc.org/c/openbmc/spdm/+/95714) | spdmd: Announce runtime-created objects to the mapper | 2026-11-06 15:30 | NEW / WIP | Make responders created at runtime visible to the mapper (InterfacesAdded plus a TrustedComponent ObjectManager). |
| [95355](https://gerrit.openbmc.org/c/openbmc/spdm/+/95355) | spdmd: Reconnect to a TCP responder that restarted | 2026-11-06 15:30 | NEW / WIP | Detect a restarted TCP responder, reconnect, and renegotiate instead of failing until spdmd restarts. |
| [95216](https://gerrit.openbmc.org/c/openbmc/spdm/+/95216) | spdmd: Support SPDM 1.4 with PQC | 2026-11-06 15:29 | NEW / WIP | Offer every libspdm-supported version plus SPDM 1.4 PQC algorithms (ML-DSA, ML-KEM), with buffers sized for PQC chains. |
| [94772](https://gerrit.openbmc.org/c/openbmc/spdm/+/94772) | spdmd: Log the command carried in an encapsulated request | 2026-11-06 15:29 | NEW / WIP | Improve diagnostics by identifying nested commands and SPDM version in transport logs. |
| [94771](https://gerrit.openbmc.org/c/openbmc/spdm/+/94771) | spdmd: Add session-based mutual authentication | 2026-11-06 15:29 | NEW / WIP | Authenticate the BMC to the responder using SPDM mutual-authentication exchanges. |
| [92689](https://gerrit.openbmc.org/c/openbmc/spdm/+/92689) | spdmd: Add secure session support | 2026-11-06 15:29 | NEW / WIP | Establish encrypted/authenticated sessions and gate them with runtime policy. |
| [93245](https://gerrit.openbmc.org/c/openbmc/spdm/+/93245) | spdm: Update device secret lib stub for libspdm 4.0 | 2026-11-06 15:29 | NEW / WIP | Align callback signatures and symbols with libspdm 4.0, including session/auth hooks. |
| [85916](https://gerrit.openbmc.org/c/openbmc/spdm/+/85916) | spdm: Add TCP transport support | 2026-11-06 15:28 | NEW / WIP | Add TCP responder discovery and libspdm requester transport alongside MCTP. |
| [95252](https://gerrit.openbmc.org/c/openbmc/spdm/+/95252) | spdmd: Add configurable SPDM transport message limits | 2026-11-05 09:38 | NEW | Replace the fixed 4 KiB measurement buffer with a per-transport message limit shared with libspdm. |
| [95253](https://gerrit.openbmc.org/c/openbmc/spdm/+/95253) | spdmd: Add large measurement record regression tests | 2026-11-05 09:34 | NEW | Regression-test complete-record requests with large records and transport-limit validation. |
| [95257](https://gerrit.openbmc.org/c/openbmc/spdm/+/95257) | spdmd: Respect MCTP response timeouts | 2026-11-05 09:33 | NEW | Honor libspdm response timeouts in MCTP receive so an unresponsive endpoint cannot wedge spdmd. |
| [95258](https://gerrit.openbmc.org/c/openbmc/spdm/+/95258) | spdmd: Configure the SPDM request RTT | 2026-11-05 09:33 | NEW | Set an explicit requester RTT (default 1 s) so receive deadlines match the transport. |
| [95256](https://gerrit.openbmc.org/c/openbmc/spdm/+/95256) | spdmd: Negotiate the SPDM version | 2026-11-05 09:32 | NEW | Let libspdm negotiate the highest common version instead of defaulting to 1.1, keeping an explicit override. |
| [95254](https://gerrit.openbmc.org/c/openbmc/spdm/+/95254) | spdmd: Omit PublicKey for certificate-backed slots | 2026-11-05 09:32 | NEW | Stop returning PublicKey for certificate-backed slots; Redfish uses the Certificate link instead. |
| [95249](https://gerrit.openbmc.org/c/openbmc/spdm/+/95249) | spdmd: Forward measurement opaque data | 2026-11-05 09:18 | NEW | Return final signed-measurement opaque data as a separate D-Bus result, update or invalidate LastUpdated, and add opaque-payload boundary and failure tests. |
| [95251](https://gerrit.openbmc.org/c/openbmc/spdm/+/95251) | spdmd: Initialize transport before publishing responder | 2026-11-05 09:07 | NEW | Initialize MCTP transport before publishing responder objects, retrying with 1-30 s exponential backoff and invalidating pending retries on removal. |
| [96805](https://gerrit.openbmc.org/c/openbmc/spdm/+/96805) | spdmd: Link ComponentIntegrity to reporting TrustedComponent | 2026-11-05 09:03 | NEW | Link ComponentIntegrity to its reporting TrustedComponent with reporting/reported_by associations, keeping separate authenticating links to protected components. |
| [95247](https://gerrit.openbmc.org/c/openbmc/spdm/+/95247) | spdmd: Fix libspdm static linking and test mock build | 2026-11-05 09:01 | NEW | Link the split static archives installed by libspdm 3.8.2 as one linker group, and fix a test-mock Clang unused-but-set diagnostic. |
| [93203](https://gerrit.openbmc.org/c/openbmc/spdm/+/93203) | spdmd: decode TCP responder properties from the discovery signal | 2026-10-28 11:43 | NEW | Avoid a D-Bus property round trip and skip malformed TCP discovery payloads. |
| [95770](https://gerrit.openbmc.org/c/openbmc/spdm/+/95770) | spdm: initialize transport for VCA flow | 2026-10-14 14:47 | NEW | Initialize the MCTP transport so a libspdm context exists before VCA and challenge flows. |
| [95773](https://gerrit.openbmc.org/c/openbmc/spdm/+/95773) | spdmd: treat InterfacesAdded as wake-up and re-enumerate endpoints | 2026-10-14 14:46 | NEW | Re-enumerate endpoints on InterfacesAdded instead of decoding a fixed signal payload shape. |
| [95771](https://gerrit.openbmc.org/c/openbmc/spdm/+/95771) | spdmd: skip endpoints that disappear during discovery | 2026-10-14 09:03 | NEW | Skip MCTP endpoints removed between the mapper snapshot and property read instead of aborting discovery. |
| [94634](https://gerrit.openbmc.org/c/openbmc/spdm/+/94634) | spdmd: authenticate responders using GET_CHALLENGE | 2026-10-08 15:04 | NEW | Verify responder possession of its certificate key and expose authentication outcome. |
| [93558](https://gerrit.openbmc.org/c/openbmc/spdm/+/93558) | tests: avoid D-Bus async context in discovery tests | 2026-10-01 06:45 | NEW | Prevent discovery unit-test hangs/timeouts by running coroutine completion without the D-Bus event loop. |
| [94773](https://gerrit.openbmc.org/c/openbmc/spdm/+/94773) | spdm: add a README | 2026-09-23 17:10 | NEW | Document daemon purpose/design, build and test steps, and installed service. |
| [91982](https://gerrit.openbmc.org/c/openbmc/spdm/+/91982) | spdm: Add compile-time defaults for SPDM policy properties | 2026-09-22 05:28 | NEW | Configure default versions, algorithms, certificate verification, and sessions at build time. |
| [93555](https://gerrit.openbmc.org/c/openbmc/spdm/+/93555) | spdmd: make add() report whether a device newly added | 2026-09-21 11:30 | NEW | Let transport discovery distinguish a new responder from a duplicate path. |
| [94663](https://gerrit.openbmc.org/c/openbmc/spdm/+/94663) | Authenticate responder with CHALLENGE | 2026-09-21 06:50 | NEW | Invoke libspdm challenge authentication and cover success/failure results in tests. |
| [93697](https://gerrit.openbmc.org/c/openbmc/spdm/+/93697) | requester: handle invalid policy cache contents | 2026-09-17 17:31 | NEW | Recover from valid JSON whose fields/types cannot be converted to current policy. |
| [94633](https://gerrit.openbmc.org/c/openbmc/spdm/+/94633) | spdmd: reuse negotiated SPDM requester connections | 2026-09-17 07:31 | NEW / WIP | Retain successful negotiation, retry failures, and serialize complete requester operations. |
| [94632](https://gerrit.openbmc.org/c/openbmc/spdm/+/94632) | spdmd: serialize SPDM requester connection access | 2026-09-17 07:31 | NEW / WIP | Protect shared libspdm context/state transitions from concurrent D-Bus requests. |
| [93560](https://gerrit.openbmc.org/c/openbmc/spdm/+/93560) | tests: fix policy manager async test shutdown | 2026-09-03 17:33 | NEW | Complete async work before stopping the test context to avoid Valgrind/CI hangs. |
| [90292](https://gerrit.openbmc.org/c/openbmc/spdm/+/90292) | spdm: Add SPDMEnabled policy support for attestation | 2026-06-25 10:46 | NEW | Allow runtime enable/disable of attestation while retaining responder objects. |
| [89179](https://gerrit.openbmc.org/c/openbmc/spdm/+/89179) | spdmd: Process responders added or removed at runtime | 2026-06-25 10:15 | NEW | Forward discovery add/remove events to connection, attestation, and cleanup management. |
| [91695](https://gerrit.openbmc.org/c/openbmc/spdm/+/91695) | spdmd: Add unit tests for TCP transport discovery | 2026-06-24 23:32 | NEW | Add unit coverage for TCP discovery construction and transport type. |
| [88873](https://gerrit.openbmc.org/c/openbmc/spdm/+/88873) | spdmd: Add manager to process discovered SPDM responders | 2026-06-10 06:30 | NEW | Manage discovered responders and initiate attestation after service startup. |
| [83262](https://gerrit.openbmc.org/c/openbmc/spdm/+/83262) | spdmd: Add Entity Manager config mapping | 2026-03-31 17:52 | NEW | Map Entity Manager configuration/device names into responder properties. |
| [80359](https://gerrit.openbmc.org/c/openbmc/spdm/+/80359) | spdm: Integrate VCA, update VCA properties | 2025-11-27 14:28 | NEW / WIP | Integrate the VCA path and expose negotiated SPDM version/state metadata. |

</details>

---

## Adoption guidance

| Goal | Candidate direction | Gate before adoption |
|---|---|---|
| Reuse a maintained SPDM protocol engine | Evaluate DMTF `libspdm` at a pinned stable release | Confirm binding/backend/algorithm compatibility, security updates, build footprint, and transport/lifecycle integration. |
| Converge on the OpenBMC community service | Track and contribute to OpenBMC `spdm` | Require the needed Gerrit series to merge, a reproducible target build, end-to-end attestation tests, and a supported release/update plan. |

These are evaluation paths, not mutually exclusive protocol choices: a daemon can depend on a protocol library, and a system may deliberately separate evidence collection from verification and acceptance policy. Keep protocol evidence, cryptographic verification, endorsement evaluation, authorization, and device-use gating as distinct responsibilities; a successful SPDM exchange alone is not a platform trust decision.

## Evidence limits and revalidation checklist

This review inspected public repositories, branch heads, release metadata, and review listings. For the 2026-11-22 snapshot, every open `openbmc/spdm` Gerrit patchset was read at source level; those patchsets were not built or run. It did **not** run test suites, independently inspect every libspdm PR, validate licenses or a complete SBOM, perform hardware interoperability tests, or audit cryptographic policy. Those are adoption gates, not implied outcomes.

Before selecting or shipping an implementation, refresh the live source/review links and record the exact commit and branch used; verify tests on the target toolchain and transport; check DMTF conformance/interoperability and certificate/trust policy; inspect security advisories and the project's vulnerability-response path; verify Redfish/D-Bus contracts against the intended architecture; and qualify failure, recovery, update, and rollback behavior on target hardware.

---

## Glossary

| Term | Description |
|:--|:--|
| AC-RoT | Active Component Root of Trust |
| AEAD | Authenticated Encryption with Associated Data |
| DOE | PCIe Data Object Exchange |
| EAT | Entity Attestation Token |
| EID | MCTP Endpoint ID |
| MCTP | Management Component Transport Protocol |
| PA-RoT | Platform Active Root of Trust |
| PQC | Post-Quantum Cryptography |
| RATS | Remote Attestation Procedures |
| Responder | SPDM endpoint answering protocol requests |
| Requester | SPDM endpoint initiating protocol requests |
| SPDM | Security Protocol and Data Model |
| TOCTOU | Time-of-Check / Time-of-Use |
| VCA | Version, Capabilities, Algorithms negotiation |

---

## References

### Standards

- [DMTF SPDM specifications](https://www.dmtf.org/standards/spdm)
- [DMTF DSP0268 — Redfish Data Model Specification](https://www.dmtf.org/sites/default/files/standards/documents/DSP0268_2026.2.pdf)
- [Redfish `ComponentIntegrity` schema v1.5.0](https://redfish.dmtf.org/schemas/v1/ComponentIntegrity.v1_5_0.json)
- [DMTF published specifications](https://www.dmtf.org/standards/published_documents)
- [DMTF MCTP specifications](https://www.dmtf.org/standards/pmci)
- [PCI-SIG specifications](https://pcisig.com/specifications)
- [IETF RFC 9334 — RATS Architecture](https://datatracker.ietf.org/doc/rfc9334/)
- [IETF RFC 9711 — Entity Attestation Token](https://datatracker.ietf.org/doc/rfc9711/)
- [TCG DICE Concise Evidence Binding for SPDM](https://trustedcomputinggroup.org/resource/tcg-dice-concise-evidence-binding-for-spdm/)
- [NIST FIPS 203 — ML-KEM](https://csrc.nist.gov/pubs/fips/203/final)
- [NIST FIPS 204 — ML-DSA](https://csrc.nist.gov/pubs/fips/204/final)

### Related OpenBMC references

- [SPDM Implementations](#implementations) — implementation evaluations and dated Gerrit snapshot
- [MCTP Framework](MCTP-Framework.md) — MCTP architecture and OpenBMC integration
- [OpenBMC bmcweb](https://github.com/openbmc/bmcweb) — Redfish service implementation
