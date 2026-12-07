# Security glossary

*Last updated: December 7, 2026.*

Key terms across the Security guide.

Related pages: [Security foundations](foundations.md), [Applied cryptography](cryptography.md), [Cryptography libraries and the kernel crypto framework](crypto-stacks.md), [Cryptography performance](crypto-performance.md), [Secure protocols and PKI](protocols-and-pki.md), [Web and API security](web-and-api-security.md), [Application security and software supply chain](software-supply-chain.md), [Operating system security and isolation](os-and-isolation.md), [Network hardening and vulnerability management](network-and-vuln-management.md), [Enclaves and attestation](enclaves-and-attestation.md), [Platform and firmware security](platform-and-firmware.md).

| Term | Meaning |
|---|---|
| **AEAD** | Authenticated Encryption with Associated Data: encrypts plaintext and authenticates both ciphertext and unencrypted metadata (such as AES-GCM or ChaCha20-Poly1305) |
| **ASLR** | Address Space Layout Randomization: randomizes memory addresses to make memory-corruption exploits unreliable |
| **ASVS** | OWASP Application Security Verification Standard: structured security checklist for web applications and APIs |
| **AVC** | Access Vector Cache: SELinux decision cache; kernel audit records for SELinux denials use `avc: denied` |
| **BOLA / IDOR** | Broken Object Level Authorization / Insecure Direct Object Reference: accessing another user's object ID without an authorization check on that object |
| **CDI** | Compound Device Identifier: DICE cryptographic secret derived by combining a device secret with firmware layer measurements |
| **CORS** | Cross-Origin Resource Sharing: HTTP headers controlling when a browser allows scripts in one origin to read responses from another |
| **CSP** | Content Security Policy: HTTP header restricting script, frame, and resource origins executed by the browser |
| **CSRF** | Cross-Site Request Forgery: tricking an authenticated browser into sending an unintended state-changing request |
| **CVE / CWE** | Common Vulnerabilities and Exposures (specific bug IDs) and Common Weakness Enumeration (underlying bug classes) |
| **CVSS / EPSS / KEV** | Severity score (CVSS), 30-day exploitation probability (EPSS), and actively exploited catalog (CISA KEV) |
| **DAC / MAC** | Discretionary Access Control (owner-managed permissions) vs. Mandatory Access Control (system-enforced policy the owner cannot override) |
| **DICE** | Device Identifier Composition Engine: hardware-anchored layered identity derivation for devices without a TPM |
| **dm-verity** | Linux device-mapper target that verifies read-only block devices against a Merkle tree root hash |
| **HSM / TPM** | Hardware Security Module (dedicated key-protection and crypto device) and Trusted Platform Module (platform root-of-trust chip for measured boot and quotes) |
| **LSM** | Linux Security Module: kernel hook framework supporting SELinux, AppArmor, Landlock, BPF LSM, Yama, LoadPin, Lockdown, and IPE |
| **mTLS** | Mutual TLS: both server and client present and verify certificates during the TLS handshake |
| **PQC** | Post-Quantum Cryptography: algorithms such as ML-KEM and ML-DSA designed to resist quantum computers |
| **RATS** | IETF Remote ATtestation procedureS architecture separating Attester, Verifier, Endorsements, Reference Values, and Relying Party |
| **SBOM** | Software Bill of Materials: machine-readable component inventory in SPDX or CycloneDX format |
| **Seccomp** | Linux system-call filtering (`seccomp-bpf`) restricting which kernel syscalls a process may invoke |
| **SLSA** | Supply-chain Levels for Software Artifacts: framework for verifiable build provenance and tamper-resistant builds |
| **SPDM** | Security Protocol and Data Model (`DSP0274`): authenticates hardware identities and retrieves firmware measurements |
| **SSRF** | Server-Side Request Forgery: tricking a server into sending requests to unintended internal or metadata targets |
| **TEE** | Trusted Execution Environment: hardware-isolated enclave or confidential VM protecting data and code in use |
| **ZDR** | Zero Data Retention: provider configuration preventing persistence of inference prompts and responses after processing |
