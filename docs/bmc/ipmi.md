# IPMI in OpenBMC

IPMI (Intelligent Platform Management Interface) provides legacy host-to-BMC and out-of-band management channels. OpenBMC splits host-facing transports from network RMCP+ sessions, routing commands through D-Bus handlers.

Related pages: [Manageability](README.md), [Redfish](redfish/README.md), [Sensors and thermal control](sensors-and-thermal.md), [Logging and dump](Logging-and-Dump-Framework.md).

## Host and network transports

In OpenBMC's [IPMI architecture](https://github.com/openbmc/docs/blob/master/architecture/ipmi-architecture.md), `phosphor-host-ipmid` (`ipmid`) handles command dispatch and exposes D-Bus interfaces across transports:

| Path | Daemon / bridge | Transport and scope |
|---|---|---|
| Host KCS / BT / IPMB | `kcsbridged`, `btbridged`, `ipmbbridged` | In-band host-to-BMC register or I2C/IPMB channels bridged to D-Bus for `ipmid` |
| Host SSIF | [ssifbridged](https://github.com/openbmc/ssifbridge/blob/master/ssifbridged.cpp) | Host SMBus System Interface bridged to D-Bus |
| Out-of-band LAN | `phosphor-net-ipmid` (`netipmid`) | Terminates RMCP+ sessions on UDP port `623` and forwards commands over D-Bus to `ipmid` |

## RMCP+, cipher suites, and channel configuration

Out-of-band IPMI 2.0 sessions use RMCP+ / RAKP authentication. OpenBMC's default [`cipher_list.json`](https://github.com/openbmc/openbmc/blob/master/meta-phosphor/recipes-phosphor/ipmi/phosphor-ipmi-config/cipher_list.json) lists cipher suite **17**, which pairs RAKP HMAC-SHA256 authentication, HMAC-SHA256-128 integrity, and AES-CBC-128 confidentiality ([auth](https://github.com/openbmc/phosphor-net-ipmid/blob/master/auth_algo.hpp), [integrity](https://github.com/openbmc/phosphor-net-ipmid/blob/master/integrity_algo.hpp), [encryption](https://github.com/openbmc/phosphor-net-ipmid/blob/master/crypt_algo.hpp)). Platform images can customize the enabled list.

Channel definitions and permissions live in `channel_config.json` and `channel_access.json`, with runtime persistent and volatile state maintained separately by [`channel_mgmt`](https://github.com/openbmc/phosphor-host-ipmid/blob/master/user_channel/channel_mgmt.cpp). Standard storage handlers expose SDR (Sensor Data Records), SEL (System Event Log), and FRU inventory ([storagehandler](https://github.com/openbmc/phosphor-host-ipmid/blob/master/storagehandler.cpp)).

## Security boundary: host vs. network

Treat host-interface access separately from authenticated remote sessions:

- A compromised host OS can send commands over KCS, BT, or SSIF without network credentials unless host-IPMI allowlists or host lockdowns restrict sensitive operations.
- On the network, prefer properly configured Redfish over TLS (`modern` TLS profile, mTLS or `X-Auth-Token` sessions, per-route privilege checks) and disable `netipmid` or unused IPMI LAN channels when not required ([OpenBMC network security](https://github.com/openbmc/docs/blob/master/security/network-security-considerations.md), [bmcweb README](https://github.com/openbmc/bmcweb/blob/master/README.md)).
- Keep legacy cipher suites (such as cipher suite 0 or weak hashes) disabled in shipped configurations.
