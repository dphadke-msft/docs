# Linux Security Modules

*Last updated: November 29, 2026.*

Learn how the Linux Security Module (LSM) framework works, which modules the kernel includes, and how to choose among them.

**Read first:** [Operating system security and isolation](../os-and-isolation.md) for Unix permissions, capabilities, namespaces, and seccomp. This page is the entry point for LSMs.

<details markdown="1">
<summary>Contents</summary>

- [1. What an LSM is](#1-what-an-lsm-is)
- [2. Stacking and ordering](#2-stacking-and-ordering)
    - [2.1 Choose the list at boot](#21-choose-the-list-at-boot)
    - [2.2 Security blobs](#22-security-blobs)
- [3. The modules in the kernel](#3-the-modules-in-the-kernel)
- [4. How denials are logged](#4-how-denials-are-logged)
- [5. Choose a module](#5-choose-a-module)
- [6. What LSMs do not do](#6-what-lsms-do-not-do)
- [Read next](#read-next)
- [References](#references)

</details>

## 1. What an LSM is

The LSM framework is infrastructure. It supplies hooks and a place to keep security attributes. It does not supply a policy. Each module supplies the policy [[301]](#ref-301).

A *hook* is a point in the kernel where it calls an LSM. *Discretionary access control* (DAC) includes Unix ownership and permissions that an owner can change. *Mandatory access control* (MAC) adds policy that the owner cannot override just by changing those permissions. An LSM may implement MAC or another security control.

The kernel calls a hook at a security-relevant point, such as opening a file, creating a socket, or sending a signal. Each active module answers allow or deny. The kernel lists the hooks in `lsm_hook_defs.h` [[305]](#ref-305) and documents them in `security/security.c` [[306]](#ref-306).

An LSM adds checks. It does not remove the existing ones. For file access, the kernel first runs the ordinary permission checks and the device-cgroup check. Then it calls `security_inode_permission()`, which dispatches to the LSM hook [[359]](#ref-359) [[306]](#ref-306). This is the pattern for that path. It is not a promise about the order of every hook.

```mermaid
flowchart LR
    P["Process makes a system call"] --> D["Ordinary checks<br/>permissions and capabilities"]
    D -->|"denied"| X["Request fails"]
    D -->|"allowed"| L["LSM hooks<br/>one answer per active module"]
    L -->|"any module denies"| X
    L -->|"all allow"| OK["Request succeeds"]
```

The kernel documentation page on the framework warns that some of its API descriptions are outdated [[301]](#ref-301). Read the source for the kernel version that you ship.

## 2. Stacking and ordering

You can run more than one module at a time, within limits.

- **Exclusive modules.** SELinux, AppArmor, and Smack each declare themselves exclusive. When one of them is selected, initialization skips a later exclusive module [[304]](#ref-304). At most one of the three is active. See the declarations in [[364]](#ref-364) [[365]](#ref-365) [[366]](#ref-366).
- **TOMOYO.** It is a legacy major module but not exclusive. It can stack with one of the three above when selected in the ordered LSM list. The legacy `security=tomoyo` selector instead excludes other legacy major modules unless `lsm=` overrides it [[304]](#ref-304) [[403]](#ref-403).
- **Capability.** The capability module registers first among the regular modules [[307]](#ref-307). When early Lockdown is configured, it initializes before capability [[304]](#ref-304).
- **Integrity modules.** The Integrity Measurement Architecture (IMA) and the Extended Verification Module (EVM) register last in the order [[347]](#ref-347) [[367]](#ref-367).
- **Everything else.** Modules such as Yama, Landlock, and BPF LSM follow the configured list order [[304]](#ref-304).

Some documentation still describes a simpler "one major module" rule. The current code applies the rule per module, so read it when it matters.

### 2.1 Choose the list at boot

`CONFIG_LSM` sets the ordered list of modules at build time. The `lsm=` boot parameter overrides it. The older `security=` parameter selects a legacy major module and is deprecated. When both are present, `lsm=` takes precedence [[300]](#ref-300) [[304]](#ref-304).

Read `/sys/kernel/security/lsm` to see the active modules in check order [[300]](#ref-300). Before you change `lsm=`, copy that list and edit it. Leaving a module out of `lsm=` normally leaves it inactive. The first-ordered and early modules follow separate rules [[304]](#ref-304).

For the process that is running, `/proc/self/attr/` exposes legacy attribute files. Since Linux 6.8, the system calls `lsm_get_self_attr`, `lsm_set_self_attr`, and `lsm_list_modules` give a module-neutral interface [[303]](#ref-303).

### 2.2 Security blobs

A module keeps its state for an object in a *security blob* that hangs off the object. The kernel has blobs for credentials, files, inodes, IPC objects, messages, and tasks. With stacking, the kernel adds up the size that each module asks for and gives each module its own offset in the shared blob [[304]](#ref-304) [[306]](#ref-306). That is why modules can coexist without overwriting each other's data.

## 3. The modules in the kernel

| **Module** | **What it does** | **Details** |
|----|----|----|
| Capability | Implements the Linux capability checks. Runs first [[307]](#ref-307) | [Operating system security and isolation](../os-and-isolation.md) |
| SELinux | Policy-based mandatory access control, built on labels [[321]](#ref-321) | [SELinux](selinux.md) |
| AppArmor | Task profiles. A task without a profile is unconfined [[329]](#ref-329) | [AppArmor](apparmor.md) |
| Smack | Label-based mandatory access control, designed to be simple [[340]](#ref-340) | [Other modules](other-modules.md) |
| TOMOYO | Name-based mandatory access control [[341]](#ref-341) | [Other modules](other-modules.md) |
| Yama | Extra system-wide protections, such as `ptrace` restrictions [[342]](#ref-342) | [Other modules](other-modules.md) |
| LoadPin | Pins kernel-loaded files, such as modules and firmware, to one filesystem [[343]](#ref-343) | [Other modules](other-modules.md) |
| SafeSetID | Allowlists for UID and GID transitions; older implementations did not restrict supplementary groups [[344]](#ref-344) [[400]](#ref-400) | [Other modules](other-modules.md#4-hardening-modules) |
| Lockdown | Integrity and confidentiality modes that restrict kernel access from user space [[345]](#ref-345) | [Other modules](other-modules.md) |
| Landlock | A process restricts itself and its descendants, without privilege [[337]](#ref-337) | [Other modules](other-modules.md) |
| BPF LSM | eBPF programs attach to LSM hooks for dynamic policy and audit [[338]](#ref-338) | [Other modules](other-modules.md) |
| IPE | Policy-based trust decisions from immutable properties, such as dm-verity protection [[346]](#ref-346) | [Other modules](other-modules.md) |
| IMA and EVM | Measure and appraise file integrity, and protect security attributes. Registered as LSMs and configured under the integrity subsystem [[347]](#ref-347) [[348]](#ref-348) | [Other modules](other-modules.md) |

## 4. How denials are logged

Logging depends on the module and its configuration. There is no single format.

- SELinux writes Access Vector Cache (AVC) records through the audit subsystem. A record shows the source and target contexts, the object class, the requested permissions, and whether the domain was permissive [[317]](#ref-317).
- Landlock logs denials when audit is enabled, and it has controls to suppress them [[337]](#ref-337).
- IPE writes its own access record [[346]](#ref-346).

Collect these records on the device, and send them off the device. See [LSMs in practice](practice.md).

## 5. Choose a module

Your distribution or product usually decides the first choice. Only one of SELinux, AppArmor, and Smack can be active at a time. The questions below help you choose when you can.

| **You need** | **Consider** |
|----|----|
| Strong, label-based policy for the whole system, with container isolation by category | [SELinux](selinux.md) |
| Per-program profiles that match file paths, on a distribution that ships AppArmor | [AppArmor](apparmor.md) |
| An application that confines itself, without privilege or an administrator-written policy | Landlock, in [Other modules](other-modules.md) |
| Custom runtime logic on LSM hooks | BPF LSM, in [Other modules](other-modules.md) |
| Single kernel hardening switches | Yama, LoadPin, Lockdown, or SafeSetID |
| Trust only code from verified media | IPE, or IMA and EVM |

SELinux uses labels, which the policy attaches to inode-associated resources. AppArmor profiles identify resources by path [[352]](#ref-352). SELinux therefore needs file labeling to be right. AppArmor needs the profile paths to be right.

## 6. What LSMs do not do

- **They do not stop kernel bugs.** The SELinux Notebook says that SELinux does not stop kernel vulnerabilities [[309]](#ref-309). AppArmor's own code has had flaws. See [AppArmor](apparmor.md).
- **They are only as good as their policy.** An unconfined process or a permissive domain is not protected.
- **They add no confidentiality for data in use.** See [Enclaves and attestation](../enclaves-and-attestation.md) for that.
- **They do not replace the other controls.** Combine them with the mechanisms in [Operating system security and isolation](../os-and-isolation.md).

## Read next

Choose [SELinux](selinux.md) for label-based policy, [AppArmor](apparmor.md) for per-program profiles, or [Other modules](other-modules.md) for smaller controls. For deployment and logging, go to [LSMs in practice](practice.md).

## References

<a id="ref-300"></a>[300] Linux kernel documentation, "Linux Security Module Usage." <https://docs.kernel.org/admin-guide/LSM/index.html>

<a id="ref-301"></a>[301] Linux kernel documentation, "Linux Security Modules: General Security Hooks for Linux." <https://docs.kernel.org/security/lsm.html>

<a id="ref-303"></a>[303] Linux kernel documentation, "Linux Security Modules (userspace API)," version 6.8. <https://docs.kernel.org/6.8/userspace-api/lsm.html>

<a id="ref-304"></a>[304] Linux kernel source, "security/lsm_init.c" (module ordering, exclusivity, blobs). <https://github.com/torvalds/linux/blob/master/security/lsm_init.c>

<a id="ref-305"></a>[305] Linux kernel source, "include/linux/lsm_hook_defs.h." <https://github.com/torvalds/linux/blob/master/include/linux/lsm_hook_defs.h>

<a id="ref-306"></a>[306] Linux kernel source, "security/security.c." <https://github.com/torvalds/linux/blob/master/security/security.c>

<a id="ref-307"></a>[307] Linux kernel source, "security/commoncap.c" (capability LSM, first in order). <https://github.com/torvalds/linux/blob/master/security/commoncap.c>

<a id="ref-309"></a>[309] SELinux Project, "The SELinux Notebook," "Overview." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/selinux_overview.md>

<a id="ref-317"></a>[317] SELinux Project, "The SELinux Notebook," "Auditing." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/auditing.md>

<a id="ref-321"></a>[321] Linux kernel source, "security/selinux/Kconfig." <https://github.com/torvalds/linux/blob/master/security/selinux/Kconfig>

<a id="ref-329"></a>[329] Linux kernel documentation, "AppArmor." <https://docs.kernel.org/admin-guide/LSM/apparmor.html>

<a id="ref-337"></a>[337] Linux kernel documentation, "Landlock: unprivileged access control." <https://docs.kernel.org/userspace-api/landlock.html>

<a id="ref-338"></a>[338] Linux kernel documentation, "LSM BPF programs." <https://docs.kernel.org/bpf/prog_lsm.html>

<a id="ref-340"></a>[340] Linux kernel documentation, "Smack." <https://docs.kernel.org/admin-guide/LSM/Smack.html>

<a id="ref-341"></a>[341] Linux kernel documentation, "TOMOYO." <https://docs.kernel.org/admin-guide/LSM/tomoyo.html>

<a id="ref-342"></a>[342] Linux kernel documentation, "Yama." <https://docs.kernel.org/admin-guide/LSM/Yama.html>

<a id="ref-343"></a>[343] Linux kernel documentation, "LoadPin." <https://docs.kernel.org/admin-guide/LSM/LoadPin.html>

<a id="ref-344"></a>[344] Linux kernel documentation, "SafeSetID." <https://docs.kernel.org/admin-guide/LSM/SafeSetID.html>

<a id="ref-345"></a>[345] Linux kernel source, "security/lockdown/Kconfig." <https://github.com/torvalds/linux/blob/master/security/lockdown/Kconfig>

<a id="ref-346"></a>[346] Linux kernel documentation, "Integrity Policy Enforcement (IPE)." <https://docs.kernel.org/admin-guide/LSM/ipe.html>

<a id="ref-347"></a>[347] Linux kernel source, "security/integrity/ima/ima_main.c." <https://github.com/torvalds/linux/blob/master/security/integrity/ima/ima_main.c>

<a id="ref-348"></a>[348] Linux kernel source, "security/integrity/ima/Kconfig." <https://github.com/torvalds/linux/blob/master/security/integrity/ima/Kconfig>

<a id="ref-352"></a>[352] Kubernetes documentation, "Linux kernel security constraints for Pods and containers." <https://kubernetes.io/docs/concepts/security/linux-kernel-security-constraints/>

<a id="ref-359"></a>[359] Linux kernel source, "fs/namei.c" (inode permission checks). <https://github.com/torvalds/linux/blob/master/fs/namei.c>

<a id="ref-364"></a>[364] Linux kernel source, "security/selinux/hooks.c" (LSM registration flags). <https://github.com/torvalds/linux/blob/master/security/selinux/hooks.c>

<a id="ref-365"></a>[365] Linux kernel source, "security/apparmor/lsm.c" (LSM registration flags). <https://github.com/torvalds/linux/blob/master/security/apparmor/lsm.c>

<a id="ref-366"></a>[366] Linux kernel source, "security/smack/smack_lsm.c" (LSM registration flags). <https://github.com/torvalds/linux/blob/master/security/smack/smack_lsm.c>

<a id="ref-367"></a>[367] Linux kernel source, "security/integrity/evm/evm_main.c." <https://github.com/torvalds/linux/blob/master/security/integrity/evm/evm_main.c>

<a id="ref-400"></a>[400] Linux kernel commit adding SafeSetID `setgroups()` policy handling. <https://github.com/torvalds/linux/commit/3e3374d382ff>

<a id="ref-403"></a>[403] Linux kernel source, TOMOYO registration as legacy major, without the exclusive flag. <https://github.com/torvalds/linux/blob/master/security/tomoyo/tomoyo.c>
