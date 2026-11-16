# NAT, Masquerade, and Static Routing

NAT changes addresses. Routing decides where the packet goes. Configure them in that order, and verify each separately.

## Masquerade: sharing one uplink

```
/ip firewall nat add chain=srcnat out-interface=ether1 action=masquerade
```

Masquerade uses the uplink interface's current address as the translated source. It is the right choice when the ISP assigns the address dynamically.

If the uplink address is static, an explicit `src-nat` rule is more predictable:

```
/ip firewall nat add chain=srcnat out-interface=ether1 action=src-nat to-addresses=203.0.113.10
```

Verify:

```
/ip firewall nat print stats
/ip firewall connection print
```

A masquerade rule with zero hits usually means the packet never reached the NAT chain (routing or firewall drop) or the out-interface does not match.

> [!NOTE]
> Masquerade is not a firewall. It rewrites the source address after the forward chain decides the packet may leave. You still need a forward policy that permits the traffic.

## Publishing a service with dst-nat

```
/ip firewall nat add chain=dstnat in-interface=ether1 protocol=tcp dst-port=443 \
  action=dst-nat to-addresses=192.168.88.50 to-ports=443
```

The forward chain must permit the translated flow:

```
/ip firewall filter add chain=forward in-interface=ether1 protocol=tcp dst-address=192.168.88.50 dst-port=443 action=accept
```

That rule matches the **translated** destination, because the destination is rewritten before the forward chain. This is the detail that trips up most first attempts.

| Rule | Chain | Match on |
| --- | --- | --- |
| Publish HTTPS | dstnat | Public IP/port |
| Permit published service | forward | Private IP/port after translation |
| Return traffic | forward | `established,related` |

## Hairpin NAT

A LAN client using the public address to reach an internal server needs hairpin NAT:

```
/ip firewall nat add chain=srcnat src-address=192.168.88.0/24 dst-address=192.168.88.50 \
  protocol=tcp dst-port=443 action=masquerade
```

Without it, the server replies directly to the client with a source address the client did not expect, and the connection stalls.

## Static routes

```
/ip route add dst-address=10.20.0.0/24 gateway=192.168.88.2
/ip route add dst-address=0.0.0.0/0 gateway=203.0.113.1
```

Check the active route table:

```
/ip route print
/ip route print where active=yes
```

A route can exist but be inactive because the gateway is unreachable or the interface is down. `active=yes` is the table the router actually uses.

Route selection on RouterOS follows the usual rules: longest prefix match first, then distance, then the route's own properties. The default distance for static routes is 1; connected routes are preferred.

## Recursive versus connected next hops

A gateway must be reachable through a connected route. If you point a route at an address that is itself only reachable through another route, RouterOS may mark the route inactive or create a recursive lookup.

Best practice: use a next hop on a directly connected subnet, or specify the outgoing interface for point-to-point links.

## Policy routing, briefly

RouterOS can route by source or mark:

```
/ip firewall mangle add chain=prerouting src-address=192.168.20.0/24 action=mark-routing new-routing-mark=guest
/ip route add dst-address=0.0.0.0/0 gateway=192.168.88.2 routing-mark=guest
```

This is useful for sending guest traffic through a separate uplink. It is also easy to create asymmetric routing. Document the intent and test the return path.

## Troubleshooting order

1. **Is the packet arriving?** Check interface counters and a packet capture.
2. **Does the router have a route?** `/ip route print where active=yes`.
3. **Is NAT matching?** `/ip firewall nat print stats`.
4. **Is the forward chain permitting it?** `/ip firewall filter print stats`.
5. **Is the return path valid?** Check source addresses and any policy routing.
6. **Is the service listening?** Test from the router with `/tool fetch` or from a host on the server VLAN.

## Check yourself

- Why does the forward rule for a published service match the private address rather than the public one?
- When would you choose `src-nat` over `masquerade`?
- What does an inactive static route usually mean?
- What breaks when hairpin NAT is missing?

> [!EXAM]
> Expect a scenario with one public address, a LAN, and an internal web server. Be able to write dst-nat, the matching forward rule, masquerade for outbound, and hairpin NAT for inside clients.
