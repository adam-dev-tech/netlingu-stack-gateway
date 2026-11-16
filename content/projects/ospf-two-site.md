---
title: Two-Site OSPF Design
summary: Connect a branch to a head office with OSPF, a documented area plan, and a convergence test that proves the design.
difficulty: Advanced
minutes: 120
tags: ospf, routing, wan, design
---

# Two-Site OSPF Design

Head office has three routers and a server VLAN. The branch has one router and two VLANs. Both sites must route each other's prefixes, with a backup path and predictable failover.

## Deliverables

- [ ] Address plan for both sites and the WAN links
- [ ] OSPF area plan with a written justification
- [ ] Router ID assignments
- [ ] Interface costs that produce the intended primary path
- [ ] Passive interfaces on all user-facing ports
- [ ] Authentication between neighbours
- [ ] Verification of neighbour states and route tables
- [ ] Failover test with measured convergence time
- [ ] Rollback procedure

## Area plan

| Area | Contains | Why |
| --- | --- | --- |
| 0 | WAN core and head-office routers | Backbone; all inter-area traffic crosses it |
| 10 | Branch LAN | Keeps branch topology local |
| 20 | Head-office server VLAN | Limits LSA scope |

A single-area design is acceptable for a small network. If you choose it, say so explicitly and explain why it will still be manageable in two years.

## Addressing

| Link | Subnet | Purpose |
| --- | --- | --- |
| HQ core 1–2 | 10.0.0.0/30 | OSPF backbone |
| HQ core 2–branch | 10.0.1.0/30 | Primary WAN |
| HQ core 3–branch | 10.0.2.0/30 | Backup WAN |
| HQ servers | 10.10.0.0/24 | Server VLAN |
| Branch staff | 10.20.10.0/24 | Staff |
| Branch voice | 10.20.20.0/24 | Voice |

## Configuration sketch

Head office core:

```
router ospf 1
 router-id 10.255.0.1
 network 10.0.0.0 0.0.0.3 area 0
 network 10.0.1.0 0.0.0.3 area 0
 network 10.0.2.0 0.0.0.3 area 0
 network 10.10.0.0 0.0.0.255 area 20
 passive-interface default
 no passive-interface GigabitEthernet0/0
 no passive-interface GigabitEthernet0/1
```

Branch:

```
router ospf 1
 router-id 10.255.1.1
 network 10.0.1.0 0.0.0.3 area 0
 network 10.0.2.0 0.0.0.3 area 0
 network 10.20.10.0 0.0.0.255 area 10
 network 10.20.20.0 0.0.0.255 area 10
 passive-interface default
 no passive-interface GigabitEthernet0/0
 no passive-interface GigabitEthernet0/1
```

## Cost design

If both WAN links have the same bandwidth, set the backup link cost higher so it is installed only when the primary fails:

```
interface GigabitEthernet0/2
 ip ospf cost 100
```

Document the intended primary path and verify it with `show ip route` and `traceroute`. OSPF will happily use a path you did not intend if the costs are left at defaults.

## Failover test

1. Baseline: `show ip ospf neighbor`, `show ip route ospf`, `traceroute`.
2. Shut the primary link.
3. Measure time until the backup route is installed and traffic recovers.
4. Restore the link and confirm the primary is preferred again.
5. Record the results and compare with the requirement.

> [!NOTE]
> Sub-second convergence usually needs fast hellos or BFD. Plain OSPF on a /30 may take tens of seconds to detect a failure. Decide whether the business requirement justifies the extra tuning.

## Security baseline

- Enable OSPF authentication on every adjacency.
- Set passive interfaces on all user-facing ports.
- Filter OSPF protocol traffic at the WAN edge.
- Do not advertise management or guest prefixes unless required.
- Log neighbour changes.

## Success criteria

- Every neighbour is FULL and stable for at least ten minutes.
- Primary and backup paths match the design.
- Failover recovers within the stated requirement.
- No user VLAN is sending Hellos.
- The as-built document and running configuration agree.

::: hint If neighbours stay in EXSTART
Check MTU on both interfaces. An MTU mismatch lets Hellos succeed but prevents database exchange. `show ip ospf interface` and `show interfaces` will show the difference.
:::
