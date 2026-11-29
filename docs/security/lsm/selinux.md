# SELinux

*Last updated: November 29, 2026.*

Learn how SELinux decides access, how to run it without breaking your system, and how containers and embedded images use it.

Related pages: [Linux Security Modules](README.md), [AppArmor](apparmor.md), [Other modules](other-modules.md), [LSMs in practice](practice.md), [Operating system security and isolation](../os-and-isolation.md).

<details markdown="1">
<summary>Contents</summary>

- [1. The model](#1-the-model)
- [2. Domain transitions](#2-domain-transitions)
- [3. MLS and MCS](#3-mls-and-mcs)
- [4. Modes](#4-modes)
- [5. Policy](#5-policy)
- [6. Debug a denial](#6-debug-a-denial)
- [7. Containers](#7-containers)
- [8. Android and embedded systems](#8-android-and-embedded-systems)
- [9. Cost and limits](#9-cost-and-limits)
- [10. Checklist](#10-checklist)
- [References](#references)

</details>

## 1. The model

SELinux denies access unless the policy allows it [[309]](#ref-309). Every process and every object has a *security context*. A context has an SELinux user, a role, a type, and optionally a level for multi-level security (MLS) or multi-category security (MCS) [[310]](#ref-310).

```text
system_u:system_r:httpd_t:s0
```

The first field is the SELinux user. The second is the role. The third is the type, which is the part that most policy rules use. The last is the level.

*Type enforcement* is the core mechanism. A policy `allow` rule names a source type, a target type, an object class, and the permissions that are granted [[311]](#ref-311). A web server process in the domain `httpd_t` can read a file only if a rule allows `httpd_t` to read that file's type. If no rule exists, the access is denied, even for root.

## 2. Domain transitions

A process starts in the domain of its parent. A `type_transition` rule can select a new domain when the process executes a file of a given type [[312]](#ref-312). For example, when `init_t` runs a file labeled for the web server, policy moves the new process into `httpd_t`. Each such step must also be allowed by explicit rules, so a domain only enters another by a path that the policy permits.

This is how a service ends up in a narrow domain even though a privileged process started it.

## 3. MLS and MCS

MLS adds sensitivity levels. MCS adds categories. A level can carry a category set, and the policy uses it to separate objects of the same type [[313]](#ref-313).

Containers use MCS. A Red Hat example shows Podman giving different category pairs to `container_t` processes. A process in one container cannot access files that are privately labeled for another, even though both run in the same type [[313]](#ref-313) [[358]](#ref-358).

## 4. Modes

| **Mode** | **Behavior** |
|----|----|
| Enforcing | The kernel applies the policy and denies access it does not allow |
| Permissive | The kernel logs denials and does not enforce them |
| Disabled | SELinux is not enabled |

An individual domain can also be permissive while the rest of the system enforces [[314]](#ref-314). `getenforce` reports the mode, and `setenforce` changes it between enforcing and permissive [[314]](#ref-314).

Runtime disabling was removed in March 2023. In Linux 6.4 the write handler reports it as unsupported and does not disable SELinux. The boot parameter `selinux=0` is a separate mechanism. It remains supported when the kernel is built with `CONFIG_SECURITY_SELINUX_BOOTPARAM` [[320]](#ref-320) [[321]](#ref-321). A product that ships with SELinux should not rely on either one.

## 5. Policy

*Targeted* and *MLS* are policy configurations. Distributions may modify the upstream Reference Policy [[315]](#ref-315). Policy is built from modules.

Three tools cover most day-to-day changes.

- **Booleans.** A policy can include conditional rules that you switch with `setsebool` [[316]](#ref-316).
- **File contexts.** `semanage fcontext` maintains local path-to-context mappings, and `restorecon` applies the contexts to files [[318]](#ref-318).
- **Modules.** Write a module only when a boolean or a file context cannot solve the problem [[315]](#ref-315).

SELinux needs every file to carry the right label. A file with the wrong type causes a denial that looks like a policy gap but is a labeling error.

## 6. Debug a denial

1. **Find the record.** Denials appear in the audit log as AVC records. Each one shows the source context, the target context, the object class, and the requested permissions. `ausearch` queries the audit log [[317]](#ref-317).
2. **Classify the cause.** Ask whether the file has the wrong label, whether a boolean covers the case, or whether the policy has no rule.
3. **Fix the cause.** Relabel with `restorecon` or a file-context mapping, switch a boolean, or add a rule.
4. **Review any generated rule.** Do not install `audit2allow` output without reading it. Android gives an example where a suggested rule would have granted write access to kernel memory [[327]](#ref-327).
5. **Check for hidden denials.** `dontaudit` rules suppress some denial records. `semodule -D` builds the policy without them for debugging [[317]](#ref-317).

## 7. Containers

Podman and Docker can relabel a volume for a container. The option `:z` applies a shared label. The option `:Z` applies a private label [[322]](#ref-322) [[323]](#ref-323). Both change labels on the host, so do not use them on system directories such as `/usr` or `/etc`. Docker notes that the options are ignored for bind mounts with services and cannot be set with `--mount` [[323]](#ref-323).

Podman's `label=disable` security option turns off label separation for a container [[324]](#ref-324). Treat it as removing SELinux protection for that container.

## 8. Android and embedded systems

Android used SELinux in permissive mode in 4.3 and partial enforcement in 4.4. It has been fully enforced since Android 5.0 [[325]](#ref-325). Its documentation describes these practices [[326]](#ref-326) [[327]](#ref-327):

- A new domain starts as permissive during development.
- `neverallow` rules forbid specified behavior, and compatibility tests check them.
- Compatibility tests check that SELinux is enforcing.

For Yocto images, the `meta-selinux` layer is disabled by default. It needs the `selinux` distro feature and a policy provider [[328]](#ref-328). This guide found no documented SELinux default in upstream OpenBMC, so check the image that you build.

## 9. Cost and limits

The SELinux Notebook describes a user-space access vector cache that avoids some repeated kernel calls. It gives no general figure for the overhead [[319]](#ref-319). Measure it on your hardware.

SELinux does not stop kernel vulnerabilities [[309]](#ref-309). Its protection depends on correct labels and on policy that does not leave large domains unconfined.

## 10. Checklist

- [ ] SELinux runs in enforcing mode in production, and the image does not rely on `selinux=0`.
- [ ] Every filesystem that holds protected data supports labels, and `restorecon` leaves no mislabeled files.
- [ ] New domains start permissive in development and enforce before release.
- [ ] Nobody installs `audit2allow` output without review.
- [ ] `dontaudit` rules are reviewed so that they hide only expected noise.
- [ ] Containers keep their MCS separation. `label=disable` is documented and justified where used.
- [ ] Denials leave the device. See [LSMs in practice](practice.md).

## References

<a id="ref-309"></a>[309] SELinux Project, "The SELinux Notebook," "Overview." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/selinux_overview.md>

<a id="ref-310"></a>[310] SELinux Project, "The SELinux Notebook," "Security context." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/security_context.md>

<a id="ref-311"></a>[311] SELinux Project, "The SELinux Notebook," "Type Enforcement." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/type_enforcement.md>

<a id="ref-312"></a>[312] SELinux Project, "The SELinux Notebook," "Domain and object transitions." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/domain_object_transitions.md>

<a id="ref-313"></a>[313] SELinux Project, "The SELinux Notebook," "MLS and MCS." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/mls_mcs.md>

<a id="ref-314"></a>[314] SELinux Project, "The SELinux Notebook," "SELinux modes." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/modes.md>

<a id="ref-315"></a>[315] SELinux Project, "The SELinux Notebook," "Types of policy." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/types_of_policy.md>

<a id="ref-316"></a>[316] SELinux Project, "The SELinux Notebook," "Conditional statements" (booleans). <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/conditional_statements.md>

<a id="ref-317"></a>[317] SELinux Project, "The SELinux Notebook," "Auditing." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/auditing.md>

<a id="ref-318"></a>[318] SELinux Project, "The SELinux Notebook," "Policy store and configuration files" (semanage fcontext). <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/policy_store_config_files.md>

<a id="ref-319"></a>[319] SELinux Project, "The SELinux Notebook," "Computing access decisions." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/computing_access_decisions.md>

<a id="ref-320"></a>[320] Linux kernel documentation, "Removed ABI: /sys/fs/selinux/disable." <https://github.com/torvalds/linux/blob/master/Documentation/ABI/removed/sysfs-selinux-disable>

<a id="ref-321"></a>[321] Linux kernel source, "security/selinux/Kconfig." <https://github.com/torvalds/linux/blob/master/security/selinux/Kconfig>

<a id="ref-322"></a>[322] Podman documentation, "--volume" (SELinux relabeling with :z and :Z). <https://docs.podman.io/en/v4.3/markdown/options/volume.html>

<a id="ref-323"></a>[323] Docker documentation, "Bind mounts" (SELinux labels). <https://docs.docker.com/engine/storage/bind-mounts/>

<a id="ref-324"></a>[324] Podman documentation, "--security-opt." <https://docs.podman.io/en/v4.4/_sources/markdown/options/security-opt.md.txt>

<a id="ref-325"></a>[325] Android Open Source Project, "Security-Enhanced Linux in Android." <https://source.android.com/docs/security/features/selinux>

<a id="ref-326"></a>[326] Android Open Source Project, "Customize SELinux." <https://source.android.com/docs/security/features/selinux/customize>

<a id="ref-327"></a>[327] Android Open Source Project, "Validate SELinux." <https://source.android.com/docs/security/features/selinux/validate>

<a id="ref-328"></a>[328] MontaVista, "meta-selinux," README. <https://github.com/MontaVista-OpenSourceTechnology/meta-selinux/blob/master/README>

<a id="ref-358"></a>[358] Red Hat, "Solutions to SELinux MCS challenges for GitLab runners," May 26, 2026. <https://developers.redhat.com/articles/2026/05/26/solutions-selinux-mcs-challenges-gitlab-runners>
