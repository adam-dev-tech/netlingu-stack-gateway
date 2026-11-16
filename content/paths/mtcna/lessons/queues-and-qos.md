# Queues and Basic QoS

A queue decides which packets wait and which packets leave first. On a congested link, doing nothing is also a policy: it is a first-come, first-served policy that favours whoever sends the most.

## Simple queues

A simple queue shapes traffic matching a target:

```
/queue simple add name=guest-limit target=192.168.20.0/24 \
  max-limit=20M/20M comment="guest aggregate"
```

`max-limit` is `upload/download` from the router's perspective. Set it below the actual link speed so the queue, not the ISP, controls the drop.

> [!IMPORTANT]
> Shaping only works if the queue is the bottleneck. If the physical link is 100 Mbps and you set a 90 Mbps queue, the queue can schedule. If you set 120 Mbps on a 100 Mbps link, the ISP drops first and your queue has no effect.

## Per-user fairness with PCQ

A single aggregate limit lets one user consume everything. PCQ (Per Connection Queue) divides the limit fairly:

```
/queue type add name=pcq-down kind=pcq pcq-rate=10M pcq-classifier=dst-address
/queue type add name=pcq-up kind=pcq pcq-rate=5M pcq-classifier=src-address

/queue simple add name=staff-fair target=192.168.88.0/24 \
  max-limit=100M/100M queue=pcq-up/pcq-down
```

The classifier decides what "fair" means. Classifying by source address gives each sender a share; classifying by destination gives each receiver a share.

## Queue tree and packet marks

A queue tree attaches to an interface and uses packet marks from mangle rules. It is more expressive and more fragile.

```
/ip firewall mangle add chain=forward protocol=udp dst-port=5060 action=mark-packet new-packet-mark=voice passthrough=no
/ip firewall mangle add chain=forward protocol=tcp dst-port=443 action=mark-packet new-packet-mark=bulk passthrough=no

/queue tree add name=wan-parent parent=ether1 max-limit=100M
/queue tree add name=voice parent=wan-parent packet-mark=voice priority=1 limit-at=10M max-limit=20M
/queue tree add name=bulk parent=wan-parent packet-mark=bulk priority=8 max-limit=90M
```

`limit-at` guarantees bandwidth; `max-limit` caps it. Voice gets a guarantee and a higher priority. Bulk uses what is left.

> [!WARNING]
> Mangle rules process every packet and can consume significant CPU on small routers. Mark only what you must, and use connection marks for multi-packet flows rather than marking every packet with expensive matches.

## A practical branch policy

| Traffic | Priority | Guarantee | Cap |
| --- | --- | --- | --- |
| Voice (RTP) | 1 | 10 Mbps | 20 Mbps |
| Business apps | 3 | 20 Mbps | 60 Mbps |
| Web browsing | 5 | — | 80 Mbps |
| Guest | 8 | — | 20 Mbps |
| Bulk backup | 8 | — | 30 Mbps |

Implement the top and bottom first: guarantee voice, cap guest and backups. Most of the benefit comes from those two moves.

## Measuring before and after

```
/queue simple print stats
/queue tree print stats
/interface monitor-traffic ether1
/ip firewall connection print
```

Look at dropped packets and queue bytes, not just throughput. A queue that never drops during congestion is probably not the bottleneck.

## Common mistakes

- Setting a queue above the real link speed.
- Shaping upload and download on the wrong interface.
- Using a simple queue and a queue tree on the same traffic, which double-shapes.
- Marking traffic in the wrong chain, so the queue never sees it.
- Forgetting that encrypted traffic hides the application, making layer-7 matching unreliable.

## Check yourself

- Why should the shaped rate be slightly below the physical link rate?
- What does PCQ classify, and how does that change fairness?
- What is the difference between `limit-at` and `max-limit`?
- Which queue type would you use for a shared guest network, and why?

> [!EXAM]
> MTCNA tests the purpose of simple queues, PCQ, and queue trees more than deep tuning. Know which tool to reach for and how to verify it is working.
