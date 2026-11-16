---
title: Duplicate IP on the Management VLAN
summary: Two devices claim 10.10.10.20. Management access fails intermittently and the switch logs MAC moves. Find the cause without rebooting the network.
difficulty: Easy
minutes: 25
tags: arp, dhcp, switching, troubleshooting
vendor: cisco
---

# Duplicate IP on the Management VLAN

## Situation

The monitoring system reports that the core switch is unreachable for 30–90 seconds at a time, several times an hour. Nothing was changed recently. The switch management address is `10.10.10.20/24`.

## Evidence

```
Core# show log | include DUPLICATE
%IP-4-DUPADDR: Duplicate address 10.10.10.20 on Vlan10, sourced by 0050.56aa.9f01
%IP-4-DUPADDR: Duplicate address 10.10.10.20 on Vlan10, sourced by 0050.56aa.9f01

Core# show mac address-table address 0050.56aa.9f01
          Mac Address Table
Vlan    Mac Address       Type        Ports
----    -----------       --------    -----
  10    0050.56aa.9f01    DYNAMIC     Gi1/0/14
```

## Your task

1. Identify the device on `Gi1/0/14`.
2. Decide whether the correct fix is to change the switch address or the device address.
3. Prevent the conflict from recurring.
4. Verify that management access is stable for at least ten minutes.

## Diagnosis path

1. Map the port to a patch panel and room.
2. Check the DHCP leases and ARP table for the same address.
3. Ask the device owner what address they configured.
4. Confirm which device should own the address; the infrastructure address usually stays.
5. Correct the host, then clear the ARP entry on affected devices.

::: hint Why the switch is intermittent
Two devices answer ARP for the same address. The switch's management traffic follows whichever reply arrives last, so SSH and monitoring connections reset. The switch itself is healthy; the address is contested.
:::

## Resolution

Move the unauthorised device to a DHCP lease or a static address outside the infrastructure range. Then:

```
Core# clear arp-cache
Core# show ip arp 10.10.10.20
```

Add a DHCP exclusion for the infrastructure range and a monitoring check for duplicate IP syslog messages.

## Verification

- `show ip arp 10.10.10.20` returns one MAC.
- No `DUPADDR` messages for ten minutes.
- A continuous ping to the management address has no drops.
- The device on `Gi1/0/14` is reachable on its new address.

## Prevention

- Reserve the first 20 addresses in each subnet and exclude them from DHCP.
- Use DHCP static leases for servers and printers.
- Alert on duplicate-address log messages.
- Document the infrastructure range in the address plan.
