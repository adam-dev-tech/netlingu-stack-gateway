# Routing: Static Routes and OSPF

A router forwards based on its routing table. Two questions decide everything: **which route matches**, and **which route wins** when several match.

## Reading the routing table

```
Router# show ip route
Codes: L - local, C - connected, S - static, R - RIP, O - OSPF,
       D - EIGRP, * - candidate default

Gateway of last resort is 203.0.113.1 to network 0.0.0.0

      10.0.0.0/8 is variably subnetted, 2 subnets, 2 masks
C        10.1.0.0/24 is directly connected, GigabitEthernet0/0
L        10.1.0.1/32 is directly connected, GigabitEthernet0/0
O        10.2.0.0/24 [110/2] via 10.1.0.2, 00:04:12, GigabitEthernet0/0
S*    0.0.0.0/0 [1/0] via 203.0.113.1
```

The pieces that matter:

- **Prefix and mask** — the destination the route covers.
- **Administrative distance** (the first number in brackets) — trustworthiness of the source.
- **Metric** (the second number) — cost within the same protocol.
- **Next hop and outgoing interface** — where the packet goes next.
- **Age** — how long the route has been stable.

| Source | Default AD |
| --- | --- |
| Connected | 0 |
| Static | 1 |
| eBGP | 20 |
| OSPF | 110 |
| RIP | 120 |
| iBGP | 200 |

**Longest prefix match wins first.** If `10.1.0.0/24` and `10.0.0.0/8` both match, the /24 wins regardless of administrative distance.

## Static routes

```
Router(config)# ip route 10.20.0.0 255.255.255.0 10.1.0.2
Router(config)# ip route 0.0.0.0 0.0.0.0 203.0.113.1
```

A default route is a static route with a zero-length mask. It matches anything not matched more specifically, so it is the last resort by design.

Floating static routes provide a backup with a higher administrative distance:

```
Router(config)# ip route 10.20.0.0 255.255.255.0 10.1.0.2 1
Router(config)# ip route 10.20.0.0 255.255.255.0 10.9.0.2 200
```

The second route is installed only if the first disappears.

> [!NOTE]
> On point-to-point links you can route out an interface (`ip route 10.20.0.0 255.255.255.0 Serial0/0/0`) instead of to a next hop. On multi-access links such as Ethernet, always specify the next hop or the router may ARP for every destination and fail.

## OSPF fundamentals

OSPF is a link-state protocol. Routers form adjacencies, exchange link-state advertisements, and each builds the same topology database. From that database, each computes shortest paths with Dijkstra's algorithm.

| Term | Meaning |
| --- | --- |
| Area | A grouping of links; area 0 is the backbone |
| Router ID | Highest loopback address, else highest active interface |
| Neighbour | A router with which Hellos have been exchanged |
| Adjacency | A fully synchronised neighbour relationship |
| LSA | Link-state advertisement describing part of the topology |
| Cost | `reference bandwidth / interface bandwidth` |

Default timers on a broadcast network: Hello 10 seconds, Dead 40 seconds. They must match, or neighbours never form.

### Basic OSPFv2 configuration

```
Router(config)# router ospf 1
Router(config-router)# router-id 10.0.0.1
Router(config-router)# network 10.1.0.0 0.0.0.255 area 0
Router(config-router)# passive-interface default
Router(config-router)# no passive-interface GigabitEthernet0/0
```

The `network` statement uses a **wildcard mask**, which is the inverse of the subnet mask. `0.0.0.255` matches a /24.

Verify:

```
Router# show ip ospf neighbor
Router# show ip ospf interface brief
Router# show ip route ospf
```

### Why neighbours fail

| Symptom | Likely cause |
| --- | --- |
| Stuck in INIT | One side is receiving Hellos, the other is not |
| Stuck in 2-WAY | Normal on a broadcast segment with a DR; a problem on point-to-point |
| EXSTART/EXCHANGE loop | MTU mismatch |
| No neighbour at all | Different area, subnet, timers, authentication, or a filter |
| Neighbour up, no routes | Passive interface, no network statement, or no common prefix |

> [!TIP]
> `show ip ospf neighbor` tells you the state. `show ip ospf interface` tells you the area, timers, and network type. Those two commands solve most adjacency tickets before you reach for a packet capture.

### DR and BDR

On a multi-access segment, OSPF elects a Designated Router and Backup Designated Router to reduce adjacencies. Election is by priority (default 1), then router ID. Priority 0 means never elect this router.

```
Router(config-if)# ip ospf priority 100
```

Changing priority does not preempt an existing DR. You must reset the OSPF process or wait for the DR to fail.

## Static versus dynamic

| Use static when | Use OSPF when |
| --- | --- |
| The topology is small and stable | The topology changes or grows |
| You need a simple default route | You need automatic convergence |
| You need precise control over path selection | You want equal-cost multipath |
| The link is a stub with one exit | Multiple routers share a broadcast segment |

Most branch networks use both: OSPF inside, a static default route toward the ISP, redistributed or advertised as appropriate.

## Check yourself

- A router has routes `10.0.0.0/8` via OSPF and `10.1.0.0/16` via static. Which is used for `10.1.2.3`?
- Why must OSPF Hello and Dead timers match on both ends?
- What does `passive-interface` do, and why is it usually the safer default?
- Which command shows the OSPF cost and area on an interface?

> [!EXAM]
> Expect route-selection questions with overlapping prefixes and different administrative distances. Apply longest-prefix match first, then AD, then metric. OSPF configuration questions usually hinge on wildcard masks and area assignment.
