# Security guide

Learn how to reason about security and apply it, from threat modeling and cryptography to operating system isolation, enclaves, and firmware.

Start with [Security foundations](foundations.md). It defines the terms, the design principles, and the threat-modeling method that the other pages use.

| Page | Read it when you want to… |
|---|---|
| [Security foundations](foundations.md) | Describe what you protect and from whom, run a threat model, and review a design against proven principles |
| [Applied cryptography](cryptography.md) | Choose algorithms, avoid common mistakes, manage keys, and plan the move to post-quantum cryptography |
| [Secure protocols and PKI](protocols-and-pki.md) | Set up TLS, certificates, and authentication, and understand how trust is established between parties |
| [Operating system security and isolation](os-and-isolation.md) | Limit what a process can do with capabilities, seccomp, namespaces, containers, and verified boot |
| [Enclaves and attestation](enclaves-and-attestation.md) | Protect data in use with a trusted execution environment and prove to a remote party what runs |
| [Platform and firmware security](platform-and-firmware.md) | Secure the boot chain, roots of trust, firmware updates, and the BMC |

For security of AI systems, see [Securing AI systems](../ai/security.md). For the SPDM protocol that authenticates devices and reports their measurements, see the [SPDM framework](../bmc/SPDM-Framework.md).
