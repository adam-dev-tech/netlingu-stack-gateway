---
title: Native VLAN Mismatch
summary: Users on one floor lose connectivity after a switch replacement. Trunks are up, but traffic from one VLAN disappears. Trace it with three commands.
difficulty: Medium
minutes: 30
tags: vlan, trunk, 802.1q, troubleshooting
vendor: cisco
---

# Native VLAN Mismatch

## Situation

A floor switch was replaced after a hardware failure. The configuration was restored from a backup taken six months ago. Since then, users in VLAN 20 on that floor cannot reach the gateway. VLAN 10 users are fine.

## Evidence

```
Floor2# show interfaces trunk
Port        Mode         Encapsulation  Status        Native vlan
Gi0/1       on           802.1q         trunking      1

Port        Vlans allowed on trunk
Gi0/1       10,20,30,99

Floor2# show vlan brief
VLAN Name                             Status    Ports
10   MGMT                             active    Gi0/2
20   STAFF                            active    Gi0/3, Gi0/4
30   VOICE                            active
99   NATIVE                           active
```

Core side:

```
Core# show interfaces trunk
Port        Mode         Encapsulation  Status        Native vlan
Gi1/0/24    on           802.1q         trunking      99
```

## Your task

1. Explain why VLAN 10 works and VLAN 20 does not.
2. Correct the configuration on the floor switch.
3. Verify that both VLANs pass traffic.
4. Prevent the mismatch from returning.

## Diagnosis path

1. Compare the native VLAN on both ends of every trunk.
2. Check whether the native VLAN is in the allowed list.
3. Confirm which VLAN is untagged on each side.
4. Correct the floor switch, not the core, unless the core is the outlier.

::: hint What is actually happening
The core tags VLAN 99 frames as untagged on the trunk. The floor switch treats untagged frames as VLAN 1. VLAN 20 frames are still tagged, so they should pass — until the native VLAN mismatch causes the switch to drop or misclassify untagged control traffic. The mismatch also creates a VLAN-hopping exposure.
:::

## Resolution

On the floor switch:

```
Floor2(config)# interface GigabitEthernet0/1
Floor2(config-if)# switchport trunk native vlan 99
Floor2(config-if)# switchport trunk allowed vlan 10,20,30,99
```

Confirm that VLAN 99 exists and is unused for user traffic. Then verify:

```
Floor2# show interfaces trunk
Floor2# show spanning-tree vlan 20
Core# show mac address-table vlan 20
```

## Verification

- Native VLAN matches on both ends.
- VLAN 20 hosts can ping the gateway.
- No `%CDP-4-NATIVE_VLAN_MISMATCH` messages.
- STP topology for VLAN 20 is stable.

## Prevention

- Include native VLAN settings in the standard trunk template.
- Add a configuration check that compares native VLANs on both ends.
- Keep the native VLAN unused and documented.
- Back up configurations on a schedule shorter than six months.
