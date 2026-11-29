# Redfish Implementations — OpenBMC bmcweb

Living document.

Related pages: [Redfish protocol and data model](README.md) · [DMTF Specifications](../DMTF-Specifications.md#redfish) · [SPDM](../SPDM-Framework.md) · [PLDM](../PLDM-Framework.md).

## Contents

- [Overview](#overview)
- [bmcweb request architecture](#bmcweb-request-architecture)
- [Mapping local state to resources](#mapping-local-state-to-resources)
- [Authorization and request validation](#authorization-and-request-validation)
- [Sessions, tasks, and events](#sessions-tasks-and-events)
- [Process and threading model](#process-and-threading-model)
- [HTTP stack](#http-stack)
- [TLS and OpenSSL](#tls-and-openssl)
- [Authentication paths](#authentication-paths)
- [Session lifecycle](#session-lifecycle)
- [D-Bus data flow](#d-bus-data-flow)
- [Integration with OpenBMC components](#integration-with-openbmc-components)
- [Event service path](#event-service-path)
- [Aggregation and queries](#aggregation-and-queries)
- [Upstream changes in flight](#upstream-changes-in-flight)
- [Feature availability](#feature-availability)
- [Testing and conformance](#testing-and-conformance)
- [References](#references)

## Overview

This page describes how Redfish is implemented in OpenBMC, focusing on `bmcweb`. It is an architecture guide, not a complete feature inventory, conformance claim, security audit, or hardware qualification. The Redfish protocol and resource model are described on the [Redfish protocol page](README.md).

| Component | Responsibility |
|:--|:--|
| DMTF Redfish standards and schemas | Define the external HTTP contract, resource types, properties, actions, registries, and messages |
| `bmcweb` | Serves HTTP(S), registers Redfish routes, authorizes requests, creates JSON responses, and bridges supported resources to local services |
| OpenBMC providers | Publish state and operations through D-Bus or other local interfaces consumed by route handlers |
| Platform configuration and image build | Determine which services, features, routes, and platform resources are available in a product image |

## bmcweb request architecture

`bmcweb` is the OpenBMC web server and Redfish implementation. Redfish routes are registered by resource handlers; each handler validates the request, checks route privileges, performs any required local asynchronous work, and builds the Redfish response. Resource handlers are organized under `redfish-core/lib/` in the upstream [bmcweb repository](https://github.com/openbmc/bmcweb).

A common OpenBMC path is:

1. The client connects over the configured HTTP(S) endpoint and authenticates.
2. The route applies authorization and validates method, URI parameters, headers, and request JSON.
3. The handler queries a local provider, commonly through D-Bus and ObjectMapper, or invokes a service operation.
4. The handler maps provider data into schema-shaped Redfish JSON and returns the status, headers, and body.
5. For long-running work, the handler may create a task; for subscriptions, event delivery is handled as a separate asynchronous path.

This is an implementation pattern, not a requirement that every Redfish resource be sourced from D-Bus.

## Mapping local state to resources

Redfish resources are assembled from OpenBMC service contracts. For example, inventory and chassis information can be obtained from inventory objects, sensor values from sensor services, and power or update operations from their owning daemons. `bmcweb` translates these internal interfaces into the public Redfish schema.

This translation has important boundaries:

- A D-Bus object does not automatically become a Redfish resource. A route must expose it and apply the correct schema and policy.
- A Redfish schema property does not imply the corresponding platform service or hardware exists.
- Missing, stale, or unavailable provider data must be handled deliberately; it must not be represented as a successful operation when the requested state was not established.
- OEM properties and actions are extensions. They should remain distinguishable from standard schema behavior.

## Authorization and request validation

The route layer associates endpoints and methods with Redfish privileges. Authentication, privilege checks, JSON validation, and operation-specific authorization are related but distinct checks. A successful login does not authorize every endpoint or action.

Handlers must validate required parameters, types, enum values, and resource state before making changes. Failure responses use Redfish status and message conventions. Operations that modify system state should have explicit privilege requirements and should return a task or result that accurately reflects completion.

## Sessions, tasks, and events

`bmcweb` implements the Redfish SessionService interface and associated session lifecycle. Session tokens and user privileges are part of the management security boundary; persistence, timeout, and deployment settings affect the effective behavior.

Long-running actions can use the Redfish task model. A task records progress and outcome separately from the request that initiated it. Event subscription routes create and manage subscriptions; event providers then deliver notifications through the configured callback mechanism. Route support, event sources, filters, and retry behavior depend on the particular implementation and build.

## Process and threading model

`bmcweb` is a single process with one `boost::asio::io_context`, an `sdbusplus::asio::connection`, and systemd socket activation. Most HTTP, TLS, D-Bus, and timer work runs asynchronously on that loop, and handlers should avoid blocking where practical. The upstream `DEVELOPING.md` states the design targets (as of upstream commit `881d756`, 2026-11-25): binary and static files under about 1 MB, memory under about 10 MB, startup under about 1 s on an AST2500, LTO enabled, and no continuous resource use as a goal (for example, sensor values are read on request rather than cached). The stated priority order is readable, secure, performant.

## HTTP stack

| Layer | Implementation |
|:--|:--|
| Transport | Boost.Beast over Asio; optional HTTP/2 via nghttp2 (`http2` option); optional zstd body compression (`http-zstd`) |
| Routing | `http/routing` compile-time rule trie in `app.hpp`; each rule carries a method set and required Redfish privileges |
| Limits (HTTP/1 connection path) | Body limit `1 MiB x http-body-limit`; 4096-byte body limit for logged-out POST; 8192-byte header limit; 15 s request timeout; 15 min keep-alive idle |
| Streaming | WebSocket and server-sent-event connections for KVM, virtual media, serial console, and event streams |

## TLS and OpenSSL

TLS is provided by OpenSSL through Asio. `ssl_key_handler` builds the server context (SSLv2/v3 and TLS 1.0/1.1 disabled, renegotiation disabled, single-use DH, elliptic-curve group configuration, a cipher policy selectable with `tls-profile`) and generates a self-signed EC certificate when none is present; `ossl_wrappers` and `ossl_random` hold RAII wrappers and RNG access, with `#if` branches for OpenSSL 1.x and 3.x. Optional mutual TLS (`mutual-tls-auth`) maps the client certificate to a user. Verify exact ciphers and options against the image's bmcweb version.

At upstream commit `881d756`, `tls-profile` follows the Mozilla v5.7 guidelines and applies to both the server and outbound client contexts:

| Profile | Protocols | Ciphers |
|:--|:--|:--|
| `modern` (default) | TLS 1.3 only | `TLS_AES_128_GCM_SHA256`, `TLS_AES_256_GCM_SHA384`, `TLS_CHACHA20_POLY1305_SHA256` |
| `intermediate` | TLS 1.2 and 1.3 | Adds the Mozilla intermediate TLS 1.2 list (ECDHE/DHE with AES-GCM or ChaCha20-Poly1305) |

Both profiles use the curves `X25519:prime256v1:secp384r1`. Older bmcweb revisions have no `tls-profile` option and use a fixed cipher list instead.

Mutual TLS details (`http/mutual_tls.cpp`):

- `mutual-tls-auth` is enabled by default. Trusted CA certificates are read from `/etc/ssl/certs/authority`.
- The peer chain must verify, and the leaf must pass `X509_check_purpose` for an SSL client. There is no separate key-usage check.
- The user name is taken from the certificate according to the mapping mode. The build default comes from `mutual-tls-common-name-parsing-default` (default `CommonName`). The runtime value is `MultiFactorAuth.ClientCertificate.CertificateMappingAttribute` in AccountService, persisted as `MTLSCommonNameParseMode`.

| Mapping mode | Behavior |
|:--|:--|
| `CommonName` | Subject CN is the user name |
| `UserPrincipalName` | Uses the `ms_upn` SAN; the UPN domain must match the BMC host name (a multi-label domain can match trailing host name segments, case-insensitively), and the part before `@` is the user name |
| `Whole` | Not supported; no user is mapped |

- `RespondToUnauthenticatedClients` in the same AccountService object is the inverse of the persisted `TLSStrict` flag, which defaults to `false`. Unauthenticated TLS clients are therefore still served by default, so the no-login routes below remain reachable.

## Authentication paths

| Method | Option | Notes |
|:--|:--|:--|
| Basic | `basic-auth` | PAM check on every request; costly, so prefer sessions for bulk use |
| Session token | `session-auth`, `xtoken-auth` | `X-Auth-Token` from SessionService |
| Cookie | `cookie-auth` | `BMCWEB-SESSION` cookie with `X-XSRF-TOKEN` CSRF check |
| Client certificate | `mutual-tls-auth` | Subject maps to a local user |

Sessions and settings persist through `persistent_data` on flash-backed storage. The `insecure-*` options disable protections such as CSRF checks, TLS, and authentication, or relax request handling, and are for development only.

In `include/authentication.hpp`, methods are tried in this order: client certificate, `X-Auth-Token`, cookie, `Authorization: Token`, then `Authorization: Basic`. The first match wins. Each method needs both its build option and its runtime switch in `Oem.OpenBMC.AuthMethods` on AccountService (`TLS`, `XToken`, `Cookie`, `SessionToken`, `BasicAuth`).

| Topic | Upstream behavior |
|:--|:--|
| CSRF | Applies to cookie authentication only. Every non-GET request must carry `X-XSRF-TOKEN` equal to the session's CSRF token, compared in constant time. The check is conditional on the build option (`insecure-disable-csrf` turns it off). Login sets `XSRF-TOKEN` and `BMCWEB-SESSION` cookies with `Path=/; SameSite=Strict; Secure`, and the session cookie also has `HttpOnly`. |
| No-login routes (`isOnAllowlist`) | GET `/redfish`, `/redfish/v1`, `/redfish/v1/odata`, `/redfish/v1/$metadata`, and static web UI routes. POST `/redfish/v1/SessionService/Sessions`, `.../Sessions/Members`, and `/login`. Unauthenticated POST bodies are limited to 4096 bytes. |
| PAM | Service name `webserver`. The OpenBMC PAM stack accepts local users in the `redfish` group. |
| Roles | User roles `priv-admin`, `priv-operator`, and `priv-user` map to Redfish Administrator, Operator, and ReadOnly. Membership of the `hostconsole` group adds the host-console privilege. |

## Session lifecycle

| Property | Upstream behavior (`include/sessions.hpp`, `include/persistent_data.hpp`) |
|:--|:--|
| Token | 20 characters from `[0-9A-Za-z]` using the OpenSSL RNG (about 119 bits) |
| Idle timeout | 1800 s by default; changeable with PATCH `SessionService.SessionTimeout` |
| Expiry | Expired sessions are swept on the next session lookup, at most once per second; there is no timer |
| Count limits | No session-count cap. The HTTP/1 connection path rejects connections beyond a limit of 200 |
| Persistence | `bmcweb_persistent_data.json` in the service state directory, holding the timeout, persistent sessions, auth-method switches, and EventService configuration |

## D-Bus data flow

```mermaid
sequenceDiagram
    participant C as Client
    participant B as bmcweb
    participant M as ObjectMapper
    participant S as Provider daemon
    C->>B: GET /redfish/v1/Chassis/x/Sensors
    B->>B: Authenticate, check privilege
    B->>M: GetSubTree / GetAssociatedSubTree
    M-->>B: service, path, interfaces
    B->>S: GetManagedObjects or GetAll
    S-->>B: properties
    B-->>C: Redfish JSON
```

Per `docs/DBUS_USAGE.md`, interfaces and paths are optional: a missing interface omits the property rather than failing, while a type mismatch is an error (HTTP 500). Handlers use the mapper when several implementations are possible and a well-known name when there is a single producer. Shared helpers in `dbus_utility` wrap `getSubTree`, `getAssociatedSubTree`, `getManagedObjects`, `getProperty`, and `getAllProperties`.

## Integration with OpenBMC components

bmcweb holds no hardware state itself. The D-Bus system bus acts as a crossbar: bmcweb, the IPMI and PLDM front ends, and the provider daemons each attach once, and any client reaches any provider through ObjectMapper lookups, method calls, property reads, and signals.

```mermaid
flowchart LR
    C["Redfish client"] -->|"HTTPS"| B["bmcweb"]
    B --> BUS["D-Bus system bus<br/>and ObjectMapper"]
    I["IPMI and PLDM front ends"] --> BUS
    BUS --> P1["Inventory and sensors"]
    BUS --> P2["Power and host state"]
    BUS --> P3["Logging and dumps"]
    BUS --> P4["Software and update"]
```

Most requests take the D-Bus path. A few features bypass the bus: PAM authentication, journal-backed log entries, the KVM WebSocket proxy to the local VNC port, and virtual media over NBD. The serial console WebSocket calls the console service's D-Bus `Connect()` method to obtain a Unix socket FD, then streams over that socket.

| Redfish area | Typical provider |
|:--|:--|
| Inventory, chassis, boards | entity-manager, inventory manager |
| Sensors, thresholds | dbus-sensors, phosphor-hwmon, PLDM |
| Fan and thermal | phosphor-pid-control |
| Power and host state | x86-power-control or phosphor-state-manager |
| Event and system logs | phosphor-logging, sel-logger |
| Dumps | phosphor-debug-collector |
| Firmware inventory and update | phosphor-software-manager |
| Accounts and sessions | phosphor-user-manager, PAM |
| Network | systemd-networkd, phosphor-networkd |
| PLDM devices, RDE | pldm daemon |
| Time, host name, certificates | timedated, phosphor-certificate-manager, phosphor-networkd (host name) |

Providers vary by image; this table shows the common upstream pattern, not a guarantee.

## Event service path

The EventService manager stores push subscriptions (persisted; SSE subscriptions are not persisted), filters events, and delivers them through `http_client`, which keeps outbound connection pools with queueing and retry behavior. Log-based events come from journal or filesystem watchers. SSE subscriptions reuse the HTTP stack. Delivery is best effort; the subscriber must tolerate loss, duplication, and reordering unless the deployment documents otherwise.

```mermaid
flowchart LR
    SRC["Log sources<br/>journal or filesystem watcher"] --> ES["EventService manager<br/>stores and filters subscriptions"]
    ES --> HC["http_client<br/>connection pool, queue, retry"]
    HC --> PUSH["Push subscriber"]
    ES --> SSE["SSE connection"]
    SSE --> STREAM["Streaming subscriber"]
```

Upstream EventService behavior at `881d756`:

| Area | Behavior |
|:--|:--|
| Limits | 20 subscriptions in total, of which at most 10 can be SSE |
| Retry settings | Defaults: 3 attempts, 30 s interval. PATCH accepts `DeliveryRetryAttempts` 1-3 and `DeliveryRetryIntervalSeconds` 5-180. |
| Retry policy | `DeliveryRetryPolicy` accepts `TerminateAfterRetries`, `SuspendRetries`, and `RetryForever`. The `http_client` default is `TerminateAfterRetries`, and whether a subscription is deleted after the retries are exhausted depends on the policy that the subscription selects. |
| `http_client` | Subscription delivery uses a one-connection pool by default. A pool of 20 is the aggregation policy. The request queue holds 500 |
| Event sources | `FilesystemLogWatcher` (inotify on `/var/log/redfish`) by default. `DbusLogWatcher` is used only when both `redfish-dbus-log` and `experimental-redfish-dbus-log-subscription` are enabled; both are off by default. |
| Advertised values | `RegistryPrefixes`: Base, OpenBMC, TaskEvent, HeartbeatEvent. `ResourceTypes`: Task, Heartbeat. |
| SSE | `GET /redfish/v1/EventService/SSE` requires the same privilege as creating a subscription. Supports `$filter` and `Last-Event-Id` replay from a 200-event ring. The filter applies to event-log records, replay sends buffered entries without applying it, and ordinary log events are not inserted into that ring. `SSEFilterPropertiesSupported` is true for EventFormatType, MessageId, MetricReportDefinition, and RegistryPrefix. |
| `SubmitTestEvent` | On successful parsing and submission, returns 204. It does not validate the body against a registry, and sends an `#Event.v1_4_0.Event` to every subscription without applying subscription filters |
| Push-style | `insecure-push-style-notification` ("HTTP push style eventing") is disabled by default |

## Aggregation and queries

Redfish aggregation (`redfish-aggregation`, off by default) lets one BMC front a satellite BMC configured through an entity-manager `SatelliteController` object, forwarding prefixed requests over HTTP without authentication, so that path suits only a trusted private link. Upstream also supports aggregation sources that are created through Redfish, with HTTP or HTTPS and optional Basic credentials. Query parameters (`$expand`, `$select`, `$top`, `$skip`, `$filter`, `only`) are parsed in `query_param.hpp`; `$expand` multiplies D-Bus calls per level, so cost grows with depth and collection size on a small BMC.

## Upstream changes in flight

As of 2026-11, the upstream options marked experimental indicate active areas: multi-computer-system support (`experimental-redfish-multi-computer-system`), running bmcweb as an unprivileged user (`experimental-bmcweb-user`), and D-Bus log subscription (`experimental-redfish-dbus-log-subscription`). D-Bus based UpdateService (`redfish-updateservice-use-dbus`) is not experimental and is enabled by default upstream. Review status on [gerrit.openbmc.org](https://gerrit.openbmc.org/q/repo:openbmc/bmcweb) before depending on any of them; change numbers are intentionally not listed because they were not verified.

## Feature availability

Upstream bmcweb has build-time options, and downstream products can add or disable features. Availability can also depend on platform services and configuration. Therefore:

- A route in source does not prove that the feature is enabled in a shipped image.
- A schema file or collection link does not prove full support for every operation or property in that schema.
- A vendor-specific route or OEM extension is not automatically part of upstream OpenBMC.
- A successful request on one platform does not qualify every product image or hardware configuration.

Upstream `meson.options` inventory at `881d756` (all 56 active options, in file order). Many feature options generate `BMCWEB_*` compile-time constants, so a disabled feature's routes are not compiled in or not registered. Other options configure build or systemd artifacts.

| Option | Type | Default | Explanation |
|:--|:--|:--|:--|
| `kvm` | feature | enabled | KVM host video WebSocket at `/kvm/0`, which proxies to the local VNC port. |
| `tests` | feature | enabled | Builds the unit tests. |
| `fuzz-tests` | feature | disabled | Builds the fuzzing targets. |
| `vm-websocket` | feature | enabled | Virtual Media WebSocket at `/vm/0/0`. The `/nbd/<id>` proxy belongs to the disabled `vm-nbdproxy` option. |
| `rest` | feature | disabled | Legacy phosphor REST D-Bus API, where URL paths map directly to D-Bus object paths. |
| `redfish` | feature | enabled | Redfish service under `/redfish/v1/`. |
| `host-serial-socket` | feature | enabled | Host serial console WebSocket at `/console0`. |
| `static-hosting` | feature | enabled | Serves static web UI files from `/usr/share/www`. |
| `redfish-bmc-journal` | feature | enabled | BMC journal log service at `/redfish/v1/Managers/bmc/LogServices/Journal`. |
| `redfish-cpu-log` | feature | disabled | CPU crash dump log service at `Systems/system/LogServices/Crashdump`. |
| `redfish-dump-log` | feature | enabled | Dump log services (BMC and system dumps) under `Managers` and `Systems`. |
| `redfish-dbus-log` | feature | disabled | Serves EventLog entries from phosphor-logging D-Bus objects instead of the journal-based event log. |
| `experimental-redfish-dbus-log-subscription` | feature | disabled | Event subscriptions driven by D-Bus log entries. Its description says it is non-functional because of `MessageId` handling, is scheduled for removal from Q2 2026, and is not for production. |
| `redfish-host-logger` | feature | enabled | Host serial log service at `LogServices/HostLogger`, backed by phosphor-hostlogger. |
| `redfish-eventlog-location` | combo | `systems` | Places the EventLog service under `Systems` or `Managers`. Choices: `systems`, `managers`. |
| `redfish-provisioning-feature` | feature | disabled | Adds provisioning status (`ProvisioningStatus`) to the `ComputerSystem` resource. |
| `redfish-manager-uri-name` | string | `bmc` | ID of the BMC Manager resource in URIs (`/redfish/v1/Managers/bmc`). |
| `redfish-system-uri-name` | string | `system` | ID of the ComputerSystem resource in URIs (`/redfish/v1/Systems/system`). |
| `redfish-fabric-uri-name` | string | `fabric` | ID of the Fabric resource in URIs. |
| `bmcweb-logging` | combo | `error` | Log level. Choices: `disabled`, `enabled` (same as `debug`), `debug`, `info`, `warning`, `error`, `critical`. |
| `basic-auth` | feature | enabled | HTTP Basic authentication. |
| `session-auth` | feature | enabled | Session token authentication through the `Authorization: Token <token>` header. |
| `xtoken-auth` | feature | enabled | Session token authentication through the `X-Auth-Token` header, as used by Redfish sessions. When disabled, AccountService rejects enabling XToken. |
| `cookie-auth` | feature | enabled | Cookie session authentication used by the web UI, with CSRF token checks. |
| `mutual-tls-auth` | feature | enabled | TLS client certificate authentication. Requires `insecure-disable-ssl` to be disabled. |
| `mutual-tls-common-name-parsing-default` | combo | `CommonName` | Default way to derive the user name from a client certificate. No value is set, so Meson uses the first choice. Choices: `CommonName`, `Whole`, `UserPrincipalName`. |
| `ibm-management-console` | feature | disabled | IBM Management Console routes under `/ibm/v1/`. |
| `google-api` | feature | disabled | Google-specific routes under `/google/v1/`. |
| `http-body-limit` | integer | 30 | Maximum request body size in MiB. Range 0–512. |
| `http-zstd` | feature | enabled | zstd compression and decompression of HTTP bodies. |
| `redfish-new-powersubsystem-thermalsubsystem` | feature | enabled | `PowerSubsystem` and `ThermalSubsystem` resources and their children, and lists all sensors in `SensorCollection`. |
| `redfish-use-hardcoded-system-location-indicator` | feature | enabled | Drives `ComputerSystem` `LocationIndicatorActive` through the hard-coded LED groups `enclosure_identify_blink` and `enclosure_identify`. Its description schedules removal for June 2026. |
| `redfish-allow-deprecated-power-thermal` | feature | disabled | Deprecated `Chassis` `Power` and `Thermal` resources. Its description schedules removal for June 2026. |
| `redfish-allow-rotational-fans` | feature | enabled | Reports `fan_tach` sensors with reading type `Rotational`; Redfish 2025.3 uses `Percent` instead. Its description says the default changes to disabled in June 2026 and the code is removed in June 2027. |
| `redfish-oem-manager-fan-data` | feature | enabled | OEM fan PID and Stepwise controller data on the Manager resource (`OpenBMCManager` OEM schema). |
| `redfish-updateservice-use-dbus` | feature | enabled | UpdateService uses the `xyz.openbmc_project.Software.Update` D-Bus interface instead of writing images to `/tmp/images`. |
| `redfish-allow-simple-update` | feature | disabled | `UpdateService.SimpleUpdate` action. Its description says it is currently non-functional and recommends `MultipartHttpPushUri`. |
| `https_port` | integer | 443 | Main HTTPS listen port. Range -1–65535; -1 disables it and relies on `additional-ports`. The name uses an underscore. |
| `additional-ports` | array | `[]` | Extra listen ports. |
| `additional-protocol` | array | `[]` | Protocol for each entry in `additional-ports`, by index: `http`, `https` or `both`. The option description promises this behavior, but the upstream socket generator does not read it and uses HTTPS. |
| `additional-bind-to-device` | array | `[]` | Network device each additional socket binds to (`SO_BINDTODEVICE`), by index. |
| `additional-auth` | array | `[]` | `auth` or `noauth` for each additional socket, by index. Unset entries default to `auth`. |
| `tls-profile` | combo | `modern` | Mozilla TLS profile for the server and outbound client contexts. `modern` allows TLS 1.3 only; `intermediate` allows TLS 1.2 and 1.3. |
| `dns-resolver` | combo | `systemd-dbus` | Resolver for outbound connections: `systemd-dbus` (systemd-resolved over D-Bus) or `asio`. `asio` cannot resolve when Boost threading is disabled. |
| `redfish-aggregation` | feature | disabled | Aggregates resources from satellite BMCs. |
| `hypervisor-computer-system` | feature | disabled | Hypervisor ComputerSystem at `/redfish/v1/Systems/hypervisor`. |
| `experimental-redfish-multi-computer-system` | feature | disabled | Staging support for multiple host ComputerSystems. Its description schedules removal for 1 January 2027 and says it is not for production. |
| `experimental-bmcweb-user` | feature | disabled | Runs bmcweb as the unprivileged `bmcweb` user. Experimental; its description schedules removal for Q1 2026. |
| `http2` | feature | enabled | HTTP/2 support through nghttp2. |
| `watchdog-timeout-seconds` | integer | 120 | systemd watchdog timeout in seconds. Range 0–600; 0 disables the watchdog. |
| `insecure-disable-csrf` | feature | disabled | Disables the `X-XSRF-TOKEN` check on non-GET requests and WebSocket upgrades that use cookie authentication. Insecure. |
| `insecure-disable-ssl` | feature | disabled | Disables TLS so sockets serve plain HTTP. Insecure. |
| `insecure-disable-auth` | feature | disabled | Disables authentication and authorization on all ports. Insecure. |
| `insecure-ignore-content-type` | feature | disabled | Parses request bodies as JSON even without a JSON `Content-Type` header. Insecure. |
| `insecure-push-style-notification` | feature | disabled | Allows plain-HTTP destinations for push-style event delivery. Insecure. |
| `insecure-enable-redfish-query` | feature | disabled | Enables the `$expand` and `$filter` query parameters. Experimental. |

`vm-nbdproxy` remains in the file but is commented out and therefore not an available option.

Consult the product image configuration for actual enablement.

## Testing and conformance

Tests should cover protocol behavior and the implementation boundary:

| Test area | Examples |
|:--|:--|
| Schema and representation | Required properties, OData annotations, link correctness, collection pagination |
| HTTP behavior | Supported methods, status codes, headers, conditional updates where implemented |
| Input and errors | Missing or invalid parameters, unsupported values, inaccessible resources, provider errors |
| Security | Authentication, privilege checks, session expiry, unauthorized action attempts, sensitive data exposure |
| Asynchronous behavior | Task creation, progress, completion/failure reporting, duplicate action handling |
| Events | Subscription lifecycle, filter behavior, delivery failures, deletion and cleanup |
| Platform integration | Provider availability, state transitions, and operation results on each target configuration |

DMTF's [Redfish Developer Essentials](https://redfish.dmtf.org/essentials) links schemas and developer tools, including service-validation resources. A validator's result applies only to its documented checks and test inputs; it does not prove hardware correctness, complete protocol conformance, or security of the deployment.

## References

- [OpenBMC bmcweb](https://github.com/openbmc/bmcweb)
- [bmcweb `meson.options`](https://github.com/openbmc/bmcweb/blob/master/meson.options)
- [Redfish protocol and data model](README.md)
- [DMTF Specifications](../DMTF-Specifications.md#redfish)
- [DMTF Redfish Developer Essentials](https://redfish.dmtf.org/essentials)
