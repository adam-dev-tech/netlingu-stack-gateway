---
title: Published Service Unreachable
summary: Outbound internet works, the server is healthy, NAT has a rule, and the public address still times out. Find the missing piece.
difficulty: Medium
minutes: 35
tags: nat, firewall, hairpin, troubleshooting
vendor: mikrotik
---

# Published Service Unreachable

## Situation

A web server at `192.168.88.50:443` must be reachable at `203.0.113.10:443`. Staff can browse the internet. The server responds on the LAN. External users get a timeout.

## Evidence

```
/ip firewall nat print
 0    ;;; masquerade
      chain=srcnat action=masquerade out-interface=ether1

 1    ;;; publish web
      chain=dstnat action=dst-nat to-addresses=192.168.88.50 to-ports=443
      protocol=tcp in-interface=ether1 dst-port=443

/ip firewall filter print
 0    chain=input action=accept connection-state=established,related
 1    chain=input action=drop in-interface=ether1
 2    chain=forward action=accept connection-state=established,related
 3    chain=forward action=drop connection-state=invalid
 4    chain=forward action=accept in-interface=bridge-lan out-interface=ether1
 5    chain=forward action=drop
```

## Your task

1. Use the counters to find where the packet stops.
2. Add the missing rule in the correct chain and position.
3. Verify from outside and from inside the LAN.
4. Decide whether hairpin NAT is required for this deployment.

## Diagnosis path

1. Check the dst-nat counter: is the rule matching?
2. Check the forward chain counters: does any rule match the translated flow?
3. Remember that the destination is rewritten before the forward chain.
4. Permit the private address and port, not the public one.

::: hint The missing rule
The forward chain accepts only LAN-to-WAN traffic. An inbound connection to the published service is WAN-to-LAN and hits the final drop. Add a rule that matches the translated destination:

```
/ip firewall filter add chain=forward in-interface=ether1 protocol=tcp \
  dst-address=192.168.88.50 dst-port=443 action=accept \
  place-before=5 comment="publish web"
```

Then test. If internal users also need to use the public address, add hairpin NAT.
:::

## Resolution

Add the forward permit for the translated destination. Verify with counters:

```
/ip firewall filter print stats
/ip firewall nat print stats
/ip firewall connection print
```

From an external network:

```
curl -vk https://203.0.113.10/
```

From the LAN:

```
curl -vk https://192.168.88.50/
curl -vk https://203.0.113.10/
```

If the last test fails while the first two succeed, hairpin NAT is missing:

```
/ip firewall nat add chain=srcnat src-address=192.168.88.0/24 \
  dst-address=192.168.88.50 protocol=tcp dst-port=443 action=masquerade
```

## Verification

- External curl returns the expected certificate and page.
- Internal curl to the private address works.
- Internal curl to the public address works if hairpin is required.
- `connection print` shows the translated flow.
- No unexpected drops in the forward chain.

## Prevention

- Document each published service with its dst-nat and forward rule.
- Add a monitoring probe from outside the network.
- Review NAT and forward rules together, not separately.
- Test the public path after every firewall change.
