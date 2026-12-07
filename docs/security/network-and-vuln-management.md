# Network hardening and vulnerability management

*Last updated: December 7, 2026.*

Learn how to lock down host network exposure safely, choose between VPN transports, and triage vulnerabilities and incidents by real exploitability.

Related pages: [Security foundations](foundations.md), [Applied cryptography](cryptography.md), [Cryptography libraries and the kernel crypto framework](crypto-stacks.md), [Cryptography performance](crypto-performance.md), [Secure protocols and PKI](protocols-and-pki.md), [Web and API security](web-and-api-security.md), [Application security and software supply chain](software-supply-chain.md), [Operating system security and isolation](os-and-isolation.md), [Enclaves and attestation](enclaves-and-attestation.md), [Platform and firmware security](platform-and-firmware.md), [Security glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [1. Host firewalls with nftables](#1-host-firewalls-with-nftables)
- [2. Encrypted links: WireGuard versus IPsec](#2-encrypted-links-wireguard-versus-ipsec)
- [3. OpenSSH daemon hardening](#3-openssh-daemon-hardening)
- [4. Vulnerability triage: CVE, CWE, CVSS, EPSS, and KEV](#4-vulnerability-triage-cve-cwe-cvss-epss-and-kev)
- [5. Incident response lifecycle](#5-incident-response-lifecycle)
- [6. Checklist](#6-checklist)
- [References](#references)

</details>

## 1. Host firewalls with nftables

Even inside an isolated subnet or VPC, run a host firewall (`nftables`) to limit lateral movement [[448]](#ref-448). Attach base chains to Netfilter hooks (`input`, `forward`, `output`) with a default-drop policy on `input` and `forward`, explicitly accept `ct state established,related` traffic and loopback, and permit only required ports and source CIDRs [[448]](#ref-448).

Apply rule changes atomically with `nft -f` (preceded by an explicit flush in the same file when replacing a table) [[448]](#ref-448). Before loading new firewall rules on a remote host, schedule an automatic rollback timer (for example, `systemd-run --on-active=60s ...`) that restores the previous ruleset if you lose connectivity; verify a fresh login session, then cancel the timer [[448]](#ref-448) [[449]](#ref-449).

## 2. Encrypted links: WireGuard versus IPsec

Use TLS/mTLS for application RPCs (see [Secure protocols and PKI](protocols-and-pki.md)). When you need network-layer tunnels between hosts, racks, or sites:

| Criterion | WireGuard | IPsec (IKEv2) |
|---|---|---|
| Cryptography & handshake | Opinionated single suite (`Noise_IKpsk2_25519_ChaChaPoly_BLAKE2s`), UDP transport, Linux in-kernel implementation [[450]](#ref-450) | Negotiated suites via IKEv2 (RFC 7296) [[451]](#ref-451) managing kernel ESP security associations |
| Routing & key mapping | Cryptokey Routing ties peer public keys directly to allowed IP prefixes [[450]](#ref-450) | Separate SPD/SAD policies and X.509/PSK negotiation |
| Hardware & compliance fit | Simple, small code footprint for Linux-to-Linux tunnels | Broad legacy router support and NIC inline crypto/packet offload ([crypto performance](crypto-performance.md#6-accelerators-and-offload)) |

## 3. OpenSSH daemon hardening

Use [OpenSSH user and host certificates](protocols-and-pki.md#5-ssh) instead of distributing static `authorized_keys` files, and tighten `sshd_config` explicitly [[452]](#ref-452):

- Set `PermitRootLogin no` (or `prohibit-password` only where strictly required for automated recovery), and restrict logins with `AllowUsers` or `AllowGroups` [[452]](#ref-452).
- Disable **both** `PasswordAuthentication no` and `KbdInteractiveAuthentication no` (plus PAM password prompts if not needed); setting `PasswordAuthentication no` alone does not turn off keyboard-interactive authentication [[452]](#ref-452).
- Restrict tunneling (`AllowTcpForwarding no`, or `PermitOpen host:port`), noting that disabling SSH port forwarding does not prevent an interactive shell user from running their own network forwarders unless the shell itself is restricted [[452]](#ref-452).

## 4. Vulnerability triage: CVE, CWE, CVSS, EPSS, and KEV

A vulnerability feed lists thousands of entries; prioritize by real exposure rather than raw severity alone:

| Identifier / signal | What it tells you | How to use it |
|---|---|---|
| **CVE** and **CWE** | CVE catalogs unique disclosed vulnerabilities; CWE classifies the underlying weakness pattern (buffer overflow, SSRF, path traversal) [[453]](#ref-453) | Use CVE to track exact patched versions and CWE to prevent repeat bugs across your codebase |
| **CVSS v4.0** | Standardized technical severity across Base, Threat, Environmental, and Supplemental metric groups [[454]](#ref-454) | Use as one input alongside asset exposure and compensating controls; CVSS is **not** risk by itself [[454]](#ref-454) |
| **EPSS** | Estimates the probability that a published CVE will be exploited in the wild within the next 30 days [[455]](#ref-455) | Focus scarce patch capacity on reachable bugs with high exploit probability |
| **CISA KEV** | Catalog of vulnerabilities confirmed to be actively exploited in the wild [[456]](#ref-456) | Treat applicable KEV entries on exposed or privileged systems as immediate remediation priorities |

## 5. Incident response lifecycle

Follow NIST SP 800-61 Rev. 3 to connect incident response directly to continuous risk management (CSF 2.0) [[457]](#ref-457):

1. **Prepare before an event.** Keep an accurate asset/SBOM inventory, centralized off-host logs, pre-tested backup/recovery paths, and defined escalation contacts.
2. **Detect and analyze.** Correlate host, network, application, and [BMC/firmware logs](platform-and-firmware.md#6-hardening-the-bmc) from immutable off-host stores.
3. **Contain without destroying evidence.** Isolate compromised nodes/identities and capture volatile state/dumps before rebooting or wiping.
4. **Eradicate and recover.** Patch the root cause, **revoke and rotate every exposed credential, key, and session**, re-attest hardware, and verify clean telemetry before rejoining production.
5. **Feed back lessons.** Turn incident gaps into automated regression checks, detection rules, and architecture changes [[457]](#ref-457).

## 6. Checklist

- [ ] Every host enforces a default-drop `nftables` policy tested with an atomic rollback timer.
- [ ] `sshd_config` disables root password logins and turns off both `PasswordAuthentication` and `KbdInteractiveAuthentication`.
- [ ] Vulnerability SLAs combine CVSS v4.0 context, EPSS exploitation likelihood, and CISA KEV status against actual SBOM inventory.
- [ ] Playbooks cover credential/key revocation, off-host log preservation, and re-attestation before returning hosts to service.

## References

<a id="ref-448"></a>[448] Netfilter / nftables wiki, "Configuring chains," "Simple ruleset for a server," and "Atomic rule replacement." <https://wiki.nftables.org/wiki-nftables/index.php/Configuring_chains>, <https://wiki.nftables.org/wiki-nftables/index.php/Simple_ruleset_for_a_server>, and <https://wiki.nftables.org/wiki-nftables/index.php/Atomic_rule_replacement>

<a id="ref-449"></a>[449] systemd documentation, "systemd-run(1)." <https://www.freedesktop.org/software/systemd/man/latest/systemd-run.html>

<a id="ref-450"></a>[450] WireGuard, "Protocol & Cryptography." <https://www.wireguard.com/protocol/>

<a id="ref-451"></a>[451] IETF, "Internet Key Exchange Protocol Version 2 (IKEv2)," RFC 7296. <https://www.rfc-editor.org/rfc/rfc7296.html>

<a id="ref-452"></a>[452] OpenBSD, "sshd_config(5)." <https://man.openbsd.org/sshd_config.5>

<a id="ref-453"></a>[453] CVE Project (`cvelistV5`) and MITRE CWE, "About CWE." <https://github.com/CVEProject/cvelistV5> and <https://cwe.mitre.org/about/index.html>

<a id="ref-454"></a>[454] FIRST, "Common Vulnerability Scoring System version 4.0 Specification." <https://www.first.org/cvss/v4.0/specification-document>

<a id="ref-455"></a>[455] FIRST, "Exploit Prediction Scoring System (EPSS)." <https://www.first.org/epss/>

<a id="ref-456"></a>[456] CISA, "Known Exploited Vulnerabilities (KEV) Catalog." <https://www.cisa.gov/known-exploited-vulnerabilities-catalog>

<a id="ref-457"></a>[457] NIST, "Incident Response Recommendations and Considerations for Cybersecurity Risk Management," SP 800-61 Rev. 3. <https://csrc.nist.gov/pubs/sp/800/61/r3/final>
