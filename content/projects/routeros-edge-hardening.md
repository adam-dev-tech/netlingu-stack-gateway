---
title: RouterOS Edge Hardening
summary: Harden a MikroTik router that is about to face the internet, with a reversible sequence and verification for every control.
difficulty: Advanced
minutes: 75
tags: routeros, firewall, hardening, vpn
---

# RouterOS Edge Hardening

A RouterOS device is currently reachable from the internet on WinBox, WebFig, and SSH with the default admin account. Harden it without locking yourself out.

## Deliverables

- [ ] Named administrator account tested in a second session
- [ ] Default account disabled or renamed with a strong secret
- [ ] Management services restricted to the management subnet
- [ ] Firewall input chain default-deny with explicit management and ICMP rules
- [ ] Firewall forward chain default-deny with explicit service rules
- [ ] NAT masquerade for outbound traffic
- [ ] DNS resolver restricted to internal clients
- [ ] NTP configured
- [ ] Configuration export stored off-device
- [ ] Rollback plan and local rescue method documented

## Safe sequence

1. Export the current configuration.
2. Create and test a named admin account.
3. Restrict services by source address.
4. Add accept rules above the existing policy.
5. Verify counters and session stability.
6. Add drop rules.
7. Remove obsolete rules one at a time.
8. Export again, and store both files.

> [!IMPORTANT]
> Use RouterOS safe mode for remote changes. If the session drops, the device rolls back the uncommitted change. Still keep a local rescue path; safe mode is not a backup.

## Baseline rules

```
/ip firewall filter
add chain=input action=accept connection-state=established,related comment="established"
add chain=input action=drop connection-state=invalid comment="invalid"
add chain=input action=accept protocol=icmp comment="icmp"
add chain=input action=accept src-address=10.10.99.0/24 protocol=tcp dst-port=22,8291 comment="mgmt"
add chain=input action=drop comment="default deny input"

add chain=forward action=accept connection-state=established,related comment="established"
add chain=forward action=drop connection-state=invalid comment="invalid"
add chain=forward action=accept in-interface=bridge-lan out-interface=ether1 comment="lan out"
add chain=forward action=drop comment="default deny forward"
```

Adjust the management subnet and interfaces to match the actual design. Then verify from a management host and from the WAN side.

## Verification table

| Control | Test | Evidence |
| --- | --- | --- |
| SSH restricted | Attempt from a non-management host | Timeout or reject |
| WinBox restricted | Attempt from WAN | No response |
| Default account | Attempt login | Fails |
| Forward policy | Browse from LAN | Works |
| Guest isolation | Scan staff from guest | All filtered |
| DNS restriction | Query from WAN | No response |
| NTP | `/system ntp client print` | Synchronised |
| Backup | Open the export file | Config text present |

## Things that are easy to miss

- IPv6 firewall rules, if IPv6 is enabled.
- MAC WinBox on the WAN interface.
- A second management service left enabled.
- A vendor support tunnel or cloud discovery feature.
- An allow rule above the drop that is broader than intended.
- Backups stored only on the device.

::: hint If you lose access
Use a local console or the MAC-WinBox rescue path. If safe mode was active, wait for the rollback. If not, restore the last export from the console with `/import file-name=...`. This is why the export happens before the first change.
:::
