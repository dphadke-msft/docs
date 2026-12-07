# Firmware update and recovery

An end-to-end BMC or device firmware update crosses Redfish or CLI ingestion, D-Bus orchestration, device-specific transport (such as PLDM Type 5), and flash activation/recovery.

Related pages: [Manageability](README.md), [PLDM Framework](PLDM-Framework.md#5-firmware-update), [Redfish OpenBMC implementation](redfish/implementations.md#update-logs-telemetry-and-tasks), [Platform and firmware security](../security/platform-and-firmware.md#5-secure-firmware-update).

## End-to-end update flow

1. **Upload and task creation.** Redfish `UpdateService` advertises `MultipartHttpPushUri` ([update_service.hpp](https://github.com/openbmc/bmcweb/blob/master/redfish-core/lib/update_service.hpp)). On the D-Bus update path (`redfish-updateservice-use-dbus`), `bmcweb` hands the uploaded image file descriptor and requested apply time to [`xyz.openbmc_project.Software.Update.StartUpdate`](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/Software/Update.interface.yaml) and returns a `202 Accepted` task monitor.
2. **Staging and verification.** The target software manager (`phosphor-bmc-code-mgmt` for BMC/host images, or a device updater) verifies image headers, signatures, and machine/device compatibility, publishing `Activation` and `Progress` interfaces ([Software D-Bus architecture](https://github.com/openbmc/phosphor-dbus-interfaces/blob/master/yaml/xyz/openbmc_project/Software/README.md)).
3. **Activation.** Setting `RequestedActivation` triggers flash programming or downstream transfer. For PLDM targets, the PLDM daemon (`update_manager` / `device_updater`) drives Type 5 exchanges where the Firmware Device pulls image chunks (`RequestFirmwareData`) and notifies `TransferComplete`, `VerifyComplete`, and `ApplyComplete` ([update_manager.cpp](https://github.com/openbmc/pldm/blob/master/fw-update/update_manager.cpp), [PLDM Type 5 walkthrough](PLDM-Framework.md#5-firmware-update)).
4. **Reconciliation.** Acceptance of the HTTP upload (`202`) or completion of byte transfer does not prove activation succeeded. Poll the task monitor and verify the active software version and component state after any required reset.

## Failure, cancellation, and recovery

| Failure scenario | What happens and what to verify |
|---|---|
| Interrupted transfer or power drop during staging | Keep the running image intact; abort incomplete staging (`CancelUpdate` in PLDM Type 5) and clear partial objects |
| Signature, compatibility, or rollback check fails | Reject before switching the active boot target; increment security version numbers (SVNs) only after verified activation |
| New BMC image fails to boot | On platforms with dual-flash / UBI multi-image layouts, OpenBMC documents retaining multiple images and controller-specific alternate-flash boot fallback ([code-update](https://github.com/openbmc/docs/blob/master/architecture/code-update/code-update.md), [flash-layout](https://github.com/openbmc/docs/blob/master/architecture/code-update/flash-layout.md)); verify the exact failover and recovery path on your board |
| `Impactful` update requires host power-off | Drain workloads cleanly and coordinate host power state before switching shared flash or disruptive device firmware |
