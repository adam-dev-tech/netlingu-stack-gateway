---
title: Branch Office Build
summary: Take an empty switch, a router, and a DHCP scope to a working staff, voice, guest, and management network with verification evidence.
difficulty: Intermediate
minutes: 120
tags: vlan, trunk, dhcp, nat, acl
---

# Branch Office Build

You have one layer-3 device, one 24-port switch, a wireless access point, and a single ISP uplink. Build a branch that a colleague could support without calling you.

## Deliverables

- [ ] VLAN plan with IDs, subnets, gateways, and purpose
- [ ] Access ports configured and labelled
- [ ] 802.1Q trunk between switch and router, with a non-default native VLAN
- [ ] DHCP for staff, voice, and guest
- [ ] DNS and NTP reachable from every VLAN
- [ ] Guest isolation verified from a guest host
- [ ] Outbound NAT working from staff and guest
- [ ] Management access restricted to the management VLAN
- [ ] Running configuration exported off-device
- [ ] One-page as-built document with verification commands and outputs

## Address plan

| VLAN | Name | Subnet | Gateway | DHCP |
| --- | --- | --- | --- | --- |
| 10 | MGMT | 10.10.10.0/24 | .1 | Static only |
| 20 | STAFF | 10.10.20.0/23 | .1 | .100–.250 |
| 30 | VOICE | 10.10.30.0/24 | .1 | .100–.200 |
| 40 | GUEST | 10.10.40.0/24 | .1 | .100–.200 |
| 99 | TRANSIT | 10.10.99.0/30 | .1 | None |

Reserve the first 20 addresses in each subnet for infrastructure.

## Build order

1. **Physical** — label the uplink, trunk, access ports, and AP port. Disable unused ports.
2. **Layer 2** — create VLANs, configure access ports, configure the trunk, set the native VLAN on both ends.
3. **Layer 3** — address the router sub-interfaces, verify connected routes.
4. **Services** — DHCP per VLAN, DNS resolver, NTP.
5. **Policy** — guest isolation, management restriction, outbound NAT.
6. **Verify** — test from each VLAN, record command output, export the config.

> [!IMPORTANT]
> Do not configure NAT or ACLs until every VLAN has a working gateway and DHCP. Layering policy on top of a broken foundation makes the first fault impossible to isolate.

## Verification evidence

Collect the output of:

```
show vlan brief
show interfaces trunk
show ip interface brief
show ip route
show ip dhcp binding
show ip nat translations
show access-lists
```

For each VLAN, record a ping to the gateway, a DNS query, and an internet test. A screenshot of a working browser is not evidence that routing and DNS are correct.

## Stretch goals

- Add a second switch and verify STP root placement.
- Add a port-security policy for lobby ports.
- Add a guest bandwidth queue.
- Document a rollback procedure for the trunk change.

::: hint Where to start if you are stuck
Bring up management first, on a single access port, and confirm you can reach the device before creating any other VLAN. Then add staff, then voice, then guest. One working VLAN is a foundation; five half-configured VLANs are a puzzle.
:::
