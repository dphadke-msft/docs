# SELinux

*Last updated: November 29, 2026.*

Learn how SELinux decides access, how to run it without breaking your system, and how containers and embedded images use it.

**Read first:** [Linux Security Modules](README.md) for how mandatory policy fits alongside ordinary Unix permissions.

<details markdown="1">
<summary>Contents</summary>

- [1. The model](#1-the-model)
- [2. Domain transitions](#2-domain-transitions)
- [3. MLS and MCS](#3-mls-and-mcs)
- [4. Modes](#4-modes)
- [5. Policy](#5-policy)
- [6. Debug a denial](#6-debug-a-denial)
    - [6.1 Worked example: content outside the default web root](#61-worked-example-content-outside-the-default-web-root)
- [7. Containers](#7-containers)
- [8. Android and embedded systems](#8-android-and-embedded-systems)
    - [8.1 Label a read-only image before deployment](#81-label-a-read-only-image-before-deployment)
- [9. Cost and limits](#9-cost-and-limits)
- [10. Checklist](#10-checklist)
- [Read next](#read-next)
- [References](#references)

</details>

## 1. The model

In enforcing mode, SELinux denies access unless the policy allows it [[309]](#ref-309). Processes and objects that SELinux mediates have a *security context*, also called a *label*. A context has an SELinux user, a role, a type, and, for policies that support MLS or MCS, a level or range [[310]](#ref-310).

```text
system_u:system_r:httpd_t:s0
```

The first field is the SELinux user. The second is the role. The third is the type, which is the part that most policy rules use. The last is the level.

*Type enforcement* is the core mechanism. A process type is called a *domain*; an *object class* describes the kind of resource, such as a file or socket. A policy `allow` rule names a source type, a target type, an object class, and the permissions that are granted [[311]](#ref-311) [[415]](#ref-415). A web server process in the domain `httpd_t` can read a file only if a rule allows `httpd_t` to read that file's type. If no rule exists, the access is denied in enforcing mode, even for root.

## 2. Domain transitions

A process starts in the domain of its parent. A `type_transition` rule can select a new domain when the process executes a file of a given type [[312]](#ref-312). For example, when `init_t` runs a file labeled for the web server, policy moves the new process into `httpd_t`. Each such step must also be allowed by explicit rules, so a domain only enters another by a path that the policy permits.

This is how a service ends up in a narrow domain even though a privileged process started it.

## 3. MLS and MCS

MLS adds sensitivity levels. MCS adds categories. A level can carry a category set, and the policy uses it to separate objects of the same type [[313]](#ref-313).

Containers can use MCS to isolate workloads of the same type. A Red Hat example shows Podman giving different category pairs to `container_t` processes. With that policy and private labels, mismatched categories deny access even when the process type matches [[313]](#ref-313) [[358]](#ref-358).

## 4. Modes

| **Mode** | **Behavior** |
|----|----|
| Enforcing | The kernel applies the policy and denies access it does not allow |
| Permissive | The kernel logs denials and does not enforce them |
| Disabled | SELinux is not enabled |

An individual domain can also be permissive while the rest of the system enforces [[314]](#ref-314). `getenforce` reports the mode, and `setenforce` changes it between enforcing and permissive [[314]](#ref-314).

The kernel removed runtime disabling in 2023. The Linux 6.4 write handler reports it as unsupported and does not disable SELinux [[320]](#ref-320) [[417]](#ref-417). The boot parameter `selinux=0` is a separate mechanism, supported when the kernel is built with `CONFIG_SECURITY_SELINUX_BOOTPARAM` [[321]](#ref-321). A product that ships with SELinux should not rely on either mechanism.

## 5. Policy

*Targeted* and *MLS* are policy configurations. Distributions may modify the upstream Reference Policy [[315]](#ref-315). Policy is built from modules.

Three tools cover most day-to-day changes.

- **Booleans.** A policy can include conditional rules that you switch with `setsebool` [[316]](#ref-316).
- **File contexts.** `semanage fcontext` maintains local path-to-context mappings; it does not change file labels. `restorecon` applies the policy's configured defaults, including those mappings, to the files [[404]](#ref-404) [[405]](#ref-405).
- **Modules.** Write a module only when a boolean or a file context cannot solve the problem [[315]](#ref-315).

SELinux needs every file to carry the right label. A file with the wrong type causes a denial that looks like a policy gap but is a labeling error.

## 6. Debug a denial

1. **Find the record.** The Access Vector Cache (AVC) caches access decisions; an AVC denial record shows the source context, the target context, the object class, and the requested permissions. Use `ausearch -m AVC,USER_AVC -ts recent` to find recent denials in the audit log [[317]](#ref-317) [[412]](#ref-412) [[418]](#ref-418).
2. **Classify the cause.** Ask whether the file has the wrong label, whether a boolean covers the case, or whether the policy has no rule.
3. **Fix the cause.** For a mislabeled path that policy already covers, run `restorecon`. For a new path that needs a different default, add a file-context mapping first, then run `restorecon`. Change a boolean or add a policy rule only if the labels are correct and policy is the cause [[404]](#ref-404) [[405]](#ref-405).
4. **Review any generated rule.** Do not install `audit2allow` output without reading it. Android gives an example where a suggested rule would have granted write access to kernel memory [[327]](#ref-327).
5. **Check for hidden denials.** On a test system, use `semodule -DB` to rebuild without `dontaudit` rules. Reproduce the problem, then run `semodule -B` to rebuild with the rules restored [[413]](#ref-413).

### 6.1 Worked example: content outside the default web root

On a test host with a targeted policy that defines `httpd_t` and `httpd_sys_content_t`, suppose Apache's document root is already configured as `/srv/example-web`. Unix permissions allow the read, but the request fails and an AVC shows `httpd_t` denied access to content with an unexpected target type. Inspect with `ls -Zd /srv/example-web` and `ls -Z /srv/example-web/index.html`. If the content were at a mislabeled default web root such as `/var/www/html`, `sudo restorecon -Rv /var/www/html` would apply the existing mapping. For the new root, set a persistent mapping and apply it [[404]](#ref-404) [[405]](#ref-405) [[414]](#ref-414):

```sh
sudo semanage fcontext -a -t httpd_sys_content_t '/srv/example-web(/.*)?'
sudo restorecon -Rv /srv/example-web
ls -Z /srv/example-web/index.html
```

The file should now have type `httpd_sys_content_t`. Retry the HTTP request while SELinux is enforcing. If this local mapping already exists, use `semanage fcontext -m` to update it rather than `-a` to add it. A one-off `chcon` is not a substitute for the mapping: a later relabel can undo it [[404]](#ref-404) [[405]](#ref-405).

A type-enforcement rule for this kind of access looks like `allow httpd_t httpd_sys_content_t:file { getattr open read };`. To inspect the loaded policy without changing it, run `sesearch -A -s httpd_t -t httpd_sys_content_t -c file -p read` on a host with SETools installed. The matching rule can use an attribute instead of naming a type directly. Check that the labels and permissions match the denial before considering a local policy change [[311]](#ref-311) [[421]](#ref-421).

## 7. Containers

Podman and Docker can relabel a volume for a container. The option `:z` applies a shared label. The option `:Z` applies a private label [[322]](#ref-322) [[323]](#ref-323). Both change labels on the host. Do not relabel system directories; Docker specifically warns against using `:Z` on `/home` or `/usr`. Docker notes that the options are ignored for bind mounts with services and cannot be set with `--mount` [[323]](#ref-323).

Podman's `label=disable` security option turns off SELinux label separation for that container. It does not turn off SELinux on the host [[324]](#ref-324).

## 8. Android and embedded systems

Android used SELinux in permissive mode in 4.3 and partial enforcement in 4.4. It has been fully enforced since Android 5.0 [[325]](#ref-325). Its documentation describes these practices [[326]](#ref-326) [[327]](#ref-327):

- A new domain starts as permissive during development.
- `neverallow` rules forbid specified behavior, and compatibility tests check them.
- Compatibility tests check that SELinux is enforcing.

For Yocto images, adding `meta-selinux` alone does not enable SELinux. Enable the `selinux` distro feature and select a policy provider; check the kernel configuration and deployed OpenBMC image rather than inferring enforcement from the layer list [[328]](#ref-328).

### 8.1 Label a read-only image before deployment

For a read-only root filesystem, apply labels to the writable staging tree after installing the final files. Use the **target policy's** file-context database, not the build host's defaults. For example, with `rootfs` set to the absolute staging path and `policy` set to the image's `SELINUXTYPE`, the core labeling command is [[406]](#ref-406) [[407]](#ref-407):

```sh
setfiles -r "$rootfs" "$rootfs/etc/selinux/$policy/contexts/files/file_contexts" "$rootfs"
```

Run this in the image build's labeling step, before packaging the root filesystem and before generating any dm-verity hash data. Ensure the build and image format preserve `security.selinux` extended attributes. Treat labeling failures as build failures rather than relying on a first-boot `.autorelabel`: the deployed root is not writable [[407]](#ref-407) [[408]](#ref-408).

Boot the packaged image and check `getenforce`, `ls -Z` on critical paths, and `ps -eZ` for service domains. Label writable data partitions separately when they are initialized or mounted, and verify those labels as well.

## 9. Cost and limits

The kernel AVC caches policy decisions [[418]](#ref-418). SELinux also provides a user-space AVC for SELinux-aware object managers [[319]](#ref-319). Neither gives a universal overhead figure; measure your workload on the target hardware.

SELinux does not stop kernel vulnerabilities [[309]](#ref-309). Its protection depends on correct labels and on policy that does not leave large domains unconfined.

## 10. Checklist

- [ ] SELinux runs in enforcing mode in production, and the image does not rely on `selinux=0`.
- [ ] Labels are verified on the packaged read-only image and on writable filesystems after initialization.
- [ ] New domains start permissive in development and enforce before release.
- [ ] Nobody installs `audit2allow` output without review.
- [ ] `dontaudit` rules are reviewed so that they hide only expected noise.
- [ ] Containers keep their MCS separation. `label=disable` is documented and justified where used.
- [ ] Denials leave the device. See [LSMs in practice](practice.md).

## Read next

See [LSMs in practice](practice.md) for staged rollout and audit configuration, or [AppArmor](apparmor.md) for a path-based approach.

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

<a id="ref-319"></a>[319] SELinux Project, "The SELinux Notebook," "Computing access decisions." <https://github.com/SELinuxProject/selinux-notebook/blob/main/src/computing_access_decisions.md>

<a id="ref-320"></a>[320] Linux kernel documentation, "Removed ABI: /sys/fs/selinux/disable." <https://github.com/torvalds/linux/blob/master/Documentation/ABI/removed/sysfs-selinux-disable>

<a id="ref-321"></a>[321] Linux kernel source, "security/selinux/Kconfig." <https://github.com/torvalds/linux/blob/master/security/selinux/Kconfig>

<a id="ref-322"></a>[322] Podman project, `--volume` documentation (SELinux relabeling with `:z` and `:Z`). <https://github.com/containers/podman/blob/main/docs/source/markdown/options/volume.md>

<a id="ref-323"></a>[323] Docker documentation, "Bind mounts" (SELinux labels). <https://docs.docker.com/engine/storage/bind-mounts/>

<a id="ref-324"></a>[324] Podman project, `--security-opt` documentation. <https://github.com/containers/podman/blob/main/docs/source/markdown/options/security-opt.md>

<a id="ref-325"></a>[325] Android Open Source Project, "Security-Enhanced Linux in Android." <https://source.android.com/docs/security/features/selinux>

<a id="ref-326"></a>[326] Android Open Source Project, "Customize SELinux." <https://source.android.com/docs/security/features/selinux/customize>

<a id="ref-327"></a>[327] Android Open Source Project, "Validate SELinux." <https://source.android.com/docs/security/features/selinux/validate>

<a id="ref-328"></a>[328] MontaVista, "meta-selinux," README. <https://github.com/MontaVista-OpenSourceTechnology/meta-selinux/blob/master/README>

<a id="ref-358"></a>[358] Red Hat, "Solutions to SELinux MCS challenges for GitLab runners," May 26, 2026. <https://developers.redhat.com/articles/2026/05/26/solutions-selinux-mcs-challenges-gitlab-runners>

<a id="ref-404"></a>[404] SELinux Project, `semanage-fcontext(8)` source. <https://github.com/SELinuxProject/selinux/blob/master/python/semanage/semanage-fcontext.8>

<a id="ref-405"></a>[405] SELinux Project, `restorecon(8)` source. <https://github.com/SELinuxProject/selinux/blob/master/policycoreutils/setfiles/restorecon.8>

<a id="ref-406"></a>[406] SELinux Project, `setfiles(8)` source. <https://github.com/SELinuxProject/selinux/blob/master/policycoreutils/setfiles/setfiles.8>

<a id="ref-407"></a>[407] `meta-selinux` source, `selinux-image.bbclass`. <https://github.com/MontaVista-OpenSourceTechnology/meta-selinux/blob/master/classes/selinux-image.bbclass>

<a id="ref-408"></a>[408] Yocto Project, "Creating a Read-Only Root Filesystem." <https://docs.yoctoproject.org/dev/security-manual/read-only-rootfs.html>

<a id="ref-412"></a>[412] Linux Audit project, `ausearch(8)` source. <https://github.com/linux-audit/audit-userspace/blob/master/docs/ausearch.8>

<a id="ref-413"></a>[413] SELinux Project, `semodule(8)` source. <https://github.com/SELinuxProject/selinux/blob/master/policycoreutils/semodule/semodule.8>

<a id="ref-414"></a>[414] SELinux Reference Policy, Apache policy source. <https://github.com/SELinuxProject/refpolicy/blob/master/policy/modules/services/apache.te>

<a id="ref-415"></a>[415] SELinux Project, CIL access vector rules. <https://github.com/SELinuxProject/selinux/blob/master/secilc/docs/cil_access_vector_rules.md#allow>

<a id="ref-417"></a>[417] Linux 6.4 source, `sel_write_disable`. <https://github.com/torvalds/linux/blob/v6.4/security/selinux/selinuxfs.c>

<a id="ref-418"></a>[418] Linux kernel source, SELinux access vector cache. <https://github.com/torvalds/linux/blob/master/security/selinux/avc.c>

<a id="ref-421"></a>[421] SELinux Project, SETools policy analysis tools. <https://github.com/SELinuxProject/setools>
