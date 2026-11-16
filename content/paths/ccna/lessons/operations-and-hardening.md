# Operations and Hardening

Configuration that works today is not the same as configuration that survives an audit, a staff change, or an incident at 02:00.

## DHCP: addressing without a spreadsheet

A DHCP server hands out four things that matter: address, mask, gateway, and DNS servers. If one is wrong, the symptom often looks like a routing or DNS failure.

```
Router(config)# ip dhcp excluded-address 10.10.20.1 10.10.20.20
Router(config)# ip dhcp pool STAFF
Router(dhcp-config)# network 10.10.20.0 255.255.255.0
Router(dhcp-config)# default-router 10.10.20.1
Router(dhcp-config)# dns-server 10.10.20.10
Router(dhcp-config)# lease 0 8
```

Verify:

```
Router# show ip dhcp binding
Router# show ip dhcp pool
Router# show ip dhcp conflict
```

A DHCP relay is needed when the server is on another subnet:

```
Router(config-if)# ip helper-address 10.10.99.10
```

> [!NOTE]
> `ip helper-address` forwards more than DHCP by default. If you do not need those extra broadcasts, restrict them or place the relay thoughtfully.

## DNS and NTP

DNS failures look like "the internet is down" to users. Test with an IP before blaming the network:

```
nslookup example.com
dig example.com
```

On the network side, make sure the DHCP-provided resolver is reachable from every VLAN. A guest VLAN that can reach the internet but not the internal resolver will resolve nothing internal and may still appear "online".

NTP matters more than it seems:

- Log timestamps must line up across devices during an incident.
- Certificates and Kerberos tolerate only small clock skew.
- Correlated packet captures depend on a common clock.

```
Router(config)# ntp server 10.10.99.20 prefer
Router(config)# clock timezone UTC 0
Router# show ntp status
Router# show ntp associations
```

## Management plane hygiene

| Control | Why it matters |
| --- | --- |
| SSH instead of Telnet | Credentials and configuration in clear text are unacceptable |
| Local AAA plus TACACS+/RADIUS | Individual accountability and central revocation |
| `enable secret` with a strong hash | `enable password` is reversible and weak |
| Exec timeout and login rate limiting | Stops unattended sessions and brute force |
| Banner and documented ownership | Makes unauthorised access easier to prove and prosecute |
| Dedicated management VLAN | Keeps admin traffic away from user broadcast domains |

```
Router(config)# username netops privilege 15 secret <strong-secret>
Router(config)# ip domain-name example.net
Router(config)# crypto key generate rsa modulus 2048
Router(config)# ip ssh version 2
Router(config)# line vty 0 4
Router(config-line)# transport input ssh
Router(config-line)# login local
Router(config-line)# exec-timeout 10 0
```

> [!WARNING]
> Do not enable SSH without generating a key pair and testing it from a second session. Locking yourself out of a remote router is a self-inflicted outage.

## Configuration backup and change control

A backup that has never been restored is a hope, not a backup. At minimum:

1. Copy the running configuration to a dated file after every approved change.
2. Store it outside the device.
3. Record what changed, who approved it, and how to roll back.
4. Test the rollback on a lab device or a maintenance window.

```
Router# copy running-config startup-config
Router# copy running-config flash:backup-2026-11-09.cfg
```

## Wireless basics for a wired engineer

- **SSID** is the network name; it is not a security control.
- **WPA2/WPA3-Personal** uses a pre-shared key; **Enterprise** uses 802.1X and individual credentials.
- **2.4 GHz** travels farther and is more crowded; **5 GHz** is faster and shorter range.
- **Channels** should not overlap in 2.4 GHz (1, 6, 11 in North America).
- **Roaming** is a client decision; the infrastructure can only make it easier with consistent SSIDs and security.

A guest Wi-Fi network belongs on its own VLAN, with client isolation and a bandwidth policy. Do not bridge guest and staff traffic just because it is convenient.

## The operational checklist

Before calling a branch "done":

- [ ] Every port has a description or is disabled.
- [ ] Unused ports are shut down and parked in an unused VLAN.
- [ ] Management access is SSH-only, on a dedicated VLAN.
- [ ] NTP is synchronised on every device.
- [ ] Configuration is backed up and the backup was opened successfully.
- [ ] Monitoring alerts on interface down, high CPU, and power supply failure.
- [ ] Address plan, VLAN plan, and cabling are documented in one place.
- [ ] A rollback procedure exists for the last change.

## Check yourself

- A host gets an address but no default gateway. Which DHCP option is missing?
- Why is `ip helper-address` needed for a DHCP server on another subnet?
- What breaks first when NTP is wrong, and why does it matter during an incident?
- Which management-plane change would you make before enabling remote administration from the internet?

> [!EXAM]
> Operations questions reward judgement: choose the control that reduces blast radius, name the verification command, and prefer reversible changes. Know the difference between `enable password` and `enable secret`.
