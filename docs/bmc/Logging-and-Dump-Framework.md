# Logging and Dump Framework

Living document. Snapshot dates are given per inventory.

Related pages: [DMTF Specifications](DMTF-Specifications.md) · [SPDM](SPDM-Framework.md) · [MCTP](MCTP-Framework.md) · [PLDM](PLDM-Framework.md).

## Contents

- [Abstract](#abstract)
- [Standards and scope](#standards-and-scope)
- [Architecture](#architecture)
- [Log entry model](#log-entry-model)
- [Dump model and taxonomy](#dump-model-and-taxonomy)
- [Lifecycle, capacity and offload](#lifecycle-capacity-and-offload)
- [Authentication and security](#authentication-and-security)
- [Error reporting](#error-reporting)
- [Relationship to OpenBMC](#relationship-to-openbmc)
- [Implementations](#implementations)
  - [Overview](#overview)
  - [phosphor-logging](#phosphor-logging)
  - [phosphor-debug-collector](#phosphor-debug-collector)
  - [phosphor-sel-logger](#phosphor-sel-logger)
  - [bmcweb log services](#bmcweb-log-services)
- [Changes in flight](#changes-in-flight)
- [Feature availability](#feature-availability)
- [Testing and conformance](#testing-and-conformance)
- [References](#references)

## Abstract

A BMC records two kinds of diagnostic evidence. **Event logs** are small, structured records — a message identifier, severity, timestamp and arguments — that describe a condition at the moment it happened. **Dumps** are opaque archives — process cores, kernel panic records, journal snapshots, host crash data — collected on demand or after a failure so that the condition can be analyzed later. Both have to survive daemon restarts and limited flash, both are exposed to management clients through Redfish `LogService` resources, and both can trigger EventService notifications.

This page describes the shared model: who produces logs and dumps, how they are represented on D-Bus, how their lifecycle, capacity and offload are bounded, and how they surface over Redfish and IPMI. The OpenBMC daemons that implement the model are described in [Implementations](#implementations).

## Standards and scope

This page covers what the controller produces and exposes. For collection outside the BMC, see [Collection and telemetry pipelines](../systems-observability/pipelines.md). For interpreting a reset across sources, see [Host and chassis state](host-and-chassis-state.md) and the [unexpected host reset walkthrough](../systems-observability/host-reset.md). For CPER decoding and hardware RAS tiers, see [Hardware RAS and crashdump](ras-and-crashdump.md).

| Document | Role |
|:--|:--|
| DMTF DSP0268 Redfish Schema — `LogService`, `LogEntry` | Management-facing collection of log entries and dump entries; `ClearLog` and `CollectDiagnosticData` actions |
| DMTF Redfish message registries (`Base`, `LogService`, OEM) | `MessageId` vocabulary for event-type log entries and EventService events |
| IPMI v2.0 System Event Log (SEL) | Legacy fixed-format event records consumed by in-band and out-of-band IPMI clients |
| UEFI Common Platform Error Record (CPER), UEFI Specification Appendix N | Host and device hardware error records forwarded to the BMC for logging |
| systemd journal and syslog (RFC 5424) | Free-form daemon diagnostics and the transport for structured `REDFISH_MESSAGE_ID` records |
| Linux pstore / ramoops and systemd-coredump | Kernel panic/oops records preserved across reboot, and user-space process cores |

In scope: BMC-resident event logs, BMC dumps, fault logs, host-originated system dumps stored on the BMC, and their Redfish/IPMI exposure. Out of scope: host OS logging, telemetry metric reports, POST code capture details and crash-analysis tooling.

## Architecture

![Logging and dump architecture](assets/logging/logging-dump-architecture.svg)

The framework separates four roles:

1. **Producers** — daemons, the kernel and the host report conditions. A daemon commits a structured event; the kernel leaves pstore records or the system leaves a core file; the host delivers SEL, CPER or crash data over IPMI, PLDM or another transport.
2. **Recorders** — a log manager owns event entries on D-Bus and a dump manager owns dump entries. Each enforces capacity, persists its entries, and exposes create, delete and delete-all operations.
3. **Collectors** — watchers turn an external artifact (a core file, a pstore record, an error log of interest) into a dump request; a collection script gathers the archive contents through plugins.
4. **Consumers** — the Redfish service maps entries to `LogService` collections and emits EventService events; IPMI presents the SEL view; remote syslog forwards journal content off the BMC.

## Log entry model

An event log entry is a D-Bus object under the log manager's namespace with an `Entry` interface carrying:

| Property | Meaning |
|:--|:--|
| `Id`, `Timestamp`, `UpdateTimestamp` | Monotonic entry number and creation/update time (ms since epoch) |
| `Severity` | `Emergency`, `Alert`, `Critical`, `Error`, `Warning`, `Notice`, `Informational`, `Debug` |
| `Message`, `EventId`, `AdditionalData` | Message identifier, optional event identifier, and key/value arguments |
| `Resolution`, `Resolved` | Suggested action and whether the condition has been cleared |
| `ServiceProviderNotify` | Whether the entry should be reported to a service provider |

Entries also implement `Object.Delete`, `Association.Definitions` (callouts to inventory), `Software.Version` (firmware that created the entry) and `Common.FilePath` (persisted file). A client creates an entry with `Logging.Create.Create(Message, Severity, AdditionalData)` or attaches first-failure data with `CreateWithFFDCFiles`; daemons normally use the `lg2::commit` API, which can write the event to D-Bus, to the journal, or both.

Redfish maps the eight D-Bus levels onto three `Health` values: `Alert`, `Critical`, `Emergency` and `Error` become **Critical**; `Warning` stays **Warning**; `Debug`, `Informational` and `Notice` become **OK**.

## Dump model and taxonomy

A dump manager publishes one `Dump.Create` object per dump class under `/xyz/openbmc_project/dump/<class>` and one entry per archive under `/xyz/openbmc_project/dump/<class>/entry/<id>`.

| Class | Typical contents | Created by |
|:--|:--|:--|
| BMC | BMC state archive: journal, failed services, inventory, network, cores, pstore, elog, plugin output | Client request, core-file watcher, pstore watcher, error-log watcher |
| FaultLog | Fault records produced by BMC services | BMC services |
| System | Host-originated data stored on the BMC (crash, CPER) | Host transport |
| Resource | Host resource dumps | Host transport |

`CreateDump(a{sv} AdditionalData) → o Path` accepts these `CreateParameters` keys:

| Key | Meaning |
|:--|:--|
| `OriginatorId`, `OriginatorType` | Who asked: `Client`, `Internal` or `SupportingService` |
| `DumpType` | `UserRequested`, `ApplicationCored`, `ErrorLog`, `Ramoops` |
| `FilePath` | Pre-collected file to adopt (core, pstore record) |
| `ErrorType`, `EventId` | Error-log classification and associated event |

A dump entry implements `Dump.Entry` (`Size`, `Offloaded`, `OffloadUri`, `InitiateOffload`, `GetFileHandle`), `Common.Progress` (`Status`: `NotStarted`, `InProgress`, `Completed`, `Failed`, `Aborted`, plus start/completed times), `Common.OriginatedBy`, `Time.EpochTime` and `Object.Delete`, with a class-specific marker such as `Dump.Entry.BMC`.

Example — request a BMC dump and watch its progress:

```sh
busctl call xyz.openbmc_project.Dump.Manager /xyz/openbmc_project/dump/bmc \
    xyz.openbmc_project.Dump.Create CreateDump a{sv} 0
# o "/xyz/openbmc_project/dump/bmc/entry/3"
busctl get-property xyz.openbmc_project.Dump.Manager \
    /xyz/openbmc_project/dump/bmc/entry/3 xyz.openbmc_project.Common.Progress Status
```

## Lifecycle, capacity and offload

- **Asynchronous creation.** `CreateDump` returns the entry path immediately; collection runs in a child process and the entry's `Progress.Status` moves to `Completed` when the finished archive appears in the dump directory. Redfish wraps this in a `Task` that completes on `Completed` and is cancelled on `Failed` or `Aborted`.
- **Bounded storage.** Event logs are capped by count, separately for informational and non-informational severities, and the oldest entry is discarded first. Dumps are bounded by a per-dump maximum size and a total dump-area size; when space runs out the manager either rotates out the oldest dumps or rejects the request with `QuotaExceeded`, depending on build configuration.
- **Persistence.** Entries are serialized to flash so that they reappear after a daemon or BMC restart.
- **Concurrency.** The BMC dump manager refuses a second user-requested dump while one is in progress (`Unavailable`).
- **Offload.** A client downloads the archive (Redfish `AdditionalDataURI` / `attachment`), or the manager pushes it to an `OffloadUri`; `Offloaded` records completion. Deleting the entry removes the file.
- **Clear.** `Collection.DeleteAll` on the manager removes all entries of that manager; Redfish exposes it as `LogService.ClearLog`.

## Authentication and security

- Redfish log and dump resources require an authenticated session. Reading services, collections and entries needs `Login`. Deleting an entry, and `ClearLog` or `CollectDiagnosticData` on Manager log services (BMC dump, FaultLog), need `ConfigureManager`. `ClearLog` and `CollectDiagnosticData` on Systems log services (system dump, crashdump) need `ConfigureComponents`.
- Dump archives can contain credentials in process memory, network configuration and host data. Treat them as sensitive: keep them in a root-owned area, transfer them only over authenticated, encrypted channels, and delete them after offload.
- Event-log arguments are client- or host-influenced strings. Producers must bound their length and strip control characters before they reach the journal, a syslog server or a Redfish payload.
- Capacity limits protect flash from exhaustion by a flood of events or repeated dump requests; rate limiting at the journal and syslog layers protects against log storms.

## Error reporting

| D-Bus error | Condition | bmcweb `CollectDiagnosticData` response |
|:--|:--|:--|
| `Dump.Create.Error.QuotaExceeded` | No room for a new dump and rotation is not configured (or nothing left to rotate) | `InternalError` |
| `Dump.Create.Error.Disabled` | Dump class disabled | `ServiceDisabled` |
| `Common.Error.Unavailable` | A dump of this kind is already in progress | `ResourceInUse` |
| `Common.Error.NotAllowed` | Operation not permitted in the current host or BMC state | `ResourceInStandby` |
| `Common.Error.InvalidArgument` | Unknown or malformed `CreateParameters` | `InternalError` |
| `File.Error.Open` / `File.Error.Write` | Archive or persisted entry cannot be read or written | `InternalError` |

phosphor-debug-collector marks a BMC dump complete only when its archive is written; a collection that exits without an archive leaves the entry `InProgress`.

## Relationship to OpenBMC

OpenBMC implements the recorders as two daemons — `phosphor-logging` (`xyz.openbmc_project.Logging`) and `phosphor-debug-collector` (`xyz.openbmc_project.Dump.Manager`) — with the contract defined in `phosphor-dbus-interfaces`. bmcweb maps both to Redfish, and IPMI SEL is produced by `phosphor-sel-logger` and the IPMI host stack.

| Concern | Logging and dump boundary |
|:--|:--|
| Event record contract | `xyz.openbmc_project.Logging.{Entry,Create}` |
| Dump contract | `xyz.openbmc_project.Dump.{Create,Entry,Entry.*}`, `Common.Progress`, `Common.OriginatedBy` |
| Archive contents | `dreport` and its plugins |
| Core and kernel artifacts | systemd-coredump and pstore, adopted through watchers |
| Management exposure | bmcweb `LogService` / `LogEntry`, EventService |
| Legacy exposure | IPMI SEL |
| Off-BMC forwarding | rsyslog remote server configured through `phosphor-rsyslog-config` |

## Implementations

### Overview

This page describes how event logging and dump collection are implemented in OpenBMC. It is an architecture guide, not a complete feature inventory, conformance claim or security audit. The shared model is described above. The implementation inventory was last updated on 2026-11-14.

Source references: phosphor-logging `508a09f`, phosphor-debug-collector `5b251e0`, phosphor-sel-logger `4f43654`, bmcweb `24a9dcf13`, phosphor-dbus-interfaces `65074b3c`.

| Component | Responsibility |
|:--|:--|
| `phosphor-dbus-interfaces` | Defines `Logging.*`, `Dump.*`, `Common.Progress` and `Common.OriginatedBy` contracts and their errors |
| `phosphor-logging` | `lg2` logging and event API; `phosphor-log-manager` owns event entries; CPER processor; remote syslog configuration |
| `phosphor-debug-collector` | `phosphor-dump-manager` owns dump entries; core, ramoops and error-log watchers; `dreport` collection script and plugins |
| `phosphor-sel-logger` | IPMI SEL records from sensor thresholds, watchdog and host events |
| `bmcweb` | Redfish `LogService`/`LogEntry` routes, dump tasks and attachments, EventService delivery of log events |
| systemd-coredump, pstore, rsyslog | Produce core files and kernel crash records; filter and forward journal records |

### phosphor-logging

#### Executables and D-Bus objects

| Executable | Role |
|:--|:--|
| `phosphor-log-manager` | Owns `xyz.openbmc_project.Logging`; hosts entries and the `Create`/`DeleteAll` manager |
| `log-create`, `log-resolve` | Command-line tools to create an event and to mark an entry resolved |
| `phosphor-cper-processor` | Optional (`cper-processor`) daemon implementing `Logging.CPER.Processor` |
| `phosphor-rsyslog-conf` | `xyz.openbmc_project.Syslog.Config` service for remote syslog |
| `logging-test`, `callout-test` | Test utilities |

| Object path | Interfaces |
|:--|:--|
| `/xyz/openbmc_project/logging` | `Logging.Create`, `Collection.DeleteAll` |
| `/xyz/openbmc_project/logging/entry/<id>` | `Logging.Entry`, `Object.Delete`, `Association.Definitions`, `Software.Version`, `Common.FilePath` |
| `/xyz/openbmc_project/logging/internal/manager` | Internal commit interface used by the legacy `elog` API |
| `/xyz/openbmc_project/logging/config/remote` | `Network.Client` (remote syslog address, port, transport) |

#### Event creation

Daemons report events with the `lg2` event API. `lg2::commit(event)` is built according to `lg2_commit_strategy`:

- `journal` — writes an `OPENBMC_MESSAGE_ID` journal record holding the event JSON and severity.
- `dbus` — calls `Logging.Create.Create(Message, Severity, AdditionalData)` and returns the new entry path.
- `both` (default) — does both.

Events named in the `event-filter` JSON are dropped before either path. `lg2::resolve(path)` marks an entry resolved. The legacy `elog`/`report<>` API and `Create` callers from other daemons reach the same manager.

#### Capacity and persistence

- `error_cap` (200) bounds the number of entries; `error_info_cap` (10) bounds `Informational` and lower severities separately. When a cap is exceeded the oldest entry of that class is erased, unless the entry set opts out with `disableDefaultLogCaps`.
- Entries are persisted to flash and restored at startup. `cereal-persist` (default on) keeps the legacy Cereal format in addition to JSON.
- With `quiesceOnError` set in settings, an error-severity entry with an inventory callout triggers the host quiesce target.
- `Collection.DeleteAll` removes all entries; deleting an entry removes its persisted files.

#### Extensions

| Mechanism | Purpose |
|:--|:--|
| `extensions/` (build-time) | Hook entry create/delete |
| `event_extensions/` | A registry that attaches extra D-Bus interfaces to an entry when its event requests them |
| `runtime-metadata-plugin` | Interface for runtime enrichment of event metadata |
| `callouts/` | Generates callout metadata from YAML (`callouts-gen`) |
| `cper/` | `phosphor-cper-processor` reads a CPER binary passed as a file descriptor (`Process(source, type, fd)`), queues it to a plugin-based decoder and logs the result; raw size is limited by `max-cper-raw-binary-size` (16384) |
| `phosphor-rsyslog-config/` | Writes `/etc/rsyslog.d/server.conf` and restarts rsyslog when the `Network.Client` properties change |

#### Build options

| Option | Default | Effect |
|:--|:--|:--|
| `lg2_commit_strategy` | `both` | `lg2::commit` destination: `dbus`, `journal` or `both` |
| `error_cap` / `error_info_cap` | 200 / 10 | Entry caps described above |
| `event-filter` | — | Path to a JSON filter of events to drop |
| `yamldir` | — | Path to error and metadata YAML |
| `cereal-persist` | true | Keep legacy Cereal persistence |
| `redundant-bmc` | true | Redundant-BMC synchronization of entries |
| `cper-processor` | disabled | Build `phosphor-cper-processor` |
| `max-cper-raw-binary-size` | 16384 | Maximum raw CPER size accepted |
| `runtime-metadata-plugin` | — | Runtime metadata enrichment interface |
| `rsyslog_server_conf` | `/etc/rsyslog.d/server.conf` | File managed by `phosphor-rsyslog-conf` |
| `libonly` | — | Build only the library |

### phosphor-debug-collector

#### Executables and topology

| Executable / unit | Role |
|:--|:--|
| `phosphor-dump-manager` (`xyz.openbmc_project.Dump.Manager.service`) | Owns `/xyz/openbmc_project/dump` and its class managers |
| `phosphor-dump-monitor` (`obmc-dump-monitor.service`) | Watches `CORE_FILE_DIR` for completed core files |
| `phosphor-ramoops-monitor` (`ramoops-monitor.service`) | Watches `SYSTEMD_PSTORE_PATH` for kernel crash records |
| `dreport` | Collection script run for each BMC dump |

| Manager | Object path | Implements |
|:--|:--|:--|
| `phosphor::dump::Manager` | `/xyz/openbmc_project/dump` | `Collection.DeleteAll` |
| `bmc::Manager` | `/xyz/openbmc_project/dump/bmc` | `Dump.Create` |
| `faultlog::Manager` | `/xyz/openbmc_project/dump/faultlog` | `Dump.Create` |
| `system::Manager`, `resource::Manager` | `/xyz/openbmc_project/dump/system`, `/resource` | `Dump.Create`; provided by an optional dump extension |

The default extension (`dump-extensions/default`) registers no extra managers. The FaultLog manager ignores its parameters and writes a placeholder file per entry under `FAULTLOG_DUMP_PATH`.

#### BMC dump flow

1. `CreateDump` checks the dump-area quota and refuses a second user-requested dump while one is running (`Unavailable`).
2. It creates the entry with `Status` `InProgress`, forks and executes `dreport -d <dir> -i <id> -s <size> -q -v -p <path> -t <type>`.
3. The child-exit callback only clears the in-progress flag.
4. An inotify watch on the dump directory sees `IN_CLOSE_WRITE` for the archive; `createEntry` parses the file name (id, timestamp, size) and sets `Completed`.

phosphor-debug-collector never sets `Failed`: if `dreport` exits without an archive, the entry stays `InProgress`.

#### Watchers

| Watcher | Trigger | Request |
|:--|:--|:--|
| Core monitor | A `core.*` file closed in `/var/lib/systemd/coredump` | `CreateDump` with `DumpType=ApplicationCored`, `FilePath`=core file |
| Ramoops monitor | Files in `/var/lib/systemd/pstore/` | `CreateDump` with `DumpType=Ramoops`, `FilePath`=record |
| `elog_watch` (in the dump manager) | `InterfacesAdded` for a new `Logging.Entry` whose `Message` is in `ERROR_MAP_YAML` | `CreateDump` with `DumpType=ErrorLog`, `ErrorType`, `FilePath`=entry path |

The core and ramoops monitors find the BMC dump manager through the object mapper. `elog_watch` stores the entry ids that already produced a dump in `ELOG_ID_PERSIST_PATH`, so that entries restored at startup do not trigger a second dump; it ignores `QuotaExceeded`. `example_errors_watch.yaml` and `example_dump_types.yaml` show the map formats.

#### Quota, rotation and offload

- `BMC_DUMP_MAX_SIZE` (200 KB) is passed to `dreport` as the archive limit; `BMC_DUMP_MIN_SPACE_REQD` (20 KB) and `BMC_DUMP_TOTAL_SIZE` (1024 KB) bound the dump area.
- Without space, `CreateDump` raises `QuotaExceeded`. With `dump-rotate-config` enabled, the manager deletes the oldest dumps until the new one fits.
- `Entry.GetFileHandle` returns a file descriptor for the archive; bmcweb serves it as the entry `attachment`.
- `Entry.InitiateOffload(uri)` calls `requestOffload(file, id, uri)`, which writes the archive to a Unix socket at `uri`, then sets `Offloaded`.
- `host-transport` selects how host-side dumps are requested and notified: `default` or `pldm` (`host-transport-extensions/pldm`).

#### dreport

`dreport` (options `-n` name, `-d` directory, `-i` id, `-t` type, `-p` path, `-s` size in KB, `-v` verbose, `-q` quiet) creates a working directory, runs the plugins enabled for the dump type, and compresses the result with `dump-compression-algorithm` (`xz`). Types are numbered 1 core, 2 user, 3 elog, 4 checkstop, 5 ramoops. The 46 plugins in `tools/dreport.d/plugins.d` include `journalpretty`, `elog`, `elogall`, `failedservices`, `inventory`, `network`, `dbuslist`, `corefile`, `ramoops`, `dmesginfo`, `meminfo`, `top`, `mctp`, `pldmflightrecorder` and `obmcconsole`; each plugin declares the dump types it runs for.

#### Build options

| Option | Default |
|:--|:--|
| `DUMP_BUSNAME` / `DUMP_OBJPATH` | `xyz.openbmc_project.Dump.Manager` / `/xyz/openbmc_project/dump` |
| `BMC_DUMP_PATH` | `/var/lib/phosphor-debug-collector/dumps/` |
| `FAULTLOG_DUMP_PATH` | `/var/lib/phosphor-debug-collector/faultlogs/` |
| `CORE_FILE_DIR` | `/var/lib/systemd/coredump` |
| `SYSTEMD_PSTORE_PATH` | `/var/lib/systemd/pstore/` |
| `ELOG_ID_PERSIST_PATH` | `/var/lib/phosphor-debug-collector/elogid` |
| `BMC_DUMP_MAX_SIZE` / `MIN_SPACE_REQD` / `TOTAL_SIZE` | 200 / 20 / 1024 KB |
| `host-transport` | `default` |
| `dump-rotate-config` | disabled |
| `dump-compression-algorithm` | `xz` |

### phosphor-sel-logger

`sel-logger` owns `xyz.openbmc_project.Logging.IPMI` at `/xyz/openbmc_project/Logging/IPMI` with `IpmiSelAdd` and `IpmiSelAddOem`. By default it writes each SEL record to the journal with `IPMI_SEL_RECORD_ID`, `IPMI_SEL_RECORD_TYPE`, `IPMI_SEL_DATA` and related fields; the bundled rsyslog rule matches its message id and writes `/var/log/ipmi_sel`. With `send-to-logger`, records are created through `Logging.Create` instead. Optional monitors (`log-threshold`, `log-pulse`, `log-watchdog`, `log-alarm`, `log-host`) generate records from sensor threshold, pulse, watchdog, alarm and host error signals; `sel-delete` enables deletion by record id.

### bmcweb log services

#### Routes

bmcweb registers templated routes under both resource trees:

| Tree | Log services |
|:--|:--|
| `/redfish/v1/Managers/<id>/LogServices/` | `Dump`, `EventLog`, `FaultLog`, `Journal` |
| `/redfish/v1/Systems/<id>/LogServices/` | `Crashdump`, `Dump`, `EventLog`, `HostLogger`, `PostCodes` |

`redfish-eventlog-location` (`systems` or `managers`) selects which tree carries `EventLog`. With `redfish-dbus-log`, `EventLog` is backed by `Logging.Entry` objects; otherwise it reads the `/var/log/redfish*` files that rsyslog writes from journal records carrying `REDFISH_MESSAGE_ID`. `redfish-dump-log` registers the dump routes; `redfish-bmc-journal` and `redfish-host-logger` register `Journal` and `HostLogger` (from `/var/log/console`).

#### Dump actions and entries

- `LogService.CollectDiagnosticData` calls `CreateDump` with `OriginatorId` (client IP) and `OriginatorType` `Client` when the request has a session, then creates a Redfish `Task` that watches the entry's `Progress.Status`; it completes on `Completed` and is cancelled on `Failed` or `Aborted`.
- BMC dumps report `DiagnosticDataType` `Manager`; system dumps report `OEM` with `OEMDiagnosticDataType` `System`.
- `AdditionalDataURI` is `<entries>/<id>/attachment`, served from `Entry.GetFileHandle`.
- `ClearLog` calls `DeleteAll`; deleting an entry calls `Object.Delete`.

| D-Bus error from `CreateDump` | Redfish message |
|:--|:--|
| `Common.Error.NotAllowed` | `ResourceInStandby` |
| `Dump.Create.Error.Disabled` | `ServiceDisabled` |
| `Common.Error.Unavailable` | `ResourceInUse` |
| any other | `InternalError` |

#### EventService delivery

With `redfish-dbus-log`, a `DbusEventLogMonitor` matches `InterfacesAdded` under `/xyz/openbmc_project/logging` and forwards new entries to subscribers, but only when `experimental-redfish-dbus-log-subscription` is enabled. Otherwise a filesystem watcher follows `/var/log/redfish` and sends each new line as an event.

#### Privileges and build options

| Operation | Privilege |
|:--|:--|
| Read services, collections, entries and attachments | `Login` |
| Delete entry; Manager `ClearLog` and `CollectDiagnosticData` | `ConfigureManager` |
| Systems dump `ClearLog` and `CollectDiagnosticData` | `ConfigureComponents` |

| Option | Default |
|:--|:--|
| `redfish-bmc-journal` | enabled |
| `redfish-dump-log` | enabled |
| `redfish-host-logger` | enabled |
| `redfish-dbus-log` | disabled |
| `experimental-redfish-dbus-log-subscription` | disabled |
| `redfish-cpu-log` | disabled |
| `redfish-eventlog-location` | `systems` |

## Changes in flight

The 2026-11 snapshot lists **42 open Gerrit changes**: 17 for phosphor-logging and 25 for phosphor-debug-collector. Check review status before depending on any of them.

- **phosphor-logging:** artifact cleanup and staging, log caps and eviction policy, additional event data, dynamic log levels, message formatting, filtering, string literals and PEL extensions.
- **phosphor-debug-collector:** path validation and command-injection fixes, collection exit status and size checks, startup core handling, persistence, dump-id and inotify validation, lifetime fixes, PLDM validation, tests and cleanups.

<details markdown="1">
<summary>All 17 open phosphor-logging changes (2026-11 snapshot)</summary>

| Change | Subject |
|:--|:--|
| [96896](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/96896) | Remove cleared files in the background |
| [96897](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/96897) | Stage artifacts |
| [95735](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/95735) | Trim to caps in a loop |
| [92316](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/92316) | Evict resolved errors first |
| [91570](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/91570) | Enforce log policy on create |
| [88675](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/88675) | Additional data for `lg2::commit` |
| [90230](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/90230) | Additional data for `log-create` |
| [85732](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/85732) | Dynamic `lg2` log level |
| [84336](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/84336) | Deprecated Redfish message format |
| [81041](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/81041) | Sensor-threshold event filter |
| [95126](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/95126), [96668](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/96668) | `lg2` string literals |
| [96904](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/96904), [96815](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/96815), [96357](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/96357), [87462](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/87462), [87188](https://gerrit.openbmc.org/c/openbmc/phosphor-logging/+/87188) | PEL extension |

</details>

<details markdown="1">
<summary>All 25 open phosphor-debug-collector changes (2026-11 snapshot)</summary>

| Change | Subject |
|:--|:--|
| [95728](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/95728), [96769](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96769) | Validate `CreateDump` `FilePath` |
| [96770](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96770) | Restrict core and ramoops paths |
| [96768](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96768) | Fix `dreport` command injection |
| [95732](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/95732) | `dreport` error exit code |
| [95935](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/95935) | Preserve `create_archive` status |
| [96004](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96004), [96654](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96654) | Size checks |
| [95961](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/95961) | Clean up after failed copies |
| [96069](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96069) | Handle cores present before startup |
| [96151](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96151) | Shared create helper |
| [96691](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96691) | JSON persistence of elog ids |
| [95395](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/95395) | Validate dump ids |
| [96273](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96273) | inotify bounds |
| [96390](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96390) | Fix use-after-free |
| [96498](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96498), [96530](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96530) | PLDM instance id and EID validation |
| [96057](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96057), [96088](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96088), [96380](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96380), [96377](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96377) | Unit tests |
| [96655](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96655), [96516](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96516), [96624](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96624), [96623](https://gerrit.openbmc.org/c/openbmc/phosphor-debug-collector/+/96623) | Cleanups |

</details>

bmcweb's `experimental-redfish-dbus-log-subscription` option marks D-Bus log subscription as still in progress.

## Feature availability

| Feature | Status |
|:--|:--|
| `lg2::commit` to D-Bus and journal | Yes |
| BMC dump on request, core file and kernel crash | Yes |
| Dump on selected error-log entries (`elog_watch`) | Yes |
| BMC dump `Failed` status | No |
| Dump trigger metadata (cause, process) | No |
| System dump class | Optional dump extension only |
| FaultLog dump class | Yes (placeholder content) |
| Dump rotation | Optional |
| CPER processing | Optional daemon in phosphor-logging |
| Redfish EventLog backend | Journal/file or D-Bus |
| Redfish event on dump completion or failure | No |

## Testing and conformance

| Repository | Tests |
|:--|:--|
| phosphor-logging | `lg2_test`, `cper_decode_test`, `elog_quiesce_test`, `elog_update_ts_test`, `extensions_test`, `log_manager_dbus_tests`, `log_manager_rbmc_sync_test`, remote-logging and serialization tests |
| phosphor-debug-collector | `debug_inif_test` only |
| bmcweb | `dbus_log_watcher_test`, `event_log_test` |

phosphor-debug-collector has no unit tests for its managers, watchers or `dreport`; several in-flight changes add them. Integration tests should cover:

| Area | Examples |
|:--|:--|
| Creation | Client, core, kernel panic and error-log triggers; parameter validation |
| Lifecycle | `InProgress` to `Completed`, failed collection, restart during collection, restore after reboot |
| Capacity | Caps for informational and error entries; dump quota and rotation |
| Retrieval | Attachment download, offload, deletion and `ClearLog` |
| Redfish | Task completion and cancellation, error mapping, privileges, EventService delivery |
| Security | Path validation, sensitive content in archives, log-argument sanitization |

DMTF's [Redfish Developer Essentials](https://redfish.dmtf.org/essentials) links service-validation tools; a validator result covers only its own checks.

## References

- [phosphor-logging](https://github.com/openbmc/phosphor-logging)
- [phosphor-debug-collector](https://github.com/openbmc/phosphor-debug-collector)
- [phosphor-sel-logger](https://github.com/openbmc/phosphor-sel-logger)
- [phosphor-dbus-interfaces](https://github.com/openbmc/phosphor-dbus-interfaces)
- [bmcweb](https://github.com/openbmc/bmcweb)
