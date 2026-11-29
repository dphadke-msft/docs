# Other Linux Security Modules

*Last updated: November 29, 2026.*

Learn what Landlock, BPF LSM, Smack, TOMOYO, and the single-purpose hardening modules do, and when to use each.

**Read first:** [Linux Security Modules](README.md), especially [stacking and ordering](README.md#2-stacking-and-ordering).

<details markdown="1">
<summary>Contents</summary>

- [1. Landlock](#1-landlock)
- [2. BPF LSM](#2-bpf-lsm)
- [3. Smack and TOMOYO](#3-smack-and-tomoyo)
    - [3.1 TOMOYO boot selection](#31-tomoyo-boot-selection)
- [4. Hardening modules](#4-hardening-modules)
    - [4.1 SafeSetID and supplementary groups](#41-safesetid-and-supplementary-groups)
- [5. Integrity: IPE, IMA, and EVM](#5-integrity-ipe-ima-and-evm)
- [6. Summary](#6-summary)
- [Read next](#read-next)
- [References](#references)

</details>

## 1. Landlock

Landlock lets a process restrict itself. Any process can do this, including an unprivileged one. The restrictions are irreversible and stackable. Enforcement applies to the calling thread and to the children that it creates afterward. Version 8 of the application binary interface (ABI) adds a way to synchronize all threads [[337]](#ref-337).

Three system calls drive it [[337]](#ref-337):

1. `landlock_create_ruleset` creates a ruleset that lists the kinds of access to handle.
2. `landlock_add_rule` adds rules that allow specific access to specific objects.
3. `landlock_restrict_self` enforces the ruleset on the calling thread.

Unprivileged enforcement requires `no_new_privs`, unless the caller is privileged. ABI 11 can set `no_new_privs` atomically when enforcement succeeds [[337]](#ref-337). See [Operating system security and isolation](../os-and-isolation.md) for `no_new_privs`.

Landlock grows by *ABI version*. A program must handle a kernel that supports fewer features than the one it was written against. The kernel documentation lists these additions. The page that was checked for this guide describes a development kernel, 7.4.0-rc4, so a kernel that you ship may support fewer features [[337]](#ref-337).

| **ABI** | **Addition** |
|----|----|
| 1 | Filesystem rules |
| 2 | Control of link and rename across directories |
| 3 | File truncation control |
| 4 | TCP bind and connect port restrictions |
| 5 | Device `ioctl` control |
| 6 | Scoping of abstract Unix sockets and signals |
| 7 | Audit logging controls |
| 8 | Thread-synchronized enforcement |
| 9 | Control of pathname Unix-socket resolution |
| 10 | UDP bind, connect, and send restrictions, and quiet-rule logging |
| 11 | Atomic setting of `no_new_privs` on successful enforcement |
| 12 | Capability and namespace-use restrictions |

Use Landlock when you control the program and want it to drop its own access after startup. A parser that opens its input files first and then forbids all further file access is a typical case. A launcher can also enforce a ruleset and then execute another program, as the kernel's sandboxer sample does [[368]](#ref-368). If you cannot change the program or wrap it, use a profile or a policy instead.

## 2. BPF LSM

BPF LSM lets a privileged user attach eBPF programs to LSM hooks. Programs can implement dynamic system-wide policy and audit [[338]](#ref-338). The kernel option `CONFIG_BPF_LSM` enables it, and the module must be in the ordered LSM list, set with `CONFIG_LSM` or `lsm=` [[304]](#ref-304).

systemd uses the same hook for `RestrictFileSystems=`, which restricts the filesystem types that a unit can use. The option has no effect when the LSM eBPF hook or the unified cgroup hierarchy is unavailable [[339]](#ref-339).

BPF LSM is for custom logic that a fixed policy language cannot express. It needs privileged loading, so protect the loader as carefully as the policy.

## 3. Smack and TOMOYO

**Smack** is a label-based mandatory access control designed for simplicity. The kernel documentation names Tizen as a user [[340]](#ref-340). Smack is exclusive with SELinux and AppArmor [[304]](#ref-304).

**TOMOYO** is a name-based mandatory access control [[341]](#ref-341). It can stack with one of the exclusive modules when both are selected in the ordered LSM list [[304]](#ref-304) [[403]](#ref-403).

Choose either only if your platform already supports it, such as a distribution built around it. For most new designs, SELinux or AppArmor has broader tooling.

### 3.1 TOMOYO boot selection

The TOMOYO guide shows the legacy `security=tomoyo` selector [[341]](#ref-341). That selector excludes other legacy major modules; it is not a stacking recipe. Use `CONFIG_LSM` or an explicit `lsm=` list to stack, and check the result in `/sys/kernel/security/lsm`. If both boot parameters are present, `lsm=` wins [[304]](#ref-304).

## 4. Hardening modules

These modules each do one job.

| **Module** | **What it restricts** | **Key behavior** |
|----|----|----|
| Yama | `ptrace` | The `ptrace_scope` setting has modes: classic, restricted, administrator-only, and no attach [[342]](#ref-342) |
| LoadPin | Kernel-loaded files | Pins files that the kernel loads, such as modules and firmware, to the filesystem of the first loaded file [[343]](#ref-343) |
| SafeSetID | UID and GID transitions | Uses system-wide allowlists. Check the kernel's supplementary-group support before depending on GID restrictions |
| Lockdown | Kernel modification and data access from user space | Integrity mode restricts runtime kernel modification. Confidentiality mode also restricts access to confidential kernel data [[345]](#ref-345) |

Pair LoadPin with a read-only, verified root filesystem. See [Operating system security and isolation](../os-and-isolation.md) for dm-verity, and [Platform and firmware security](../platform-and-firmware.md) for the boot chain.

### 4.1 SafeSetID and supplementary groups

A UID identifies a user; a GID identifies a group. Supplementary groups are additional group memberships used in permission checks. The SafeSetID guide's GID warning describes kernels that checked `set*gid()` but not `setgroups()`: a process could still add a forbidden GID as a supplementary group, so those GID allowlists did not provide meaningful group isolation [[344]](#ref-344).

Mainline Linux added the `setgroups()` hook in 6.0; it uses the same GID allowlist as `set*gid()` [[400]](#ref-400) [[419]](#ref-419). Check the shipped kernel for the hook and test an allowed and a denied supplementary group under the service's policy, especially on vendor kernels with backports.

## 5. Integrity: IPE, IMA, and EVM

**IPE** (Integrity Policy Enforcement) makes access decisions from immutable properties, such as whether a file comes from the initramfs or is protected by dm-verity or fs-verity [[346]](#ref-346). IPE first appeared in Linux 6.12. The commit that introduced it is an ancestor of v6.12 and not of v6.11 [[360]](#ref-360).

The **Integrity Measurement Architecture (IMA)** keeps measurements of executables and other sensitive files and can appraise their integrity. The **Extended Verification Module (EVM)** protects security extended attributes [[348]](#ref-348). The kernel registers both as LSMs with the last position in the order, while its configuration places them in the integrity subsystem [[347]](#ref-347) [[367]](#ref-367). Do not describe IMA as "not an LSM".

IPE and IMA answer a different question than SELinux. They ask whether the code is the code you intended to run. SELinux asks what that code may do. Use them together.

## 6. Summary

| **Module** | **Choose it to** |
|----|----|
| Landlock | Let your own program shed access it no longer needs |
| BPF LSM | Run custom hook logic |
| Smack, TOMOYO | Match a platform that already uses them |
| Yama | Limit `ptrace` between processes |
| LoadPin | Accept kernel modules and firmware from one trusted filesystem |
| SafeSetID | Limit which UID or GID transitions a service can make, subject to the kernel support above |
| Lockdown | Stop user space from modifying or reading the running kernel |
| IPE | Allow execution only from verified media |
| IMA and EVM | Measure and appraise file integrity |

## Read next

See [LSMs in practice](practice.md) for deploying and monitoring these controls, or [SELinux](selinux.md) and [AppArmor](apparmor.md) for general-purpose policy.

## References

<a id="ref-304"></a>[304] Linux kernel source, "security/lsm_init.c" (module ordering, exclusivity, blobs). <https://github.com/torvalds/linux/blob/master/security/lsm_init.c>

<a id="ref-337"></a>[337] Linux kernel documentation, "Landlock: unprivileged access control." <https://docs.kernel.org/userspace-api/landlock.html>

<a id="ref-338"></a>[338] Linux kernel documentation, "LSM BPF programs." <https://docs.kernel.org/bpf/prog_lsm.html>

<a id="ref-339"></a>[339] systemd, "systemd.exec(5)." <https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html>

<a id="ref-340"></a>[340] Linux kernel documentation, "Smack." <https://docs.kernel.org/admin-guide/LSM/Smack.html>

<a id="ref-341"></a>[341] Linux kernel documentation, "TOMOYO." <https://docs.kernel.org/admin-guide/LSM/tomoyo.html>

<a id="ref-342"></a>[342] Linux kernel documentation, "Yama." <https://docs.kernel.org/admin-guide/LSM/Yama.html>

<a id="ref-343"></a>[343] Linux kernel documentation, "LoadPin." <https://docs.kernel.org/admin-guide/LSM/LoadPin.html>

<a id="ref-344"></a>[344] Linux kernel documentation, "SafeSetID." <https://docs.kernel.org/admin-guide/LSM/SafeSetID.html>

<a id="ref-345"></a>[345] Linux kernel source, "security/lockdown/Kconfig." <https://github.com/torvalds/linux/blob/master/security/lockdown/Kconfig>

<a id="ref-346"></a>[346] Linux kernel documentation, "Integrity Policy Enforcement (IPE)." <https://docs.kernel.org/admin-guide/LSM/ipe.html>

<a id="ref-347"></a>[347] Linux kernel source, "security/integrity/ima/ima_main.c." <https://github.com/torvalds/linux/blob/master/security/integrity/ima/ima_main.c>

<a id="ref-348"></a>[348] Linux kernel source, "security/integrity/ima/Kconfig." <https://github.com/torvalds/linux/blob/master/security/integrity/ima/Kconfig>

<a id="ref-360"></a>[360] Linux kernel commit 0311507792b5, which introduced the Integrity Policy Enforcement (IPE) LSM. <https://github.com/torvalds/linux/commit/0311507792b5>

<a id="ref-367"></a>[367] Linux kernel source, "security/integrity/evm/evm_main.c." <https://github.com/torvalds/linux/blob/master/security/integrity/evm/evm_main.c>

<a id="ref-368"></a>[368] Linux kernel source, "samples/landlock/sandboxer.c." <https://github.com/torvalds/linux/blob/master/samples/landlock/sandboxer.c>

<a id="ref-400"></a>[400] Linux kernel commit adding SafeSetID `setgroups()` policy handling. <https://github.com/torvalds/linux/commit/3e3374d382ff>

<a id="ref-403"></a>[403] Linux kernel source, TOMOYO registration as legacy major, without the exclusive flag. <https://github.com/torvalds/linux/blob/master/security/tomoyo/tomoyo.c>

<a id="ref-419"></a>[419] Linux 6.0 source, SafeSetID `task_fix_setgroups` implementation. <https://github.com/torvalds/linux/blob/v6.0/security/safesetid/lsm.c>
