# Operating system security and isolation

*Last updated: November 28, 2026.*

Learn how Linux limits what a process can do, how the controls combine, and where each boundary stops.

Related pages: [Security foundations](foundations.md), [Applied cryptography](cryptography.md), [Cryptography libraries and the kernel crypto framework](crypto-stacks.md), [Cryptography performance](crypto-performance.md), [Secure protocols and PKI](protocols-and-pki.md), [Web and API security](web-and-api-security.md), [Application security and software supply chain](software-supply-chain.md), [Network hardening and vulnerability management](network-and-vuln-management.md), [Enclaves and attestation](enclaves-and-attestation.md), [Platform and firmware security](platform-and-firmware.md), [Security glossary](glossary.md), [Linux Security Modules](lsm/README.md).

<details markdown="1">
<summary>Contents</summary>

- [1. Privilege and the least-privilege goal](#1-privilege-and-the-least-privilege-goal)
- [2. Reducing privilege inside a process](#2-reducing-privilege-inside-a-process)
  - [2.1 Capabilities](#21-capabilities)
  - [2.2 No new privileges](#22-no-new-privileges)
  - [2.3 Seccomp](#23-seccomp)
- [3. Mandatory access control](#3-mandatory-access-control)
- [4. Isolation primitives](#4-isolation-primitives)
- [5. Stronger boundaries](#5-stronger-boundaries)
- [6. Hardening services with systemd](#6-hardening-services-with-systemd)
- [7. Exploit mitigations and memory safety](#7-exploit-mitigations-and-memory-safety)
- [8. Boot-time and storage integrity](#8-boot-time-and-storage-integrity)
- [9. Review checklist](#9-review-checklist)
- [References](#references)

</details>

## 1. Privilege and the least-privilege goal

A process runs with the identity of a user and the privileges that come with it. Traditional Unix systems have one all-powerful identity, `root`. Any bug in a process that runs as root gives the attacker the whole machine.

The fix is to give each process only the privileges that its job needs. This is the least-privilege principle from [Security foundations](foundations.md#3-design-principles). Linux offers many controls for it, and they work at different levels. This page goes from the smallest scope, one process, to the largest, a separate virtual machine.

*Privilege separation* applies the same idea to program design. Provos, Friedl, and Honeyman describe splitting a service into a small privileged part and unprivileged parts. The privileged part validates requests from the others, so most of the code runs without special privileges [[64]](#ref-64).

## 2. Reducing privilege inside a process

### 2.1 Capabilities

Linux divides the privileges that traditionally belong to the superuser into distinct units called *capabilities* [[45]](#ref-45). A process can hold some capabilities and not others. With the default settings, binding a privileged port needs root or `CAP_NET_BIND_SERVICE`. A web server that needs a low port can hold that one capability and does not need to be root.

Be careful with `CAP_SYS_ADMIN`. The manual describes it as overloaded, because so many unrelated functions were placed under it [[45]](#ref-45). Granting it is close to granting root.

A process also has a *bounding set*. It limits the capabilities that the process can gain when it runs a new program with `execve()` [[45]](#ref-45). Set the bounding set to the smallest list that the service needs.

### 2.2 No new privileges

The `no_new_privs` bit stops `execve()` from granting new privileges. After a process sets it, the bit is inherited across `fork`, `clone`, and `execve`, and it cannot be unset [[49]](#ref-49). It blocks the attack where a compromised process runs a setuid program to gain privileges.

### 2.3 Seccomp

*Seccomp* with a Berkeley Packet Filter (BPF) program filters the system calls that a process can make. The filter can examine the system call number and its arguments [[48]](#ref-48). A process that cannot call `ptrace` or `mount` cannot use them against the kernel.

Two cautions apply. First, installing a filter requires `no_new_privs` or `CAP_SYS_ADMIN` in the namespace [[48]](#ref-48). Second, the kernel documentation says that system call filtering is not a sandbox [[48]](#ref-48). It reduces the kernel surface that a process can reach. It cannot inspect pathname strings, so use file system access controls for path policy. Combine it with other controls.

## 3. Mandatory access control

With discretionary access control, the owner of a file decides who can use it. A compromised process running as the owner can share anything the owner has. *Mandatory access control* (MAC) adds rules that the system administrator sets and that processes cannot change.

The Linux Security Modules (LSM) framework lets MAC systems plug into the kernel. Its main users are MAC extensions [[52]](#ref-52).

| **System** | **How it works** |
|----|----|
| SELinux | A MAC system built into the Linux kernel. Every subject and object has a type, and policy rules say which types can interact [[50]](#ref-50) |
| AppArmor | A task-centered policy. Profiles are created and loaded from user space [[51]](#ref-51) |
| Landlock | Lets any process, including an unprivileged one, restrict itself, for example to certain parts of the filesystem [[53]](#ref-53) |

The first two are policies that an administrator writes for the whole system. Landlock is for a program that restricts itself. Landlock's network rules depend on the kernel's interface version, so check what your kernel supports before you rely on them [[53]](#ref-53).

For how the framework works and for the other modules, see [Linux Security Modules](lsm/README.md).

## 4. Isolation primitives

Linux isolates groups of processes with *namespaces* and limits their resources with *cgroups*.

A namespace gives a process its own view of one kind of resource [[46]](#ref-46).

| **Namespace** | **What it isolates** |
|----|----|
| Mount | Mount points |
| PID | Process IDs |
| Network | Network devices, stacks, and ports |
| UTS | Hostname and NIS domain name |
| IPC | System V IPC and POSIX message queues |
| User | User and group IDs |
| Cgroup | The cgroup root directory |
| Time | Boot and monotonic clocks |

Cgroups organize processes in a hierarchy and distribute system resources along it. Controllers set limits and also account for use. For example, `memory.max` sets a hard limit on memory [[47]](#ref-47). Limits protect against a process that uses all of the memory or CPU.

A *container* combines these primitives. It does not add a new boundary. The Docker documentation states that every container on a machine shares that machine's kernel [[56]](#ref-56). A kernel bug can therefore cross from one container to the host.

User namespaces reduce the risk. In rootless mode, Docker runs the daemon and the containers inside a user namespace [[57]](#ref-57). With user-namespace remapping, root inside a container maps to a less-privileged user on the host [[57]](#ref-57).

## 5. Stronger boundaries

When the code you run is not trusted, put a boundary between it and the host kernel. The three common choices differ in what enforces the boundary.

| **Boundary** | **How it works** | **Cost** |
|----|----|----|
| Container | Namespaces and cgroups on the shared kernel [[56]](#ref-56) | Lowest. The kernel is shared |
| gVisor | A user-space kernel, the Sentry, intercepts the application's interactions with the host system API and restricts what the Sentry itself can call [[60]](#ref-60) | Some performance cost. Fewer kernel calls reach the host |
| MicroVM (Firecracker) | The first isolation layer is Linux KVM and the Firecracker virtualization boundary. A jailer further isolates the Firecracker process [[59]](#ref-59) | Higher. Each workload has its own guest kernel |

KVM is a full virtualization solution for Linux on hardware that has virtualization extensions [[58]](#ref-58). A virtual machine puts a hardware-enforced boundary between the guest and the host.

No software boundary stops every hardware attack. Speculative-execution attacks such as Spectre can expose data across security boundaries [[44]](#ref-44). For tenants that distrust each other, combine a strong boundary with separate hardware or with the protections in [Enclaves and attestation](enclaves-and-attestation.md).

## 6. Hardening services with systemd

systemd can apply most of the controls above to a service without any change to its code [[54]](#ref-54). The options below are in the `[Service]` section of a unit file.

| **Option** | **Effect** |
|----|----|
| `NoNewPrivileges=yes` | The service and its children can never gain new privileges through `execve()` |
| `ProtectSystem=strict` | The file system is read-only, except for paths the service is allowed to write |
| `ProtectHome=yes` | `/home`, `/root`, and `/run/user` are inaccessible |
| `PrivateTmp=yes` | `/tmp` and `/var/tmp` are not shared with processes outside the service |
| `CapabilityBoundingSet=` | Sets the capability bounding set. An empty value removes all capabilities |
| `SystemCallFilter=` | Allows or denies the listed system calls. A `~` prefix denies the list |

A starting point for a service that needs no privileges:

```ini
[Service]
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
CapabilityBoundingSet=
SystemCallFilter=@system-service
```

Run `systemd-analyze security <unit>` to see how exposed a service is. It analyzes the per-service security features that systemd implements and reports an estimated exposure level [[55]](#ref-55). It does not examine the service's own code or any other control on this page.

## 7. Exploit mitigations and memory safety

Mitigations make a bug harder to exploit. They do not remove the bug. The kernel documentation lists several [[61]](#ref-61) [[62]](#ref-62) [[63]](#ref-63):

- **Address-space randomization** (ASLR) makes the locations of code and data unpredictable. KASLR does the same for the kernel [[61]](#ref-61).
- **Non-executable data and read-only code.** Writable memory is not executable, and executable memory is not writable [[61]](#ref-61).
- **Stack canaries.** A value placed between the stack variables and the return address is checked before the function returns [[61]](#ref-61).
- **SMEP and SMAP** on x86, and PXN and PAN on Arm, stop the kernel from executing or accessing user-space memory by mistake [[61]](#ref-61).
- **Control-flow integrity** checks the target of indirect function calls at run time [[62]](#ref-62).
- **Kernel lockdown** restricts direct and indirect access to the running kernel image [[63]](#ref-63).

Availability depends on the architecture, the kernel configuration, and the deployment. Check that your build enables them.

In C and C++ codebases, pair runtime mitigations with compile-time sanitizers (**AddressSanitizer**, **UndefinedBehaviorSanitizer**) and coverage-guided fuzzing (**libFuzzer**) in CI to find memory-safety and undefined-behavior bugs before release [[436]](#ref-436). See [Application security and software supply chain](software-supply-chain.md#2-memory-safety-testing-and-fuzzing).

Most of the bugs that these mitigations target come from memory-unsafe languages. Chromium reports that about 70% of its high-severity security bugs were memory-safety problems, in its analysis of high and critical Stable-channel bugs since 2015 [[65]](#ref-65). That figure is specific to its data and not a rule for every code base. CISA and NSA, together with others, urge software makers to publish roadmaps for moving to memory-safe languages [[66]](#ref-66).

## 8. Boot-time and storage integrity

An operating system is only as trustworthy as the code that loaded it. Two Linux mechanisms extend trust from the boot loader to the root file system.

- **U-Boot verified boot.** A signed Flattened Image Tree (FIT) image carries a hash that the signer signed with a private key. U-Boot checks it with the public key [[67]](#ref-67). Signing alone does not prevent a rollback to an older signed image. Configure verification as required, and see [Platform and firmware security](platform-and-firmware.md) for rollback protection.
- **dm-verity.** It checks a read-only block device against cryptographic digests. The root hash must itself be trusted, because there is no other authenticity beyond it [[68]](#ref-68). Authenticate the root hash through a verified boot chain, or enforce an attestation policy before you rely on it.

## 9. Review checklist

| **Question** | **Control to check** |
|----|----|
| Does the service run as root? | Run as a dedicated unprivileged user. Also set `NoNewPrivileges` and drop capabilities the service does not need |
| Which capabilities does it hold? | `CapabilityBoundingSet` lists only what it needs |
| Which system calls can it make? | A `SystemCallFilter` that denies the rest |
| Which files can it reach? | `ProtectSystem`, `ProtectHome`, `PrivateTmp`, and a MAC policy |
| Does untrusted code share the host kernel? | A microVM or a separate machine instead of a container |
| Are exploit mitigations on? | The kernel configuration enables them |
| Is the root file system verified? | A signed image and dm-verity with a trusted root hash |
| How exposed is each service? | The score from `systemd-analyze security` |

## References

<a id="ref-44"></a>[44] "Spectre Attacks: Exploiting Speculative Execution." <https://spectreattack.com/>

<a id="ref-45"></a>[45] Linux man-pages project, "capabilities(7)." <https://man7.org/linux/man-pages/man7/capabilities.7.html>

<a id="ref-46"></a>[46] Linux man-pages project, "namespaces(7)." <https://man7.org/linux/man-pages/man7/namespaces.7.html>

<a id="ref-47"></a>[47] Linux kernel documentation, "Control Group v2." <https://docs.kernel.org/admin-guide/cgroup-v2.html>

<a id="ref-48"></a>[48] Linux kernel documentation, "Seccomp BPF (SECure COMPuting with filters)." <https://docs.kernel.org/userspace-api/seccomp_filter.html>

<a id="ref-49"></a>[49] Linux kernel documentation, "No New Privileges Flag." <https://docs.kernel.org/userspace-api/no_new_privs.html>

<a id="ref-50"></a>[50] SELinux Project, "SELinux" README and "Type Enforcement" notebook chapter. <https://github.com/SELinuxProject/selinux/blob/main/README.md> and <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/type_enforcement.md>

<a id="ref-51"></a>[51] Linux kernel documentation, "AppArmor." <https://docs.kernel.org/admin-guide/LSM/apparmor.html>

<a id="ref-52"></a>[52] Linux kernel documentation, "Linux Security Module Usage." <https://docs.kernel.org/admin-guide/LSM/index.html>

<a id="ref-53"></a>[53] Linux kernel documentation, "Landlock: unprivileged access control." <https://docs.kernel.org/userspace-api/landlock.html>

<a id="ref-54"></a>[54] freedesktop.org, "systemd.exec(5)." <https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html>

<a id="ref-55"></a>[55] freedesktop.org, "systemd-analyze(1)." <https://www.freedesktop.org/software/systemd/man/latest/systemd-analyze.html>

<a id="ref-56"></a>[56] Docker, "What is a container?" <https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-a-container/>

<a id="ref-57"></a>[57] Docker, "Rootless mode" and "Isolate containers with a user namespace." <https://docs.docker.com/engine/security/rootless/> and <https://docs.docker.com/engine/security/userns-remap/>

<a id="ref-58"></a>[58] KVM project, "Main Page," and Linux kernel documentation, "The Definitive KVM API Documentation." <https://www.linux-kvm.org/page/Main_Page> and <https://docs.kernel.org/virt/kvm/api.html>

<a id="ref-59"></a>[59] Firecracker project, "Design" and "Jailer." <https://github.com/firecracker-microvm/firecracker/blob/main/docs/design.md> and <https://github.com/firecracker-microvm/firecracker/blob/main/docs/jailer.md>

<a id="ref-60"></a>[60] gVisor, "Security model." <https://gvisor.dev/docs/architecture_guide/security/>

<a id="ref-61"></a>[61] Linux kernel documentation, "Kernel Self-Protection" and "Documentation for /proc/sys/kernel." <https://docs.kernel.org/security/self-protection.html> and <https://docs.kernel.org/admin-guide/sysctl/kernel.html>

<a id="ref-62"></a>[62] Linux kernel source, `arch/Kconfig` (control-flow integrity options). <https://github.com/torvalds/linux/blob/master/arch/Kconfig>

<a id="ref-63"></a>[63] Linux man-pages project, "kernel_lockdown(7)." <https://man7.org/linux/man-pages/man7/kernel_lockdown.7.html>

<a id="ref-64"></a>[64] Provos, Friedl, and Honeyman, "Preventing Privilege Escalation," USENIX Security Symposium, 2003. <https://www.usenix.org/publications/library/proceedings/sec03/tech/full_papers/provos_et_al/provos_et_al_html/index.html>

<a id="ref-65"></a>[65] Chromium project, "Memory safety." <https://www.chromium.org/Home/chromium-security/memory-safety/>

<a id="ref-66"></a>[66] CISA, "CISA Releases Joint Guide for Software Manufacturers: The Case for Memory Safe Roadmaps," December 2023. <https://www.cisa.gov/news-events/alerts/2023/12/06/cisa-releases-joint-guide-software-manufacturers-case-memory-safe-roadmaps>

<a id="ref-67"></a>[67] U-Boot documentation, "Verified Boot: FIT signature verification." <https://docs.u-boot.org/en/latest/usage/fit/signature.html>

<a id="ref-68"></a>[68] Linux kernel documentation, "dm-verity." <https://docs.kernel.org/admin-guide/device-mapper/verity.html>

<a id="ref-436"></a>[436] LLVM / Clang documentation, "AddressSanitizer," "UndefinedBehaviorSanitizer," and "libFuzzer." <https://clang.llvm.org/docs/AddressSanitizer.html>, <https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html>, and <https://llvm.org/docs/LibFuzzer.html>
