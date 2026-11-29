# AppArmor

*Last updated: November 29, 2026.*

Learn how AppArmor profiles confine programs, how to build and roll out a profile, and how containers and user namespaces use it.

**Read first:** [Linux Security Modules](README.md) for what an LSM can restrict and how to check that AppArmor is active.

<details markdown="1">
<summary>Contents</summary>

- [1. The model](#1-the-model)
- [2. Modes](#2-modes)
- [3. Tools and defaults](#3-tools-and-defaults)
- [4. Build a profile](#4-build-a-profile)
    - [4.1 Worked example: allow one file](#41-worked-example-allow-one-file)
- [5. Containers](#5-containers)
    - [5.1 Kubernetes defaults and node support](#51-kubernetes-defaults-and-node-support)
- [6. User namespaces on Ubuntu](#6-user-namespaces-on-ubuntu)
- [7. Security record](#7-security-record)
- [8. Checklist](#8-checklist)
- [Read next](#read-next)
- [References](#references)

</details>

## 1. The model

AppArmor confines tasks. User space loads a *profile*, a named set of rules, into the kernel. A task with no attached application profile normally runs under the system's unconfined behavior; this is not the same as attaching a named profile in `unconfined` mode [[329]](#ref-329) [[401]](#ref-401).

A profile can attach to an executable by its path [[330]](#ref-330). AppArmor therefore thinks in terms of paths, while SELinux thinks in terms of labels [[352]](#ref-352). A profile for `/usr/sbin/example` names the paths that the program may read, write, or execute, and the capabilities that it may use.

## 2. Modes

| **Mode** | **Behavior** |
|----|----|
| `enforce` | The kernel applies the profile and denies what it does not allow |
| `complain` | The kernel logs what the profile would deny |
| `kill` | The kernel enforces, and it also signals the task that violates the profile |
| `unconfined` | An attached profile makes its task behave as though unconfined, subject to the kernel and any applicable policy |

The modes come from the `apparmor.d` manual [[330]](#ref-330) [[401]](#ref-401). Complain mode still enforces explicit `deny` rules [[331]](#ref-331).

Use the `unconfined` mode for debugging, not as a production confinement profile. The manual notes that newer kernels that no longer support true unconfined mode emulate it with a special profile compiled with the `default_allow` flag [[401]](#ref-401). An attached profile is still distinct from having no dedicated profile: on Ubuntu, an application profile can opt into user namespaces while an application without one remains subject to Ubuntu's default restrictions [[335]](#ref-335).

## 3. Tools and defaults

The common tools [[332]](#ref-332):

| **Tool** | **Purpose** |
|----|----|
| `apparmor_parser` | Load a profile |
| `aa-status` | Report which profiles and processes are loaded |
| `aa-genprof` | Generate a profile by watching the program |
| `aa-logprof` | Review the logs and update a profile |
| `aa-complain`, `aa-enforce` | Switch an existing profile to complain or enforce mode |

Debian has enabled AppArmor by default since Debian 10 [[331]](#ref-331). Ubuntu Server installs it and loads it by default [[332]](#ref-332).

## 4. Build a profile

1. **Generate a first profile.** Run `aa-genprof` while you exercise the program.
2. **Run in complain mode.** Run the full set of tests for the program. Include startup, shutdown, reload, and error paths.
3. **Review the log.** Use `aa-logprof` to turn logged accesses into rules. Reject rules that are broader than the program needs.
4. **Move to enforce mode.** Switch the profile to `enforce`, and repeat the tests.
5. **Keep it up to date.** Update the profile when the program changes the files it uses.

This workflow applies the tools in section 3. The steps are guidance. The distribution documentation describes the tools but not a fixed procedure [[332]](#ref-332).

### 4.1 Worked example: allow one file

On a test host with AppArmor active and the standard `abstractions/base` installed, create two ordinary user-readable test files, `/srv/lsm-demo/allowed.txt` and `/srv/lsm-demo/blocked.txt`. Save this named profile as `/etc/apparmor.d/lsm-demo`. It has no executable attachment, so it does not change ordinary runs of `cat` [[401]](#ref-401):

```text
profile lsm-demo flags=(enforce) {
    #include <abstractions/base>
    /usr/bin/cat ix,
    /srv/lsm-demo/allowed.txt r,
}
```

Load the profile and run the two reads under it. The `ix` rule executes `cat` without leaving the selected profile [[401]](#ref-401) [[402]](#ref-402) [[420]](#ref-420).

```sh
sudo apparmor_parser -r /etc/apparmor.d/lsm-demo
aa-exec -p lsm-demo -- /usr/bin/cat /srv/lsm-demo/allowed.txt
aa-exec -p lsm-demo -- /usr/bin/cat /srv/lsm-demo/blocked.txt
```

The first read succeeds; the second gets permission denied. Check the audit or kernel log for `apparmor="DENIED"` with `profile="lsm-demo"` and the blocked path [[332]](#ref-332). This is a file-rule demonstration, not a production profile.

## 5. Containers

Docker Engine generates and loads a profile named `docker-default` and normally applies it to containers. A privileged container that has no explicit profile uses `unconfined` [[333]](#ref-333). The Docker page covers Docker Engine. It does not establish the same default for every container runtime.

### 5.1 Kubernetes defaults and node support

The `appArmorProfile` security-context field is stable since v1.31. Before v1.30, AppArmor was configured with annotations. A container-level setting overrides the pod-level setting [[349]](#ref-349).

| **Setting** | **What the node does** |
|----|----|
| Explicit `RuntimeDefault` | Uses the container runtime's default profile. The kubelet rejects the pod if AppArmor is not enabled on that node |
| Field omitted at both levels | Applies the runtime default only on a node with AppArmor enabled. A node without it can admit the pod without AppArmor confinement |
| `Localhost` | Uses the profile named by `localhostProfile`. Load it on every node where the pod can run; otherwise the container cannot start there |
| `Unconfined` | Requests no AppArmor confinement for the container, not a named profile in AppArmor's `unconfined` mode |

These are node and runtime behaviors, not a guarantee that API admission or scheduling checked the node's configuration. Use an explicit profile where required and verify AppArmor support on eligible nodes [[349]](#ref-349) [[350]](#ref-350).

## 6. User namespaces on Ubuntu

Ubuntu uses AppArmor to restrict what unprivileged processes can do inside a user namespace.

- Ubuntu 23.10 introduced selective restrictions as an opt-in [[334]](#ref-334).
- The Ubuntu 24.04 release notes describe a default policy. Unconfined applications can create user namespaces, but the policy denies the capabilities they would gain inside. A profile for a specific application can allow its use [[335]](#ref-335).

If an application breaks after an upgrade, check whether its profile needs to allow user namespaces.

## 7. Security record

AppArmor is kernel code, and it has had vulnerabilities. In March 2026, Qualys described nine AppArmor vulnerabilities in its CrackArmor advisory. They included a confused-deputy flaw that let a local unprivileged user manipulate profiles, and memory-safety flaws used for local root escalation on the systems that Qualys tested. The advisory said that CVEs had not yet been assigned when it was published [[336]](#ref-336).

The lesson matches [Linux Security Modules](README.md#6-what-lsms-do-not-do). An LSM reduces what a compromised program can do, and it does not replace patching the kernel.

## 8. Checklist

- [ ] Every network-facing service has a profile in `enforce` mode.
- [ ] Profiles come from tested runs, and you reviewed each generated rule.
- [ ] `aa-status` shows no expected service as unconfined.
- [ ] Containers use a runtime default or a named profile, and no pod omits the field where confinement is required.
- [ ] Privileged containers are justified; Docker's default profile does not confine them.
- [ ] The kernel receives security updates, including AppArmor fixes.
- [ ] Denials leave the device. See [LSMs in practice](practice.md).

## Read next

See [LSMs in practice](practice.md) for rollout and audit collection, or [SELinux](selinux.md) to compare file labels with AppArmor paths.

## References

<a id="ref-329"></a>[329] Linux kernel documentation, "AppArmor." <https://docs.kernel.org/admin-guide/LSM/apparmor.html>

<a id="ref-330"></a>[330] Debian manual pages, "apparmor.d(5)." <https://manpages.debian.org/testing/apparmor/apparmor.d.5.en.html>

<a id="ref-331"></a>[331] Debian Wiki, "AppArmor: how to use." <https://wiki.debian.org/AppArmor/HowToUse>

<a id="ref-332"></a>[332] Ubuntu Server documentation, "AppArmor." <https://documentation.ubuntu.com/server/how-to/security/apparmor/>

<a id="ref-333"></a>[333] Docker documentation, "AppArmor security profiles for Docker." <https://docs.docker.com/engine/security/apparmor/>

<a id="ref-334"></a>[334] Ubuntu, "Restricted unprivileged user namespaces in Ubuntu 23.10." <https://ubuntu.com/blog/ubuntu-23-10-restricted-unprivileged-user-namespaces>

<a id="ref-335"></a>[335] Ubuntu Community Hub, "Ubuntu 24.04 LTS (Noble Numbat) release notes." <https://discourse.ubuntu.com/t/ubuntu-24-04-lts-noble-numbat-release-notes/39890>

<a id="ref-336"></a>[336] Qualys, "CrackArmor: AppArmor vulnerabilities," advisory, March 10, 2026. <https://cdn2.qualys.com/advisory/2026/03/10/crack-armor.txt>

<a id="ref-349"></a>[349] Kubernetes documentation, "Restrict a Container's Access to Resources with AppArmor." <https://kubernetes.io/docs/tutorials/security/apparmor/>

<a id="ref-350"></a>[350] Kubernetes documentation, "Configure a Security Context for a Pod or Container." <https://kubernetes.io/docs/tasks/configure-pod-container/security-context/>

<a id="ref-352"></a>[352] Kubernetes documentation, "Linux kernel security constraints for Pods and containers." <https://kubernetes.io/docs/concepts/security/linux-kernel-security-constraints/>

<a id="ref-401"></a>[401] AppArmor project, `apparmor.d(5)` source (profile modes, attachments, and file rules). <https://gitlab.com/apparmor/apparmor/-/blob/master/parser/apparmor.d.pod>

<a id="ref-402"></a>[402] AppArmor project, `apparmor_parser(8)` source. <https://gitlab.com/apparmor/apparmor/-/blob/master/parser/apparmor_parser.pod>

<a id="ref-420"></a>[420] AppArmor project, `aa-exec(1)` source. <https://gitlab.com/apparmor/apparmor/-/blob/master/binutils/aa-exec.pod>
