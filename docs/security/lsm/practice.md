# LSMs in practice

*Last updated: November 29, 2026.*

Learn how to use Linux Security Modules for containers, services, and embedded images, how to roll out policy safely, and what commonly goes wrong.

**Read first:** [Linux Security Modules](README.md) for the framework, then [SELinux](selinux.md) or [AppArmor](apparmor.md) for the policy model your platform uses.

<details markdown="1">
<summary>Contents</summary>

- [1. Start with what your platform ships](#1-start-with-what-your-platform-ships)
- [2. Containers and Kubernetes](#2-containers-and-kubernetes)
- [3. systemd services](#3-systemd-services)
- [4. Roll out policy](#4-roll-out-policy)
- [5. Collect and ship denials](#5-collect-and-ship-denials)
    - [5.1 Configure kernel and userspace audit](#51-configure-kernel-and-userspace-audit)
    - [5.2 Verify collection and delivery](#52-verify-collection-and-delivery)
- [6. Layer the controls](#6-layer-the-controls)
- [7. Common failures](#7-common-failures)
- [8. Checklist](#8-checklist)
- [Read next](#read-next)
- [References](#references)

</details>

## 1. Start with what your platform ships

Use the module that your distribution or your product already supports. Switching modules means rewriting policy, tooling, and test automation. See [Linux Security Modules](README.md#5-choose-a-module) for the choice.

For Yocto-based images, the Yocto security manual suggests that you consider and tune a mandatory access control framework such as Smack or SELinux. It points to the `meta-selinux` and `meta-security` layers [[357]](#ref-357).

OpenBMC's `phosphor-base.inc` includes `seccomp` and the generic `security` distro feature. Those settings alone do not show that a particular LSM is active in your image [[356]](#ref-356). Read `/sys/kernel/security/lsm` on a running image to see what is active [[300]](#ref-300).

For an immutable SELinux root, [label the staging tree before packaging](selinux.md#81-label-a-read-only-image-before-deployment) rather than waiting for first boot.

## 2. Containers and Kubernetes

A container combines several controls. LSMs add one layer.

| **Control** | **What it contributes** |
|----|----|
| Seccomp | Filters system calls. Docker's default profile is an allowlist that blocks selected calls, including some associated with container breakout. Seccomp is not an LSM [[353]](#ref-353) |
| AppArmor | Docker normally generates and applies `docker-default`. A privileged container without an explicit profile uses `unconfined` [[333]](#ref-333) |
| SELinux | Podman and the container runtime assign labels and categories. `label=disable` turns the separation off [[324]](#ref-324) |
| Kubernetes security context | `seLinuxOptions` assigns labels. `seccompProfile` selects a runtime, local, or unconfined profile. `appArmorProfile` selects the AppArmor profile [[350]](#ref-350) |

Kubernetes Pod Security Standards state minimum settings. The Baseline level restricts SELinux types, forbids custom SELinux users and roles, and disallows explicitly unconfined AppArmor and seccomp profiles. The Restricted level also requires an explicit seccomp profile [[351]](#ref-351).

Use the runtime default profile as the starting point. In Kubernetes, set `appArmorProfile.type: RuntimeDefault` explicitly when AppArmor confinement is required: omission can run a pod without AppArmor on an unsupported node, while an explicit request is rejected there [[350]](#ref-350). See [Kubernetes defaults and node support](apparmor.md#51-kubernetes-defaults-and-node-support) for `Localhost` and node prerequisites.

## 3. systemd services

systemd can set confinement for a unit [[339]](#ref-339):

| **Setting** | **Effect** |
|----|----|
| `SELinuxContext=` | Sets the SELinux context of the service process |
| `AppArmorProfile=` | Selects an AppArmor profile |
| `SmackProcessLabel=` | Sets the Smack label of the process |
| `RestrictFileSystems=` | Restricts the filesystem types that the unit can use. It needs the LSM eBPF hook and the unified cgroup hierarchy, and it may be ignored where they are unavailable |

`ProtectSystem=` uses filesystem namespacing and not an LSM [[339]](#ref-339). Use both kinds of setting. They fail in different ways.

## 4. Roll out policy

Roll out in stages. Do not turn on enforcement for a new policy in one step.

1. **Start in a non-enforcing mode.** Android makes a new domain permissive during development, analyzes the denials, refines the policy, and removes the permissive status after testing [[326]](#ref-326). AppArmor's complain mode and SELinux's permissive mode serve the same purpose. Complain mode still enforces explicit `deny` rules [[331]](#ref-331).
2. **Run realistic tests.** Cover startup, upgrade, error paths, and rare operations. A denial on a rare path appears in production if you do not test it.
3. **Review each rule that you add.** Android's guidance is to review every `audit2allow` suggestion, because one example would have granted write access to kernel memory [[327]](#ref-327).
4. **Try on a small pool first.** Android tests new policy on a device pool before wide release [[327]](#ref-327).
5. **Enforce, then watch.** Keep collecting denials after you turn enforcement on.

Keep policy in version control, and run the policy tests in your build. The sources for this page do not prescribe this practice. It is the same discipline that you apply to code.

## 5. Collect and ship denials

The kernel audit subsystem produces records; `auditd` receives them in userspace and can write them locally or pass them to a dispatcher plugin. A denial stored only on a compromised device can be erased. Send records to a protected collector; the Linux Audit remote plugin is one option [[355]](#ref-355) [[410]](#ref-410).

### 5.1 Configure kernel and userspace audit

Build the kernel with `CONFIG_AUDIT=y`, enable the platform's `auditd` service, and use the kernel boot argument `audit=1` when you need audit enabled before the daemon starts. With `audit=0`, userspace cannot enable auditing until the next boot. `audit_backlog_limit=` sets the kernel's boot-time queue limit; size it for expected bursts [[409]](#ref-409) [[416]](#ref-416).

If logging locally, use a writable partition and set retention in `/etc/audit/auditd.conf`. For example, on a test image with a writable `/var/log/audit` [[410]](#ref-410):

```ini
write_logs = yes
log_file = /var/log/audit/audit.log
max_log_file = 16
max_log_file_action = rotate
num_logs = 5
```

Budget storage for rotation or a forwarding queue, configure low-space and full-disk behavior, and use an authenticated protected transport to the collector. Set the retention and failure behavior for the device's availability and audit requirements [[355]](#ref-355) [[410]](#ref-410).

### 5.2 Verify collection and delivery

From a test workload in enforcing mode, cause a known, harmless denial. Use `sudo auditctl -s` to check the daemon PID, backlog, and lost-record count. For SELinux Access Vector Cache (AVC) records, use `sudo ausearch -m AVC,USER_AVC -ts recent`; on Android, use `dmesg` and `logcat`. For AppArmor, look for `apparmor="DENIED"` in the audit or kernel log [[327]](#ref-327) [[332]](#ref-332) [[411]](#ref-411) [[412]](#ref-412).

Confirm the same event arrived at the collector. Repeat after reboot, and monitor for dropped records and forwarding outages.

Alert on a new denial from a service that was quiet. It is either a gap in policy or a sign that the program is doing something new.

## 6. Layer the controls

ChromeOS guidance layers sandboxing controls. It describes seccomp plus Landlock, or an enforcing SELinux domain, for confining a service [[354]](#ref-354). Compare the roles:

- Namespaces and cgroups give a process its own view and limits. See [Operating system security and isolation](../os-and-isolation.md).
- Seccomp narrows the system calls that a process can make.
- An LSM limits which objects the process can touch, even for a call that seccomp allows.

## 7. Common failures

- **A service expected to be confined runs without AppArmor.** A privileged Docker container without an explicit profile uses `unconfined` [[333]](#ref-333). A Kubernetes pod that omits the AppArmor field can be admitted without AppArmor on a node where it is disabled [[350]](#ref-350).
- **Separation turned off.** Podman's `label=disable` removes SELinux label separation for a container [[324]](#ref-324).
- **Blind rule generation.** Installing `audit2allow` output without review can grant dangerous access [[327]](#ref-327).
- **A permissive domain that ships.** Remove permissive status before release [[326]](#ref-326).
- **A kernel flaw in the LSM.** In March 2026, Qualys described nine AppArmor vulnerabilities, including flaws used for local root escalation on tested systems [[336]](#ref-336). Patch the kernel.

## 8. Checklist

- [ ] You know which LSMs are active on each image (`/sys/kernel/security/lsm`).
- [ ] New policy goes through a non-enforcing stage, and no domain ships permissive.
- [ ] Every generated rule has a reviewer.
- [ ] Containers use a runtime default or a reviewed profile, and your cluster enforces at least the Baseline standard.
- [ ] Services combine an LSM setting with systemd sandboxing settings.
- [ ] Denials leave the device, and someone watches for new ones.
- [ ] The kernel is patched on a schedule.

## Read next

Try the [SELinux relabel example](selinux.md#61-worked-example-content-outside-the-default-web-root) or the [AppArmor profile example](apparmor.md#41-worked-example-allow-one-file) on a test host, then verify the denial arrives at your collector.

## References

<a id="ref-300"></a>[300] Linux kernel documentation, "Linux Security Module Usage." <https://docs.kernel.org/admin-guide/LSM/index.html>

<a id="ref-324"></a>[324] Podman project, `--security-opt` documentation. <https://github.com/containers/podman/blob/main/docs/source/markdown/options/security-opt.md>

<a id="ref-326"></a>[326] Android Open Source Project, "Customize SELinux." <https://source.android.com/docs/security/features/selinux/customize>

<a id="ref-327"></a>[327] Android Open Source Project, "Validate SELinux." <https://source.android.com/docs/security/features/selinux/validate>

<a id="ref-331"></a>[331] Debian Wiki, "AppArmor: how to use." <https://wiki.debian.org/AppArmor/HowToUse>

<a id="ref-332"></a>[332] Ubuntu Server documentation, "AppArmor." <https://documentation.ubuntu.com/server/how-to/security/apparmor/>

<a id="ref-333"></a>[333] Docker documentation, "AppArmor security profiles for Docker." <https://docs.docker.com/engine/security/apparmor/>

<a id="ref-336"></a>[336] Qualys, "CrackArmor: AppArmor vulnerabilities," advisory, March 10, 2026. <https://cdn2.qualys.com/advisory/2026/03/10/crack-armor.txt>

<a id="ref-339"></a>[339] systemd, "systemd.exec(5)." <https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html>

<a id="ref-350"></a>[350] Kubernetes documentation, "Configure a Security Context for a Pod or Container." <https://kubernetes.io/docs/tasks/configure-pod-container/security-context/>

<a id="ref-351"></a>[351] Kubernetes documentation, "Pod Security Standards." <https://kubernetes.io/docs/concepts/security/pod-security-standards/>

<a id="ref-353"></a>[353] Docker documentation, "Seccomp security profiles for Docker." <https://docs.docker.com/engine/security/seccomp/>

<a id="ref-354"></a>[354] Chromium OS developer library, "Sandboxing." <https://www.chromium.org/chromium-os/developer-library/guides/development/sandboxing/>

<a id="ref-355"></a>[355] Linux audit project, "audisp-remote(8)." <https://github.com/linux-audit/audit-userspace/blob/master/audisp/plugins/remote/audisp-remote.8>

<a id="ref-356"></a>[356] OpenBMC, "phosphor-base.inc" (meta-phosphor distro features). <https://github.com/openbmc/openbmc/blob/master/meta-phosphor/conf/distro/include/phosphor-base.inc>

<a id="ref-357"></a>[357] Yocto Project, "Making Images More Secure." <https://docs.yoctoproject.org/dev/security-manual/securing-images.html>

<a id="ref-409"></a>[409] Linux kernel documentation, kernel parameters `audit=` and `audit_backlog_limit=`. <https://docs.kernel.org/admin-guide/kernel-parameters.html>

<a id="ref-410"></a>[410] Linux Audit project, `auditd.conf(5)` source. <https://github.com/linux-audit/audit-userspace/blob/master/docs/auditd.conf.5>

<a id="ref-411"></a>[411] Linux Audit project, `auditctl(8)` source. <https://github.com/linux-audit/audit-userspace/blob/master/docs/auditctl.8>

<a id="ref-412"></a>[412] Linux Audit project, `ausearch(8)` source. <https://github.com/linux-audit/audit-userspace/blob/master/docs/ausearch.8>

<a id="ref-416"></a>[416] Linux kernel source, `CONFIG_AUDIT` and `CONFIG_AUDITSYSCALL`. <https://github.com/torvalds/linux/blob/master/init/Kconfig>
