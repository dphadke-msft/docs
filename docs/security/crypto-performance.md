# Cryptography performance

*Last updated: November 29, 2026.*

Learn how to measure cryptographic performance, why CPU instructions and accelerators help, and when they do not.

Read first: [Where cryptography runs](crypto-stacks.md#1-where-cryptography-runs) for the difference between a user-space provider and a kernel driver.

Related pages: [Security foundations](foundations.md), [Applied cryptography](cryptography.md), [Cryptography libraries and the kernel crypto framework](crypto-stacks.md), [Secure protocols and PKI](protocols-and-pki.md), [Web and API security](web-and-api-security.md), [Application security and software supply chain](software-supply-chain.md), [Operating system security and isolation](os-and-isolation.md), [Network hardening and vulnerability management](network-and-vuln-management.md), [Enclaves and attestation](enclaves-and-attestation.md), [Platform and firmware security](platform-and-firmware.md), [Security glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [Terms used on this page](#terms-used-on-this-page)
- [1. What to measure](#1-what-to-measure)
- [2. Benchmark tools](#2-benchmark-tools)
    - [2.1 Runnable examples](#21-runnable-examples)
    - [2.2 Signing and verification are different workloads](#22-signing-and-verification-are-different-workloads)
- [3. Benchmark pitfalls](#3-benchmark-pitfalls)
- [4. CPU instructions](#4-cpu-instructions)
    - [4.1 Confirm the optimized path](#41-confirm-the-optimized-path)
- [5. Match the algorithm to the hardware](#5-match-the-algorithm-to-the-hardware)
- [6. Accelerators and offload](#6-accelerators-and-offload)
    - [When offload loses](#when-offload-loses)
- [7. Architectural levers](#7-architectural-levers)
- [8. Checklist](#8-checklist)
- [Next steps](#next-steps)
- [References](#references)

</details>

## Terms used on this page

- **Latency** is time per operation; **tail latency** describes slow requests, for example at the 99th percentile. **Throughput** is work completed per unit of time.
- **Optimized CPU code** runs on the host CPU and may use special instructions. **Offload** moves work to a separate device or engine, often using **DMA** (direct memory access) to move data.
- **AEAD** combines encryption and authentication, with optional associated data that is authenticated but not encrypted. A **KDF** derives keys; a password-based KDF deliberately makes password guessing costlier.
- **GCM** (Galois/Counter Mode) is an AEAD mode used with AES. **GHASH** is GCM's polynomial hash over a binary finite field; it processes associated data and ciphertext as part of computing the authentication tag [[131]](#ref-131).
- An OpenSSL [**provider**](crypto-stacks.md#31-providers-and-fetching) supplies cryptographic implementations for OpenSSL to select.

## 1. What to measure

"Fast" means different things for different jobs. Pick the metric that matches the job before you compare anything.

| **Metric** | **Typical job** |
|----|----|
| Throughput, in bytes per second | Bulk encryption of a disk, a file transfer, or a VPN tunnel |
| Operations per second | TLS handshakes, signature verifications, key derivations |
| Latency per operation | A single small request, or a verification on the boot path |
| CPU cost, such as cycles per byte | Sharing a core with other work |
| Tail latency | A service with a response-time target |

A TLS connection does public-key work during the handshake and symmetric work for the data. Which part dominates depends on how much data each connection carries and how often you reuse connections. Measure your own traffic. Do not assume.

Cost also appears outside the data path. Verifying a firmware signature at boot adds to the boot time. Hashing a large image adds more. Measure these separately from network throughput.

## 2. Benchmark tools

Use the tools that ship with the stack you run. They exercise the same code that your product runs.

| **Tool** | **What it measures** |
|----|----|
| `openssl speed` | Algorithm performance in OpenSSL. Useful options include `-evp` to pick a cipher or digest, `-seconds` for the run length, `-bytes` for the buffer size, `-multi` for parallel processes, `-async_jobs` for asynchronous jobs, `-aead` for a TLS-like AEAD sequence, and `-mb` for multi-buffer operation [[139]](#ref-139) |
| `cryptsetup benchmark` | Ciphers and key derivation functions, in memory. The block-cipher tests need AF_ALG; results do not directly predict storage encryption speed [[140]](#ref-140) |
| `perf stat` | Runs a command and gathers performance-counter statistics, such as cycles and instructions [[141]](#ref-141) |

Use the first two for a quick comparison of algorithms. Use `perf` to see what a real workload does with the CPU. Then test the real workload end to end.

### 2.1 Runnable examples

These commands use OpenSSL 3 or later, cryptsetup, and Linux `perf`. Run the commands for the tools available on your target. The OpenSSL examples are synthetic tests, not a TLS or storage benchmark [[139]](#ref-139) [[140]](#ref-140) [[141]](#ref-141).

```sh
openssl version -a
openssl list -providers

# Small and large buffers, pinned to the OpenSSL default provider.
for bytes in 1024 16384; do
    openssl speed -elapsed -seconds 3 -bytes "$bytes" -aead -evp aes-128-gcm \
        -provider default -propquery 'provider=default'
done

# Signature benchmarks: read sign/s and verify/s separately.
openssl speed -elapsed -seconds 3 rsa3072 ecdsap256 ed25519

# In-memory AES-XTS with a 512-bit combined key (two 256-bit AES keys).
cryptsetup benchmark --cipher aes-xts --key-size 512

# Hardware counters, if exposed and permitted on the host.
perf stat -e cycles,instructions -- \
    openssl speed -elapsed -seconds 3 -bytes 16384 -aead -evp aes-128-gcm
```

The pinned run is a baseline. Repeat with production provider settings, operation sizes, and concurrency; add `-decrypt` for the EVP decrypt path. A cryptsetup cipher test can be unavailable if AF_ALG or the requested algorithm is missing or restricted. Do not infer the dm-crypt I/O path from that test; see [AF_ALG on newer kernels](crypto-stacks.md#24-user-space-access-with-af_alg).

### 2.2 Signing and verification are different workloads

For TLS authentication, measure the signer and verifier where they run. For firmware, measure boot-time verification on the target separately from release-system signing, and measure image hashing separately from signature verification. The OpenSSL signature benchmark reports each operation independently [[139]](#ref-139). Record the algorithm and key size, CPU, library version, and provider. A result from one host does not establish a ranking on another host, or even for the other operation on the same host.

## 3. Benchmark pitfalls

- **Frequency scaling.** The CPU governor and the CPU's own frequency behavior change the result. An archived OpenSSL wiki example recommends changing the CPU governor before you benchmark [[205]](#ref-205). Cloudflare documented workload-dependent frequency effects on Intel processors [[143]](#ref-143).
- **Message size.** A result for large buffers does not describe small TLS records. Cloudflare's record-size analysis shows why [[142]](#ref-142). Test the sizes that your traffic uses.
- **In-memory results.** A benchmark that never touches the disk or the network isolates the cipher under the test conditions. It does not show the speed of the whole path [[140]](#ref-140).
- **Library configuration.** In OpenSSL 3 and later, provider loading and property queries affect which implementation runs. `openssl speed` has `-provider` and `-propquery` options for this purpose [[139]](#ref-139). Benchmark with the configuration that you ship.
- **Unequal security.** Compare algorithms at the same security level. A faster result at a weaker key size is not a win. See [Applied cryptography](cryptography.md#53-key-sizes-and-security-strength).
- **One thread versus many.** A single-thread result hides lock contention. Test with the real number of threads.

## 4. CPU instructions

Modern CPUs include instructions that perform the hard steps of common algorithms in hardware. A software library uses them when the CPU reports that it supports them. OpenSSL, for example, probes the CPU feature flags at startup and routes the operations through the instructions when they are present [[135]](#ref-135). The kernel and the libraries both select an implementation at run time.

| **Architecture** | **Instructions** | **Accelerates** |
|----|----|----|
| x86 | AES-NI: `AESENC`, `AESENCLAST`, `AESDEC`, `AESDECLAST`, and key-schedule instructions [[130]](#ref-130) | AES |
| x86 | `PCLMULQDQ`, carry-less multiplication [[131]](#ref-131) | GHASH in AES-GCM |
| x86 | Vector forms of AES and `PCLMULQDQ` [[206]](#ref-206) | Wider AES-GCM pipelines on supporting CPUs |
| x86 | SHA extensions [[132]](#ref-132) | SHA-1 and SHA-256 |
| Arm | `AESE`, `AESD`, polynomial multiply (`PMULL`), and the SHA-1 and SHA-256 instructions [[133]](#ref-133) | AES, GCM, SHA-1, SHA-256 |
| RISC-V | The scalar crypto extensions: `Zkne` for AES encryption, `Zknd` for AES decryption, `Zknh` for SHA-2 [[134]](#ref-134) | AES and SHA-2 |

Intel's AES-NI article says the instructions can speed up AES by 3 to 10 times over a completely software implementation. That figure dates from 2012, so treat it as an order of magnitude, not a promise [[130]](#ref-130).

Instructions also help with safety. A software AES that uses lookup tables has secret-dependent memory accesses, which can leak the key through cache timing. AES-NI replaces the table-lookup approach with AES-round instructions [[135]](#ref-135). It is not a blanket guarantee. Researchers showed a frequency-throttling side channel against an AES-NI implementation [[136]](#ref-136). See [Applied cryptography](cryptography.md#9-implementation-pitfalls).

### 4.1 Confirm the optimized path

CPU feature flags tell you which instructions are available, not which ones ran. Confirm that the build includes the optimized implementation. Then profile the real workload or, for a quick check, sample the AES-GCM benchmark and look for the cryptographic hot path in the report. This needs `perf` access and enough symbol information to identify the routines [[135]](#ref-135) [[385]](#ref-385).

```sh
perf record -g -- openssl speed -elapsed -seconds 3 -bytes 16384 -aead -evp aes-128-gcm
perf report --stdio
```

For kernel consumers, check the registered implementations in [`/proc/crypto`](crypto-stacks.md#23-what-proccrypto-tells-you), then profile the actual I/O or check device counters if the driver exposes them. A provider name or a registered driver alone does not distinguish an optimized CPU path, an accelerator, and a fallback.

## 5. Match the algorithm to the hardware

Choose the cipher that your hardware runs well.

- **AES-GCM** is fast where the CPU has AES and carry-less multiply instructions.
- **ChaCha20-Poly1305** is specified in RFC 8439, which notes that ChaCha20 can perform well in software where dedicated AES hardware is absent [[137]](#ref-137). Cloudflare described preferring it for clients without hardware AES and AES-GCM for clients that have it. That was a 2015 deployment choice, so read it as an example of the reasoning, not a current ranking [[138]](#ref-138).

For a small device, check what the CPU core in your SoC supports. Do not assume that it has the extensions in section 4.

## 6. Accelerators and offload

An accelerator is separate hardware that does cryptographic work so that the CPU does not have to. It can be a card, a block inside the SoC, or a function of the network card.

| **Accelerator** | **What it does** |
|----|----|
| Intel QuickAssist Technology (QAT) | Offloads symmetric encryption and authentication, public-key operations (RSA, DH, ECC), and lossless compression. QATlib exposes user-space APIs [[150]](#ref-150) |
| AMD CCP | The in-tree `ccp_crypto` module exposes SHA and AES offload through the kernel crypto API [[163]](#ref-163) |
| NXP CAAM | Job rings that offload crypto API work, including RSA [[164]](#ref-164) |
| Arm CryptoCell | A driver registers hash, cipher, and AEAD implementations [[165]](#ref-165) |
| ASPEED HACE and ACRY | The HACE configuration lists SHA-1, SHA-224, SHA-256, SHA-384, SHA-512 and AES and DES in ECB, CBC, and CTR modes. In the driver source, SHA-384, SHA-512, and CTR are registered only for the AST2600. The ACRY RSA driver supports RSA operations for keys from 256 to 4096 bits [[155]](#ref-155) [[361]](#ref-361) [[362]](#ref-362) |
| Network card, inline | kTLS can use a NIC for packet crypto [[146]](#ref-146). IPsec has crypto offload, where the kernel keeps encapsulation, and packet offload, where the NIC also handles encapsulation and security-association work [[157]](#ref-157) |

A hardware security module (HSM) or a TPM has a different main job. It protects keys. Some HSMs also accelerate cryptographic work, but you should not assume that a TPM does. PKCS #11 defines a common API for such tokens [[160]](#ref-160). Linux trusted keys can use a TPM as a storage trust source and bind unsealing to PCR values [[161]](#ref-161).

### When offload loses

Offload is not automatically faster. A request must cross to the device and come back.

- **Small operations.** Intel says that moving very small packets to and from an accelerator can take longer than processing them on the CPU. The QAT engine provides per-cipher offload thresholds so that small requests stay on the CPU [[153]](#ref-153).
- **No batching.** Intel's guidelines say that batching reduces the cost of writes to hardware ring registers over PCIe, and that asynchronous mode allows many requests in flight. Interrupt coalescing lowers interrupt cost but raises latency [[154]](#ref-154).
- **A synchronous caller.** A caller that waits for each result can leave the device underused, because too few requests are in flight. The kernel's asynchronous API uses completion callbacks. The `CRYPTO_ALG_ASYNC` flag takes part in algorithm selection, but it does not prove that a particular operation used hardware [[166]](#ref-166). The kernel's crypto engine is a queue manager for asynchronous requests [[162]](#ref-162).
- **Application support.** OpenSSL's `ASYNC_start_job` lets a paused job return control to the application, which can do other work and resume the job on the same thread [[158]](#ref-158). `SSL_MODE_ASYNC` enables asynchronous TLS processing with an async-capable provider [[159]](#ref-159). QAT's provider and engine both support these jobs [[152]](#ref-152).
- **Limits.** The ASPEED ACRY driver falls back to software for keys larger than the hardware limit [[156]](#ref-156). Check the limits of your device.
- **Extra trusted code.** The driver and the device firmware join your trusted code base. A device that reads and writes memory by DMA needs the isolation that [Operating system security and isolation](os-and-isolation.md) describes.

Use the vendor's recommended OpenSSL integration. For QAT with OpenSSL 3, Intel recommends the provider (`qatprovider`), keeps the older engine as optional, and tells you to load OpenSSL's default provider as well, for algorithms that QAT does not implement [[151]](#ref-151).

Do not use AF_ALG as a route to accelerator hardware on newer kernels: Linux 7.2 documents that AF_ALG no longer supports off-CPU accelerators or zero-copy. This restriction is for the user-space socket, not for in-kernel consumers or a vendor's user-space provider. Check the target kernel and its backports; see [AF_ALG](crypto-stacks.md#24-user-space-access-with-af_alg).

## 7. Architectural levers

The cheapest cryptographic operation is the one you skip.

- **Resume sessions.** TLS 1.3 PSK resumption can omit certificate authentication. It can still use an asymmetric key exchange [[144]](#ref-144). Early data (0-RTT) has no general guarantee against replay across connections, so use it only for requests that are safe to repeat [[144]](#ref-144).
- **Use kernel TLS for bulk transfer.** After user space completes the handshake, kTLS can handle the symmetric record path and supports `sendfile` [[145]](#ref-145).
- **Batch.** Intel ISA-L Crypto provides multi-buffer hashing, which runs several hash jobs on one core to raise throughput [[149]](#ref-149). `openssl speed -mb` measures multi-buffer operation for a capable cipher [[139]](#ref-139).
- **Do not encrypt twice without a reason.** Encrypting inside an already encrypted tunnel adds cryptographic and protocol overhead. Measure it, and do it only when the layers have different trust boundaries.
- **Mind the size of post-quantum data.** ML-KEM public keys are 800, 1,184, and 1,568 bytes for the three parameter sets, and ciphertexts are 768, 1,088, and 1,568 bytes [[147]](#ref-147). ML-DSA signatures are 2,420, 3,309, and 4,627 bytes [[148]](#ref-148). Larger messages cost bandwidth and can split across packets. See [Applied cryptography](cryptography.md#8-post-quantum-cryptography).

## 8. Checklist

- [ ] The metric matches the job: throughput, operations per second, latency, or tail latency.
- [ ] The benchmark uses the production library, provider settings, buffer sizes, and thread count.
- [ ] The CPU governor and frequency behavior are fixed or recorded.
- [ ] You've verified the optimized code path on the target, not just the available CPU flags or provider name.
- [ ] Signing and verification are measured separately where each actually runs.
- [ ] The cipher suite matches the hardware: AES-GCM with AES instructions, otherwise consider ChaCha20-Poly1305.
- [ ] Offload is measured at your real request sizes, with batching and asynchronous calls where the device needs them.
- [ ] A software fallback exists, and you tested it.
- [ ] Sessions are resumed where the protocol allows it, and 0-RTT is limited to repeatable requests.

## Next steps

Pick one production operation and compare its microbenchmark with an end-to-end measurement at the same request size and concurrency. If the results disagree, use [Cryptography libraries and the kernel crypto framework](crypto-stacks.md) to trace which stack, implementation, and fallback the workload actually uses.

## References

<a id="ref-130"></a>[130] Intel, "Intel Advanced Encryption Standard Instructions (AES-NI)." <https://www.intel.com/content/www/us/en/developer/articles/technical/advanced-encryption-standard-instructions-aes-ni.html>

<a id="ref-131"></a>[131] Intel, "Carry-less multiplication and its usage for computing the GCM mode," white paper. <https://www.intel.com/content/dam/develop/external/us/en/documents/clmul-wp-rev-2-02-2014-04-20.pdf>

<a id="ref-132"></a>[132] Intel, "Intel SHA Extensions: New instruction set extensions aimed at accelerating the performance of SHA-1 and SHA-256," white paper. <https://www.intel.com/content/dam/develop/external/us/en/documents/intel-sha-extensions-white-paper-402097.pdf>

<a id="ref-133"></a>[133] Arm, "Arm C Language Extensions (ACLE)," AES, polynomial multiplication, and SHA extension sections. <https://arm-software.github.io/acle/main/acle.html>

<a id="ref-134"></a>[134] RISC-V International, "Scalar Cryptography Extensions (Zk)," Unprivileged ISA. <https://docs.riscv.org/reference/isa/v20250508/unpriv/scalar-crypto.html>

<a id="ref-135"></a>[135] Intel, "Enabling Intel HW Key Generation & Cryptography with OpenSSL," Open Edge Platform documentation. <https://docs.openedgeplatform.intel.com/2026.2/_sources/OEP-articles/application-security/hw_key_gen_crypto.md.txt>

<a id="ref-136"></a>[136] "Frequency Throttling Side-Channel Attack," arXiv:2206.07012. <https://arxiv.org/abs/2206.07012>

<a id="ref-137"></a>[137] IETF, "ChaCha20 and Poly1305 for IETF Protocols," RFC 8439. <https://www.rfc-editor.org/rfc/rfc8439.html>

<a id="ref-138"></a>[138] Cloudflare, "Do the ChaCha: better mobile performance with cryptography," 2015. <https://blog.cloudflare.com/do-the-chacha-better-mobile-performance-with-cryptography/>

<a id="ref-139"></a>[139] OpenSSL documentation, "openssl-speed." <https://docs.openssl.org/4.1/man1/openssl-speed/>

<a id="ref-140"></a>[140] cryptsetup manual, "cryptsetup-benchmark(8)." <https://man7.org/linux/man-pages/man8/cryptsetup-benchmark.8.html>

<a id="ref-141"></a>[141] Linux manual, "perf-stat(1)." <https://man7.org/linux/man-pages/man1/perf-stat.1.html>

<a id="ref-142"></a>[142] Cloudflare, "It takes two to ChaCha (Poly)." <https://blog.cloudflare.com/it-takes-two-to-chacha-poly/>

<a id="ref-143"></a>[143] Cloudflare, "On the dangers of Intel's frequency scaling." <https://blog.cloudflare.com/on-the-dangers-of-intels-frequency-scaling/>

<a id="ref-144"></a>[144] IETF, "The Transport Layer Security (TLS) Protocol Version 1.3," RFC 9846, sections 2.2 and 2.3. <https://www.rfc-editor.org/rfc/rfc9846.html>

<a id="ref-145"></a>[145] Linux kernel documentation, "Kernel TLS." <https://docs.kernel.org/networking/tls.html>

<a id="ref-146"></a>[146] Linux kernel documentation, "Kernel TLS offload." <https://docs.kernel.org/networking/tls-offload.html>

<a id="ref-147"></a>[147] NIST, "Module-Lattice-Based Key-Encapsulation Mechanism Standard," FIPS 203, Table 3. <https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf>

<a id="ref-148"></a>[148] NIST, "Module-Lattice-Based Digital Signature Standard," FIPS 204, Table 2. <https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.204.pdf>

<a id="ref-149"></a>[149] Intel, "Intel Intelligent Storage Acceleration Library Crypto (isa-l_crypto)," README. <https://github.com/intel/isa-l_crypto>

<a id="ref-150"></a>[150] Intel, "Intel QuickAssist Technology Library (QATlib): description." <https://intel.github.io/quickassist/qatlib/description.html>

<a id="ref-151"></a>[151] Intel, "QAT OpenSSL Provider (qatprovider)." <https://github.com/intel/QAT_Engine/blob/master/docs/qat_provider.md>

<a id="ref-152"></a>[152] Intel, "QAT_Engine: asynchronous jobs." <https://github.com/intel/QAT_Engine/blob/master/docs/async_job.md>

<a id="ref-153"></a>[153] Intel, "QAT_Engine: engine specific messages" (offload thresholds). <https://github.com/intel/QAT_Engine/blob/master/docs/engine_specific_messages.md>

<a id="ref-154"></a>[154] Intel, "Intel QuickAssist Technology performance design guidelines." <https://intel.github.io/quickassist/PERF/design_guidelines.html>

<a id="ref-155"></a>[155] Linux kernel source, "drivers/crypto/aspeed/Kconfig" (ASPEED HACE and ACRY). <https://github.com/torvalds/linux/blob/master/drivers/crypto/aspeed/Kconfig>

<a id="ref-156"></a>[156] Linux kernel source, "drivers/crypto/aspeed/aspeed-acry.c." <https://github.com/torvalds/linux/blob/master/drivers/crypto/aspeed/aspeed-acry.c>

<a id="ref-157"></a>[157] Linux kernel documentation, "XFRM device: IPsec crypto and packet offload." <https://docs.kernel.org/networking/xfrm/xfrm_device.html>

<a id="ref-158"></a>[158] OpenSSL documentation, "ASYNC_start_job." <https://docs.openssl.org/master/man3/ASYNC_start_job/>

<a id="ref-159"></a>[159] OpenSSL documentation, "SSL_CTX_set_mode" (SSL_MODE_ASYNC). <https://docs.openssl.org/master/man3/SSL_CTX_set_mode/>

<a id="ref-160"></a>[160] OASIS, "PKCS #11 Specification Version 3.1." <https://docs.oasis-open.org/pkcs11/pkcs11-spec/v3.1/os/pkcs11-spec-v3.1-os.html>

<a id="ref-161"></a>[161] Linux kernel documentation, "Trusted and encrypted keys." <https://docs.kernel.org/security/keys/trusted-encrypted.html>

<a id="ref-162"></a>[162] Linux kernel documentation, "Crypto Engine." <https://docs.kernel.org/crypto/crypto_engine.html>

<a id="ref-163"></a>[163] Linux kernel source, "drivers/crypto/ccp/Kconfig" (AMD CCP). <https://github.com/torvalds/linux/blob/master/drivers/crypto/ccp/Kconfig>

<a id="ref-164"></a>[164] Linux kernel source, "drivers/crypto/caam/Kconfig" (NXP CAAM). <https://github.com/torvalds/linux/blob/master/drivers/crypto/caam/Kconfig>

<a id="ref-165"></a>[165] Linux kernel source, "drivers/crypto/ccree" (Arm CryptoCell). <https://github.com/torvalds/linux/blob/master/drivers/crypto/ccree/cc_driver.c>

<a id="ref-166"></a>[166] Linux kernel documentation, "Kernel Crypto API Architecture." <https://docs.kernel.org/crypto/architecture.html>

<a id="ref-205"></a>[205] OpenSSL Wiki (archived), "Cryptogams AES." <https://wiki.openssl.org/index.php/Cryptogams_AES>

<a id="ref-206"></a>[206] Intel, "Maximizing vCMTS Data Plane Performance with 3rd Gen Intel Xeon Scalable Processor Architecture," 2021. <https://builders.intel.com/solutionslibrary/maximizing-vcmts-data-plane-performance-with-3rd-gen-intel-xeon-scalable-processor-architecture>

<a id="ref-361"></a>[361] Linux kernel source, "drivers/crypto/aspeed/aspeed-hace-hash.c." <https://github.com/torvalds/linux/blob/master/drivers/crypto/aspeed/aspeed-hace-hash.c>

<a id="ref-362"></a>[362] Linux kernel source, "drivers/crypto/aspeed/aspeed-hace-crypto.c." <https://github.com/torvalds/linux/blob/master/drivers/crypto/aspeed/aspeed-hace-crypto.c>

<a id="ref-385"></a>[385] Linux perf documentation, "perf-record(1)." <https://man7.org/linux/man-pages/man1/perf-record.1.html>
