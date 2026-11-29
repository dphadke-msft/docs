# Cryptography libraries and the kernel crypto framework

*Last updated: November 29, 2026.*

Learn where cryptographic code lives on a Linux system, how the kernel crypto framework chooses an implementation, and how to pick a user-space library.

Related pages: [Security foundations](foundations.md), [Applied cryptography](cryptography.md), [Cryptography performance](crypto-performance.md), [Secure protocols and PKI](protocols-and-pki.md), [Operating system security and isolation](os-and-isolation.md), [Enclaves and attestation](enclaves-and-attestation.md), [Platform and firmware security](platform-and-firmware.md).

<details markdown="1">
<summary>Contents</summary>

- [1. Where cryptography runs](#1-where-cryptography-runs)
- [2. The Linux kernel crypto API](#2-the-linux-kernel-crypto-api)
- [3. OpenSSL](#3-openssl)
- [4. Other libraries](#4-other-libraries)
- [5. Choose a library](#5-choose-a-library)
- [6. On a BMC](#6-on-a-bmc)
- [7. Checklist](#7-checklist)
- [References](#references)

</details>

## 1. Where cryptography runs

Cryptographic code runs in two places. User-space libraries serve applications such as a web server. The kernel serves its own subsystems, such as disk encryption and IPsec. Both can reach CPU instructions and hardware accelerators. See [Cryptography performance](crypto-performance.md) for what those give you.

```mermaid
flowchart TB
    APP["Application"] --> LIB["User-space library<br/>OpenSSL, wolfSSL, and others"]
    LIB --> HW["CPU instructions<br/>or an accelerator provider"]
    LIB -. "AF_ALG, less common" .-> KAPI
    SUB["Kernel consumers<br/>dm-crypt, fscrypt, IPsec, dm-verity"] --> KAPI["Kernel crypto API"]
    KAPI --> OPT["Optimized CPU code"]
    KAPI --> DRV["Hardware drivers"]
```

An application usually talks to a library. A kernel subsystem talks to the kernel crypto API. The two stacks have separate configuration, separate updates, and separate certification status.

## 2. The Linux kernel crypto API

### 2.1 Types and names

The kernel crypto API covers symmetric ciphers, AEAD, hashes, random number generators, asymmetric ciphers, key agreement, and compression [[166]](#ref-166). A *template* composes algorithms. The names `cbc(aes)` and `gcm(aes)` show a template applied to a base cipher [[166]](#ref-166).

Each registered implementation has two names. The `cra_name` is the generic name, such as `gcm(aes)`. The `cra_driver_name` identifies one provider. When several implementations match what the caller asked for, the one with the highest `cra_priority` wins [[166]](#ref-166). A caller that asks for `gcm(aes)` gets a high-priority matching implementation without knowing which one it is. A driver can still fall back to software for an operation that it cannot handle, as the ASPEED RSA driver does for large keys [[156]](#ref-156).

### 2.2 Synchronous and asynchronous calls

A caller allocates a handle, for example with `crypto_alloc_skcipher()`, and reuses it. It describes each operation in a request object [[167]](#ref-167). Synchronous calls wait for the result. Asynchronous calls return at once and report completion through a callback [[166]](#ref-166). Hardware drivers often register asynchronous implementations.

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

The `AF_ALG` socket family gives user space access to kernel algorithms. The documented socket types are `hash`, `skcipher`, `aead`, and `rng`. For a hash, you create and bind a socket with the type `hash` and an algorithm name, accept a connection, send data, and read the digest [[168]](#ref-168). The current kernel documentation calls the interface deprecated, and it describes restrictions that depend on the kernel version [[168]](#ref-168). Check the page for your kernel before you build on it.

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

## 3. OpenSSL

OpenSSL has two libraries. `libcrypto` supplies general cryptography. `libssl` implements secure communications on top of it [[178]](#ref-178).

### 3.1 Providers and fetching

OpenSSL 3 selects implementations through *providers*. There are five standard providers: default, base, FIPS, legacy, and null [[178]](#ref-178). An application *fetches* an algorithm, for example with `EVP_MD_fetch`, and OpenSSL picks an implementation by matching a *property query*. The application must free a fetched object when it is done [[179]](#ref-179). A property query can include a condition such as `fips=yes` [[180]](#ref-180).

This design lets a vendor ship an accelerator as a provider. For QAT, Intel recommends `qatprovider` with OpenSSL 3 [[151]](#ref-151).

The older ENGINE API was deprecated in OpenSSL 3.0. Using it can bypass provider selection [[181]](#ref-181). OpenSSL 4.0 does not support engines [[363]](#ref-363). Move accelerator integrations from engines to providers.

### 3.2 Performance in OpenSSL 3

Fetching has a cost. In issue 17064, a reporter measured a multithreaded regression and lock contention in 3.0. The maintainers suggested that the application fetch algorithms explicitly and reuse them [[184]](#ref-184). Later changes cached fetches made with a null property query [[185]](#ref-185). The issue does not show that every workload recovered, so benchmark your own.

In your code, fetch once, keep the handle, and free it at shutdown. Do not fetch inside a per-request loop.

### 3.3 Releases and support

As of November 29, 2026, OpenSSL supports releases 4.1.0, 4.0.3, and 3.5.9 LTS. Release 3.0 is out of ordinary support [[176]](#ref-176). Long-term support releases receive at least five years of support. Non-LTS releases after 3.5 receive 13 months [[177]](#ref-177). Check the release page before you choose a version, because these facts change.

### 3.4 FIPS

NIST lists the OpenSSL FIPS Provider, certificate 4985, as active under FIPS 140-3, subject to its approved-mode conditions [[182]](#ref-182). OpenSSL identifies the validated provider version as 3.1.2. It cautions that other OpenSSL releases must use the validated provider and must not build their own [[176]](#ref-176). Validation applies to a specified module under specified conditions. It does not cover a whole application automatically [[183]](#ref-183).

## 4. Other libraries

| **Library** | **Focus** | **Notes** |
|----|----|----|
| BoringSSL | Google's needs | Makes no API or ABI stability guarantee [[186]](#ref-186) |
| AWS-LC | General purpose | Compatible with most OpenSSL APIs. Its FIPS document lists several validated module versions with different certificates [[187]](#ref-187) [[188]](#ref-188) |
| LibreSSL | OpenSSL fork | Developed primarily in OpenBSD, with portable releases for other systems [[189]](#ref-189) |
| wolfSSL | Embedded and resource-constrained systems | Uses wolfCrypt and documents hardware acceleration callbacks. GPLv3 or commercial license [[190]](#ref-190) [[191]](#ref-191) |
| Mbed TLS | Small embedded systems | The current tree includes TF-PSA-Crypto. Its PSA driver interface supports accelerators and secure elements, but it is not fully stable. Alternative `*_ALT` implementations are also documented [[192]](#ref-192) [[193]](#ref-193) [[194]](#ref-194) |
| libsodium | Ease of use | Opinionated API. Includes X25519, XChaCha20-Poly1305, and Ed25519 [[196]](#ref-196) |
| GnuTLS | TLS and DTLS | C API [[197]](#ref-197) |
| libgcrypt | General-purpose cryptography | Part of the GnuPG project [[198]](#ref-198) |
| NSS | Mozilla's security libraries | TLS, certificates, and other security standards [[199]](#ref-199) |
| Go standard library | Go programs | Go 1.24 introduced native support for a mode that facilitates FIPS 140-3 compliance. Module version, environment, and configuration matter [[200]](#ref-200) |
| ring and rustls | Rust programs | `ring` describes itself as experimental, with most C and assembly code from BoringSSL [[201]](#ref-201). rustls 0.23 uses aws-lc-rs as its default provider, with ring as an option. Provider selection changes from 0.24 [[202]](#ref-202) |

The Arm PSA Crypto API is an interface specification, not a library. It covers cryptography, random number generation, and key storage [[195]](#ref-195). Mbed TLS and TF-PSA-Crypto implement it.

## 5. Choose a library

Weigh these points in this order.

1. **Stability promise.** A library that guarantees no API or ABI stability needs a pinned copy and a plan to rebuild with it [[186]](#ref-186).
2. **Platform fit.** Embedded libraries trade features for size. Check the memory and storage footprint on your target.
3. **Hardware hooks.** Look for a supported way to use your accelerator: an OpenSSL provider [[151]](#ref-151), wolfSSL callbacks [[190]](#ref-190), the PSA driver interface, or Mbed TLS `*_ALT` implementations [[194]](#ref-194).
4. **Validation needs.** If you need FIPS 140-3, use a library with a validated module and use that module as validated [[176]](#ref-176) [[183]](#ref-183).
5. **License.** Check that the license fits your product. wolfSSL is GPLv3 or commercial [[191]](#ref-191).
6. **Update path.** Pick a release line that gets security fixes for your product's whole life. Use the project's support policy [[177]](#ref-177).
7. **Interface fit.** Use a high-level API, such as libsodium's, if you do not need protocol flexibility [[196]](#ref-196).

## 6. On a BMC

The OpenBMC web server, bmcweb, uses OpenSSL for HTTPS and TLS [[203]](#ref-203). Its build requires OpenSSL 3.0 or newer [[204]](#ref-204). That makes the provider model in section 3 relevant to a BMC image.

The kernel has drivers for the ASPEED HACE hash and symmetric engine and the ACRY RSA engine [[155]](#ref-155). Whether your image enables them depends on your kernel configuration. Check `/proc/crypto` on the running image. Read the `driver` and `priority` fields to see which implementations are registered and how they rank [[166]](#ref-166). A complete survey of the cryptographic libraries across all OpenBMC images is outside this page.

## 7. Checklist

- [ ] You know which stack serves each workload: a user-space library, the kernel crypto API, or both.
- [ ] `/proc/crypto` shows the optimized or hardware implementation that you expect, registered with the highest priority.
- [ ] The application fetches OpenSSL algorithms once and reuses them.
- [ ] Accelerator integrations use providers, not the deprecated ENGINE API.
- [ ] The OpenSSL release line is supported, and you know its end-of-support date.
- [ ] If you need FIPS 140-3, you use the validated module as validated and confirm its approved-mode conditions.
- [ ] A library without API stability is pinned, and the rebuild process is documented.
- [ ] The license of each cryptographic library fits the product.

## References

<a id="ref-68"></a>[68] Linux kernel documentation, "dm-verity." <https://docs.kernel.org/admin-guide/device-mapper/verity.html>

<a id="ref-140"></a>[140] cryptsetup manual, "cryptsetup-benchmark(8)." <https://man7.org/linux/man-pages/man8/cryptsetup-benchmark.8.html>

<a id="ref-145"></a>[145] Linux kernel documentation, "Kernel TLS." <https://docs.kernel.org/networking/tls.html>

<a id="ref-151"></a>[151] Intel, "QAT OpenSSL Provider (qatprovider)." <https://github.com/intel/QAT_Engine/blob/master/docs/qat_provider.md>

<a id="ref-155"></a>[155] Linux kernel source, "drivers/crypto/aspeed/Kconfig" (ASPEED HACE and ACRY). <https://github.com/torvalds/linux/blob/master/drivers/crypto/aspeed/Kconfig>

<a id="ref-156"></a>[156] Linux kernel source, "drivers/crypto/aspeed/aspeed-acry.c." <https://github.com/torvalds/linux/blob/master/drivers/crypto/aspeed/aspeed-acry.c>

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
