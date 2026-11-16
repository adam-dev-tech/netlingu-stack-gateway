---
title: New VLAN Has No DHCP
summary: A new staff VLAN was added and the gateway responds, but every laptop self-assigns an address. The DHCP server is running and has free leases.
difficulty: Easy
minutes: 25
tags: dhcp, relay, vlan, troubleshooting
vendor: cisco
---

# New VLAN Has No DHCP

## Situation

VLAN 50 was added for a temporary project team. The gateway `10.10.50.1/24` responds to pings from a statically addressed test laptop. Clients on the VLAN receive `169.254.x.x` addresses. The DHCP server is on a different subnet and serves the other VLANs correctly.

## Evidence

```
Router# show ip interface brief
Interface              IP-Address      OK? Method Status                Protocol
GigabitEthernet0/0.50   10.10.50.1      YES manual up                    up
GigabitEthernet0/0.20   10.10.20.1      YES manual up                    up

Router# show running-config interface GigabitEthernet0/0.20
interface GigabitEthernet0/0.20
 encapsulation dot1Q 20
 ip address 10.10.20.1 255.255.255.0
 ip helper-address 10.10.99.10

Router# show running-config interface GigabitEthernet0/0.50
interface GigabitEthernet0/0.50
 encapsulation dot1Q 50
 ip address 10.10.50.1 255.255.255.0
```

## Your task

1. Explain why the gateway works but DHCP does not.
2. Add the missing configuration.
3. Verify that clients receive leases from the correct scope.
4. Confirm the DHCP server has a scope for VLAN 50.

## Diagnosis path

1. DHCP Discover is a broadcast. A router does not forward broadcasts by default.
2. The working VLAN has `ip helper-address`; the new one does not.
3. The DHCP server also needs a scope or pool for `10.10.50.0/24`.
4. Add the helper, renew a client, and check the lease.

::: hint The one-line fix
```
Router(config)# interface GigabitEthernet0/0.50
Router(config-if)# ip helper-address 10.10.99.10
```
Then confirm the server has a matching scope. A relay without a scope forwards the request and gets no usable offer.
:::

## Resolution

Add the helper address and verify:

```
Router# show ip interface GigabitEthernet0/0.50
Router# show ip dhcp relay information trusted
```

On the DHCP server, confirm the scope exists, is active, and has free addresses. On a client:

```
ipconfig /release
ipconfig /renew
ipconfig /all
```

## Verification

- The client receives an address in `10.10.50.0/24`.
- The gateway and DNS options are correct.
- The lease appears on the server with the relay agent address.
- Other VLANs still receive leases.

## Prevention

- Include `ip helper-address` in the standard VLAN template.
- Automate a post-change check that a test client gets a lease.
- Monitor DHCP scope utilisation.
- Document which server owns which scope.
