# Secure protocols and PKI

*Last updated: December 8, 2026.*

Learn how TLS, certificates, SSH, and the OAuth family establish identity and protect data in transit, and where each one fails.

Related pages: [Security foundations](foundations.md), [Applied cryptography](cryptography.md), [Cryptography libraries and the kernel crypto framework](crypto-stacks.md), [Cryptography performance](crypto-performance.md), [Web and API security](web-and-api-security.md), [Application security and software supply chain](software-supply-chain.md), [Operating system security and isolation](os-and-isolation.md), [Network hardening and vulnerability management](network-and-vuln-management.md), [Enclaves and attestation](enclaves-and-attestation.md), [Platform and firmware security](platform-and-firmware.md), [Security glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [1. What a secure protocol adds](#1-what-a-secure-protocol-adds)
- [2. TLS 1.3](#2-tls-13)
  - [2.1 The handshake](#21-the-handshake)
  - [2.2 What TLS 1.3 removed](#22-what-tls-13-removed)
  - [2.3 Forward secrecy and 0-RTT](#23-forward-secrecy-and-0-rtt)
  - [2.4 Versions and policy](#24-versions-and-policy)
- [3. Certificates and PKI](#3-certificates-and-pki)
  - [3.1 How a certificate is trusted](#31-how-a-certificate-is-trusted)
  - [3.2 Revocation and transparency](#32-revocation-and-transparency)
  - [3.3 Shorter lifetimes and automation](#33-shorter-lifetimes-and-automation)
- [4. Mutual TLS](#4-mutual-tls)
- [5. SSH](#5-ssh)
- [6. Authentication and authorization protocols](#6-authentication-and-authorization-protocols)
- [7. Certificate pinning](#7-certificate-pinning)
- [8. Review checklist](#8-review-checklist)
- [References](#references)

</details>

## 1. What a secure protocol adds

A raw network connection gives you none of the properties in [Security foundations](foundations.md#12-security-properties). A secure protocol adds three of them:

- **Authentication.** Each side learns who the other side is.
- **Key agreement.** The two sides create fresh keys that an eavesdropper cannot learn.
- **Record protection.** Every message is encrypted and authenticated, so an attacker can neither read it nor change it.

The cryptography underneath is in [Applied cryptography](cryptography.md). This page covers how protocols assemble it, and the trust system that tells a client which identities to believe.

## 2. TLS 1.3

### 2.1 The handshake

Transport Layer Security (TLS) 1.3 protects most web traffic and many service-to-service connections. A full handshake takes one round trip (1-RTT), although a HelloRetryRequest can add one [[30]](#ref-30).

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    C->>S: ClientHello (random, cipher_suites, supported_versions,<br/>supported_groups, key_share, signature_algorithms, SNI/ALPN)
    S->>C: ServerHello (random, chosen cipher_suite,<br/>supported_versions=1.3, key_share)
    Note over C,S: Derive handshake traffic keys via HKDF
    S->>C: {EncryptedExtensions} (ALPN, non-crypto params)
    S-->>C: {CertificateRequest*} (mTLS only)
    S->>C: {Certificate} (cert chain + OCSP)
    S->>C: {CertificateVerify} (signature over transcript)
    S->>C: {Finished} (MAC over transcript)
    Note over C,S: Derive application traffic keys via HKDF
    C-->>S: {Certificate*, CertificateVerify*} (mTLS only)
    C->>S: {Finished} (MAC over transcript)
    C->>S: [Application Data]
    S->>C: [Application Data]
```

In the diagram, braces (`{...}`) mark messages encrypted under handshake traffic keys, brackets (`[...]`) mark messages encrypted under application traffic keys, and asterisks (`*`) mark optional or mTLS-only messages [[30]](#ref-30):

- **`ClientHello` (plaintext):** sends `legacy_version` (`0x0303` for middlebox compatibility), a 32-byte `random` nonce, an optional `legacy_session_id` (for middlebox compatibility mode), offered AEAD/HKDF `cipher_suites`, `legacy_compression_methods` (null only), and extensions: `supported_versions` (advertising TLS 1.3), `supported_groups` and `key_share` (ephemeral `(EC)DHE` or hybrid post-quantum public shares), `signature_algorithms`, and optional `server_name` (SNI), ALPN, or `pre_shared_key` for session resumption [[30]](#ref-30).
- **`ServerHello` (plaintext):** echoes `legacy_session_id`, sends an independent 32-byte `random` nonce, chooses one `cipher_suite`, sets `supported_versions` to TLS 1.3, and returns its matching `key_share` (or `pre_shared_key`). If the client offered no share for the server's chosen group, the server sends a `HelloRetryRequest` so the client retries `ClientHello` with a share in that group [[30]](#ref-30). Once both sides hold the shared secret, they run HKDF over the secret and transcript hash to derive handshake traffic keys [[30]](#ref-30).
- **`EncryptedExtensions` and `CertificateRequest` (encrypted):** `EncryptedExtensions` carries server extension responses not needed for key setup (such as the selected ALPN protocol), hiding parameters that TLS 1.2 sent in plaintext [[30]](#ref-30). If mutual TLS is required (section [4](#4-mutual-tls)), the server also sends `CertificateRequest` specifying accepted certificate authorities and signature algorithms [[30]](#ref-30).
- **`Certificate`, `CertificateVerify`, and `Finished` (encrypted):** `Certificate` carries the server's X.509 chain and per-certificate extensions such as stapled OCSP responses. `CertificateVerify` holds the server's signature over the handshake transcript hash, proving possession of the certificate's private key and blocking cross-connection replay. `Finished` sends a MAC over the entire handshake transcript to confirm keys and verify handshake integrity; `Certificate` and `CertificateVerify` are omitted only in pure PSK mode [[30]](#ref-30).
- **Client completion and application data:** after verifying the server's `Finished`, both sides derive application traffic keys. The server may send encrypted application data immediately after its `Finished`. If the server requested client authentication, the client sends its own `Certificate` and `CertificateVerify`, followed by `Finished`, before sending application data [[30]](#ref-30). Post-handshake, the server can send encrypted `NewSessionTicket` messages for later PSK or 0-RTT resumption [[30]](#ref-30).

### 2.2 What TLS 1.3 removed

TLS 1.3 removed features that caused attacks on earlier versions [[30]](#ref-30):

- Static RSA and Diffie-Hellman cipher suites.
- Compression.
- Renegotiation. TLS 1.3 forbids it.
- Record-encryption algorithms that are not AEAD, which excludes CBC suites.

Without another application profile, an implementation must support `TLS_AES_128_GCM_SHA256`. It should also support `TLS_AES_256_GCM_SHA384` and `TLS_CHACHA20_POLY1305_SHA256` [[30]](#ref-30). RFC 9846, published in July 2026, is now the specification for TLS 1.3 and obsoletes RFC 8446. The section content cited on this page comes from RFC 8446 [[30]](#ref-30).

### 2.3 Forward secrecy and 0-RTT

When a connection uses an ephemeral public-key exchange, TLS 1.3 gives forward secrecy: stealing a long-term key later does not expose past sessions. Two modes do not. A pre-shared key (PSK) used alone gives up forward secrecy, and so does early data (0-RTT) [[30]](#ref-30).

0-RTT also has no protection against replay between connections. An attacker who records the early data can send it again. The RFC says that replayable 0-RTT data presents a number of security threats to applications [[30]](#ref-30). Do not use 0-RTT for a request that changes state, such as a payment or a configuration change, unless the application detects a replay.

### 2.4 Versions and policy

RFC 8996 deprecates TLS 1.0 and TLS 1.1 [[69]](#ref-69). NIST SP 800-52 Rev. 2 requires government TLS servers and clients to support TLS 1.2 with FIPS-based cipher suites, and to support TLS 1.3 by January 1, 2024 [[70]](#ref-70). NIST announced on November 19, 2026 that it will develop a Rev. 3. Until it appears, Rev. 2 is the current guidance [[70]](#ref-70).

For post-quantum protection, RFC 10024 specifies three hybrid key agreement mechanisms for TLS 1.3: `X25519MLKEM768`, `SecP256r1MLKEM768`, and `SecP384r1MLKEM1024` [[39]](#ref-39). Enable them where your TLS library supports them.

## 3. Certificates and PKI

### 3.1 How a certificate is trusted

A public key has no name on it. A *certificate* binds a name to a public key. A *certification authority* (CA) issues a certificate for a subject's public key and signs it [[71]](#ref-71).

A client decides whether to trust a certificate by *path validation*. It builds a chain from the server's certificate to a *trust anchor* that it already holds, and it checks each signature along the way [[71]](#ref-71). Two certificate fields limit what a CA can do:

- **Basic constraints** say whether the subject is a CA and how long a chain below it can be [[71]](#ref-71).
- **Key usage** states which purposes the key may serve, such as signing certificates or signing data [[71]](#ref-71).

The trust anchors are a root list that the operating system, browser, or device ships. Whoever controls that list controls whom you trust. For an internal system, run your own CA, and keep its root key offline. Issue from an intermediate CA, so that you can replace the intermediate if it is compromised.

### 3.2 Revocation and transparency

A certificate may need to stop being trusted before it expires. Two mechanisms report revocation:

| **Mechanism** | **How it works** | **Status** |
|----|----|----|
| Certificate Revocation List (CRL) | The CA publishes a signed list of revoked certificates [[71]](#ref-71) | Used widely, and Let's Encrypt now publishes revocation only this way [[73]](#ref-73) |
| Online Certificate Status Protocol (OCSP) | A client asks a responder for the status of one certificate, without downloading a CRL [[72]](#ref-72) | Let's Encrypt shut down its OCSP service on August 6, 2025, mainly over privacy concerns [[73]](#ref-73) |

Revocation has weak guarantees, because a client can fail to check. This is one reason that lifetimes are getting shorter.

*Certificate Transparency* (CT) makes issuance observable. Certificates go into append-only public logs, so a domain owner can find certificates that a CA issued by mistake or under duress. CT detects misissuance. It does not prevent it [[74]](#ref-74). RFC 9162 describes version 2 of CT, and that RFC has Experimental status [[74]](#ref-74).

### 3.3 Shorter lifetimes and automation

The CA/Browser Forum has set a schedule that reduces the maximum validity of publicly trusted TLS certificates [[75]](#ref-75).

| **From** | **Maximum certificate validity** | **Domain validation reuse** |
|----|----|----|
| March 15, 2026 | 200 days | 200 days |
| March 15, 2027 | 100 days | 100 days |
| March 15, 2029 | 47 days | 10 days |

A 47-day certificate cannot be renewed by hand. Use the Automatic Certificate Management Environment (ACME), which automates issuance and domain validation [[76]](#ref-76). Automate renewal and deployment, alert on certificates close to expiry, and test the renewal path before an expiry makes you test it.

## 4. Mutual TLS

In ordinary TLS, only the server proves its identity. In *mutual TLS* (mTLS), the server also requests a certificate from the client. In TLS 1.3, the client sends a Certificate message if and only if the server requested client authentication. The message may contain no certificates [[30]](#ref-30).

Use mTLS for service-to-service calls and for management interfaces, where you control both ends. Follow these rules:

- Issue each workload its own short-lived certificate.
- Authorize by the identity in the certificate. A valid certificate from your CA proves membership, not permission.
- Rotate automatically, as in section 3.3.

OAuth can bind to mTLS. RFC 8705 defines mTLS client authentication and certificate-bound access tokens as distinct mechanisms that are complementary and can be used independently [[77]](#ref-77).

## 5. SSH

The Secure Shell (SSH) protocol has three major components: a transport layer protocol, a user authentication protocol, and a connection protocol [[78]](#ref-78).

The client must decide whether to trust a server's host key. One strategy is *trust on first use*: the client saves the key in a local database on the first connection, and compares it on every later connection [[78]](#ref-78). An attacker who is present on the first connection can succeed with it.

OpenSSH supports certificates that a CA signs for users and for hosts, in a format that differs from X.509 [[79]](#ref-79). With host certificates, clients trust the CA instead of each host key, which removes trust on first use. With user certificates, you can issue short-lived access without copying public keys to every server.

When issuing or verifying OpenSSH certificates with `ssh-keygen`, bind the certificate narrowly [[79]](#ref-79):

- `-I` sets the certificate key identity (recorded in authentication logs and used for tracking).
- `-n` lists comma-separated allowed principals (user names or host names).
- `-O force-command=...` and `-O source-address=...` restrict command execution and client source CIDRs; `-O clear` removes default permissions such as port or agent forwarding before adding explicit options.
- `-k` generates or updates a Key Revocation List (KRL) so compromised certificates or keys can be revoked without waiting for expiration.

## 6. Authentication and authorization protocols

These protocols solve a different problem from TLS. TLS protects a connection. They say who a user is, and what an application may do for them.

| **Protocol** | **What it does** | **Common mistake** |
|----|----|----|
| OAuth 2.0 | Lets a client obtain limited access to a resource on behalf of an owner, through an authorization server [[80]](#ref-80) | Treating an access token as proof of who the user is |
| PKCE | Binds an authorization code to the client that asked for it [[81]](#ref-81) | Leaving it out for a public client |
| OpenID Connect | An identity layer on top of OAuth 2.0 that lets a client verify who the user is [[84]](#ref-84) | Using plain OAuth to log users in |
| JSON Web Token (JWT) | A compact format for claims that can be signed, authenticated, or encrypted [[85]](#ref-85) | Accepting any algorithm that a token names |
| WebAuthn and passkeys | A web API for public-key credentials scoped to the site [[87]](#ref-87) | Allowing weaker fallback methods |

**OAuth 2.0.** The protocol defines four roles: the resource owner, the client, the authorization server, and the resource server. In the authorization code flow, the client gets a code through the authorization server and exchanges it for a token [[80]](#ref-80). A *code verifier* that is unique for every authorization request, and a challenge derived from it, make a stolen code useless to an attacker. This is PKCE [[81]](#ref-81). RFC 9700 is the current OAuth 2.0 security best practice [[82]](#ref-82). Enforce its operational rules rather than treating PKCE as the whole defense:

- **Redirect URIs and downgrade checks:** Validate redirect URIs with exact string matching (except port numbers on native loopback callbacks), forbid open redirectors, and enforce `S256` PKCE without allowing downgrade to plain or unverified requests [[82]](#ref-82).
- **Retire legacy flows:** Deprecate the implicit grant (`response_type=token`) and forbid the Resource Owner Password Credentials grant (`MUST NOT` be used) [[82]](#ref-82).
- **Constrain or rotate tokens:** Bind access tokens to the client via mTLS (RFC 8705) [[77]](#ref-77) or DPoP where supported, restrict token audience (`aud`) to the target resource server, and require public-client refresh tokens to be sender-constrained or single-use rotated [[82]](#ref-82).
- **Prevent mix-up and unauthorized CORS:** For clients talking to multiple authorization servers, validate the `iss` response parameter, and never enable CORS on the authorization endpoint [[82]](#ref-82).

OAuth 2.1 is still an Internet-Draft, not an RFC [[83]](#ref-83).

**OpenID Connect.** OAuth gives a client permission to call an API. It does not say who the user is. OpenID Connect adds that identity layer [[84]](#ref-84). Always distinguish ID token validation (authentication: check issuer, verify `aud` contains the `client_id`, and reject expired tokens) from API access-token authorization [[84]](#ref-84).

```mermaid
sequenceDiagram
    participant C as Client
    participant B as Browser
    participant AS as Auth Server
    participant RS as Resource Server
    Note over C: Generate code_verifier, state,<br/>code_challenge = S256(code_verifier)
    C->>B: Redirect to /authorize (client_id, redirect_uri,<br/>scope, state, code_challenge, S256)
    B->>AS: Authorization request
    AS-->>B: Authenticate user and obtain consent
    B-->>C: Redirect to redirect_uri (code, state, iss)
    Note over C: Verify state and iss
    C->>AS: POST /token (code, redirect_uri, code_verifier)
    Note over AS: Check S256(code_verifier) == code_challenge
    AS-->>C: access_token (+ id_token if OIDC)
    C->>RS: API request with access_token (check aud, exp, scope)
```

**JWT.** A JWT carries claims, and the claims can be protected in several ways [[85]](#ref-85). RFC 8725 describes two well-known attacks: a token that names the algorithm `none`, and a token that tricks a verifier into using an RSA public key as an HMAC secret. Its rule is that a verifier must accept only the algorithms that it expects [[86]](#ref-86). Set the accepted algorithms in your code, not from the token.

**WebAuthn.** WebAuthn defines a web API for creating and using public-key credentials, scoped to the relying party, to authenticate users strongly [[87]](#ref-87). Level 3 became a W3C Recommendation on August 25, 2026 [[87]](#ref-87). A credential is bound to one site, so it cannot be replayed at a lookalike site: the browser validates `rpId` against the page origin and signs `clientDataJSON` together with `rpIdHash`, causing lookalike domains to fail verification [[87]](#ref-87).

```mermaid
sequenceDiagram
    participant RP as Relying Party
    participant B as Browser
    participant A as Authenticator
    RP->>B: challenge, rpId, allowCredentials
    Note over B: Verify rpId matches origin,<br/>build clientDataJSON and clientDataHash
    B->>A: rpId, clientDataHash
    Note over A: User gesture and key lookup by rpId
    A-->>B: credentialId, authenticatorData (rpIdHash, flags), signature
    B-->>RP: clientDataJSON, authenticatorData, signature
    Note over RP: Verify challenge, origin, rpIdHash,<br/>and signature with stored public key
```

## 7. Certificate pinning

*Pinning* makes a client accept only a specific key or certificate for a server. HTTP-based public-key pinning (HPKP) was removed from Chrome, because it creates a risk of denial of service and of hostile pinning [[89]](#ref-89). RFC 7469 remains a Proposed Standard [[89]](#ref-89). For websites, rely on Certificate Transparency and short-lived certificates. Pin only inside an application that you control on both ends, and plan how you will rotate a pin without locking out your own clients.

## 8. Review checklist

| **Question** | **What to check** |
|----|----|
| Is TLS 1.3 on, and TLS 1.0 and 1.1 off? | Server configuration and a scan |
| Is 0-RTT limited to safe requests? | The application rejects replays or refuses early data |
| Are certificates renewed automatically? | An ACME client, and an alert before expiry |
| Does an internal CA keep its root offline? | Issuance comes from an intermediate |
| Do services authorize by certificate identity? | Authorization rules name the identity |
| Do SSH clients trust a CA, not first use? | Host certificates are in use |
| Do public OAuth clients use PKCE? | Configuration and tests |
| Do verifiers fix the JWT algorithm? | Code review of token validation |
| Is a phishing-resistant method available for users? | WebAuthn or passkeys |

## References

<a id="ref-30"></a>[30] IETF, "The Transport Layer Security (TLS) Protocol Version 1.3," RFC 9846 (July 2026), which obsoletes RFC 8446. Section content cited on this page comes from RFC 8446. <https://www.rfc-editor.org/info/rfc9846> and <https://www.rfc-editor.org/rfc/rfc8446.html>

<a id="ref-39"></a>[39] IETF, "Post-Quantum Traditional (PQ/T) Hybrid Key Agreement Mechanisms for TLS 1.3," RFC 10024, August 2026 (Standards Track). <https://www.rfc-editor.org/rfc/rfc10024.html>

<a id="ref-69"></a>[69] IETF, "Deprecating TLS 1.0 and TLS 1.1," RFC 8996. <https://www.rfc-editor.org/info/rfc8996>

<a id="ref-70"></a>[70] NIST, "Guidelines for the Selection, Configuration, and Use of Transport Layer Security (TLS) Implementations," SP 800-52 Rev. 2. <https://csrc.nist.gov/pubs/sp/800/52/r2/final>

<a id="ref-71"></a>[71] IETF, "Internet X.509 Public Key Infrastructure Certificate and Certificate Revocation List (CRL) Profile," RFC 5280. <https://www.rfc-editor.org/rfc/rfc5280>

<a id="ref-72"></a>[72] IETF, "X.509 Internet Public Key Infrastructure Online Certificate Status Protocol (OCSP)," RFC 6960. <https://www.rfc-editor.org/info/rfc6960>

<a id="ref-73"></a>[73] Let's Encrypt, "Ending OCSP Support in 2025," August 6, 2025. <https://letsencrypt.org/2025/08/06/ocsp-service-has-reached-end-of-life.html>

<a id="ref-74"></a>[74] IETF, "Certificate Transparency Version 2.0," RFC 9162. <https://www.rfc-editor.org/rfc/rfc9162>

<a id="ref-75"></a>[75] CA/Browser Forum, "Baseline Requirements for the Issuance and Management of Publicly-Trusted TLS Server Certificates," version 2.3.1, and ballot SC-081v3. <https://cabforum.org/working-groups/server/baseline-requirements/documents/CA-Browser-Forum-TLS-BR-2.3.1.pdf> and <https://cabforum.org/2025/04/11/ballot-sc081v3-introduce-schedule-of-reducing-validity-and-data-reuse-periods/>

<a id="ref-76"></a>[76] IETF, "Automatic Certificate Management Environment (ACME)," RFC 8555. <https://www.rfc-editor.org/rfc/rfc8555>

<a id="ref-77"></a>[77] IETF, "OAuth 2.0 Mutual-TLS Client Authentication and Certificate-Bound Access Tokens," RFC 8705. <https://www.rfc-editor.org/rfc/rfc8705>

<a id="ref-78"></a>[78] IETF, "The Secure Shell (SSH) Protocol Architecture," RFC 4251. <https://www.rfc-editor.org/rfc/rfc4251>

<a id="ref-79"></a>[79] OpenBSD, "ssh-keygen(1)," certificates section. <https://man.openbsd.org/ssh-keygen.1#CERTIFICATES>

<a id="ref-80"></a>[80] IETF, "The OAuth 2.0 Authorization Framework," RFC 6749. <https://www.rfc-editor.org/rfc/rfc6749>

<a id="ref-81"></a>[81] IETF, "Proof Key for Code Exchange by OAuth Public Clients," RFC 7636. <https://www.rfc-editor.org/rfc/rfc7636>

<a id="ref-82"></a>[82] IETF, "Best Current Practice for OAuth 2.0 Security," RFC 9700. <https://www.rfc-editor.org/rfc/rfc9700>

<a id="ref-83"></a>[83] IETF, "The OAuth 2.1 Authorization Framework," Internet-Draft draft-ietf-oauth-v2-1. <https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/>

<a id="ref-84"></a>[84] OpenID Foundation, "OpenID Connect Core 1.0." <https://openid.net/specs/openid-connect-core-1_0.html>

<a id="ref-85"></a>[85] IETF, "JSON Web Token (JWT)," RFC 7519. <https://www.rfc-editor.org/rfc/rfc7519>

<a id="ref-86"></a>[86] IETF, "JSON Web Token Best Current Practices," RFC 8725. <https://www.rfc-editor.org/rfc/rfc8725>

<a id="ref-87"></a>[87] W3C, "Web Authentication: An API for accessing Public Key Credentials, Level 3," W3C Recommendation, August 25, 2026. <https://www.w3.org/TR/2026/REC-webauthn-3-20260825/>

<a id="ref-89"></a>[89] Google Chrome, "Deprecations and removals in Chrome 72," and IETF RFC 7469 status. <https://developer.chrome.com/blog/chrome-72-deps-rems/> and <https://www.rfc-editor.org/info/rfc7469>
