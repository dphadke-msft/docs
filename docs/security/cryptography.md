# Applied cryptography

*Last updated: November 28, 2026.*

Choose and use cryptographic primitives correctly. This page explains what each primitive guarantees, how it fails, and which defaults to pick in 2026.

Related pages: [Security foundations](foundations.md), [Cryptography libraries and the kernel crypto framework](crypto-stacks.md), [Cryptography performance](crypto-performance.md), [Secure protocols and PKI](protocols-and-pki.md), [Web and API security](web-and-api-security.md), [Application security and software supply chain](software-supply-chain.md), [Operating system security and isolation](os-and-isolation.md), [Network hardening and vulnerability management](network-and-vuln-management.md), [Enclaves and attestation](enclaves-and-attestation.md), [Platform and firmware security](platform-and-firmware.md), [Security glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [1. What cryptography gives you](#1-what-cryptography-gives-you)
- [2. Hash functions](#2-hash-functions)
- [3. MACs, key derivation, and passwords](#3-macs-key-derivation-and-passwords)
  - [3.1 Message authentication codes](#31-message-authentication-codes)
  - [3.2 Key derivation](#32-key-derivation)
  - [3.3 Password storage](#33-password-storage)
- [4. Symmetric encryption](#4-symmetric-encryption)
- [5. Public-key cryptography](#5-public-key-cryptography)
  - [5.1 Key exchange and forward secrecy](#51-key-exchange-and-forward-secrecy)
  - [5.2 Digital signatures](#52-digital-signatures)
  - [5.3 Key sizes and security strength](#53-key-sizes-and-security-strength)
- [6. Randomness](#6-randomness)
- [7. Key management](#7-key-management)
- [8. Post-quantum cryptography](#8-post-quantum-cryptography)
- [9. Implementation pitfalls](#9-implementation-pitfalls)
- [10. Defaults for 2026](#10-defaults-for-2026)
- [References](#references)

</details>

## 1. What cryptography gives you

Each primitive gives one guarantee. Most failures come from using a primitive for a guarantee that it does not give.

| **Goal** | **Primitive** | **Typical choice in 2026** | **Common mistake** |
|----|----|----|----|
| A fixed-size fingerprint of data | Hash function | SHA-256, SHA-3 | Using a hash to prove who sent the data |
| Proof that a key holder sent unchanged data | Message authentication code (MAC) | HMAC-SHA-256 | Comparing MACs with a normal equality check |
| Secrecy and tamper detection together | Authenticated encryption (AEAD) | AES-GCM, ChaCha20-Poly1305 | Reusing a nonce |
| Two parties agree on a secret | Key exchange | X25519 | Using the raw shared secret as a key |
| Proof that a private-key holder signed data | Digital signature | Ed25519, ECDSA P-256, RSA-PSS | Reusing a signing nonce |
| Storing a password check | Password hash | Argon2id | Using a fast hash |
| Unpredictable values | Random number generator | The operating system's generator | Seeding from the clock |

Two rules apply to everything below. Do not invent your own algorithm or protocol. Use a maintained library. Also remember that cryptography protects data in transit and at rest. It does not protect a machine that an attacker already controls.

## 2. Hash functions

A *hash function* maps data of any length to a fixed-size value. A secure hash makes three things infeasible: finding an input for a given output, finding a second input with the same output as a given one, and finding any two inputs with the same output (a *collision*).

SHA-2 produces 224-, 256-, 384-, or 512-bit outputs, and it includes SHA-512/224 and SHA-512/256 [[11]](#ref-11). SHA-3 has four fixed-output variants and two extendable-output functions, SHAKE128 and SHAKE256 [[12]](#ref-12). Use SHA-256 or SHA-3 unless a protocol names another.

Old hashes fail in practice. The SHAttered attack produced two different PDF files with the same SHA-1 hash [[13]](#ref-13). NIST plans to complete the transition away from SHA-1 for applying cryptographic protection by December 31, 2030 [[14]](#ref-14). MD5 is no longer acceptable where collision resistance is required, including digital signatures [[15]](#ref-15).

A hash does not authenticate anything. Anyone can compute it. To prove that a key holder produced the data, use a MAC or a signature.

## 3. MACs, key derivation, and passwords

### 3.1 Message authentication codes

A *message authentication code* (MAC) lets two parties who share a key detect any change to a message. HMAC builds a MAC from a hash function and a secret key [[16]](#ref-16). Use HMAC instead of hashing the key and the message together by hand.

When you verify a MAC, compare the values in constant time. A comparison that stops at the first different byte leaks how many bytes matched.

### 3.2 Key derivation

A *key derivation function* (KDF) turns one secret into one or more keys. HKDF works in two steps. It *extracts* a fixed-length pseudorandom key from the input keying material, then *expands* that key into as many output keys as you need [[17]](#ref-17). Always run a key-exchange result through a KDF. Derive a separate key for each purpose, such as one for encryption and one for authentication.

### 3.3 Password storage

Passwords have low entropy, so an attacker who steals the stored values can guess billions of passwords per second against a fast hash. Store passwords with a deliberately slow, memory-hard function with a unique salt.

RFC 9106 specifies Argon2 and recommends Argon2id. Its first recommended option uses 2 GiB of memory, one pass, and four lanes. Its second option, for memory-constrained systems, uses 64 MiB, three passes, and four lanes. Both use a 128-bit salt and a 256-bit tag [[18]](#ref-18).

NIST SP 800-63B-4 requires verifiers to store a salted hash made with a suitable password-hashing scheme, and it requires a salt of at least 32 bits. It also requires at least 15 characters for a password used alone, and it prohibits extra composition rules such as "must contain a symbol" [[19]](#ref-19). It says that an approved scheme from SP 800-132 or updated NIST guidance should be used [[19]](#ref-19). In a federal or FIPS context, check whether your compliance regime accepts Argon2id.

## 4. Symmetric encryption

*Symmetric encryption* uses the same key to encrypt and to decrypt. AES works on 128-bit blocks and accepts 128-, 192-, or 256-bit keys [[20]](#ref-20).

A block cipher needs a *mode* that says how to process more than one block. The mode decides whether the result is safe.

- **ECB** encrypts equal plaintext blocks to equal ciphertext blocks, which reveals repetition. NIST states that ECB should not be used when that property is undesirable [[24]](#ref-24). Do not use it.
- **CBC and CTR** give secrecy but do not detect modification. If you use them, add a MAC, and verify the MAC before you decrypt.
- **AEAD modes** give secrecy and tamper detection in one operation.

An *authenticated encryption with associated data* (AEAD) algorithm encrypts and authenticates the plaintext. It also authenticates associated data, such as a header, without encrypting it. Decryption returns either the plaintext or a failure [[21]](#ref-21). Use an AEAD mode by default. The two common choices are AES-GCM and ChaCha20-Poly1305 [[22]](#ref-22) [[23]](#ref-23).

GCM needs a nonce that is distinct for every encryption under one key. The RFC 5116 AES-GCM profiles use 12-byte nonces [[21]](#ref-21). If you reuse a nonce with the same key, you lose confidentiality for those messages, and you undermine all of the authenticity and integrity protection that the key provides [[21]](#ref-21). Reuse is the most common mistake with GCM. Generate nonces with a counter that cannot repeat, or with a random value only when the number of messages under the key is small enough to make a collision negligible.

## 5. Public-key cryptography

### 5.1 Key exchange and forward secrecy

*Key exchange* lets two parties agree on a shared secret over an open channel. Elliptic-curve Diffie-Hellman (ECDH) is the standard method. X25519 is a widely used ECDH function [[28]](#ref-28), and NIST SP 800-56A specifies key-establishment schemes [[29]](#ref-29). Pass the result through a KDF (section 3.2).

*Forward secrecy* means that stealing a long-term key later does not expose earlier sessions. It works when each session uses ephemeral keys that are then discarded [[30]](#ref-30). Prefer key exchanges that provide it.

### 5.2 Digital signatures

A *digital signature* lets anyone with a public key check that the holder of the private key signed the data. It also detects any later change. RFC 8017 specifies RSA signature schemes, including RSASSA-PSS [[25]](#ref-25). FIPS 186-5 specifies RSA, ECDSA, and EdDSA [[26]](#ref-26). Ed25519 is an EdDSA instance with a fast, compact implementation [[27]](#ref-27).

ECDSA needs a secret, unpredictable value for each signature. FIPS 186-5 warns that insufficient randomness can reveal the private key [[26]](#ref-26). Ed25519 derives that value from the key and the message, so it avoids this failure by design [[27]](#ref-27). FIPS 186-5 also defines a deterministic form of ECDSA that avoids it [[26]](#ref-26).

### 5.3 Key sizes and security strength

*Security strength* measures the work needed to break an algorithm, in bits. NIST pairs algorithms of roughly equal strength. These values are for classical computers only. NIST notes that the estimates change when quantum computing becomes practical [[33]](#ref-33).

| **Security strength** | **Symmetric** | **RSA modulus** | **ECC key size** |
|----|----|----|----|
| 128 bits | AES-128 | 3072 bits | 256 to 383 bits |
| 192 bits | AES-192 | 7680 bits | 384 to 511 bits |
| 256 bits | AES-256 | 15360 bits | 512 bits or more |

NIST SP 800-131A Rev. 2 allows RSA moduli of 2048 bits or more for signature generation [[34]](#ref-34). A Rev. 3 is an initial public draft and is not final [[34]](#ref-34).

## 6. Randomness

Keys, nonces, and salts must be unpredictable. Use the operating system's cryptographic random number generator, never `rand()` and never the clock.

NIST SP 800-90A specifies deterministic random bit generators, SP 800-90B specifies entropy sources, and SP 800-90C specifies how to combine them [[31]](#ref-31). On Linux, `getrandom()` blocks until the kernel's random pool is initialized, unless you pass `GRND_NONBLOCK`, in which case it returns an error instead [[32]](#ref-32).

Early boot is the risky moment on embedded devices. Code that generates a key before the entropy source is ready can produce a predictable key. Wait for the generator, or fail.

## 7. Key management

Cryptography moves the problem from protecting data to protecting keys. NIST SP 800-57 describes four phases in a key's life: pre-operational, operational, post-operational, and destroyed [[33]](#ref-33). Plan each phase.

- **Generate** keys with a good random source, inside a hardware module when you can.
- **Separate** keys by purpose. Do not use one key for both signing and encryption.
- **Limit access** to each key to the smallest set of services (see least privilege in [Security foundations](foundations.md#3-design-principles)).
- **Rotate** keys on a schedule and after any suspected exposure.
- **Destroy** keys that you no longer need, including copies in backups.

*Envelope encryption* encrypts data with a data key and then encrypts that data key with a wrapping key [[36]](#ref-36). Because the bulk data is encrypted under data keys, you can change the wrapping key by re-encrypting only the small data keys, not the data. Rotating a wrapping key does not re-wrap existing data keys by itself [[36]](#ref-36).

FIPS 140-3 sets security requirements for cryptographic modules. Validation happens through the Cryptographic Module Validation Program [[35]](#ref-35). Procurement rules often require a validated module.

## 8. Post-quantum cryptography

A large enough quantum computer could break the public-key algorithms in use today. NIST calls the classical public-key algorithms for signatures and key establishment *quantum-vulnerable* [[38]](#ref-38). Data that you encrypt today can be recorded now and decrypted later, so long-lived secrets are at risk first.

NIST finalized three post-quantum standards on August 13, 2024 [[37]](#ref-37):

- **FIPS 203, ML-KEM,** for key establishment.
- **FIPS 204, ML-DSA,** for signatures.
- **FIPS 205, SLH-DSA,** for signatures.

FIPS 206 (FN-DSA, based on FALCON) is in development, and NIST selected HQC for standardization on March 11, 2025 [[37]](#ref-37).

The final NIST IR 8547 sets the transition timeline. Quantum-vulnerable public-key signatures and key establishment are deprecated after 2030 and disallowed after 2035 [[38]](#ref-38). Federal rules set earlier dates. IR 8547 reports that, under Executive Order 14412 and OMB Memorandum M-26-15, federal high-value assets and high-impact systems must adopt post-quantum cryptography for key establishment by December 31, 2030, and for digital signatures by December 31, 2031 [[38]](#ref-38).

For TLS, RFC 10024 specifies three hybrid key exchange mechanisms, including X25519MLKEM768, which combines ML-KEM-768 with an ECDHE exchange. A hybrid stays secure if either of its two parts holds [[39]](#ref-39).

Firmware signing has its own constraint. Firmware keys live for many years, and a device cannot easily change its root key. NIST SP 800-208 specifies stateful hash-based signatures, LMS and XMSS. The signer's private key changes with every signature, so the signing state must make sure that a one-time key is never used twice [[40]](#ref-40) [[41]](#ref-41). NSA's CNSA page states that capability packages in its Commercial Solutions for Classified (CSfC) program are to require CNSA 2.0 encryption and software and firmware signing starting in 2028 [[42]](#ref-42). That schedule applies to CSfC. Check the rules for your own market.

Plan for *crypto-agility*. Put an algorithm identifier and a version in every format and protocol. Keep a list of every place that uses public-key cryptography. You cannot migrate what you have not found.

## 9. Implementation pitfalls

A correct algorithm can still leak through its implementation.

- **Timing and cache side channels.** Secret-dependent execution time can leak keys. Bernstein showed that cache timing leaks AES key bytes [[43]](#ref-43). Use constant-time implementations from a maintained library.
- **Speculative execution.** The Spectre attacks exploit speculative execution to expose data across security boundaries [[44]](#ref-44). Isolation that depends on software checks is not enough on its own.

Common mistakes to look for in a review:

| **Mistake** | **Effect** | **Fix** |
|----|----|----|
| ECB mode | Reveals repeated blocks | Use an AEAD mode |
| Nonce reuse in GCM | Breaks confidentiality and authenticity | Use a counter that cannot repeat |
| Encryption without authentication | Attacker can change data undetected | Use AEAD |
| Fast hash for passwords | Offline guessing is cheap | Use Argon2id with a unique salt |
| Predictable random numbers | Keys can be guessed | Use the operating system's generator |
| `==` on MACs or tokens | Timing leak | Use a constant-time compare |
| One key for many purposes | A flaw in one use exposes all | Derive a key per purpose with a KDF |
| Hardcoded keys in firmware | Anyone with the image has the key | Provision keys per device in hardware |
| A custom algorithm | Unreviewed weaknesses | Use a standard algorithm from a library |

## 10. Defaults for 2026

| **Need** | **Default** | **Note** |
|----|----|----|
| Hash | SHA-256 or SHA-3-256 | Avoid SHA-1 and MD5 |
| MAC | HMAC-SHA-256 | Compare in constant time |
| Key derivation | HKDF | One key per purpose |
| Passwords | Argon2id, RFC 9106 parameters | Unique salt per password. Check federal and FIPS rules |
| Authenticated encryption | AES-256-GCM or ChaCha20-Poly1305 | Never reuse a nonce |
| Key exchange | X25519, hybrid with ML-KEM where supported | Derive keys with HKDF |
| Signatures | Ed25519, ECDSA P-256, or RSA-PSS with 3072-bit keys | Plan for ML-DSA or hash-based signatures |
| Long-lived firmware signing | Plan for LMS, XMSS, or ML-DSA | Check platform and market requirements |
| Randomness | Operating system generator | Wait for initialization on embedded devices |

Revisit this table every year. Standards and deadlines move, as section 8 shows.

## References

<a id="ref-11"></a>[11] NIST, "Secure Hash Standard (SHS)," FIPS 180-4. <https://csrc.nist.gov/pubs/fips/180-4/upd1/final>

<a id="ref-12"></a>[12] NIST, "SHA-3 Standard: Permutation-Based Hash and Extendable-Output Functions," FIPS 202. <https://csrc.nist.gov/pubs/fips/202/final>

<a id="ref-13"></a>[13] Stevens et al., "The first collision for full SHA-1" (SHAttered), 2017. <https://eprint.iacr.org/2017/190>

<a id="ref-14"></a>[14] NIST, "NIST Transitioning Away from SHA-1 for All Applications," 2022. <https://csrc.nist.gov/News/2022/nist-transitioning-away-from-sha-1-for-all-apps>

<a id="ref-15"></a>[15] IETF, "Updated Security Considerations for the MD5 Message-Digest and the HMAC-MD5 Algorithms," RFC 6151. <https://www.rfc-editor.org/rfc/rfc6151.html>

<a id="ref-16"></a>[16] IETF, "HMAC: Keyed-Hashing for Message Authentication," RFC 2104. <https://www.rfc-editor.org/rfc/rfc2104.html>

<a id="ref-17"></a>[17] IETF, "HMAC-based Extract-and-Expand Key Derivation Function (HKDF)," RFC 5869. <https://www.rfc-editor.org/rfc/rfc5869.html>

<a id="ref-18"></a>[18] IETF, "Argon2 Memory-Hard Function for Password Hashing and Proof-of-Work Applications," RFC 9106, sections 4 and 7.4. <https://www.rfc-editor.org/rfc/rfc9106.html>

<a id="ref-19"></a>[19] NIST, "Digital Identity Guidelines: Authentication and Authenticator Management," SP 800-63B-4. <https://pages.nist.gov/800-63-4/sp800-63b/authenticators/#passwordver>

<a id="ref-20"></a>[20] NIST, "Advanced Encryption Standard (AES)," FIPS 197. <https://csrc.nist.gov/pubs/fips/197/final>

<a id="ref-21"></a>[21] IETF, "An Interface and Algorithms for Authenticated Encryption," RFC 5116. <https://www.rfc-editor.org/rfc/rfc5116.html>

<a id="ref-22"></a>[22] NIST, "Recommendation for Block Cipher Modes of Operation: Galois/Counter Mode (GCM) and GMAC," SP 800-38D. <https://csrc.nist.gov/pubs/sp/800/38/d/final>

<a id="ref-23"></a>[23] IETF, "ChaCha20 and Poly1305 for IETF Protocols," RFC 8439. <https://www.rfc-editor.org/rfc/rfc8439.html>

<a id="ref-24"></a>[24] NIST, "Recommendation for Block Cipher Modes of Operation: Methods and Techniques," SP 800-38A, section 6.1. <https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-38a.pdf>

<a id="ref-25"></a>[25] IETF, "PKCS #1: RSA Cryptography Specifications Version 2.2," RFC 8017. <https://www.rfc-editor.org/rfc/rfc8017.html>

<a id="ref-26"></a>[26] NIST, "Digital Signature Standard (DSS)," FIPS 186-5. <https://csrc.nist.gov/pubs/fips/186-5/final>

<a id="ref-27"></a>[27] IETF, "Edwards-Curve Digital Signature Algorithm (EdDSA)," RFC 8032. <https://www.rfc-editor.org/rfc/rfc8032.html>

<a id="ref-28"></a>[28] IETF, "Elliptic Curves for Security," RFC 7748. <https://www.rfc-editor.org/rfc/rfc7748.html>

<a id="ref-29"></a>[29] NIST, "Recommendation for Pair-Wise Key-Establishment Schemes Using Discrete Logarithm Cryptography," SP 800-56A Rev. 3. <https://csrc.nist.gov/pubs/sp/800/56/a/r3/final>

<a id="ref-30"></a>[30] IETF, "The Transport Layer Security (TLS) Protocol Version 1.3," RFC 9846 (July 2026), which obsoletes RFC 8446. Section content cited on this page comes from RFC 8446. <https://www.rfc-editor.org/info/rfc9846> and <https://www.rfc-editor.org/rfc/rfc8446.html>

<a id="ref-31"></a>[31] NIST, "Recommendation for Random Number Generation Using Deterministic Random Bit Generators" (SP 800-90A), "Recommendation for the Entropy Sources Used for Random Bit Generation" (SP 800-90B), and "Recommendation for Random Bit Generator (RBG) Constructions" (SP 800-90C). <https://csrc.nist.gov/pubs/sp/800/90/c/final>

<a id="ref-32"></a>[32] Linux man-pages project, "getrandom(2)." <https://man7.org/linux/man-pages/man2/getrandom.2.html>

<a id="ref-33"></a>[33] NIST, "Recommendation for Key Management: Part 1 - General," SP 800-57 Part 1 Rev. 5 (Table 2 and section 8). <https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-57pt1r5.pdf>

<a id="ref-34"></a>[34] NIST, "Transitioning the Use of Cryptographic Algorithms and Key Lengths," SP 800-131A Rev. 2 (final) and Rev. 3 (initial public draft). <https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-131Ar2.pdf> and <https://csrc.nist.gov/pubs/sp/800/131/a/r3/ipd>

<a id="ref-35"></a>[35] NIST, "Security Requirements for Cryptographic Modules," FIPS 140-3. <https://csrc.nist.gov/pubs/fips/140-3/final>

<a id="ref-36"></a>[36] AWS, "AWS Encryption SDK concepts: envelope encryption" and "Rotate AWS KMS keys." <https://docs.aws.amazon.com/encryption-sdk/latest/developer-guide/concepts.html#envelope-encryption> and <https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys.html>

<a id="ref-37"></a>[37] NIST, "Post-Quantum Cryptography Standardization," project page. <https://csrc.nist.gov/projects/post-quantum-cryptography/post-quantum-cryptography-standardization>

<a id="ref-38"></a>[38] NIST, "Transition to Post-Quantum Cryptography Standards," NIST IR 8547 (final, October 2026). <https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf>

<a id="ref-39"></a>[39] IETF, "Post-Quantum Traditional (PQ/T) Hybrid Key Agreement Mechanisms for TLS 1.3," RFC 10024, August 2026 (Standards Track). <https://www.rfc-editor.org/rfc/rfc10024.html>

<a id="ref-40"></a>[40] NIST, "Recommendation for Stateful Hash-Based Signature Schemes," SP 800-208. <https://csrc.nist.gov/pubs/sp/800/208/final>

<a id="ref-41"></a>[41] IETF, "Leighton-Micali Hash-Based Signatures," RFC 8554, and "XMSS: eXtended Merkle Signature Scheme," RFC 8391. <https://www.rfc-editor.org/rfc/rfc8554.html> and <https://www.rfc-editor.org/rfc/rfc8391.html>

<a id="ref-42"></a>[42] NSA, "Commercial National Security Algorithm Suite (CNSA)." <https://www.nsa.gov/Resources/CNSA-Suite/>

<a id="ref-43"></a>[43] Bernstein, "Cache-timing attacks on AES," 2005. <https://cr.yp.to/antiforgery/cachetiming-20050414.pdf>

<a id="ref-44"></a>[44] "Spectre Attacks: Exploiting Speculative Execution." <https://spectreattack.com/>
