# Application security and software supply chain

*Last updated: December 7, 2026.*

Learn how to prevent common code-level bugs, verify builds and artifacts across the software supply chain, and manage secrets without embedding long-lived keys.

Related pages: [Security foundations](foundations.md), [Applied cryptography](cryptography.md), [Cryptography libraries and the kernel crypto framework](crypto-stacks.md), [Cryptography performance](crypto-performance.md), [Secure protocols and PKI](protocols-and-pki.md), [Web and API security](web-and-api-security.md), [Operating system security and isolation](os-and-isolation.md), [Network hardening and vulnerability management](network-and-vuln-management.md), [Enclaves and attestation](enclaves-and-attestation.md), [Platform and firmware security](platform-and-firmware.md), [Security glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [1. Application security baselines](#1-application-security-baselines)
- [2. Memory-safety testing and fuzzing](#2-memory-safety-testing-and-fuzzing)
- [3. Software supply chain: SBOM, SLSA, and signing](#3-software-supply-chain-sbom-slsa-and-signing)
- [4. Secrets management and workload identity](#4-secrets-management-and-workload-identity)
- [5. Checklist](#5-checklist)
- [References](#references)

</details>

## 1. Application security baselines

Use **OWASP ASVS 5.0.0** (Application Security Verification Standard) as an engineering checklist for authentication, session management, input validation, cryptography, and error handling [[433]](#ref-433). Pair it with **NIST SSDF (SP 800-218)** to embed secure practices across build, review, and release stages [[437]](#ref-437).

Three recurring code-level failures account for severe incidents:

- **SQL and command injection.** Always bind values through parameterized queries or prepared statements; never concatenate user input into SQL, and use fixed allowlists for dynamic table names, column names, or sort directions [[434]](#ref-434). Prefer direct `execve`/argument-array APIs over invoking a shell.
- **Unsafe deserialization.** Native deserializers (such as Java serialization or Python `pickle`) can trigger code execution or denial of service when parsing untrusted bytes [[435]](#ref-435). Exchange pure data formats (JSON, Protobuf, Safetensors) and validate against an explicit schema before processing.
- **Broken error handling and bounds.** Validate lengths and integer conversions before allocating buffers, fail closed on parser errors, and avoid leaking stack traces or internal identifiers to callers.

## 2. Memory-safety testing and fuzzing

In C and C++ firmware, daemons, and parsers, enable compiler sanitizers and coverage-guided fuzzing in CI alongside runtime [exploit mitigations](os-and-isolation.md#7-exploit-mitigations-and-memory-safety) [[436]](#ref-436):

| Tool | What it catches | Where to run it |
|---|---|---|
| **AddressSanitizer (ASan)** | Out-of-bounds heap/stack/global accesses and use-after-free bugs [[436]](#ref-436) | Unit tests and fuzz harnesses in CI (not production images) |
| **UndefinedBehaviorSanitizer (UBSan)** | Signed integer overflow, misaligned loads, shift overflows, null dereferences [[436]](#ref-436) | CI builds and parser harnesses |
| **libFuzzer** | Parser crashes, hangs, and memory bugs driven by coverage-guided mutation [[436]](#ref-436) | Every parser handling network, USB, MCTP/PLDM/SPDM, JSON, or image headers |

## 3. Software supply chain: SBOM, SLSA, and signing

Know what entered an artifact, how it was built, and who signed it:

- **SBOM (Software Bill of Materials).** An SBOM lists components and dependencies in machine-readable form. The two standard formats are **SPDX** (ISO/IEC 5962:2021) [[438]](#ref-438) and **CycloneDX** (ECMA-424) [[439]](#ref-439). CISA's **2026 minimum elements** guidance updates the baseline fields expected in SBOMs (replacing the 2021 NTIA document) [[440]](#ref-440). Generate SBOMs directly from the build rather than guessing from source manifests afterward.
- **Build provenance (SLSA 1.2).** SLSA defines progressive build integrity tracks: Build L1 requires machine-generated provenance; Build L2 adds hosted build platforms and authenticated provenance; Build L3 adds hardened, isolated builds that prevent tenants or scripts from tampering with the build environment or signing step [[441]](#ref-441).
- **Artifact signing and verification (Sigstore).** Tools like `cosign` can sign containers and artifacts using short-lived keys bound by **Fulcio** to OIDC workload identities (such as a GitHub Actions workflow) and recorded in the **Rekor** append-only transparency log [[442]](#ref-442). Always verify **both** the signature and the expected certificate identity and OIDC issuer, not merely that *some* valid signature exists [[442]](#ref-442).

## 4. Secrets management and workload identity

Static API keys and long-lived credentials leak in git history, logs, and environment dumps. Replace them with short-lived identities wherever possible:

- **Federated CI/CD credentials.** Exchange workload OIDC tokens (such as GitHub Actions OIDC) for short-lived cloud tokens scoped to one repository, branch, or environment instead of storing static cloud keys [[443]](#ref-443).
- **Service workload identity (SPIFFE/SPIRE).** SPIFFE defines standard workload IDs and short-lived X.509 or JWT SVIDs delivered via the Workload API; SPIRE attests nodes and workloads before issuing SVIDs [[444]](#ref-444).
- **Dynamic secrets and envelope encryption.** Vault-style secret engines issue leased, per-workload credentials with TTLs and automated revocation [[445]](#ref-445), while Cloud KMS envelope encryption wraps per-object data keys under a central KEK that never leaves the KMS [[446]](#ref-446).
- **Scanning and leak response.** Run secret scanners (such as Gitleaks) pre-commit and in CI [[447]](#ref-447). When a secret leaks, **revoke and rotate it immediately**; rewriting git history alone leaves exposed copies in caches and forks [[447]](#ref-447).

## 5. Checklist

- [ ] Database calls use parameterized queries; untrusted inputs avoid native deserializers.
- [ ] Every C/C++ network or firmware parser runs under ASan, UBSan, and fuzzing in CI.
- [ ] Release pipelines emit an SPDX or CycloneDX SBOM and authenticated build provenance (SLSA).
- [ ] Artifact verification checks exact signer identity and OIDC issuer (or pinned hardware signing key), not just signature validity.
- [ ] Workloads use federated/short-lived credentials (OIDC, SPIFFE, or leased secrets) with secret scanning in CI.

## References

<a id="ref-433"></a>[433] OWASP, "Application Security Verification Standard (ASVS) 5.0.0," May 2025. <https://owasp.org/www-project-application-security-verification-standard/>

<a id="ref-434"></a>[434] OWASP Cheat Sheet Series, "SQL Injection Prevention Cheat Sheet." <https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html>

<a id="ref-435"></a>[435] OWASP Cheat Sheet Series, "Deserialization Cheat Sheet." <https://cheatsheetseries.owasp.org/cheatsheets/Deserialization_Cheat_Sheet.html>

<a id="ref-436"></a>[436] LLVM / Clang documentation, "AddressSanitizer," "UndefinedBehaviorSanitizer," and "libFuzzer." <https://clang.llvm.org/docs/AddressSanitizer.html>, <https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html>, and <https://llvm.org/docs/LibFuzzer.html>

<a id="ref-437"></a>[437] NIST, "Secure Software Development Framework (SSDF)," SP 800-218. <https://csrc.nist.gov/pubs/sp/800/218/final>

<a id="ref-438"></a>[438] SPDX, "Specifications" (ISO/IEC 5962:2021). <https://spdx.dev/use/specifications/>

<a id="ref-439"></a>[439] CycloneDX, "Specification Overview" (ECMA-424). <https://cyclonedx.org/specification/overview/>

<a id="ref-440"></a>[440] CISA, "2026 Minimum Elements for a Software Bill of Materials (SBOM)." <https://www.cisa.gov/resources-tools/resources/2026-minimum-elements-software-bill-materials-sbom>

<a id="ref-441"></a>[441] SLSA, "Supply-chain Levels for Software Artifacts, Version 1.2." <https://slsa.dev/spec/v1.2/build-track-basics>

<a id="ref-442"></a>[442] Sigstore documentation, "Overview" and "Cosign verification." <https://docs.sigstore.dev/about/overview/> and <https://docs.sigstore.dev/cosign/verifying/verify/>

<a id="ref-443"></a>[443] GitHub Docs, "OpenID Connect." <https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/about-security-hardening-with-openid-connect>

<a id="ref-444"></a>[444] SPIFFE, "SPIFFE Concepts" and "SPIRE Concepts." <https://spiffe.io/docs/latest/spiffe-about/spiffe-concepts/> and <https://spiffe.io/docs/latest/spire-about/spire-concepts/>

<a id="ref-445"></a>[445] HashiCorp Vault, "Database secrets engine" and "Lease, Renew, and Revoke." <https://developer.hashicorp.com/vault/docs/secrets/databases> and <https://developer.hashicorp.com/vault/docs/concepts/lease>

<a id="ref-446"></a>[446] Google Cloud KMS, "Envelope encryption." <https://cloud.google.com/kms/docs/envelope-encryption>

<a id="ref-447"></a>[447] Gitleaks and GitHub Docs, "Remediating a leaked secret." <https://github.com/gitleaks/gitleaks> and <https://docs.github.com/en/code-security/secret-scanning/working-with-secret-scanning-and-push-protection/remediating-a-leaked-secret>
