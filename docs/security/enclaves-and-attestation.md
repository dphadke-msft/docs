# Enclaves and attestation

*Last updated: November 28, 2026.*

Learn what trusted execution environments protect, how a remote party can verify one, and which attacks show the limits of the protection.

Related pages: [Security foundations](foundations.md), [Applied cryptography](cryptography.md), [Cryptography libraries and the kernel crypto framework](crypto-stacks.md), [Cryptography performance](crypto-performance.md), [Secure protocols and PKI](protocols-and-pki.md), [Web and API security](web-and-api-security.md), [Application security and software supply chain](software-supply-chain.md), [Operating system security and isolation](os-and-isolation.md), [Network hardening and vulnerability management](network-and-vuln-management.md), [Platform and firmware security](platform-and-firmware.md), [Security glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [1. What a trusted execution environment protects](#1-what-a-trusted-execution-environment-protects)
- [2. Kinds of trusted execution environment](#2-kinds-of-trusted-execution-environment)
- [3. Remote attestation](#3-remote-attestation)
- [4. Measured boot and the TPM](#4-measured-boot-and-the-tpm)
- [5. DICE](#5-dice)
- [6. SPDM](#6-spdm)
- [7. Attacks and limits](#7-attacks-and-limits)
- [8. Using enclaves well](#8-using-enclaves-well)
- [References](#references)

</details>

## 1. What a trusted execution environment protects

Encryption protects data at rest and in transit. The data is still exposed while a program uses it in memory. The host operating system, the hypervisor, and an administrator can all read that memory.

The Confidential Computing Consortium defines *confidential computing* as the protection of data in use by performing computation in a hardware-based, attested *trusted execution environment* (TEE) [[90]](#ref-90). It names three properties that a TEE provides [[90]](#ref-90):

- **Data confidentiality.** Unauthorized entities cannot view the data.
- **Data integrity.** Unauthorized entities cannot add, remove, or alter the data.
- **Code integrity.** Unauthorized entities cannot add, remove, or alter the code.

The word *attested* matters. A TEE is useful to a remote party only if that party can verify what runs inside it (section 3).

A TEE does not guarantee availability, because the host can still stop the workload. It also does not fix bugs in the code that runs inside it. Section 7 covers attacks that get around the protection.

## 2. Kinds of trusted execution environment

The technologies differ in what they isolate, and therefore in how much code you must trust.

| **Technology** | **Unit of isolation** | **What it provides** |
|----|----|----|
| Intel SGX | An application *enclave* | Hardware isolation and attestation at the application level [[91]](#ref-91) |
| Intel TDX | A virtual machine, called a trust domain | Hardware-isolated virtual machines [[93]](#ref-93) |
| AMD SEV | A virtual machine | Encrypts VM memory. SEV-ES also encrypts register state on each hypervisor transition [[94]](#ref-94) |
| AMD SEV-SNP | A virtual machine | Adds strong memory integrity protection, which blocks attacks such as hypervisor replay and remapping [[94]](#ref-94) |
| Arm TrustZone | A secure world and a normal world | Hardware blocks normal-world software from accessing secure resources directly [[95]](#ref-95) |
| Arm CCA | A *realm* | The Realm Management Extension creates isolated realms next to the normal and secure worlds [[96]](#ref-96) |

SGX isolates only the enclave. The code outside it, including the operating system, is untrusted. The enclave page cache (EPC) holds enclave pages in memory [[92]](#ref-92). Intel says that Diamond Rapids will be the last Xeon platform to support SGX, with support continuing well into the 2030s [[91]](#ref-91).

TDX and SEV-SNP isolate a whole virtual machine. You trust the guest operating system and its applications, but not the hypervisor or the cloud operator. This model is easier to adopt, because ordinary software runs unchanged. The cost is a larger trusted code base.

Cloud providers offer these as confidential virtual machines. Azure's AMD-based confidential VMs use SEV-SNP, and its Intel-based ones use TDX [[97]](#ref-97). Google Cloud supports AMD SEV, AMD SEV-SNP, and Intel TDX, depending on the machine type and CPU platform [[98]](#ref-98). For GPUs, see the confidential-computing section of [Securing AI systems](../ai/security.md#157-accelerators-and-platform-isolation-attestation-and-firmware).

## 3. Remote attestation

*Remote attestation* is the process by which a device proves to a remote party what it is and what it runs. The Remote ATtestation procedureS (RATS) architecture, RFC 9334, names the roles [[99]](#ref-99).

- The **Attester** creates *Evidence* about itself.
- The **Verifier** appraises the Evidence using policy, *reference values*, and *Endorsements*, and produces *Attestation Results*.
- The **Relying Party** uses the Attestation Results to make a decision, such as whether to release a secret.

```mermaid
flowchart LR
    A["Attester<br/>(the enclave or device)"] -->|"Evidence"| V["Verifier"]
    E["Endorser"] -->|"Endorsements"| V
    R["Reference value provider"] -->|"Reference values"| V
    V -->|"Attestation Results"| P["Relying Party"]
```

An Endorsement is a secure statement that an entity, such as the manufacturer, vouches for the Attester's capabilities. Reference values are the expected values that the Verifier uses to appraise the Evidence. Measurements are the usual example [[99]](#ref-99).

RFC 9334 describes two ways to connect the roles [[99]](#ref-99):

- **Passport model.** The Attester obtains Attestation Results from the Verifier and presents them to the Relying Party.
- **Background-check model.** The Attester sends Evidence to the Relying Party, which forwards it to the Verifier.

Attestation proves a claim about a moment. A good design asks the Attester to include a fresh value that the verifier chose, so that old Evidence cannot be replayed. It then releases the secret only after the Verifier approves the result.

## 4. Measured boot and the TPM

Attestation needs a record of what ran. *Measured boot* produces that record. Each component measures the next one before it runs, and the measurement is *extended* into a Platform Configuration Register (PCR) in a Trusted Platform Module (TPM). Each new measurement extends its corresponding PCR [[101]](#ref-101). A PCR cannot be set to an arbitrary value. Between permitted resets, it changes only by extension, so it reflects the whole sequence.

The Trusted Computing Group's TPM 2.0 Library specification defines the TPM's capabilities and commands. Separate specifications cover PCs, mobile, embedded, and virtualized platforms [[100]](#ref-100). A TPM can generate a signed *quote* of selected PCR values for a remote verifier [[101]](#ref-101).

Two details matter when you build a verifier. A quote contains a digest of the selected PCR values, not necessarily the values themselves. The values must be retrieved separately [[102]](#ref-102). The verifier then recomputes the digest and checks it. Also, a PCR value alone does not say which component was measured, so keep the event log and replay it.

## 5. DICE

A small device may have no TPM. The Device Identifier Composition Engine (DICE) gives such a device an identity that depends on what it runs. A unique device secret and the measurement of the first mutable layer are combined to produce a Compound Device Identifier (CDI) [[103]](#ref-103). Each later layer combines its CDI with a measurement of the next layer to derive that layer's CDI, and a CDI can seed the generation of keys [[103]](#ref-103).

Because the identifier depends on the measurements, changing any layer changes every identifier above it. A device that runs modified firmware cannot present the identity that it had with the original firmware.

## 6. SPDM

The Security Protocol and Data Model (SPDM) lets one device authenticate another and read its measurements. DMTF's specification defines exchanges to authenticate the identity of a Responder and to retrieve the measurements of a Responder [[104]](#ref-104). A host can use it to check the firmware of a network card, a storage device, or an accelerator before it trusts the device. The [SPDM framework](../bmc/SPDM-Framework.md) page covers the protocol, its transport bindings, and the Redfish resource that reports component integrity.

## 7. Attacks and limits

Research has repeatedly broken parts of the protection. The attacks differ in what the attacker needs, and that decides whether your threat model is affected.

| **Attack** | **Target** | **What the attacker needs** |
|----|----|----|
| Foreshadow, 2018 | Intel SGX | Privileged software. It reads enclave memory and extracts the machine's attestation key through transient execution [[105]](#ref-105) |
| CacheOut and SGAxe | Intel SGX | A compromised operating system with kernel-level access. SGAxe extracts SGX attestation keys [[106]](#ref-106) |
| ÆPIC Leak | Intel SGX | Privileged software with access to the APIC memory-mapped page [[107]](#ref-107) |
| CacheWarp | AMD SEV-ES and SEV-SNP | A malicious hypervisor, which reverts memory modifications [[108]](#ref-108) |
| BadRAM | AMD SEV-SNP | Modification of memory-module metadata, through physical access or through software if the metadata is not locked [[109]](#ref-109) |
| Battering RAM | Intel SGX and AMD SEV-SNP | A DDR4 interposer between the CPU and memory [[110]](#ref-110) |
| WireTap | Intel SGX | Physical and supervisor access, plus a DDR4 interposer and a logic analyzer, to extract an attestation key [[111]](#ref-111) |
| TEE.fail | Intel TDX and AMD SEV-SNP | A DDR5 interposer. On Intel platforms, the extracted provisioning key can forge SGX and TDX attestations. On AMD, the demonstration extracts a VM signing key [[112]](#ref-112) |

Two lessons follow.

First, the vendors scope what they protect. AMD's SEV-SNP whitepaper puts online DRAM integrity attacks out of scope, and it states that traditional software side-channel attacks such as Prime+Probe are not protected [[94]](#ref-94). A TEE raises the cost of attacks by the host's software and by administrators. Physical-memory protection varies by technology, and the attacks in the table show that an attacker who can attach hardware to the memory bus may defeat it.

Second, attestation keys are a single point of failure. When an attacker extracts one, they can forge attestation with that platform's credentials, as the SGAxe, WireTap, and TEE.fail results show [[106]](#ref-106) [[111]](#ref-111) [[112]](#ref-112).

## 8. Using enclaves well

- **State the threat model.** Decide whether you protect against the host's software, the operator, or a person with physical access. A TEE helps with the first two.
- **Verify before you trust.** Have a verifier check the Evidence against current reference values. Release keys and data only after it passes.
- **Check the firmware version.** Many of the attacks above were fixed in microcode or firmware. Require a minimum version in the policy.
- **Plan for revocation.** If a platform key is extracted, the verifier must be able to stop trusting that platform quickly.
- **Keep the trusted code small.** Whatever runs inside the boundary is part of what you must trust. Prefer a minimal guest.
- **Do not rely on one control.** Combine a TEE with isolation ([Operating system security and isolation](os-and-isolation.md)), strong cryptography, and monitoring.

## References

<a id="ref-90"></a>[90] Confidential Computing Consortium, "A Technical Analysis of Confidential Computing," version 1.3. <https://confidentialcomputing.io/wp-content/uploads/sites/10/2023/03/CCC-A-Technical-Analysis-of-Confidential-Computing-v1.3_Updated_November_2022.pdf>

<a id="ref-91"></a>[91] Intel, "Intel SGX transition path: introduction." <https://cc-enabling.trustedservices.intel.com/intel-sgx-transition-path/01/introduction/>

<a id="ref-92"></a>[92] Intel, "Intel SGX instructions to support dynamic memory allocation inside an enclave," HASP 2016. <https://cdrdv2-public.intel.com/671178/hasp-2016-sgx-instructions-to-support-dynamic-memory-allocation-inside-an-enclave.pdf>

<a id="ref-93"></a>[93] Intel, "Intel Trust Domain Extensions (Intel TDX) overview." <https://www.intel.com/content/www/us/en/developer/tools/trust-domain-extensions/overview.html>

<a id="ref-94"></a>[94] AMD, "AMD SEV-SNP: Strengthening VM Isolation with Integrity Protection and More," white paper. <https://docs.amd.com/api/khub/documents/~uAtQszeypAVVEk_B91Ojg/content>

<a id="ref-95"></a>[95] Arm, "TrustZone for Cortex-A." <https://www.arm.com/technologies/trustzone-for-cortex-a>

<a id="ref-96"></a>[96] Arm, "Arm Confidential Compute Architecture." <https://www.arm.com/architecture/security-features/arm-confidential-compute-architecture>

<a id="ref-97"></a>[97] Microsoft Learn, "Azure confidential VM options." <https://learn.microsoft.com/en-us/azure/confidential-computing/virtual-machine-options>

<a id="ref-98"></a>[98] Google Cloud, "Confidential VM overview." <https://cloud.google.com/confidential-computing/confidential-vm/docs/confidential-vm-overview>

<a id="ref-99"></a>[99] IETF, "Remote ATtestation procedureS (RATS) Architecture," RFC 9334. <https://www.rfc-editor.org/rfc/rfc9334.html>

<a id="ref-100"></a>[100] Trusted Computing Group, "TPM 2.0 Library Specification." <https://www.trustedcomputinggroup.org/resources/documents/tpm-library-specification>

<a id="ref-101"></a>[101] Intel Trust Authority, "Trusted boot and measured boot." <https://docs.trustauthority.intel.com/main/articles/articles/ita/concept-trusted-boot.html>

<a id="ref-102"></a>[102] Trusted Computing Group, "Trusted Platform Module 2.0 Library Part 1: Architecture," version 1.85. <https://medias.cdn.trustedcomputinggroup.org/production/Trusted_Platform_Module_2_0_Library_Part_1_Architecture_Version_185_pub_2a3392dc49.pdf>

<a id="ref-103"></a>[103] Trusted Computing Group, "DICE Layering Architecture." <https://medias.cdn.trustedcomputinggroup.org/production/DICE_Layering_Architecture_r19_pub_5897341055.pdf>

<a id="ref-104"></a>[104] DMTF, "Security Protocol and Data Model (SPDM) Specification," DSP0274, version 1.4.1. <https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.4.1.pdf>

<a id="ref-105"></a>[105] Researchers' disclosure page, "Foreshadow," 2018. <https://foreshadowattack.eu/>

<a id="ref-106"></a>[106] Researchers' disclosure page, "SGAxe: How SGX Fails in Practice," 2020. <https://sgaxe.com/>

<a id="ref-107"></a>[107] Researchers' disclosure page, "ÆPIC Leak," 2022. <https://aepicleak.com/>

<a id="ref-108"></a>[108] Researchers' disclosure page, "CacheWarp," 2023. <https://cachewarpattack.com/>

<a id="ref-109"></a>[109] Researchers' disclosure page, "BadRAM," 2024. <https://badram.eu/>

<a id="ref-110"></a>[110] Researchers' disclosure page, "Battering RAM," 2025. <https://batteringram.eu/>

<a id="ref-111"></a>[111] Researchers' disclosure page, "WireTap," 2025. <https://wiretap.fail/>

<a id="ref-112"></a>[112] Researchers' disclosure page, "TEE.fail," 2025. <https://tee.fail/>
