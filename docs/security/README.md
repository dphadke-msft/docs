# Security guide

Learn how to reason about security and apply it, from threat modeling and cryptography to operating system isolation, enclaves, and firmware.

Start with [Security foundations](foundations.md). It defines the terms, the design principles, and the threat-modeling method that the other pages use.

| Page | Read it when you want to… |
|---|---|
| [Security foundations](foundations.md) | Describe what you protect and from whom, run a threat model, and review a design against proven principles |
| [Applied cryptography](cryptography.md) | Choose algorithms, avoid common mistakes, manage keys, and plan the move to post-quantum cryptography |
| [Cryptography libraries and the kernel crypto framework](crypto-stacks.md) | Understand the Linux kernel crypto API and OpenSSL, and choose a user-space crypto library |
| [Cryptography performance](crypto-performance.md) | Measure cryptographic speed, and decide between CPU instructions, accelerators, and architectural changes |
| [Secure protocols and PKI](protocols-and-pki.md) | Set up TLS, certificates, and authentication, and understand how trust is established between parties |
| [Web and API security](web-and-api-security.md) | Enforce browser/CORS/CSP boundaries, stop CSRF/XSS/SSRF, and apply object-level API authorization |
| [Application security and software supply chain](software-supply-chain.md) | Follow ASVS/SSDF baselines, fuzz C/C++ parsers, produce SBOMs/SLSA provenance, sign artifacts, and manage short-lived secrets |
| [Operating system security and isolation](os-and-isolation.md) | Limit what a process can do with capabilities, seccomp, namespaces, containers, and verified boot |
| [Linux Security Modules](lsm/README.md) | Build on OS isolation to understand kernel security hooks and choose a confinement policy ([SELinux](lsm/selinux.md), [AppArmor](lsm/apparmor.md), [other modules](lsm/other-modules.md), [practice](lsm/practice.md)) |
| [Network hardening and vulnerability management](network-and-vuln-management.md) | Configure host `nftables` safely, compare WireGuard and IPsec, harden `sshd`, and prioritize CVEs with CVSS, EPSS, and KEV |
| [Enclaves and attestation](enclaves-and-attestation.md) | Protect data in use with a trusted execution environment and prove to a remote party what runs |
| [Platform and firmware security](platform-and-firmware.md) | Secure the boot chain, roots of trust, firmware updates, and the BMC |
| [Glossary](glossary.md) | Look up shared security acronyms and definitions across the guide |

For security of AI systems, see [Securing AI systems](../ai/security.md). For the SPDM protocol that authenticates devices and reports their measurements, see the [SPDM framework](../bmc/SPDM-Framework.md).
