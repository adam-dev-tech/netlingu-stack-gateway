# ACLs and NAT

Access control lists filter packets. NAT rewrites addresses. Both are easy to configure and easy to get subtly wrong, because direction and order matter more than syntax.

## How an ACL is evaluated

- Rules are checked **top to bottom**.
- The first match wins.
- There is an implicit **deny any** at the end of every ACL.
- An ACL with no rules denies everything.
- Standard ACLs match source only; extended ACLs match source, destination, protocol, and port.

```
Router(config)# access-list 10 permit 10.10.20.0 0.0.0.255
Router(config)# access-list 10 deny any
```

The explicit final deny is optional, but writing it makes the intent visible in the configuration.

## Wildcard masks

A wildcard mask is the inverse of a subnet mask:

| Subnet mask | Wildcard |
| --- | --- |
| 255.255.255.0 | 0.0.0.255 |
| 255.255.255.128 | 0.0.0.127 |
| 255.255.254.0 | 0.0.1.255 |
| 255.255.255.255 (one host) | 0.0.0.0 |
| 0.0.0.0 (any) | 255.255.255.255 |

`host 10.1.1.5` is shorthand for `10.1.1.5 0.0.0.0`. `any` is shorthand for `0.0.0.0 255.255.255.255`.

## Extended ACLs

```
Router(config)# ip access-list extended STAFF-OUT
Router(config-ext-nacl)# permit tcp 10.10.20.0 0.0.0.255 any eq 443
Router(config-ext-nacl)# permit udp 10.10.20.0 0.0.0.255 any eq 53
Router(config-ext-nacl)# permit tcp 10.10.20.0 0.0.0.255 any eq 80
Router(config-ext-nacl)# deny ip any any log
Router(config-ext-nacl)# exit
Router(config)# interface GigabitEthernet0/1
Router(config-if)# ip access-group STAFF-OUT in
```

Apply ACLs as close to the source as possible for standard ACLs, and as close to the destination as is practical for extended ACLs. For a staff-to-internet policy, applying inbound on the staff interface stops unwanted traffic before it crosses the router.

> [!WARNING]
> `ip access-group ... in` on a management interface can lock you out. Have a console or out-of-band path, and test with `show ip access-lists` counters before disconnecting.

## NAT concepts

| Type | What it does | Typical use |
| --- | --- | --- |
| Static NAT | One private address maps to one public address | Publishing a server |
| Dynamic NAT | A pool of public addresses is shared | Small public ranges |
| PAT / overload | Many private addresses share one public address using ports | Most internet edges |

### PAT configuration

```
Router(config)# interface GigabitEthernet0/0
Router(config-if)# ip address 10.10.20.1 255.255.255.0
Router(config-if)# ip nat inside

Router(config)# interface GigabitEthernet0/1
Router(config-if)# ip address 203.0.113.10 255.255.255.252
Router(config-if)# ip nat outside

Router(config)# access-list 20 permit 10.10.20.0 0.0.0.255
Router(config)# ip nat inside source list 20 interface GigabitEthernet0/1 overload
```

Verify:

```
Router# show ip nat translations
Router# show ip nat statistics
Router# show ip access-lists 20
```

### Static port forwarding

```
Router(config)# ip nat inside source static tcp 10.10.20.50 443 203.0.113.10 443
```

This maps one public port to one internal service. It is not the same as a firewall rule; you still need an ACL on the outside interface to permit the traffic.

> [!IMPORTANT]
> NAT is not security. It hides addresses incidentally, but it does not inspect, filter, or authenticate traffic. A stateful firewall is the control; NAT is the translation.

## The NAT debugging checklist

When NAT "does not work":

1. **Is the inside interface marked `ip nat inside` and the outside `ip nat outside`?** Both are required.
2. **Does the source ACL match the real source address?** Check with `show ip access-lists`.
3. **Does the router have a route to the destination?** NAT happens after routing decides the exit interface.
4. **Is there a return path?** `show ip route` and the ISP's expectation.
5. **Are translations being created?** `show ip nat translations`.
6. **Is an ACL blocking the translated traffic?** NAT changes addresses before or after filtering depending on direction; this order matters.

## Common ACL mistakes

- **Applying a standard ACL far from the source**, which can block unintended traffic along the path.
- **Forgetting the implicit deny**, then wondering why the last rule never matches.
- **Editing a numbered ACL without clearing counters**, then misreading stale hits.
- **Blocking return traffic** with a stateless ACL while expecting stateful behaviour.
- **Using `permit ip any any` as a debugging shortcut** and shipping it.

## Check yourself

- Write an ACL that allows staff to reach HTTPS and DNS but nothing else, and logs denials.
- Why does PAT need ports, and what happens when two insiders use the same source port?
- What is the difference between `ip nat inside source static` and a firewall port-forward rule?
- Which command confirms that a translation was actually created?

> [!EXAM]
> Be able to order ACL lines correctly, convert between subnet and wildcard masks, and identify the inside/outside interfaces in a NAT diagram. Most marks are lost on direction, not on command syntax.
