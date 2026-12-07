# Web and API security

*Last updated: December 7, 2026.*

Learn how browser boundaries, server-side request controls, and API authorization stop common web and service attacks.

Related pages: [Security foundations](foundations.md), [Applied cryptography](cryptography.md), [Cryptography libraries and the kernel crypto framework](crypto-stacks.md), [Cryptography performance](crypto-performance.md), [Secure protocols and PKI](protocols-and-pki.md), [Application security and software supply chain](software-supply-chain.md), [Operating system security and isolation](os-and-isolation.md), [Network hardening and vulnerability management](network-and-vuln-management.md), [Enclaves and attestation](enclaves-and-attestation.md), [Platform and firmware security](platform-and-firmware.md), [Security glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [1. OWASP Top 10 and API Top 10](#1-owasp-top-10-and-api-top-10)
- [2. Same-origin policy and CORS](#2-same-origin-policy-and-cors)
- [3. Cross-site scripting and Content Security Policy](#3-cross-site-scripting-and-content-security-policy)
- [4. Cross-site request forgery](#4-cross-site-request-forgery)
- [5. Server-side request forgery](#5-server-side-request-forgery)
- [6. Authorization models and object checks](#6-authorization-models-and-object-checks)
- [7. Checklist](#7-checklist)
- [References](#references)

</details>

## 1. OWASP Top 10 and API Top 10

Use the OWASP lists to organize common web and API failures rather than treating them as a compliance checkbox:

- **OWASP Top 10:2025** updates the web risk list (compared with 2021) and folds Server-Side Request Forgery into Broken Access Control (`A01:2025`) [[422]](#ref-422).
- **OWASP API Security Top 10 (2023)** focuses on API-specific gaps, starting with Broken Object Level Authorization (`API1`), Broken Authentication (`API2`), Broken Object Property Level Authorization (`API3`), Unrestricted Resource Consumption (`API4`), Broken Function Level Authorization (`API5`), and Server-Side Request Forgery (`API7`) [[423]](#ref-423).

See [Secure protocols and PKI](protocols-and-pki.md#6-authentication-and-authorization-protocols) for OAuth 2.0 (RFC 9700), OpenID Connect, JWT validation, and WebAuthn.

## 2. Same-origin policy and CORS

An *origin* is the tuple of scheme, host, and port. The browser's *same-origin policy* restricts scripts running in one origin from reading responses from another origin [[424]](#ref-424).

Cross-Origin Resource Sharing (CORS) selectively relaxes that restriction via server response headers [[424]](#ref-424):

- Non-simple requests trigger an `OPTIONS` preflight check before the browser sends the actual request.
- Never reflect an arbitrary `Origin` header into `Access-Control-Allow-Origin`.
- Credentialed cross-origin requests (`Access-Control-Allow-Credentials: true`) require an explicit origin; browsers forbid pairing `Access-Control-Allow-Origin: *` with credentials [[424]](#ref-424).
- CORS controls **browser reads**, not server-to-server requests or CSRF state changes. Authenticate and authorize every API call on the server.

## 3. Cross-site scripting and Content Security Policy

Cross-site scripting (XSS) happens when untrusted input executes as script in a user's browser. Primary defense is **context-aware output encoding** (HTML body, HTML attribute, JavaScript string, URL parameter) and safe DOM APIs rather than ad-hoc regex stripping [[426]](#ref-426).

Content Security Policy (CSP Level 3) provides defense in depth by telling the browser which script and resource origins are permitted [[425]](#ref-425). Use strict `script-src` rules with cryptographic nonces or hashes instead of `'unsafe-inline'`, and assume an application still needs proper encoding if an attacker injects into an allowed script source [[425]](#ref-425) [[426]](#ref-426).

## 4. Cross-site request forgery

Cross-site request forgery (CSRF) tricks an authenticated browser into sending a state-changing request to a site where the user already holds ambient credentials (typically cookies) [[427]](#ref-427).

- Set `SameSite=Strict` or `SameSite=Lax` on session cookies (`Strict` withholds cookies on all cross-site requests; `Lax` permits top-level safe navigations) along with `Secure` and `HttpOnly` [[427]](#ref-427).
- Validate anti-CSRF tokens (such as synchronizer tokens bound to the session or explicit request headers) on every state-changing operation that relies on cookies [[427]](#ref-427).
- APIs authenticated solely with bearer headers (`Authorization` or `X-Auth-Token`) are not automatically sent by the browser, though cookie-backed web UIs remain vulnerable unless protected.

## 5. Server-side request forgery

Server-side request forgery (SSRF) happens when an attacker makes a server fetch a URL or network socket on their behalf, reaching internal control planes or cloud instance metadata (`169.254.169.254` and IPv6 equivalents) [[428]](#ref-428) [[429]](#ref-429).

1. **Prefer an explicit allowlist** of permitted destination hosts and ports instead of parsing and trying to block "bad" URLs [[428]](#ref-428).
2. **Prevent DNS rebinding and parser mismatches.** Resolve the hostname once, validate the resolved IPv4/IPv6 address against private/link-local/loopback ranges, and connect directly to that validated IP address [[428]](#ref-428).
3. **Require IMDSv2 (session-oriented metadata)** or disable metadata access where workloads do not need it [[429]](#ref-429).
4. **Disable HTTP redirects** (or re-validate every redirect target) and block dangerous URL schemes (`file://`, `gopher://`).

## 6. Authorization models and object checks

Authentication proves who called; authorization decides what that caller can access. Pick the model that matches your policy shape [[430]](#ref-430) [[431]](#ref-431):

| Model | How decisions work | Best fit |
|---|---|---|
| **RBAC** (Role-Based Access Control) | Assigns permissions to named roles, and users to roles [[430]](#ref-430) | Coarse service/admin privileges (`Administrator`, `Operator`, `ReadOnly`) |
| **ABAC** (Attribute-Based Access Control) | Evaluates rules over subject, resource, action, and environment attributes (such as tenant ID, clearance, device posture) [[430]](#ref-430) | Multi-tenant SaaS, time/region/device conditions |
| **ReBAC** (Relationship-Based Access Control) | Evaluates user-to-relation-to-object graphs (Zanzibar-style models) [[431]](#ref-431) | Shared documents, folders, org hierarchies, and inherited access |

Regardless of model, check **both** function-level permissions (can this user invoke this endpoint?) and object-level permissions (can this user read or mutate *this exact ID*?) on every request [[423]](#ref-423) [[432]](#ref-432). Using random UUIDs slows enumeration, but it is not authorization [[432]](#ref-432).

## 7. Checklist

- [ ] CORS origins are explicitly allowlisted and never combine `*` with credentials.
- [ ] Outputs are context-encoded, and CSP avoids `'unsafe-inline'`.
- [ ] Cookie-authenticated endpoints enforce `SameSite` flags plus anti-CSRF validation.
- [ ] Outbound fetchers validate resolved IPs against allowlists and block link-local/metadata addresses.
- [ ] Every endpoint checks both caller role/function permission and ownership/relation on the requested object ID.

## References

<a id="ref-422"></a>[422] OWASP, "OWASP Top 10:2025." <https://owasp.org/Top10/2025/>

<a id="ref-423"></a>[423] OWASP, "OWASP API Security Top 10 2023." <https://owasp.org/API-Security/editions/2023/en/0x11-t10/>

<a id="ref-424"></a>[424] MDN Web Docs, "Same-origin policy" and "Cross-Origin Resource Sharing (CORS)." <https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy> and <https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS>

<a id="ref-425"></a>[425] W3C, "Content Security Policy Level 3," and MDN CSP guide. <https://www.w3.org/TR/CSP3/> and <https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP>

<a id="ref-426"></a>[426] OWASP Cheat Sheet Series, "Cross Site Scripting Prevention Cheat Sheet." <https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html>

<a id="ref-427"></a>[427] MDN Web Docs, "Set-Cookie (SameSite)," and OWASP "Cross-Site Request Forgery Prevention Cheat Sheet." <https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie> and <https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html>

<a id="ref-428"></a>[428] OWASP Cheat Sheet Series, "Server Side Request Forgery Prevention Cheat Sheet." <https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html>

<a id="ref-429"></a>[429] AWS EC2 documentation, "Configure the Instance Metadata Service." <https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html>

<a id="ref-430"></a>[430] NIST, "Role Based Access Control (RBAC)" and "Guide to Attribute Based Access Control (ABAC) Definition and Considerations," SP 800-162. <https://csrc.nist.gov/projects/role-based-access-control> and <https://csrc.nist.gov/pubs/sp/800/162/upd2/final>

<a id="ref-431"></a>[431] OpenFGA documentation, "Concepts." <https://openfga.dev/docs/concepts>

<a id="ref-432"></a>[432] OWASP, "API1:2023 Broken Object Level Authorization." <https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization/>
