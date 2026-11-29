# LSMs in practice

*Last updated: November 29, 2026.*

Learn how to use Linux Security Modules for containers, services, and embedded images, how to roll out policy safely, and what commonly goes wrong.

Related pages: [Linux Security Modules](README.md), [SELinux](selinux.md), [AppArmor](apparmor.md), [Other modules](other-modules.md), [Operating system security and isolation](../os-and-isolation.md).

<details markdown="1">
<summary>Contents</summary>

- [1. Start with what your platform ships](#1-start-with-what-your-platform-ships)
- [2. Containers and Kubernetes](#2-containers-and-kubernetes)
- [3. systemd services](#3-systemd-services)
- [4. Roll out policy](#4-roll-out-policy)
- [5. Collect and ship denials](#5-collect-and-ship-denials)
- [6. Layer the controls](#6-layer-the-controls)
- [7. Common failures](#7-common-failures)
- [8. Checklist](#8-checklist)
- [References](#references)

</details>

## 1. Start with what your platform ships

Use the module that your distribution or your product already supports. Switching modules means rewriting policy, tooling, and test automation. See [Linux Security Modules](README.md#5-choose-a-module) for the choice.

For Yocto-based images, the Yocto security manual suggests that you consider and tune a mandatory access control framework such as Smack or SELinux. It points to the `meta-selinux` and `meta-security` layers [[357]](#ref-357).

OpenBMC's `phosphor-base.inc` includes `seccomp` and the generic `security` distro feature. Those settings alone do not show that a particular LSM is active in your image [[356]](#ref-356). Read `/sys/kernel/security/lsm` on a running image to see what is active [[300]](#ref-300).

## 2. Containers and Kubernetes

A container combines several controls. LSMs add one layer.

| **Control** | **What it contributes** |
|----|----|
| Seccomp | Filters system calls. Docker's default profile is an allowlist that blocks selected calls, including some associated with container breakout. Seccomp is not an LSM [[353]](#ref-353) |
| AppArmor | Docker normally generates and applies `docker-default`. A privileged container without an explicit profile uses `unconfined` [[333]](#ref-333) |
| SELinux | Podman and the container runtime assign labels and categories. `label=disable` turns the separation off [[324]](#ref-324) |
| Kubernetes security context | `seLinuxOptions` assigns labels. `seccompProfile` selects a runtime, local, or unconfined profile. `appArmorProfile` selects the AppArmor profile [[350]](#ref-350) |

Kubernetes Pod Security Standards state minimum settings. The Baseline level restricts SELinux types, forbids custom SELinux users and roles, and disallows explicitly unconfined AppArmor and seccomp profiles. The Restricted level also requires an explicit seccomp profile [[351]](#ref-351).

Use the runtime default profile as the starting point. Replace it with a custom profile only when a workload needs something the default blocks, and test the custom profile as you would any policy.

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

A denial that stays on a device that an attacker controls can be erased. Send audit records off the device. The Linux audit dispatcher has a remote plugin that sends events to an aggregation server [[355]](#ref-355). On Android, denial events go to `dmesg` and `logcat`, where AVC messages can be searched and analyzed [[327]](#ref-327).

Alert on a new denial from a service that was quiet. It is either a gap in policy or a sign that the program is doing something new.

## 6. Layer the controls

ChromeOS guidance layers sandboxing controls. It describes seccomp plus Landlock, or an enforcing SELinux domain, for confining a service [[354]](#ref-354). Compare the roles:

- Namespaces and cgroups give a process its own view and limits. See [Operating system security and isolation](../os-and-isolation.md).
- Seccomp narrows the system calls that a process can make.
- An LSM limits which objects the process can touch, even for a call that seccomp allows.

## 7. Common failures

- **A confined service that runs unconfined.** A privileged Docker container without an explicit profile uses `unconfined` [[333]](#ref-333). A Kubernetes pod that omits the AppArmor field can be admitted without confinement [[350]](#ref-350).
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

## References

<a id="ref-300"></a>[300] Linux kernel documentation, "Linux Security Module Usage." <https://docs.kernel.org/admin-guide/LSM/index.html>

<a id="ref-324"></a>[324] Podman documentation, "--security-opt." <https://docs.podman.io/en/v4.4/_sources/markdown/options/security-opt.md.txt>

<a id="ref-326"></a>[326] Android Open Source Project, "Customize SELinux." <https://source.android.com/docs/security/features/selinux/customize>

<a id="ref-327"></a>[327] Android Open Source Project, "Validate SELinux." <https://source.android.com/docs/security/features/selinux/validate>

<a id="ref-331"></a>[331] Debian Wiki, "AppArmor: how to use." <https://wiki.debian.org/AppArmor/HowToUse>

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
