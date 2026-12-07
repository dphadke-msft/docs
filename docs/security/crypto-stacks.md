# Cryptography libraries and the kernel crypto framework

*Last updated: November 29, 2026.*

Learn where cryptographic code lives on a Linux system, how the kernel crypto framework chooses an implementation, and how to pick a user-space library.

Read first: [Applied cryptography](cryptography.md#4-symmetric-encryption) for the distinction between ciphers, modes, and authentication.

Related pages: [Security foundations](foundations.md), [Applied cryptography](cryptography.md), [Cryptography performance](crypto-performance.md), [Secure protocols and PKI](protocols-and-pki.md), [Web and API security](web-and-api-security.md), [Application security and software supply chain](software-supply-chain.md), [Operating system security and isolation](os-and-isolation.md), [Network hardening and vulnerability management](network-and-vuln-management.md), [Enclaves and attestation](enclaves-and-attestation.md), [Platform and firmware security](platform-and-firmware.md), [Security glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [Terms used on this page](#terms-used-on-this-page)
- [1. Where cryptography runs](#1-where-cryptography-runs)
- [2. The Linux kernel crypto API](#2-the-linux-kernel-crypto-api)
    - [2.1 Types and names](#21-types-and-names)
    - [2.2 Synchronous and asynchronous calls](#22-synchronous-and-asynchronous-calls)
    - [2.3 What `/proc/crypto` tells you](#23-what-proccrypto-tells-you)
    - [2.4 User-space access with AF_ALG](#24-user-space-access-with-af_alg)
    - [2.5 The direct library interface](#25-the-direct-library-interface)
    - [2.6 Optimized implementations](#26-optimized-implementations)
    - [2.7 Self-tests and FIPS mode](#27-self-tests-and-fips-mode)
    - [2.8 Who calls the kernel crypto API](#28-who-calls-the-kernel-crypto-api)
    - [2.9 Tuning dm-crypt](#29-tuning-dm-crypt)
    - [2.10 Keyrings and module signing](#210-keyrings-and-module-signing)
    - [2.11 Randomness and seeding](#211-randomness-and-seeding)
- [3. OpenSSL](#3-openssl)
    - [3.1 Providers and fetching](#31-providers-and-fetching)
        - [Provider configuration and activation](#provider-configuration-and-activation)
    - [3.2 Performance in OpenSSL 3](#32-performance-in-openssl-3)
    - [3.3 Releases and support](#33-releases-and-support)
    - [3.4 FIPS](#34-fips)
- [4. Other libraries](#4-other-libraries)
- [5. Choose a library](#5-choose-a-library)
- [6. On a BMC](#6-on-a-bmc)
- [7. Checklist](#7-checklist)
- [Next steps](#next-steps)
- [References](#references)

</details>

## Terms used on this page

- **AEAD** (authenticated encryption with associated data) encrypts a message and authenticates both the ciphertext and any associated data. **IV** means initialization vector.
- A kernel **transform** (`tfm`) is an allocated algorithm handle with configuration such as a key. A **request** describes an operation on it. A **scatterlist** describes one or more buffer segments without first gathering them into a single contiguous buffer.
- **EVP** is OpenSSL's high-level cryptography API. A **provider** supplies implementations; a **property query** filters which implementations EVP can select.
- **RNG** means random number generator. A **CSPRNG** is designed to produce cryptographically unpredictable output once seeded. **PSA** means Platform Security Architecture.
- **FIPS 140-3** is a standard for cryptographic modules. A **BMC** (baseboard management controller) is the embedded controller that manages a server.

## 1. Where cryptography runs

Cryptographic code runs in two places. User-space libraries serve applications such as a web server. The kernel serves its own subsystems, such as disk encryption and IPsec. Both can reach CPU instructions and hardware accelerators. See [Cryptography performance](crypto-performance.md) for what those give you.

```mermaid
flowchart TB
    APP["Application"] --> LIB["User-space library<br/>OpenSSL, wolfSSL, and others"]
    LIB --> HW["CPU instructions<br/>or an accelerator provider"]
    LIB -. "AF_ALG on newer kernels (deprecated)" .-> OPT
    SUB["Kernel consumers<br/>dm-crypt, fscrypt, IPsec, dm-verity"] --> KAPI["Kernel crypto API"]
    KAPI --> OPT["Kernel software<br/>including CPU-optimized code"]
    KAPI --> DRV["Hardware drivers"]
```

An application usually talks to a library. A kernel subsystem talks to the kernel crypto API. The two stacks have separate configuration, separate updates, and separate certification status.

## 2. The Linux kernel crypto API

### 2.1 Types and names

The kernel crypto API covers symmetric ciphers, AEAD, hashes, random number generators, asymmetric ciphers, key agreement, and compression [[166]](#ref-166). A *template* composes algorithms. The names `cbc(aes)` and `gcm(aes)` show a template applied to a base cipher [[166]](#ref-166).

Each registered implementation has two names. The `cra_name` is the generic name, such as `gcm(aes)`. The `cra_driver_name` identifies one provider. When several implementations match what the caller asked for, the one with the highest `cra_priority` wins [[166]](#ref-166). A caller that asks for `gcm(aes)` gets a high-priority matching implementation without knowing which one it is. A driver can still fall back to software for an operation that it cannot handle, as the ASPEED RSA driver does for large keys [[156]](#ref-156).

### 2.2 Synchronous and asynchronous calls

A caller allocates and configures a transform, for example with `crypto_alloc_skcipher()` and `crypto_skcipher_setkey()`, then reuses it for multiple operations. The key is set on the transform; the buffers and IV for an operation are set on the request [[167]](#ref-167).

| **Interface** | **Per-operation state and data** |
|----|----|
| skcipher | `skcipher_request`: source and destination scatterlists, length, and IV [[167]](#ref-167) |
| AEAD | `aead_request`: source and destination scatterlists, IV, and lengths for associated data and cryptographic input. Follow the API's buffer layout and account for the authentication tag [[373]](#ref-373) |
| Hash | `ahash_request` for the async-capable hash API uses a source scatterlist and result buffer. The synchronous `shash` API uses a `shash_desc` and linear input buffers [[374]](#ref-374) |

An async-capable call can complete inline, return `-EINPROGRESS` for queued work, or return `-EBUSY` for work accepted into the backlog when backlogging is allowed. With the standard completion callback, `crypto_wait_req()` handles both pending statuses. Keep the transform, request, scatterlist entries, backing buffers, IV, and callback context alive until final completion. Don't rekey the transform or reuse the request or its buffers while it is in flight; use a separate request for each concurrent operation. Hardware drivers often register asynchronous implementations, but asynchronous does not mean hardware [[166]](#ref-166) [[167]](#ref-167) [[375]](#ref-375).

A driver can use `crypto_engine` to queue asynchronous requests. The driver prepares and starts the operation, then signals completion so the engine can complete the request and advance the queue [[162]](#ref-162).

### 2.3 What `/proc/crypto` tells you

Read `/proc/crypto` to see what your kernel registered. Each entry has these fields [[166]](#ref-166).

| **Field** | **Meaning** |
|----|----|
| `name` | The generic name |
| `driver` | The unique name of the implementation |
| `priority` | The selection priority |
| `selftest` | Whether the implementation passed its self-test |
| `type` | The transformation class |

The list does not enumerate every template combination [[166]](#ref-166). Use it to answer one question: for the algorithm that I use, which drivers are registered, and which has the highest priority? The list does not prove that a given operation ran in hardware. Run `grep -B2 -A8 'gcm(aes)' /proc/crypto` and read the `driver` and `priority` lines.

### 2.4 User-space access with AF_ALG

The `AF_ALG` socket family gives user space access to kernel hash, symmetric cipher, AEAD, and RNG algorithms. Upstream documents the interface as insecure and deprecated. Linux 7.2 documents that AF_ALG no longer supports off-CPU accelerators or zero-copy transfers. It can still use CPU-optimized software. Older kernels and vendor backports can behave differently, and upstream 7.3 restricts the available algorithms by default. On kernels that provide `/proc/sys/crypto/af_alg_restrict`, upstream recommends setting it to `2` when no applications need AF_ALG. Prefer a user-space library for new applications [[168]](#ref-168) [[370]](#ref-370).

Before disabling AF_ALG, check for consumers. For example, the block-cipher tests in `cryptsetup benchmark` require AF_ALG's symmetric-cipher interface (`CONFIG_CRYPTO_USER_API_SKCIPHER`). This does not mean that ordinary dm-crypt I/O goes through AF_ALG: dm-crypt itself calls the in-kernel API [[140]](#ref-140) [[171]](#ref-171).

### 2.5 The direct library interface

The `lib/crypto` code exposes algorithm-specific functions. The documentation recommends it over the traditional API when possible, and it says that many subsystems have converted. A caller that must choose an algorithm by name at run time still needs the traditional API [[169]](#ref-169). With the direct interface, the caller names the algorithm in code. There is no lookup by string and no priority selection.

### 2.6 Optimized implementations

Architecture-specific code provides the fast paths. The x86 configuration describes AES-GCM that uses AES-NI and VAES. It also notes that `aesni-intel.ko` no longer directly supplies several other accelerated AES modes [[174]](#ref-174). The arm64 configuration describes AES-GCM and AES modes that use the Armv8 Cryptography Extensions [[175]](#ref-175). Details change between kernel versions, so read the configuration of your kernel and then confirm the result in `/proc/crypto`.

### 2.7 Self-tests and FIPS mode

`/proc/crypto` reports in the `selftest` field whether an implementation passed its self-test [[166]](#ref-166). The boot parameter `fips=1` sets the read-only `fips_enabled` flag when `CONFIG_CRYPTO_FIPS` is enabled. Enabling the flag changes which algorithms the kernel allows and which self-tests it runs. It does not make the kernel a validated module [[170]](#ref-170).

### 2.8 Who calls the kernel crypto API

| **Consumer** | **What it does** |
|----|----|
| dm-crypt | Transparently encrypts block devices [[171]](#ref-171) |
| fscrypt | Transparently encrypts files and directories at the filesystem level [[172]](#ref-172) |
| IPsec | The documented ESP example uses an AEAD and can compose GCM from CTR, AES, and GHASH [[166]](#ref-166) |
| dm-verity | Verifies a read-only block device with cryptographic digests [[68]](#ref-68) |

Kernel TLS is a separate path. After user space completes the handshake, the kernel handles the symmetric record data path [[145]](#ref-145).

### 2.9 Tuning dm-crypt

dm-crypt has options that change how requests move through the kernel. They change the execution path. They do not promise a speedup, so measure each one [[171]](#ref-171).

| **Option** | **Effect** |
|----|----|
| `same_cpu_crypt` | Process the request on the CPU that submitted it |
| `submit_from_crypt_cpus` | Disable the separate write thread |
| `no_read_workqueue` | Bypass the internal read workqueue and process reads synchronously |
| `no_write_workqueue` | Bypass the internal write workqueue and process writes synchronously |

`cryptsetup benchmark` measures ciphers in memory, and its manual says that it cannot directly predict storage speed [[140]](#ref-140).

### 2.10 Keyrings and module signing

The kernel key retention service stores typed keys and lets keyrings hold links to them. Keys have permissions and can have an expiry or be revoked. A keyring is not a cipher implementation or automatically a hardware-backed vault. The `trusted` and `encrypted` key types support storing wrapped key blobs outside the kernel. A configured trust source, such as a TPM, can protect a trusted key [[371]](#ref-371) [[161]](#ref-161).

Module signing is a separate use of keys: the build or release system signs a module with a private key, and the loading kernel verifies it with a trusted public key, such as a certificate in `.builtin_trusted_keys`. With `CONFIG_MODULE_SIG_FORCE` or `module.sig_enforce=1`, only modules with a valid signature that the kernel can verify are accepted. Keep the signing private key off deployed targets [[372]](#ref-372).

Signature verification answers who signed the module without trusting its storage location. [LoadPin and Lockdown](lsm/other-modules.md#4-hardening-modules) impose separate restrictions on what the kernel loads or how user space accesses it.

### 2.11 Randomness and seeding

For general-purpose random bytes, use the kernel's system CSPRNG, not a raw hardware RNG or a locally invented seed. In user space, `getrandom()` with flags set to zero waits for the CSPRNG to initialize; in kernel code that can sleep, `get_random_bytes_wait()` waits for initialization and returns a status the caller must check [[377]](#ref-377) [[378]](#ref-378).

Hardware RNG drivers can expose raw output through `/dev/hwrng` and identify devices through `rng_available` and `rng_current` in sysfs. Raw output is not necessarily fitness-tested. Use the supported entropy collection path and let the kernel CSPRNG supply application random bytes. When profiling early boot, distinguish time spent waiting for initial seeding from time spent on the TLS handshake or key generation [[377]](#ref-377) [[390]](#ref-390).

The named Crypto API RNG is a separate interface. Allocate a transform with `crypto_alloc_rng()`, check its seed requirements with `crypto_rng_seedsize()`, initialize or reseed as required with `crypto_rng_reset()`, and check the result of `crypto_rng_get_bytes()`. A reset with a null seed pointer and a nonzero seed length obtains bytes from the initialized system CSPRNG. Do not seed a cryptographic generator with a predictable value such as a timestamp [[376]](#ref-376) [[386]](#ref-386).

## 3. OpenSSL

OpenSSL has two libraries. `libcrypto` supplies general cryptography. `libssl` implements secure communications on top of it [[178]](#ref-178).

### 3.1 Providers and fetching

Use the high-level EVP interfaces for ciphers, digests, and public-key operations instead of low-level algorithm-specific calls. EVP separates the selected implementation from per-operation state: for example, fetch a digest with `EVP_MD_fetch()`, use an `EVP_MD_CTX` for init/update/final, and free both objects when done [[179]](#ref-179) [[379]](#ref-379).

OpenSSL 3 and later select implementations through *providers*. There are five standard providers: default, base, FIPS, legacy, and null [[178]](#ref-178). EVP selects an implementation from the loaded providers for the application's library context; a *property query* such as `fips=yes` filters that selection. Fetching can be explicit or implicit. A property query does not load a provider [[180]](#ref-180) [[379]](#ref-379).

This design lets a vendor ship an accelerator as a provider. For QAT, Intel recommends `qatprovider` with OpenSSL 3 [[151]](#ref-151).

The older ENGINE API was deprecated in OpenSSL 3.0. Using it can bypass provider selection [[181]](#ref-181). OpenSSL 4.0 does not support engines [[363]](#ref-363). Move accelerator integrations from engines to providers.

#### Provider configuration and activation

In `openssl.cnf`, the section named by `openssl_conf` points to a `providers` section. That section maps provider names to configuration sections, where `activate = 1` loads the provider. Applications can also load providers explicitly with `OSSL_PROVIDER_load()`. If you explicitly activate another provider and still need algorithms from the default provider, explicitly activate the default provider too rather than relying on implicit activation [[380]](#ref-380) [[381]](#ref-381).

Run `openssl list -providers` in the same environment to see what the CLI loads. This does not prove which provider served a fetch or what another process loads; check the application's library context, properties, and actual fetches. See the [benchmark examples](crypto-performance.md#21-runnable-examples) for a CLI test that pins the provider [[180]](#ref-180) [[387]](#ref-387).

### 3.2 Performance in OpenSSL 3

Fetching has a cost. In issue 17064, a reporter measured a multithreaded regression and lock contention in 3.0. The maintainers suggested that the application fetch algorithms explicitly and reuse them [[184]](#ref-184). Later changes cached fetches made with a null property query [[185]](#ref-185). The issue does not show that every workload recovered, so benchmark your own.

In your code, fetch once, keep the handle, and free it at shutdown. Do not fetch inside a per-request loop.

### 3.3 Releases and support

As of November 29, 2026, OpenSSL supports releases 4.1.0, 4.0.3, and 3.5.9 LTS. Release 3.0 is out of ordinary support [[176]](#ref-176). Long-term support releases receive at least five years of support. Non-LTS releases after 3.5 receive 13 months [[177]](#ref-177). Check the release page before you choose a version, because these facts change.

### 3.4 FIPS

NIST lists the OpenSSL FIPS Provider, certificate 4985, as active under FIPS 140-3, subject to its approved-mode conditions [[182]](#ref-182). OpenSSL identifies the validated provider version as 3.1.2. It cautions that other OpenSSL releases must use the validated provider and must not build their own [[176]](#ref-176). Validation applies to a specified module under specified conditions. It does not cover a whole application automatically [[183]](#ref-183).

Follow the certificate-linked Security Policy and the corresponding OpenSSL FIPS module and installation docs. They describe installing the validated module, using `openssl fipsinstall` to generate or verify its configuration where required, activating the FIPS provider, and setting `default_properties = fips=yes` (or an equivalent application query) for approved algorithm selection. Loading the provider alone does not impose that selection or establish compliance [[180]](#ref-180) [[182]](#ref-182) [[388]](#ref-388) [[389]](#ref-389).

## 4. Other libraries

| **Library** | **Focus** | **Notes** |
|----|----|----|
| BoringSSL | Google's needs | Makes no API or ABI stability guarantee [[186]](#ref-186) |
| AWS-LC | General purpose | Compatible with most OpenSSL APIs. Its FIPS document lists several validated module versions with different certificates [[187]](#ref-187) [[188]](#ref-188) |
| LibreSSL | OpenSSL fork | Developed primarily in OpenBSD, with portable releases for other systems [[189]](#ref-189) |
| wolfSSL | Embedded and resource-constrained systems | Uses wolfCrypt and documents hardware acceleration callbacks. GPLv3 or commercial license [[190]](#ref-190) [[191]](#ref-191) |
| Mbed TLS | Small embedded systems | In 3.x, legacy `MBEDTLS_*_ALT` hooks can replace selected cryptographic modules or functions. In 4.x, Mbed TLS provides TLS and X.509, and TF-PSA-Crypto provides cryptography; migrate legacy crypto ALT hooks to PSA drivers [[194]](#ref-194) [[383]](#ref-383) [[384]](#ref-384) |
| libsodium | Ease of use | Opinionated API. Includes X25519, XChaCha20-Poly1305, and Ed25519 [[196]](#ref-196) |
| GnuTLS | TLS and DTLS | C API [[197]](#ref-197) |
| libgcrypt | General-purpose cryptography | Part of the GnuPG project [[198]](#ref-198) |
| NSS | Mozilla's security libraries | TLS, certificates, and other security standards [[199]](#ref-199) |
| Go standard library | Go programs | Go 1.24 introduced native support for a mode that facilitates FIPS 140-3 compliance. Module version, environment, and configuration matter [[200]](#ref-200) |
| ring and rustls | Rust programs | `ring` describes itself as experimental, with most C and assembly code from BoringSSL [[201]](#ref-201). rustls 0.23 uses aws-lc-rs as its default provider, with ring as an option. Provider selection changes from 0.24 [[202]](#ref-202) |

The Arm PSA Crypto API is an interface specification, not a library. It covers cryptography, random number generation, and key storage [[195]](#ref-195). Mbed TLS 4.x uses TF-PSA-Crypto's implementation; use transparent PSA drivers for acceleration and opaque PSA drivers for keys held behind the driver (such as in a secure element). Check the driver-interface stability for the version you ship [[192]](#ref-192) [[193]](#ref-193) [[384]](#ref-384).

## 5. Choose a library

Weigh these points in this order.

1. **Stability promise.** A library that guarantees no API or ABI stability needs a pinned copy and a plan to rebuild with it [[186]](#ref-186).
2. **Platform fit.** Embedded libraries trade features for size. Check the memory and storage footprint on your target.
3. **Hardware hooks.** Look for a supported way to use your accelerator: an OpenSSL provider [[151]](#ref-151), wolfSSL callbacks [[190]](#ref-190), or PSA drivers (the migration path for legacy Mbed TLS 3.x crypto ALT hooks) [[194]](#ref-194) [[384]](#ref-384).
4. **Validation needs.** If you need FIPS 140-3, use a library with a validated module and use that module as validated [[176]](#ref-176) [[183]](#ref-183).
5. **License.** Check that the license fits your product. wolfSSL is GPLv3 or commercial [[191]](#ref-191).
6. **Update path.** Pick a release line that gets security fixes for your product's whole life. Use the project's support policy [[177]](#ref-177).
7. **Interface fit.** Use a high-level API, such as libsodium's, if you do not need protocol flexibility [[196]](#ref-196).
8. **Side channels.** Check the library's guarantees for the exact operation and implementation you use, including software fallbacks. See [implementation pitfalls](cryptography.md#9-implementation-pitfalls).

## 6. On a BMC

The OpenBMC web server, bmcweb, uses OpenSSL for HTTPS and TLS [[203]](#ref-203). Its build requires OpenSSL 3.0 or newer [[204]](#ref-204). That makes the provider model in section 3 relevant to a BMC image.

The kernel has drivers for the ASPEED HACE hash and symmetric engine and the ACRY RSA engine [[155]](#ref-155). Whether your image enables them depends on your kernel configuration. Check `/proc/crypto` on the running image. Read the `driver` and `priority` fields to see which implementations are registered and how they rank [[166]](#ref-166). A complete survey of the cryptographic libraries across all OpenBMC images is outside this page.

## 7. Checklist

- [ ] You know which stack serves each workload: a user-space library, the kernel crypto API, or both.
- [ ] You've checked `/proc/crypto` for the expected kernel implementation and verified the runtime path separately where it matters.
- [ ] Before disabling AF_ALG, you've checked for legacy dependencies such as cryptsetup's block-cipher benchmark.
- [ ] The application fetches OpenSSL algorithms once and reuses them.
- [ ] Accelerator integrations use providers, not the deprecated ENGINE API.
- [ ] The OpenSSL release line is supported, and you know its end-of-support date.
- [ ] If you need FIPS 140-3, you use the validated module as validated and confirm its approved-mode conditions.
- [ ] A library without API stability is pinned, and the rebuild process is documented.
- [ ] The license of each cryptographic library fits the product.

## Next steps

Trace one operation on your target: identify the application or in-kernel consumer, find the implementation it selects, then use [Cryptography performance](crypto-performance.md#2-benchmark-tools) to measure that path. For choosing algorithms and key sizes rather than implementations, see [Applied cryptography](cryptography.md).

## References

<a id="ref-68"></a>[68] Linux kernel documentation, "dm-verity." <https://docs.kernel.org/admin-guide/device-mapper/verity.html>

<a id="ref-140"></a>[140] cryptsetup manual, "cryptsetup-benchmark(8)." <https://man7.org/linux/man-pages/man8/cryptsetup-benchmark.8.html>

<a id="ref-145"></a>[145] Linux kernel documentation, "Kernel TLS." <https://docs.kernel.org/networking/tls.html>

<a id="ref-151"></a>[151] Intel, "QAT OpenSSL Provider (qatprovider)." <https://github.com/intel/QAT_Engine/blob/master/docs/qat_provider.md>

<a id="ref-155"></a>[155] Linux kernel source, "drivers/crypto/aspeed/Kconfig" (ASPEED HACE and ACRY). <https://github.com/torvalds/linux/blob/master/drivers/crypto/aspeed/Kconfig>

<a id="ref-156"></a>[156] Linux kernel source, "drivers/crypto/aspeed/aspeed-acry.c." <https://github.com/torvalds/linux/blob/master/drivers/crypto/aspeed/aspeed-acry.c>

<a id="ref-161"></a>[161] Linux kernel documentation, "Trusted and encrypted keys." <https://docs.kernel.org/security/keys/trusted-encrypted.html>

<a id="ref-162"></a>[162] Linux kernel documentation, "Crypto Engine." <https://docs.kernel.org/crypto/crypto_engine.html>

<a id="ref-166"></a>[166] Linux kernel documentation, "Kernel Crypto API Architecture." <https://docs.kernel.org/crypto/architecture.html>

<a id="ref-167"></a>[167] Linux kernel documentation, "Symmetric Key Cipher API." <https://docs.kernel.org/crypto/api-skcipher.html>

<a id="ref-168"></a>[168] Linux kernel documentation, "User Space Interface" (AF_ALG). <https://docs.kernel.org/crypto/userspace-if.html>

<a id="ref-169"></a>[169] Linux kernel documentation, "Crypto library (lib/crypto)." <https://docs.kernel.org/crypto/libcrypto.html>

<a id="ref-170"></a>[170] Linux kernel documentation, "/proc/sys/crypto" (fips_enabled). <https://docs.kernel.org/admin-guide/sysctl/crypto.html>

<a id="ref-171"></a>[171] Linux kernel documentation, "dm-crypt." <https://docs.kernel.org/admin-guide/device-mapper/dm-crypt.html>

<a id="ref-172"></a>[172] Linux kernel documentation, "fscrypt: filesystem-level encryption." <https://docs.kernel.org/filesystems/fscrypt.html>

<a id="ref-174"></a>[174] Linux kernel source, "arch/x86/crypto/Kconfig." <https://github.com/torvalds/linux/blob/master/arch/x86/crypto/Kconfig>

<a id="ref-175"></a>[175] Linux kernel source, "arch/arm64/crypto/Kconfig." <https://github.com/torvalds/linux/blob/master/arch/arm64/crypto/Kconfig>

<a id="ref-176"></a>[176] OpenSSL, "Source and releases." <https://openssl-library.org/source/>

<a id="ref-177"></a>[177] OpenSSL, "Release strategy." <https://openssl-library.org/policies/releasestrat/index.html>

<a id="ref-178"></a>[178] OpenSSL documentation, "Introduction to the OpenSSL libraries" (OpenSSL 3.5 guide). <https://docs.openssl.org/3.5/man7/ossl-guide-libraries-introduction/>

<a id="ref-179"></a>[179] OpenSSL documentation, "EVP_DigestInit" (EVP_MD_fetch). <https://docs.openssl.org/3.5/man3/EVP_DigestInit/>

<a id="ref-180"></a>[180] OpenSSL documentation, "property" (OpenSSL 3.5). <https://docs.openssl.org/3.5/man7/property/>

<a id="ref-181"></a>[181] OpenSSL documentation, "Migration guide" (OpenSSL 3.5), ENGINE deprecation. <https://docs.openssl.org/3.5/man7/ossl-guide-migration/>

<a id="ref-182"></a>[182] NIST, "Cryptographic Module Validation Program," certificate 4985 (OpenSSL FIPS Provider). <https://csrc.nist.gov/projects/cryptographic-module-validation-program/certificate/4985>

<a id="ref-183"></a>[183] NIST, "Cryptographic Module Validation Program." <https://csrc.nist.gov/projects/cryptographic-module-validation-program>

<a id="ref-184"></a>[184] OpenSSL issue 17064, "Performance regression in 3.0 with multiple threads." <https://github.com/openssl/openssl/issues/17064>

<a id="ref-185"></a>[185] OpenSSL pull request 17769, caching of fetches with a null property query. <https://github.com/openssl/openssl/pull/17769>

<a id="ref-186"></a>[186] Google, "BoringSSL," README. <https://github.com/google/boringssl/blob/main/README.md>

<a id="ref-187"></a>[187] AWS, "AWS-LC," README. <https://github.com/aws/aws-lc/blob/main/README.md>

<a id="ref-188"></a>[188] AWS, "AWS-LC FIPS module documentation." <https://github.com/aws/aws-lc/blob/main/crypto/fipsmodule/FIPS.md>

<a id="ref-189"></a>[189] LibreSSL project. <https://www.libressl.org/>

<a id="ref-190"></a>[190] wolfSSL, README. <https://github.com/wolfSSL/wolfssl/blob/master/README.md>

<a id="ref-191"></a>[191] wolfSSL, "License." <https://www.wolfssl.com/license/>

<a id="ref-192"></a>[192] Mbed TLS, README (development branch). <https://github.com/Mbed-TLS/mbedtls/blob/development/README.md>

<a id="ref-193"></a>[193] TF-PSA-Crypto, README. <https://github.com/Mbed-TLS/TF-PSA-Crypto/blob/development/README.md>

<a id="ref-194"></a>[194] Mbed TLS knowledge base, "Hardware acceleration guidelines." <https://mbed-tls.readthedocs.io/en/latest/kb/development/hw_acc_guidelines/>

<a id="ref-195"></a>[195] Arm, "PSA Certified Crypto API." <https://arm-software.github.io/psa-api/crypto/>

<a id="ref-196"></a>[196] libsodium documentation. <https://doc.libsodium.org/>

<a id="ref-197"></a>[197] GnuTLS project. <https://www.gnutls.org/>

<a id="ref-198"></a>[198] GnuPG project, "Libgcrypt." <https://www.gnupg.org/software/libgcrypt/index.html>

<a id="ref-199"></a>[199] Mozilla, "Network Security Services (NSS)." <https://firefox-source-docs.mozilla.org/security/nss/>

<a id="ref-200"></a>[200] Go project, "FIPS 140-3 compliance." <https://go.dev/doc/security/fips140>

<a id="ref-201"></a>[201] Brian Smith, "ring," README. <https://github.com/briansmith/ring/blob/main/README.md>

<a id="ref-202"></a>[202] rustls project, README. <https://github.com/rustls/rustls/blob/main/README.md>

<a id="ref-203"></a>[203] OpenBMC, "bmcweb," README. <https://github.com/openbmc/bmcweb/blob/master/README.md>

<a id="ref-204"></a>[204] OpenBMC, "bmcweb," meson.build (OpenSSL requirement). <https://github.com/openbmc/bmcweb/blob/master/meson.build>

<a id="ref-363"></a>[363] OpenSSL documentation, "Migration guide" (OpenSSL 4.0), engine support. <https://docs.openssl.org/4.0/man7/ossl-guide-migration/>

<a id="ref-370"></a>[370] Linux v7.2 documentation, "User Space Interface" (AF_ALG deprecation and restrictions). <https://github.com/torvalds/linux/blob/v7.2/Documentation/crypto/userspace-if.rst>

<a id="ref-371"></a>[371] Linux kernel documentation, "Kernel Key Retention Service." <https://docs.kernel.org/security/keys/core.html>

<a id="ref-372"></a>[372] Linux kernel documentation, "Kernel module signing facility." <https://docs.kernel.org/admin-guide/module-signing.html>

<a id="ref-373"></a>[373] Linux kernel documentation, "Authenticated Encryption With Associated Data (AEAD) API." <https://docs.kernel.org/crypto/api-aead.html>

<a id="ref-374"></a>[374] Linux kernel documentation, "Message Digest API." <https://docs.kernel.org/crypto/api-digest.html>

<a id="ref-375"></a>[375] Linux v7.2 source, `include/linux/crypto.h` (`crypto_wait_req`). <https://github.com/torvalds/linux/blob/v7.2/include/linux/crypto.h>

<a id="ref-376"></a>[376] Linux kernel documentation, "Random Number Generator API." <https://docs.kernel.org/crypto/api-rng.html>

<a id="ref-377"></a>[377] Linux v7.2 source, `drivers/char/random.c` (system RNG and `getrandom`). <https://github.com/torvalds/linux/blob/v7.2/drivers/char/random.c>

<a id="ref-378"></a>[378] Linux v7.2 source, `include/linux/random.h` (`get_random_bytes_wait`). <https://github.com/torvalds/linux/blob/v7.2/include/linux/random.h>

<a id="ref-379"></a>[379] OpenSSL documentation, "Introduction to libcrypto." <https://docs.openssl.org/3.5/man7/ossl-guide-libcrypto-introduction/>

<a id="ref-380"></a>[380] OpenSSL documentation, "config" (provider and EVP configuration). <https://docs.openssl.org/3.5/man5/config/>

<a id="ref-381"></a>[381] OpenSSL documentation, "OSSL_PROVIDER" (loading providers programmatically). <https://docs.openssl.org/3.5/man3/OSSL_PROVIDER/>

<a id="ref-383"></a>[383] Mbed TLS, "Migrating from Mbed TLS 3.x to Mbed TLS 4.0." <https://github.com/Mbed-TLS/mbedtls/blob/mbedtls-4.0.0/docs/4.0-migration-guide.md>

<a id="ref-384"></a>[384] TF-PSA-Crypto, migration guide, "Removal of alternative cryptographic module implementations." <https://github.com/Mbed-TLS/TF-PSA-Crypto/blob/tf-psa-crypto-1.0.0/docs/1.0-migration-guide.md#removal-of-alternative-cryptographic-module-implementations>

<a id="ref-386"></a>[386] Linux v7.2 source, `crypto/rng.c` (Crypto API RNG seeding). <https://github.com/torvalds/linux/blob/v7.2/crypto/rng.c>

<a id="ref-387"></a>[387] OpenSSL documentation, "openssl-list." <https://docs.openssl.org/3.5/man1/openssl-list/>

<a id="ref-388"></a>[388] OpenSSL documentation, "fips_module" (installation and application guidance). <https://docs.openssl.org/3.5/man7/fips_module/>

<a id="ref-389"></a>[389] OpenSSL documentation, "openssl-fipsinstall." <https://docs.openssl.org/3.5/man1/openssl-fipsinstall/>

<a id="ref-390"></a>[390] Linux kernel documentation, "Hardware Random Number Generator." <https://docs.kernel.org/admin-guide/hw_random.html>
