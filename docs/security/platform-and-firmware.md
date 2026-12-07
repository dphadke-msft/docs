# Platform and firmware security

*Last updated: November 28, 2026.*

Learn how a server platform establishes trust from the first instruction it runs, how firmware gets updated safely, and where the baseboard management controller (BMC) fits.

Related pages: [Security foundations](foundations.md), [Applied cryptography](cryptography.md), [Cryptography libraries and the kernel crypto framework](crypto-stacks.md), [Cryptography performance](crypto-performance.md), [Secure protocols and PKI](protocols-and-pki.md), [Web and API security](web-and-api-security.md), [Application security and software supply chain](software-supply-chain.md), [Operating system security and isolation](os-and-isolation.md), [Network hardening and vulnerability management](network-and-vuln-management.md), [Enclaves and attestation](enclaves-and-attestation.md), [Security glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [1. Why firmware is a target](#1-why-firmware-is-a-target)
- [2. NIST SP 800-193: protect, detect, recover](#2-nist-sp-800-193-protect-detect-recover)
- [3. The secure boot chain](#3-the-secure-boot-chain)
- [4. Roots of trust](#4-roots-of-trust)
- [5. Secure firmware update](#5-secure-firmware-update)
- [6. Hardening the BMC](#6-hardening-the-bmc)
- [7. Checklist](#7-checklist)
- [References](#references)

</details>

## 1. Why firmware is a target

Firmware runs before the operating system and below it. Malicious firmware can survive a reinstall and may evade tools that run in the operating system. A BMC adds a second reason. It is a small computer with its own network port that can power the host on and off, mount media, and read host memory in some designs.

Real flaws show the pattern:

- **CVE-2019-6260 ("Pantsdown").** The AHB bridges of the ASPEED AST2400 and AST2500, including the PCIe and LPC paths, allow the host to read and write BMC physical memory. NVD notes that network access is only possible in unusual configurations, such as exposing the BMC console UART through a serial concentrator [[113]](#ref-113).
- **USBAnywhere.** Eclypsium reported that Supermicro virtual media listens on TCP port 623, uses plaintext authentication and weak encryption, and has an authentication bypass on some models [[114]](#ref-114).
- **MegaRAC.** AMI published advisories in December 2022 and January 2023 for vulnerabilities that Eclypsium found, including remote code execution through Redfish and credential weaknesses [[115]](#ref-115).

The causes differ. The lessons are the same: do not expose management services broadly, authenticate every request, and give the BMC as little reach into the host as you can.

## 2. NIST SP 800-193: protect, detect, recover

NIST SP 800-193 organizes platform firmware resiliency around three principles [[116]](#ref-116).

| **Principle** | **Meaning** |
|----|----|
| Protection | Keep firmware and critical data in a state of integrity |
| Detection | Find corruption or unauthorized changes |
| Recovery | Restore integrity after an attack or a failure |

It names three logical roots of trust. The Root of Trust for Update authenticates updates. The Root of Trust for Detection detects corruption. The Root of Trust for Recovery performs recovery. NIST describes these as logical roles. One component can fill more than one role [[116]](#ref-116).

Use the three words as a design check. For each firmware image, ask who verifies it before it runs, who notices a change afterward, and how the device gets back to a good image.

## 3. The secure boot chain

Secure boot makes each stage verify the next one before it runs. The chain starts at something that cannot be modified, usually boot ROM, and ends at the operating system.

```mermaid
flowchart LR
    ROM["Boot ROM<br/>(immutable)"] --> FW["First-stage firmware"]
    FW --> BL["Bootloader<br/>(U-Boot, UEFI)"]
    BL --> OS["Kernel and root file system"]
```

Each link uses the mechanisms from the earlier pages: a digital signature over the next image ([Applied cryptography](cryptography.md)) and a public key or hash that the earlier stage already trusts.

- **Arm Trusted Firmware-A.** Trusted Board Boot authenticates firmware up to the normal-world bootloader. The chain is rooted in implicitly trusted components, including a root public key or its hash [[117]](#ref-117). Certificates can be associated with nonvolatile counters for rollback protection [[118]](#ref-118).
- **UEFI Secure Boot.** The Platform Key (PK) can authorize updates to the Key Exchange Key (KEK) database. KEK keys can update the signature database (db) and the forbidden database (dbx). The db holds trusted signers or image hashes. The dbx holds revoked entries and takes precedence over db [[119]](#ref-119).
- **U-Boot and Linux.** U-Boot can verify the signature of a FIT image [[67]](#ref-67). The kernel can then use dm-verity to verify the root file system as blocks are read [[68]](#ref-68). See [Operating system security and isolation](os-and-isolation.md).

Two points decide whether the chain holds.

- **Revocation.** A signed image that was valid last year may contain a known flaw. A chain without a way to revoke old images lets an attacker reinstall the vulnerable version. In UEFI the dbx serves this purpose [[119]](#ref-119).
- **Rollback protection.** A monotonic counter, stored where an attacker cannot reset it, lets a stage refuse an image whose version is lower than the counter. TF-A provides this through nonvolatile counters [[118]](#ref-118).

Measured boot is a separate, complementary function. It records what ran so that a verifier can decide later. See [Enclaves and attestation](enclaves-and-attestation.md).

## 4. Roots of trust

The chain needs an anchor that is more trustworthy than the code it checks. A hardware root of trust is a small block of logic and ROM that starts first and holds keys.

| **Project** | **What it is** |
|----|----|
| Caliptra | Specification, silicon logic, ROM, and firmware for an integrated Root of Trust for Measurement in an SoC. It provides identity, measured boot, and attestation. It began at the Open Compute Project (OCP) and now lives in the CHIPS Alliance [[120]](#ref-120) |
| Project Cerberus | A hardware root of trust for server platforms. It enforces firmware secure boot and attests the state of the firmware [[121]](#ref-121) |
| OCP S.A.F.E. | A framework for independent security review of a device's architecture, ROM, and firmware. It is not a root of trust. It standardizes the review [[122]](#ref-122) |

Which one applies depends on where the trust boundary sits. Caliptra sits inside an SoC. Cerberus is a platform-level component that checks the firmware of other devices on the board.

## 5. Secure firmware update

An update path is also an attack path. A secure one has these properties.

1. **Authenticate the image.** Reject an image that lacks a valid signature from a trusted key.
2. **Check compatibility.** Refuse an image meant for a different device or hardware revision.
3. **Prevent rollback.** Compare the version with a counter that persists across updates.
4. **Stay recoverable.** Keep a known-good image, or a recovery path, so that a failed update does not brick the device. This is the third principle of SP 800-193 [[116]](#ref-116).
5. **Stage, then switch.** Verify the full image before it replaces the running one.

Two standards describe update mechanics.

- **SUIT.** The IETF's Software Updates for Internet of Things working group published RFC 9019, an informational architecture, in April 2021 [[123]](#ref-123). RFC 9124, published in January 2022, defines the information model for a firmware manifest [[124]](#ref-124). The manifest format itself is still an Internet-Draft. As of this page's date, `draft-ietf-suit-manifest` is at revision 38 and has been submitted to the IESG for publication [[125]](#ref-125).
- **PLDM for Firmware Update.** DMTF's DSP0267 defines PLDM messages and data structures to identify firmware devices and transfer component images to them, including downstream devices [[126]](#ref-126). The [PLDM framework](../bmc/PLDM-Framework.md) page walks through the protocol.

A signed manifest can say which image goes to which device. A verifier can also use SPDM to read the device's measurements after the update and confirm what is now running [[104]](#ref-104).

## 6. Hardening the BMC

The BMC is a high-value target because of its reach. In June 2023 the NSA and CISA published joint guidance on hardening BMCs. CISA's announcement names hardened credentials, firmware updates, and network segmentation as important protections [[127]](#ref-127). The following measures follow from the incidents in section 1.

- **Isolate the management network.** Put BMC ports on a dedicated network. Do not route them to the internet.
- **Authenticate everything.** The Redfish specification requires TLS 1.2 or later with the RFC 7525 recommendations, authentication of write operations other than session creation, and HTTPS for Basic authentication. Services return session tokens in `X-Auth-Token` [[128]](#ref-128). The specification also lists discovery resources that may be unauthenticated.
- **Do not ship default credentials.** The OpenBMC security guide describes password authentication for the Redfish session service and warns that products may need to avoid default passwords. It does not establish one default for every deployment, so check your own image [[129]](#ref-129).
- **Disable what you do not use.** Each listening service, such as virtual media, IPMI over LAN, or a serial console, widens the attack surface.
- **Lock down the host-to-BMC paths.** Pantsdown showed that a host-facing bridge can expose BMC memory [[113]](#ref-113). Disable such bridges in firmware if you do not need them.
- **Sign and verify BMC images.** Verify images at boot with the chain in section 3, and apply updates through the process in section 5.
- **Patch.** Track vendor advisories for the BMC firmware stack, and treat a BMC update like a host kernel update.
- **Log and monitor.** Send BMC logs off the device so that an attacker with BMC access cannot erase them.

## 7. Checklist

- [ ] Every firmware image is signed, and the boot chain verifies it from an immutable root.
- [ ] A revocation mechanism and rollback counters block known-bad versions.
- [ ] A recovery path exists for failed or corrupted updates.
- [ ] The platform records measurements, and a verifier checks them.
- [ ] BMC ports sit on an isolated network, and unused services are off.
- [ ] No shipped image carries default or shared credentials.
- [ ] Firmware advisories for the BMC, BIOS, and device firmware are tracked and applied.
- [ ] The root-of-trust design has had an independent review.

## References

References [67] and [68] are shared with [Operating system security and isolation](os-and-isolation.md), and [104] with [Enclaves and attestation](enclaves-and-attestation.md).

<a id="ref-67"></a>[67] U-Boot documentation, "Verified Boot: FIT signature verification." <https://docs.u-boot.org/en/latest/usage/fit/signature.html>

<a id="ref-68"></a>[68] Linux kernel documentation, "dm-verity." <https://docs.kernel.org/admin-guide/device-mapper/verity.html>

<a id="ref-104"></a>[104] DMTF, "Security Protocol and Data Model (SPDM) Specification," DSP0274, version 1.4.1. <https://www.dmtf.org/sites/default/files/standards/documents/DSP0274_1.4.1.pdf>

<a id="ref-113"></a>[113] NIST National Vulnerability Database, "CVE-2019-6260." <https://nvd.nist.gov/vuln/detail/CVE-2019-6260>

<a id="ref-114"></a>[114] Eclypsium, "USBAnywhere: Remote Virtual Media Vulnerabilities in Supermicro BMCs," 2019. <https://eclypsium.com/wp-content/uploads/USBAnywhere.pdf>

<a id="ref-115"></a>[115] AMI, "AMI-SA-2023001," security advisory on MegaRAC vulnerabilities. <https://9443417.fs1.hubspotusercontent-na1.net/hubfs/9443417/Security%20Advisories/AMI-SA-2023001.pdf>

<a id="ref-116"></a>[116] NIST, "Platform Firmware Resiliency Guidelines," SP 800-193. <https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-193.pdf>

<a id="ref-117"></a>[117] TF-A documentation, "Trusted Board Boot." <https://tf-a.docs.trustedfirmware.org/en/stable/design/trusted-board-boot.html>

<a id="ref-118"></a>[118] TF-A documentation, "Chain of trust bindings." <https://tf-a.docs.trustedfirmware.org/en/latest/components/cot-binding.html>

<a id="ref-119"></a>[119] Microsoft Learn, "Secure boot." <https://learn.microsoft.com/windows-hardware/design/device-experiences/oem-secure-boot>

<a id="ref-120"></a>[120] CHIPS Alliance, "Caliptra." <https://chipsalliance.github.io/Caliptra/>

<a id="ref-121"></a>[121] Project Cerberus, README. <https://github.com/Azure/Project-Cerberus>

<a id="ref-122"></a>[122] Open Compute Project, "OCP Security Appraisal Framework and Enablement (S.A.F.E.)," framework document. <https://github.com/opencomputeproject/OCP-Security-SAFE/blob/main/Documentation/framework.md>

<a id="ref-123"></a>[123] IETF, "A Firmware Update Architecture for Internet of Things," RFC 9019. <https://www.rfc-editor.org/rfc/rfc9019.html>

<a id="ref-124"></a>[124] IETF, "A Manifest Information Model for Firmware Updates in Internet of Things (IoT) Devices," RFC 9124. <https://www.rfc-editor.org/rfc/rfc9124.html>

<a id="ref-125"></a>[125] IETF Datatracker, "draft-ietf-suit-manifest." <https://datatracker.ietf.org/doc/draft-ietf-suit-manifest/>

<a id="ref-126"></a>[126] DMTF, "Platform Level Data Model (PLDM) for Firmware Update Specification," DSP0267, version 1.3.0. <https://www.dmtf.org/sites/default/files/standards/documents/DSP0267_1.3.0.pdf>

<a id="ref-127"></a>[127] CISA, "CISA and NSA Release Joint Guidance on Hardening Baseboard Management Controllers (BMCs)," June 14, 2023. <https://www.cisa.gov/news-events/alerts/2023/06/14/cisa-and-nsa-release-joint-guidance-hardening-baseboard-management-controllers-bmcs>

<a id="ref-128"></a>[128] DMTF, "Redfish Specification," DSP0266, version 1.25.0. <https://www.dmtf.org/sites/default/files/standards/documents/DSP0266_1.25.0.pdf>

<a id="ref-129"></a>[129] OpenBMC, "Network security considerations." <https://github.com/openbmc/docs/blob/master/security/network-security-considerations.md>
