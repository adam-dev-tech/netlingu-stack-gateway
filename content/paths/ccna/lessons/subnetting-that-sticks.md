# Subnetting That Sticks

Subnetting is arithmetic plus a decision. The arithmetic is the same every time; the decision is how many bits to borrow.

## Start from the requirement

Never start from a mask and hope it fits. Start from the number of hosts or subnets you need.

**Given hosts, find the prefix:**

1. Add 2 for the network and broadcast addresses.
2. Round up to the next power of two.
3. The exponent is the number of host bits.
4. Prefix = 32 minus host bits.

| Hosts needed | Add 2 | Next power of two | Host bits | Prefix |
| --- | --- | --- | --- | --- |
| 2 | 4 | 4 | 2 | /30 |
| 10 | 12 | 16 | 4 | /28 |
| 30 | 32 | 32 | 5 | /27 |
| 50 | 52 | 64 | 6 | /26 |
| 100 | 102 | 128 | 7 | /25 |
| 200 | 202 | 256 | 8 | /24 |

**Given subnets, find the prefix:**

1. Count the subnets you need.
2. Round up to the next power of two.
3. That exponent is the number of borrowed bits.
4. Add it to the original prefix.

Four subnets from a /24 need two borrowed bits, so the result is /26.

## The block-size method

For any prefix length, the last-octet block size is `256 - mask octet`. Subnets land on multiples of that block.

`192.168.1.0/27`:

- Mask = 255.255.255.224
- Block = 256 - 224 = 32
- Subnets: 0, 32, 64, 96, 128, 160, 192, 224
- Each subnet: network, 30 usable hosts, broadcast

Find the subnet for `192.168.1.115`:

1. Divide 115 by 32 → 3 remainder 19.
2. Subnet starts at 3 × 32 = 96.
3. Network `192.168.1.96`, broadcast `.127`, usable `.97–.126`.

This works for any octet, not just the last one. For `10.20.130.5/20`, the interesting octet is the third. A /20 mask is 255.255.240.0, block 16, so the third octet lands on multiples of 16: 128 is the start. Network `10.20.128.0`, broadcast `10.20.143.255`.

## VLSM: size each subnet for its job

Variable Length Subnet Masking simply means using different prefix lengths in the same address space. Allocate the largest requirement first so the small blocks can fill the gaps.

Requirements for `10.50.0.0/24`:

| Segment | Hosts | Prefix | Block | Assigned |
| --- | --- | --- | --- | --- |
| Staff | 100 | /25 | 128 | 10.50.0.0/25 |
| Voice | 50 | /26 | 64 | 10.50.0.128/26 |
| Guest | 25 | /27 | 32 | 10.50.0.192/27 |
| Management | 10 | /28 | 16 | 10.50.0.224/28 |
| Point-to-point | 2 | /30 | 4 | 10.50.0.240/30 |

The remaining addresses form a reserve. If you allocate the /30 first, you fragment the space and may not be able to fit the /25.

> [!TIP]
> Sort requirements descending by size, allocate in that order, and record the next free address after each allocation. This one habit prevents most VLSM mistakes.

## Reading a subnet question quickly

For "which of these addresses are in the same subnet?", compare the network address, not the host bits:

1. Apply the mask to each address (bitwise AND).
2. Equal results mean the same subnet.
3. The broadcast address is the network plus the block size minus one.

Example with /28 (block 16):

| Address | Network | Same as 10.1.1.20? |
| --- | --- | --- |
| 10.1.1.20 | 10.1.1.16 | — |
| 10.1.1.29 | 10.1.1.16 | Yes |
| 10.1.1.31 | 10.1.1.16 | Yes, but it is the broadcast |
| 10.1.1.33 | 10.1.1.32 | No |

## IPv6, briefly

IPv6 uses a /64 for almost every LAN. The host portion is 64 bits, and SLAAC or DHCPv6 fills it. Subnetting IPv6 is mostly about allocating /64s from a /48 or /56 site block; there is no broadcast address and no NAT requirement.

| Prefix | Typical use |
| --- | --- |
| /48 | One site or organisation |
| /56 | One ISP customer |
| /64 | One LAN |
| /127 | Point-to-point link |

## Check yourself

- A segment needs 300 hosts. Which is the smallest prefix that fits?
- Split `172.16.8.0/22` into four equal subnets. List network and broadcast for each.
- Allocate `192.168.50.0/24` for 120, 60, 20, and 2 hosts using VLSM.
- Why is a /31 valid on a point-to-point link but not on an Ethernet LAN with more than two devices?

> [!EXAM]
> The exam loves "how many subnets and hosts" and "which address is in the subnet". Do ten of each until the block-size method is automatic, then move on.
