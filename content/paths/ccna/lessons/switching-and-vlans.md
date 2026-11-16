# Switching and VLANs

A switch is a MAC-address learning device. Everything else — VLANs, trunks, spanning tree — is a control placed around that simple behaviour.

## How a switch forwards a frame

1. A frame arrives on a port.
2. The switch records the **source MAC** and the port it arrived on in the MAC address table.
3. It looks up the **destination MAC**.
4. If the destination is known and on a different port, it forwards only to that port (**unicast**).
5. If the destination is unknown, it floods the frame out every port in the same VLAN except the one it arrived on.
6. If the destination is on the same port it arrived on, it filters the frame.

Broadcast and multicast frames are always flooded within the VLAN. That is why a broadcast domain and a VLAN are effectively the same thing.

```
Switch# show mac address-table
Mac Address Table
-------------------------------------------
Vlan    Mac Address       Type        Ports
----    -----------       --------    -----
  10    0050.56aa.0001    DYNAMIC     Gi0/1
  10    0050.56aa.0002    DYNAMIC     Gi0/2
```

Entries age out (300 seconds by default on many Cisco switches). A MAC that moves between ports causes the table to update, which is normal when a laptop is docked and undocked.

> [!NOTE]
> A switch does not care about IP addresses. It forwards frames. If two hosts in different VLANs need to talk, a router or layer-3 switch must route between the VLANs.

## Configuring access ports and VLANs

```
Switch> enable
Switch# configure terminal
Switch(config)# vlan 20
Switch(config-vlan)# name STAFF
Switch(config-vlan)# exit
Switch(config)# interface GigabitEthernet0/10
Switch(config-if)# description Staff desk 10
Switch(config-if)# switchport mode access
Switch(config-if)# switchport access vlan 20
Switch(config-if)# no shutdown
```

Verify:

```
Switch# show vlan brief
Switch# show interfaces status
Switch# show mac address-table vlan 20
```

The `description` is not decoration. Six months later it is the only fast way to know why a port exists.

## Voice VLANs

An IP phone often sits between the wall and a PC. The switch can carry two VLANs on one access port:

```
Switch(config-if)# switchport mode access
Switch(config-if)# switchport access vlan 20
Switch(config-if)# switchport voice vlan 30
Switch(config-if)# spanning-tree portfast
```

The phone tags its own traffic with VLAN 30 and passes untagged PC traffic on VLAN 20. Without a voice VLAN, voice and data share a broadcast domain and a single layer-2 failure takes both down.

## Port security: identity at the edge

Port security limits which MAC addresses may use a port. It is not a substitute for 802.1X, but it stops casual looped cabling and rogue devices.

```
Switch(config-if)# switchport port-security
Switch(config-if)# switchport port-security maximum 2
Switch(config-if)# switchport port-security mac-address sticky
Switch(config-if)# switchport port-security violation restrict
```

| Violation mode | Behaviour |
| --- | --- |
| protect | Drops offending traffic, no log |
| restrict | Drops, logs, increments counter |
| shutdown | Puts the port in err-disabled state |

`shutdown` is the safest default. Recover with `shutdown` then `no shutdown` after fixing the cause.

> [!WARNING]
> Sticky MAC addresses are convenient during deployment and painful during replacement. If a PC dies, someone must clear the sticky entry. Consider a documented process before enabling it on hundreds of ports.

## VLAN design rules that age well

- **One VLAN per trust boundary**, not one per department for the sake of tidiness. Staff, guest, voice, IoT, and management are the usual boundaries.
- **VLAN 1 is not a security boundary.** Move management to a dedicated VLAN and do not use VLAN 1 for access ports.
- **Leave gaps in the VLAN ID plan.** If VLANs 10, 20, and 30 exist, a new lab can take 40 without renumbering.
- **Name VLANs consistently.** `VLAN20-STAFF` is easier to grep than `staff-vlan-new-final`.

## Troubleshooting a VLAN

| Symptom | Check |
| --- | --- |
| Two hosts on the same switch cannot ping | Same VLAN? `show vlan brief` and the port configuration |
| Host can ping its neighbour but not the gateway | Gateway address and VLAN interface on the router |
| Intermittent connectivity | Duplex mismatch, cabling, or a loop |
| MAC table shows one MAC on many ports | A loop or a misbehaving virtual switch |

> [!TIP]
> When a port "does not work", check `show interfaces status` before anything else. `notconnect`, `err-disabled`, and `connected` each send you down a completely different path.

## Check yourself

- A frame arrives with an unknown destination MAC. What does the switch do, and to which ports?
- Why does moving a device to a different VLAN often require an IP change or a new DHCP lease?
- What is the difference between a broadcast domain and a collision domain on a modern switched port?
- Which port-security mode would you choose for a lobby wall port, and why?

> [!EXAM]
> CCNA tests the forwarding logic more than the configuration syntax: known unicast, unknown unicast, broadcast, and the MAC table. Be able to predict the output of `show mac address-table` after a described sequence of frames.
