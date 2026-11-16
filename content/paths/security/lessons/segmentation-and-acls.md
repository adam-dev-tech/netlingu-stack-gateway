# Segmentation and Enforcement

Segmentation limits what an attacker can reach after the first credential falls. It only works when the enforcement point actually enforces.

## Trust zones, not departments

A useful zone groups systems with the same sensitivity and the same permitted destinations:

| Zone | Contains | May reach |
| --- | --- | --- |
| User | Laptops, phones | Internet, app tiers, file services |
| Server | Application and database tiers | Specific service ports only |
| Management | Hypervisors, switches, BMCs | Admin workstations only |
| Guest | Visitor devices | Internet only |
| IoT | Cameras, sensors, building systems | Vendor endpoints and NTP |
| DMZ | Public-facing proxies | App tier, never the database |

Departments are an org chart. Trust zones are a security boundary. They often overlap, but the zone wins when they conflict.

## Where to enforce

| Point | Strength | Weakness |
| --- | --- | --- |
| Router ACL | Simple, universal | Stateless, easy to misorder |
| Firewall | Stateful, logged | Can become a chokepoint |
| Layer-3 switch ACL | Fast, local | Limited state and logging |
| Host firewall | Fine-grained | Depends on endpoint management |
| Identity-aware proxy | Per-user policy | Only covers proxied protocols |
| Switch port profile | Stops rogue devices | Does not stop lateral traffic |

Enforce at the narrowest point that still sees the traffic. A database that only accepts connections from the app tier should have a host firewall rule, even if the network also filters.

## A policy you can read

Write rules as sentences before writing configuration:

```
Allow user VLANs to reach app tier on TCP 443.
Allow app tier to reach database on TCP 5432.
Allow management VLAN to reach switch management on TCP 22 and 443.
Allow all zones to reach DNS resolver on UDP/TCP 53.
Deny everything else, and log denies at the zone boundary.
```

Then implement, and verify with a scan from each zone. A rule that exists but is shadowed by a broader permit above it is not a control.

> [!WARNING]
> A common failure mode is a legacy `permit any` near the top of the list, added during an outage and never removed. Audit rule hit counts and remove rules that no longer match the policy, not just rules with zero hits.

## East-west traffic

Most lateral movement happens inside the data centre, not across the perimeter.

- Put the database tier behind its own policy.
- Do not let application servers initiate arbitrary outbound connections.
- Restrict management protocols (SSH, RDP, WinRM, SNMP) to admin networks.
- Separate backup traffic from production traffic.
- Log denied east-west flows; they are the best early signal of compromise.

## Wireless and guest segmentation

- Guest SSID on its own VLAN, client isolation enabled.
- No route from guest to staff or management.
- Captive portal is not a security boundary; it is a convenience.
- IoT devices often need outbound access to a vendor cloud. Allowlist those destinations and block the rest.

## Verifying segmentation

1. Identify a test host in each zone.
2. Run a port scan against a representative host in every other zone.
3. Compare the result with the policy table.
4. Investigate every unexpected open port.
5. Repeat after major changes.

```
nmap -Pn -sT -p 22,80,443,445,3389,5432 10.20.0.10
```

If the scan cannot run, the policy cannot be verified. A diagram is not evidence.

## Common segmentation mistakes

- **VLANs without policy.** Separate broadcast domains are not separate trust zones unless traffic between them is filtered.
- **One firewall rule per application, never reviewed.** The rule set grows until nobody can explain it.
- **Management access from user VLANs.** This is the shortest path from phishing to domain admin.
- **Guest and IoT on the same VLAN.** Both are untrusted, but they have different vendor requirements and different data.
- **No logging.** A denied flow that nobody sees is a missed detection.

## Check yourself

- Which of your zones can currently reach the management plane?
- What is the narrowest enforcement point for database access?
- How would you prove that guest-to-staff traffic is blocked?
- Which legacy permit rule should be removed first?

> [!EXAM]
> Be able to translate a policy sentence into an ordered rule, place it on the correct interface, and describe how you would test it.
