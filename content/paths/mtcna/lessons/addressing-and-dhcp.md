# Addressing, Pools, and DHCP

RouterOS separates interfaces, addresses, pools, and DHCP servers. Each layer must be correct before the next one works.

## Interfaces and bridges

On a modern RouterOS device, several Ethernet ports are often bridged into one LAN. The bridge is the layer-2 switch; the bridge interface is where you put the LAN IP.

```
/interface bridge add name=bridge-lan
/interface bridge port add bridge=bridge-lan interface=ether2
/interface bridge port add bridge=bridge-lan interface=ether3
/interface bridge port add bridge=bridge-lan interface=ether4
/interface bridge port add bridge=bridge-lan interface=ether5
```

Then assign the gateway address to the **bridge**, not to `ether2`:

```
/ip address add address=192.168.88.1/24 interface=bridge-lan
```

> [!WARNING]
> Putting the LAN address on a physical port that is also a bridge member is a classic mistake. It can appear to work until the bridge forwards traffic, then produce ARP and routing oddities.

## Address planning on RouterOS

| Interface | Address | Purpose |
| --- | --- | --- |
| ether1 | DHCP client or static /30 | Uplink |
| bridge-lan | 192.168.88.1/24 | Staff LAN |
| vlan20-guest | 192.168.20.1/24 | Guest |
| vlan30-voice | 192.168.30.1/24 | Voice |

```
/ip address print
/ip address add address=192.168.20.1/24 interface=vlan20-guest
```

RouterOS accepts `192.168.88.1/24` and derives the mask. It does not accept a separate netmask field in the CLI.

## DHCP server, step by step

A working DHCP setup needs four objects:

1. **Pool** — the addresses that may be leased.
2. **Network** — the subnet, gateway, and DNS options.
3. **Server** — which interface answers.
4. **Lease** — the result, created at runtime.

```
/ip pool add name=pool-staff ranges=192.168.88.100-192.168.88.200
/ip dhcp-server network add address=192.168.88.0/24 gateway=192.168.88.1 dns-server=192.168.88.1
/ip dhcp-server add name=dhcp-staff interface=bridge-lan address-pool=pool-staff lease-time=8h disabled=no
```

Verify:

```
/ip dhcp-server print
/ip dhcp-server lease print
/ip dhcp-server network print
```

If clients do not get addresses:

| Check | Command |
| --- | --- |
| Is the server enabled and on the right interface? | `/ip dhcp-server print` |
| Does the pool have free addresses? | `/ip pool used print` |
| Is the network statement present? | `/ip dhcp-server network print` |
| Is a firewall rule blocking UDP 67/68? | `/ip firewall filter print` |
| Is another DHCP server answering? | Packet capture or lease log |

## Static leases

Reserve addresses for printers, access points, and servers:

```
/ip dhcp-server lease add address=192.168.88.10 mac-address=AA:BB:CC:DD:EE:FF comment="printer"
```

A static lease keeps the client using DHCP while guaranteeing the address. It is easier to manage than a host configured with a static IP, because the address plan stays in one place.

## DHCP client on the uplink

```
/ip dhcp-client add interface=ether1 disabled=no
/ip dhcp-client print detail
```

The client can add a default route and DNS servers automatically. If the ISP requires a static address, configure it directly and add the route manually.

> [!TIP]
> After any WAN change, run `/ip route print` and `/ip dns print`. A missing default route or the wrong resolver explains most "no internet" reports after a cutover.

## IPv6, briefly

RouterOS supports SLAAC and DHCPv6:

```
/ipv6 address add address=2001:db8:10::1/64 interface=bridge-lan
/ipv6 nd add interface=bridge-lan ra-interval=30s
```

Do not enable IPv6 by accident on a guest network unless you have a firewall policy for it. An IPv6 default route without a filter is an open door.

## Address-plan hygiene

- Reserve the first 20 addresses of each subnet for infrastructure.
- Use a consistent VLAN-to-subnet mapping across sites.
- Keep the DHCP pool well inside the subnet, away from static ranges.
- Document the gateway, DNS, and NTP options for every VLAN.
- Export the configuration after the plan changes.

## Check yourself

- Why should the LAN address live on the bridge rather than on a bridge member?
- Which four objects are required for a working DHCP server?
- What is the difference between a static IP and a DHCP static lease?
- A client receives an address but cannot reach the internet. Which two settings do you check first?

> [!EXAM]
> MTCNA practical tasks often ask you to build a working LAN from scratch. Learn the order: bridge, address, pool, network, server, then verify with print and lease output.
