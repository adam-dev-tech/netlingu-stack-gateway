# Trunks, 802.1Q, and Spanning Tree

Access ports carry one VLAN. Trunk ports carry many, and tag each frame so the far end knows which VLAN it belongs to.

## 802.1Q in one picture

An 802.1Q tag is four bytes inserted into the Ethernet frame:

| Field | Size | Meaning |
| --- | --- | --- |
| TPID | 2 bytes | 0x8100, marks the frame as tagged |
| PCP | 3 bits | Priority (QoS) |
| DEI | 1 bit | Drop eligible |
| VLAN ID | 12 bits | 1–4094 |

The tag is added by the switch as the frame leaves a trunk and removed as it enters an access port. End hosts normally never see a tag.

**Native VLAN** is the one VLAN whose frames cross a trunk untagged. Both ends must agree, or traffic from one side's native VLAN is interpreted as the other side's native VLAN — a classic silent fault.

```
Switch(config)# interface GigabitEthernet0/1
Switch(config-if)# switchport mode trunk
Switch(config-if)# switchport trunk allowed vlan 10,20,30,99
Switch(config-if)# switchport trunk native vlan 99
Switch(config-if)# switchport nonegotiate
```

Verify:

```
Switch# show interfaces trunk
Switch# show interfaces GigabitEthernet0/1 switchport
Switch# show vlan brief
```

> [!WARNING]
> Leaving the native VLAN at 1 is common and usually works, but it is also the default target for VLAN-hopping tricks. Set an unused native VLAN on both ends, and never use it for user traffic.

## Allowed VLAN lists

By default a trunk allows all VLANs. That is convenient and usually wrong: a broadcast storm or loop in an unused VLAN should not cross every link in the building.

```
Switch(config-if)# switchport trunk allowed vlan 10,20,30
Switch(config-if)# switchport trunk allowed vlan add 40
Switch(config-if)# switchport trunk allowed vlan remove 30
```

Use `add` and `remove`; a plain `allowed vlan` replaces the whole list and can cut off management access if you make a mistake.

## Spanning Tree Protocol

Ethernet has no TTL. A loop therefore does not decay; it multiplies. Spanning Tree builds a loop-free logical topology by electing a root bridge and blocking redundant ports.

### Election in order

1. **Lowest bridge ID becomes root.** Bridge ID = priority (default 32768) + MAC. Lower wins.
2. Each non-root switch picks **one root port**: the port with the lowest cost to the root.
3. Each segment picks **one designated port**: the port advertising the best cost to the root.
4. All other ports are **blocked** (or alternate).

| Link speed | STP cost (802.1D) |
| --- | --- |
| 10 Mbps | 100 |
| 100 Mbps | 19 |
| 1 Gbps | 4 |
| 10 Gbps | 2 |

Set the root deliberately:

```
Switch(config)# spanning-tree vlan 10,20,30 root primary
Switch(config)# spanning-tree vlan 10,20,30 root secondary
```

Do not leave root election to MAC address luck. The oldest switch in the closet should not automatically become the centre of your topology.

### Port states

| State | Forwards data? | Learns MACs? | Typical duration |
| --- | --- | --- | --- |
| Blocking | No | No | Up to 20 s |
| Listening | No | No | 15 s |
| Learning | No | Yes | 15 s |
| Forwarding | Yes | Yes | Steady state |

Classic STP convergence can take 30–50 seconds. RSTP (802.1w) converges in seconds and is the default on modern Cisco switches. Rapid PVST+ is the usual Cisco deployment.

### PortFast and BPDU Guard

Access ports connected to a single host do not need to wait for STP. PortFast skips the listening and learning phases:

```
Switch(config)# interface range GigabitEthernet0/10-20
Switch(config-if-range)# spanning-tree portfast
Switch(config-if-range)# spanning-tree bpduguard enable
```

PortFast on a port connected to a switch creates a loop risk. BPDU Guard disables the port if it ever receives a BPDU, which is exactly what you want at the edge.

> [!IMPORTANT]
> PortFast belongs on host ports only. A port facing another switch must participate in STP normally. "It made the port come up faster" is not a reason to enable it on an uplink.

## Diagnosing a loop

Symptoms:

- Broadcast storms and very high CPU on switches
- MAC address table flapping: one MAC appears on multiple ports
- Intermittent or total loss of connectivity
- `%SW_MATM-4-MACFLAP_NOTIF` messages in the log

Commands:

```
Switch# show spanning-tree
Switch# show spanning-tree interface GigabitEthernet0/1 detail
Switch# show mac address-table | include 0050.56
Switch# show interfaces counters errors
```

Fix the cause first — a mis-cabled port, a rogue unmanaged switch, or a hypervisor bridging two NICs — then clear the err-disabled port.

## Check yourself

- Which frames are tagged on a trunk, and which are not?
- What happens if the two ends of a trunk have different native VLANs?
- Why is the root bridge election important for traffic flow, not just for loop prevention?
- A port with PortFast and BPDU Guard receives a BPDU. What happens, and how do you recover the port?

> [!EXAM]
> Know the root election order, the port roles, and the effect of changing priority. Configuration questions usually test `switchport trunk allowed vlan` and `spanning-tree portfast` in context.
