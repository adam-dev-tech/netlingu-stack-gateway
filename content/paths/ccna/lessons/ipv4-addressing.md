# IPv4 Addressing Without Guesswork

An IPv4 address is a 32-bit number written as four decimal octets. The dots are for humans. The router sees binary, and so should you when something does not add up.

## Binary in one page

Each octet is eight bits with place values:

| 128 | 64 | 32 | 16 | 8 | 4 | 2 | 1 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |

`11000000` is `128 + 64 = 192`. Practice converting the eight common values until you can do it without writing the table:

| Decimal | Binary |
| --- | --- |
| 128 | 10000000 |
| 192 | 11000000 |
| 224 | 11100000 |
| 240 | 11110000 |
| 248 | 11111000 |
| 252 | 11111100 |
| 254 | 11111110 |
| 255 | 11111111 |

## Prefix length and mask

A subnet mask is a run of ones followed by a run of zeros. The number of ones is the **prefix length**.

| Prefix | Mask | Block size in the last octet |
| --- | --- | --- |
| /24 | 255.255.255.0 | 256 addresses |
| /25 | 255.255.255.128 | 128 addresses |
| /26 | 255.255.255.192 | 64 addresses |
| /27 | 255.255.255.224 | 32 addresses |
| /28 | 255.255.255.240 | 16 addresses |
| /29 | 255.255.255.248 | 8 addresses |
| /30 | 255.255.255.252 | 4 addresses |

The **block size** is `256 - last non-255 octet`. For `255.255.255.224`, the block is 32. Subnets therefore start at 0, 32, 64, 96, and so on in the last octet.

> [!TIP]
> If you can subtract from 256, you can subnet. The rest is bookkeeping.

## Network, broadcast, and usable hosts

For a subnet:

- **Network address** — all host bits zero. Not assigned to a device.
- **Broadcast address** — all host bits one. Delivered to every host in the subnet.
- **Usable hosts** — `2^host bits - 2` for a traditional subnet.

Example: `192.168.10.0/26`

| Item | Value |
| --- | --- |
| Mask | 255.255.255.192 |
| Block size | 64 |
| Network | 192.168.10.0 |
| First host | 192.168.10.1 |
| Last host | 192.168.10.62 |
| Broadcast | 192.168.10.63 |
| Usable hosts | 62 |

The next subnet is `192.168.10.64/26`, then `.128`, then `.192`.

> [!NOTE]
> Point-to-point links are often configured as `/31` on modern gear. That gives two addresses and no broadcast, but some older platforms still expect `/30`. Know which convention your platform supports.

## Public, private, and special ranges

| Range | Purpose |
| --- | --- |
| 10.0.0.0/8 | Private |
| 172.16.0.0/12 | Private (172.16.0.0 – 172.31.255.255) |
| 192.168.0.0/16 | Private |
| 169.254.0.0/16 | Link-local (APIPA) |
| 127.0.0.0/8 | Loopback |
| 0.0.0.0/0 | Default route or "any" depending on context |
| 224.0.0.0/4 | Multicast |
| 240.0.0.0/4 | Reserved |

Private addresses are not routable on the public internet. A border router must translate them, usually with NAT, or the packets are dropped upstream.

## Address planning that survives contact with reality

A workable plan answers four questions before anyone configures a port:

1. **How many sites?** Reserve a block per site so a future VPN or WAN link does not need re-addressing.
2. **How many subnets per site?** Include management, voice, guest, IoT, and a transit VLAN.
3. **How many hosts now, and how many in two years?** Double the current count before rounding up.
4. **Who owns the documentation?** An address plan that lives only in a ticket is already lost.

Example plan for one branch:

| VLAN | Purpose | Subnet | Gateway |
| --- | --- | --- | --- |
| 10 | Management | 10.10.10.0/24 | 10.10.10.1 |
| 20 | Staff wired | 10.10.20.0/23 | 10.10.20.1 |
| 30 | Voice | 10.10.30.0/24 | 10.10.30.1 |
| 40 | Guest | 10.10.40.0/24 | 10.10.40.1 |
| 50 | IoT | 10.10.50.0/25 | 10.10.50.1 |
| 99 | Transit to firewall | 10.10.99.0/30 | 10.10.99.1 |

The gaps are deliberate. A new VLAN between 10 and 20 can take 10.10.11.0/24 without renumbering anything.

## Common mistakes

- **Using the network or broadcast address on a host.** It will appear to work on some stacks and fail unpredictably on others.
- **Overlapping subnets** across a VPN or two sites. Overlaps are painful to unwind later; design them out at the start.
- **A /24 for a point-to-point link.** It works, but it burns 254 addresses and invites accidental addressing on the link.
- **Forgetting the management subnet.** The day you need out-of-band access is the day you wish you had planned it.

## Check yourself

- What is the broadcast address of `172.20.5.130/27`?
- How many usable hosts does `10.4.0.0/22` provide?
- A host is configured as `192.168.1.100/24` with gateway `192.168.1.200`. Why might it still fail to browse?
- Which of `172.15.1.1`, `172.16.1.1`, and `172.32.1.1` are private?

> [!EXAM]
> Expect questions that give an address and prefix and ask for the network, broadcast, or usable range. Practice until you can answer from the block size alone, without converting every bit.
