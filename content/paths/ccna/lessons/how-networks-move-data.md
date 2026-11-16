# How Networks Move Data

Two computers on the same wire do not need a diagram to talk. They need an agreed format, an address, and a rule for who speaks next. Everything else in networking is a consequence of those three ideas being scaled up.

## The two models

The OSI model is a teaching map with seven layers. The TCP/IP model is the stack your operating system actually implements. They line up more loosely than exam diagrams suggest.

| OSI layer | Job | Typical data unit | Example |
| --- | --- | --- | --- |
| 7 Application | What the user asked for | Data | HTTP, DNS |
| 6 Presentation | Encoding and encryption | Data | TLS, UTF-8 |
| 5 Session | Conversation state | Data | RPC sessions |
| 4 Transport | Process-to-process delivery | Segment / datagram | TCP, UDP |
| 3 Network | Logical addressing and routing | Packet | IPv4, IPv6 |
| 2 Data link | Local delivery on a link | Frame | Ethernet, Wi-Fi |
| 1 Physical | Bits on a medium | Bits | Copper, fibre, radio |

> [!NOTE]
> A helpdesk question like "is it layer 2 or layer 3?" is really asking "can the frame reach the next device, or is the address wrong?" Learn the diagnostic meaning, not just the number.

## Encapsulation, step by step

When a browser opens a page:

1. **Application** builds an HTTP request.
2. **Transport** wraps it in a TCP segment, adding source and destination ports and a sequence number.
3. **Network** wraps the segment in an IP packet, adding source and destination IP addresses plus a TTL.
4. **Data link** wraps the packet in an Ethernet frame, adding source and destination MAC addresses and a frame check sequence.
5. **Physical** turns the frame into signals.

Each layer adds a header in front of the payload. At the receiver, each layer strips its own header and hands the payload upward. The process is called **encapsulation** on the way out and **de-encapsulation** on the way in.

```
HTTP request
  └─ TCP header  | HTTP request
       └─ IPv4 header | TCP header | HTTP request
            └─ Ethernet header | IPv4 header | TCP header | HTTP request | FCS
```

## What each address is for

An IP address answers **where is the destination network**. A MAC address answers **which device on this link should receive the frame next**.

That distinction explains a lot:

- A host sending to a remote subnet does **not** put the remote host's MAC in the frame. It puts the default gateway's MAC there and the remote IP in the packet.
- A router rewrites the frame header at every hop, but the source and destination IP addresses normally stay the same end to end.
- ARP exists to map "next-hop IP" to "next-hop MAC". Without ARP, the host knows where it wants to go but not who should physically take the frame.

> [!TIP]
> Use `show ip arp` and `show mac address-table` together. If the destination MAC is missing from the table, the problem is local. If the MAC is present but the IP path is wrong, the problem is at layer 3.

## TCP and UDP in one minute

**TCP** is connection-oriented, ordered, and retransmits lost data. It starts with a three-way handshake: SYN, SYN-ACK, ACK. It is the right default for web traffic, file transfer, and anything where missing bytes are unacceptable.

**UDP** is connectionless. It does not order, acknowledge, or retransmit. It is the right default for DNS queries, voice, and video, where a late packet is worse than a lost one.

| Property | TCP | UDP |
| --- | --- | --- |
| Connection | Handshake required | None |
| Delivery guarantee | Yes, via ACKs and retransmission | No |
| Ordering | Yes | No |
| Header size | 20 bytes minimum | 8 bytes |
| Common use | HTTPS, SSH, database traffic | DNS, DHCP, RTP, SNMP traps |

> [!IMPORTANT]
> "UDP is faster" is only true because it does less. If the application needs reliability over UDP, it has to build it itself — as DNS does with retries and QUIC does with its own streams.

## Ports and sockets

A socket is the pair of IP address and port. The port identifies the process, not the machine.

| Port | Protocol | Service |
| --- | --- | --- |
| 22 | TCP | SSH |
| 53 | UDP/TCP | DNS |
| 67/68 | UDP | DHCP server/client |
| 80 | TCP | HTTP |
| 123 | UDP | NTP |
| 443 | TCP | HTTPS |
| 161/162 | UDP | SNMP |

A web server listening on `10.0.0.10:443` can serve many clients at once because each connection is identified by the full four-tuple: source IP, source port, destination IP, destination port.

## The path a packet takes

A useful mental checklist for any "it cannot reach the server" ticket:

1. **Link** — is the interface up, and is the cable or radio healthy?
2. **Local subnet** — does the host have the right mask, and can it ARP for its gateway?
3. **Default gateway** — does the router have a route back to the source?
4. **Forwarding** — does every hop have a route to the destination, and is anything filtering it?
5. **Transport** — is the port open, and is the service listening?
6. **Name resolution** — if the IP works but the name does not, stop looking at routing.

## Check yourself

- Which layer adds the TTL, and why does it exist?
- Why does a frame's destination MAC change at every routed hop while the destination IP usually does not?
- A user can ping `8.8.8.8` but not `example.com`. Which layer deserves your attention first?

> [!EXAM]
> Be ready to read a packet capture description and name the layer, the address type, and the next device that will process the frame. CCNA questions rarely ask for definitions in isolation; they ask what happens next.
