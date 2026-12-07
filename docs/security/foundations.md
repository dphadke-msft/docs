# Security foundations

*Last updated: November 28, 2026.*

Learn the vocabulary, the design principles, and the threat-modeling method that every other page in this section uses.

Related pages: [Applied cryptography](cryptography.md), [Cryptography libraries and the kernel crypto framework](crypto-stacks.md), [Cryptography performance](crypto-performance.md), [Secure protocols and PKI](protocols-and-pki.md), [Web and API security](web-and-api-security.md), [Application security and software supply chain](software-supply-chain.md), [Operating system security and isolation](os-and-isolation.md), [Network hardening and vulnerability management](network-and-vuln-management.md), [Enclaves and attestation](enclaves-and-attestation.md), [Platform and firmware security](platform-and-firmware.md), [Security glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [1. Terms you will use](#1-terms-you-will-use)
  - [1.1 Asset, threat, vulnerability, and risk](#11-asset-threat-vulnerability-and-risk)
  - [1.2 Security properties](#12-security-properties)
  - [1.3 Trust boundaries and attack surface](#13-trust-boundaries-and-attack-surface)
- [2. Threat modeling](#2-threat-modeling)
  - [2.1 Four questions](#21-four-questions)
  - [2.2 A worked example](#22-a-worked-example)
  - [2.3 STRIDE](#23-stride)
- [3. Design principles](#3-design-principles)
- [4. Defense in depth and zero trust](#4-defense-in-depth-and-zero-trust)
- [5. Controls over time](#5-controls-over-time)
- [References](#references)

</details>

## 1. Terms you will use

### 1.1 Asset, threat, vulnerability, and risk

An *asset* is anything you need to protect: data, a signing key, a service, or the availability of a machine. The other three terms describe what can happen to it.

- A *threat* is any circumstance or event with the potential to adversely affect an organization or others through an information system [[1]](#ref-1).
- A *vulnerability* is a weakness that a threat source could exploit or trigger [[1]](#ref-1).
- *Risk* reflects two things: the adverse impact of an event and the likelihood that it occurs [[1]](#ref-1).

You cannot remove threats. You reduce risk by lowering the likelihood of an event, by lowering its impact, or both. A firmware update key stored on a shared laptop has a high likelihood of theft and a severe impact. Moving it into a hardware security module lowers the likelihood. Limiting what that key can sign lowers the impact.

### 1.2 Security properties

Security goals are properties of the system. Each property answers a question, and each can fail on its own.

| **Property** | **Question it answers** | **Example of failure** |
|----|----|----|
| Confidentiality | Who may read this? | A backup is readable by anyone who finds it |
| Integrity | Has this been changed? | An attacker edits a configuration file in transit |
| Availability | Can authorized users reach it when needed? | A flood of requests exhausts a service |
| Authentication | Who is making this request? | A client presents a stolen session token |
| Authorization | Is this identity allowed to do this? | An ordinary account calls an admin function |
| Non-repudiation | Can the actor deny doing it? | An action leaves no reliable record |

Confidentiality, integrity, and availability are the classic triad. NIST defines confidentiality as preserving authorized restrictions on information access and disclosure. It defines integrity as guarding against improper modification or destruction, and availability as ensuring timely and reliable access [[2]](#ref-2). NIST's definition of integrity also covers authenticity and non-repudiation [[2]](#ref-2).

### 1.3 Trust boundaries and attack surface

A *trust boundary* is the line where data moves from a zone of lower trust to a zone of higher trust, or the reverse [[8]](#ref-8). Input that crosses a boundary needs checking. A call from the internet into your service crosses one. So does a call from your service into a plug-in that you did not write.

The *attack surface* is the set of places where an attacker can send input or observe behavior. In this section, it includes network ports, files that the system parses, command-line arguments, and management interfaces. A smaller surface means fewer places to defend.

## 2. Threat modeling

### 2.1 Four questions

*Threat modeling* is a structured way to find security problems before an attacker does. The Threat Modeling Manifesto frames it as four questions [[4]](#ref-4):

1. What are we working on?
2. What can go wrong?
3. What are we going to do about it?
4. Did we do a good enough job?

Answer the first question with a *data-flow diagram*. It shows the processes, the data stores, the external parties, the flows between them, and the trust boundaries [[8]](#ref-8). Answer the second with a checklist of threat types, such as STRIDE in section [2.3](#23-stride). Answer the third by choosing a control for each threat. Answer the fourth by testing the controls and by repeating the exercise when the design changes.

### 2.2 A worked example

Consider a management service that accepts requests from administrators and changes the settings of a server. This diagram answers the first question.

```mermaid
flowchart LR
    subgraph U["Untrusted: management network"]
        A["Administrator client"]
    end
    subgraph S["Trusted: management controller"]
        direction TB
        W["Management service"]
        D[("Configuration store")]
        F["Firmware and hardware control"]
    end
    A -->|"request over the network"| W
    W --> D
    W --> F
```

Two flows cross the trust boundary: the request from the administrator, and the response. Every threat that begins at the client reaches the service through those flows, so they are the first place to look.

### 2.3 STRIDE

*STRIDE* is a checklist of six threat categories. Each category violates one security property [[5]](#ref-5). Apply it to each flow, store, and process in the diagram.

| **Category** | **Property violated** | **Threat in the example** | **Control** |
|----|----|----|----|
| Spoofing | Authentication | A client pretends to be an administrator | Authenticate every request. Prefer mutual TLS or signed tokens |
| Tampering | Integrity | A request is changed in transit | Encrypt and authenticate the channel |
| Repudiation | Non-repudiation | An administrator denies a change | Write a tamper-evident audit log of who did what |
| Information disclosure | Confidentiality | Secrets appear in an error message | Return generic errors. Keep secrets out of logs |
| Denial of service | Availability | A client sends requests until the service stops | Rate-limit and bound resource use |
| Elevation of privilege | Authorization | A read-only account changes settings | Check authorization on every request |

For each row, ask what happens if the control fails. That question leads to the next layer, which is the topic of section [4](#4-defense-in-depth-and-zero-trust).

## 3. Design principles

In 1975, Saltzer and Schroeder listed eight design principles for protection mechanisms [[3]](#ref-3). They are still the best short checklist for a design review.

| **Principle** | **Meaning** | **In practice** |
|----|----|----|
| Economy of mechanism | Keep the design simple and small | Use one well-reviewed TLS library, not three |
| Fail-safe defaults | Base access on permission, not exclusion | A new account starts with no permissions |
| Complete mediation | Check every access to every object | Authorize every request, not only the login |
| Open design | The design should not be secret | Rely on keys, not on a hidden algorithm |
| Separation of privilege | Require two or more conditions where feasible | Require two approvals to release a signing key |
| Least privilege | Give only the privileges needed for the work | A log reader cannot write configuration |
| Least common mechanism | Minimize what users share | Do not share one credential across tenants |
| Psychological acceptability | Make protection easy to use | Make the secure option the default |

The paper also discusses *work factor*, the effort an attacker must spend, and *compromise recording*, the value of evidence that a compromise occurred. It treats both as principles that apply imperfectly to computer systems [[3]](#ref-3).

## 4. Defense in depth and zero trust

*Defense in depth* is a strategy that integrates people, technology, and operations to establish variable barriers across multiple layers [[9]](#ref-9). Assume that any one control can fail, and make sure that a failure of one does not expose the asset.

For the management service, the layers might be a network filter, authentication, authorization, input validation, a sandbox around the parser, and monitoring. An attacker who gets past the network filter still faces the rest.

*Zero trust* answers a different problem: the network position of a client says little about whether to trust it. NIST describes it as concepts for per-request, least-privilege access decisions that assume the network is already compromised [[6]](#ref-6). Its tenets include these [[6]](#ref-6):

- All communication is secured regardless of network location.
- Access to a resource is granted on a per-session basis.
- Access is determined by dynamic policy that can use identity, application, and asset attributes.
- No asset is inherently trusted. The owner monitors the integrity and security posture of its assets.
- Authentication and authorization happen before access, and they are reevaluated continuously.

The two ideas combine. Defense in depth adds layers. Zero trust removes the layer that says "inside the network means trusted."

MITRE ATT&CK is a public knowledge base of adversary tactics and techniques based on real-world observations [[7]](#ref-7). Use it to check that your layers cover the techniques that attackers actually use.

## 5. Controls over time

A control is not done when you deploy it. The NIST Cybersecurity Framework 2.0 groups security work into six concurrent and continuous functions [[10]](#ref-10).

| **Function** | **Question** | **Example** |
|----|----|----|
| Govern | Who decides the risk policy? | A named owner approves the threat model |
| Identify | What do we have, and what can hurt it? | An asset inventory and a threat model |
| Protect | How do we prevent harm? | Authentication, encryption, and patching |
| Detect | How do we notice an attack? | Audit logs and alerts on failed authentication |
| Respond | What do we do when it happens? | A runbook that revokes a key and isolates a machine |
| Recover | How do we return to normal? | Tested backups and a signed-image rollback |

The functions run at the same time. A team that only protects has no plan for the day a control fails.

## References

<a id="ref-1"></a>[1] NIST, Computer Security Resource Center glossary entries "threat," "vulnerability," and "risk." <https://csrc.nist.gov/glossary/term/threat>, <https://csrc.nist.gov/glossary/term/vulnerability>, and <https://csrc.nist.gov/glossary/term/risk>

<a id="ref-2"></a>[2] NIST, Computer Security Resource Center glossary entries "confidentiality," "integrity," and "availability." <https://csrc.nist.gov/glossary/term/confidentiality>, <https://csrc.nist.gov/glossary/term/integrity>, and <https://csrc.nist.gov/glossary/term/availability>

<a id="ref-3"></a>[3] Saltzer and Schroeder, "The Protection of Information in Computer Systems," Proceedings of the IEEE, 1975. <https://www.mit.edu/~Saltzer/publications/protection/Basic.html>

<a id="ref-4"></a>[4] "Threat Modeling Manifesto." <https://www.threatmodelingmanifesto.org/>

<a id="ref-5"></a>[5] Microsoft Learn, "Use threat modeling during application design" (STRIDE threats and the properties they violate). <https://learn.microsoft.com/en-us/azure/security/fundamentals/paas-deployments#use-threat-modeling-during-application-design>

<a id="ref-6"></a>[6] NIST, "Zero Trust Architecture," SP 800-207, 2020. <https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-207.pdf>

<a id="ref-7"></a>[7] MITRE, "ATT&CK." <https://attack.mitre.org/>

<a id="ref-8"></a>[8] OWASP, "Threat Modeling Cheat Sheet" and the OWASP DevSecOps Guideline on threat modeling (data-flow diagrams and trust boundaries). <https://cheatsheetseries.owasp.org/cheatsheets/Threat_Modeling_Cheat_Sheet.html> and <https://owasp.github.io/DevSecOpsGuideline/2-Process/2-1-Design/2-1-1-Threat-modeling/>

<a id="ref-9"></a>[9] NIST, Computer Security Resource Center glossary entry "defense in depth." <https://csrc.nist.gov/glossary/term/defense_in_depth>

<a id="ref-10"></a>[10] NIST, "Cybersecurity Framework" frequently asked questions (CSF 2.0 functions). <https://www.nist.gov/cyberframework/faqs>
