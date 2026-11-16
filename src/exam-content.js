"use strict";

// Extra questions used to bring each seeded practice exam to thirty items.
// Each entry is [prompt, choices, correctIndex, explanation, tags].

module.exports = {
  ccna: [
    [
      "Which wildcard mask matches the 10.10.20.0/24 network in an ACL?",
      ["0.0.0.255", "255.255.255.0", "0.0.255.255", "255.0.0.255"],
      0,
      "A wildcard mask is the inverse of the subnet mask. For /24, the mask is 255.255.255.0, so the wildcard is 0.0.0.255.",
      "acl,wildcard",
    ],
    [
      "A port has PortFast and BPDU Guard enabled. It receives a BPDU. What happens?",
      [
        "The port enters the err-disabled state",
        "The BPDU is dropped and the port stays up",
        "The port becomes a trunk",
        "The switch reboots",
      ],
      0,
      "BPDU Guard treats a BPDU on an edge port as a loop risk and err-disables the port. Recovery requires shutdown then no shutdown after fixing the cause.",
      "switching,stp,portfast",
    ],
    [
      "Which NAT type lets many inside hosts share a single public IPv4 address?",
      [
        "PAT (NAT overload)",
        "Static NAT",
        "Dynamic NAT without overload",
        "Policy NAT",
      ],
      0,
      "PAT, also called NAT overload, distinguishes flows by port so many private addresses can share one public address.",
      "nat,pat",
    ],
  ],
  mtcna: [
    [
      "Which command sets the RouterOS device name to R1?",
      [
        "/system identity set name=R1",
        "/system name set R1",
        "/ip identity set name=R1",
        "/system resource set name=R1",
      ],
      0,
      "The identity is configured under /system identity. The name value is what appears in WinBox and the terminal prompt.",
      "routeros,management",
    ],
    [
      "Which menu contains the stateful packet filter?",
      ["/ip firewall filter", "/ip firewall nat", "/ip firewall mangle", "/ip route"],
      0,
      "/ip firewall filter holds the filter rules. NAT and mangle are separate chains with different jobs.",
      "routeros,firewall",
    ],
    [
      "Which firewall chain filters traffic destined to the router itself?",
      ["input", "forward", "output", "prerouting"],
      0,
      "The input chain handles traffic addressed to the router. Forward handles traffic passing through it.",
      "routeros,firewall",
    ],
    [
      "Which NAT action lets a dynamic WAN address be used for outbound traffic?",
      ["masquerade", "dst-nat", "netmap", "redirect"],
      0,
      "Masquerade translates the source to the outgoing interface's current address, which suits dynamic uplinks.",
      "routeros,nat",
    ],
    [
      "Which feature rolls back uncommitted changes if the management session is lost?",
      ["Safe mode", "Quick Set", "Checkpoint", "Configuration rollback"],
      0,
      "Safe mode is toggled with Ctrl+X and reverts uncommitted changes when the session ends unexpectedly.",
      "routeros,management",
    ],
    [
      "Which command produces a human-readable configuration export?",
      ["/export", "/system backup save", "/file print", "/system reset"],
      0,
      "/export prints text commands. /system backup save produces a binary backup that is version-sensitive.",
      "routeros,backup",
    ],
    [
      "Which object must exist before a DHCP server can hand out addresses?",
      ["An IP pool", "A queue type", "A mangle rule", "A wireless security profile"],
      0,
      "The DHCP server references an address pool. The network statement supplies the gateway and DNS options.",
      "routeros,dhcp",
    ],
    [
      "Which queue type divides bandwidth fairly among classified flows or hosts?",
      ["PCQ", "SFQ", "FIFO", "RED"],
      0,
      "PCQ (Per Connection Queue) classifies traffic and gives each class a fair share of the configured rate.",
      "routeros,qos",
    ],
    [
      "Which wireless mode makes the interface act as an access point?",
      ["ap-bridge", "station", "station-bridge", "sniffer"],
      0,
      "ap-bridge serves wireless clients. station joins an existing access point.",
      "routeros,wireless",
    ],
    [
      "Which management service should be disabled on an internet-facing router?",
      ["telnet", "ssh", "winbox", "https"],
      0,
      "Telnet sends credentials and configuration in clear text. Use SSH and restrict it by source address.",
      "routeros,security",
    ],
    [
      "Which command shows current DHCP leases?",
      [
        "/ip dhcp-server lease print",
        "/ip dhcp-client print",
        "/ip pool print",
        "/ip address print",
      ],
      0,
      "Leases live under /ip dhcp-server lease. /ip dhcp-client shows the router's own client state.",
      "routeros,dhcp",
    ],
    [
      "Which NAT chain is used to publish an internal service?",
      ["dstnat", "srcnat", "input", "forward"],
      0,
      "dstnat rewrites the destination before the forward chain. srcnat rewrites the source for outbound traffic.",
      "routeros,nat",
    ],
    [
      "Which connection state covers return packets of an already permitted flow?",
      ["established", "new", "invalid", "untracked"],
      0,
      "Established and related traffic must be accepted before a default drop, or return traffic is discarded.",
      "routeros,firewall",
    ],
    [
      "Which command lists only routes the router is currently using?",
      [
        "/ip route print where active=yes",
        "/ip route print",
        "/ip address print",
        "/ip route check",
      ],
      0,
      "A route can exist but be inactive. Filtering on active=yes shows the forwarding table in use.",
      "routeros,routing",
    ],
    [
      "Which object defines the remote end of a WireGuard tunnel?",
      [
        "/interface wireguard peers",
        "/interface wireguard",
        "/ip ipsec policy",
        "/interface l2tp-server server",
      ],
      0,
      "The wireguard interface holds the local key and port; peers define remote public keys, endpoints, and allowed addresses.",
      "routeros,vpn",
    ],
  ],
};
