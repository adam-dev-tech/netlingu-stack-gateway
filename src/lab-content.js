// Original lab curriculum with paired Cisco IOS and MikroTik RouterOS CLI.
// Commands are written for Cisco IOS 15.x and RouterOS v7 unless noted.

module.exports = [
  {
    title: "Static routing between two routers",
    topic: "Routing",
    difficulty: "beginner",
    vendor: "both",
    estimated_minutes: 30,
    description:
      "Build two routers, two LANs, and a point-to-point link. Configure interfaces and static routes so every LAN can reach every other LAN.",
    objectives: [
      "Address four interfaces from a documented plan",
      "Configure a static route in each direction",
      "Verify end-to-end reachability with ping and traceroute",
    ],
    steps: [
      "Place two routers and two switches in the topology.",
      "Assign the first usable address in each LAN to the router interface.",
      "Configure a /30 or /24 link between the routers.",
      "Add a static route on R1 for R2's LAN and the reverse on R2.",
      "Test with ping from a host in LAN A to a host in LAN B.",
      "Inspect the routing table and explain each route.",
    ],
    cli: {
      cisco: [
        {
          label: "R1 — interfaces",
          commands: [
            "enable",
            "configure terminal",
            "interface GigabitEthernet0/0",
            " description LAN-A",
            " ip address 10.0.1.1 255.255.255.0",
            " no shutdown",
            "interface GigabitEthernet0/1",
            " description LINK-TO-R2",
            " ip address 10.0.0.1 255.255.255.252",
            " no shutdown",
          ],
        },
        {
          label: "R1 — static route and save",
          commands: [
            "ip route 10.0.2.0 255.255.255.0 10.0.0.2",
            "end",
            "write memory",
          ],
        },
      ],
      mikrotik: [
        {
          label: "R1 — addressing",
          commands: [
            '/ip address add address=10.0.1.1/24 interface=ether2 comment="LAN-A"',
            '/ip address add address=10.0.0.1/30 interface=ether3 comment="LINK-TO-R2"',
          ],
        },
        {
          label: "R1 — static route",
          commands: [
            "/ip route add dst-address=10.0.2.0/24 gateway=10.0.0.2",
          ],
        },
      ],
    },
    verification: {
      cisco: [
        "show ip interface brief",
        "show ip route static",
        "ping 10.0.2.1",
        "traceroute 10.0.2.1",
      ],
      mikrotik: [
        "/ip address print",
        "/ip route print",
        "/ping 10.0.2.1 count=4",
        "/tool traceroute 10.0.2.1",
      ],
    },
  },
  {
    title: "VLANs and an 802.1Q trunk",
    topic: "Switching",
    difficulty: "beginner",
    vendor: "both",
    estimated_minutes: 35,
    description:
      "Create two VLANs on two switches, trunk the inter-switch link, and verify that hosts in the same VLAN communicate while different VLANs stay separated.",
    objectives: [
      "Create VLAN 10 and VLAN 20 on both switches",
      "Assign access ports to the correct VLAN",
      "Configure an 802.1Q trunk between the switches",
      "Verify same-VLAN reachability and cross-VLAN isolation",
    ],
    steps: [
      "Create the VLANs and name them.",
      "Place host-facing ports in access mode and assign VLANs.",
      "Configure the inter-switch ports as trunk links.",
      "Confirm the trunk allows both VLANs.",
      "Test ping within a VLAN and across VLANs.",
    ],
    cli: {
      cisco: [
        {
          label: "SW1 — VLANs and access ports",
          commands: [
            "enable",
            "configure terminal",
            "vlan 10",
            " name USERS",
            "vlan 20",
            " name VOICE",
            "interface GigabitEthernet0/1",
            " switchport mode access",
            " switchport access vlan 10",
            "interface GigabitEthernet0/2",
            " switchport mode access",
            " switchport access vlan 20",
          ],
        },
        {
          label: "SW1 — 802.1Q trunk",
          commands: [
            "interface GigabitEthernet0/24",
            " description TRUNK-TO-SW2",
            " switchport mode trunk",
            " switchport trunk allowed vlan 10,20",
            "end",
            "write memory",
          ],
        },
      ],
      mikrotik: [
        {
          label: "SW1 — bridge with VLAN filtering",
          commands: [
            "/interface bridge add name=bridge1 vlan-filtering=yes",
            "/interface bridge port add bridge=bridge1 interface=ether2 pvid=10",
            "/interface bridge port add bridge=bridge1 interface=ether3 pvid=20",
            "/interface bridge port add bridge=bridge1 interface=ether24",
            "/interface bridge vlan add bridge=bridge1 vlan-ids=10 tagged=ether24 untagged=ether2",
            "/interface bridge vlan add bridge=bridge1 vlan-ids=20 tagged=ether24 untagged=ether3",
          ],
        },
      ],
    },
    verification: {
      cisco: [
        "show vlan brief",
        "show interfaces trunk",
        "show interfaces switchport",
      ],
      mikrotik: [
        "/interface bridge print",
        "/interface bridge port print",
        "/interface bridge vlan print",
      ],
    },
  },
  {
    title: "Single-area OSPF",
    topic: "Routing",
    difficulty: "intermediate",
    vendor: "both",
    estimated_minutes: 40,
    description:
      "Replace static routes with single-area OSPF and verify neighbor formation, route installation, and failover.",
    objectives: [
      "Enable OSPF on all transit and LAN interfaces",
      "Confirm the neighbor relationship reaches FULL state",
      "Verify OSPF routes appear in the routing table",
      "Break a link and observe reconvergence",
    ],
    steps: [
      "Configure a unique router ID on each router.",
      "Enable OSPF process 1 and advertise the correct networks.",
      "Check neighbors with the OSPF neighbor command.",
      "Inspect the routing table for OSPF routes.",
      "Shut one link and record how long reconvergence takes.",
    ],
    cli: {
      cisco: [
        {
          label: "R1 — OSPF process",
          commands: [
            "enable",
            "configure terminal",
            "router ospf 1",
            " router-id 1.1.1.1",
            " network 10.0.1.0 0.0.0.255 area 0",
            " network 10.0.0.0 0.0.0.3 area 0",
            " passive-interface GigabitEthernet0/0",
            "end",
            "write memory",
          ],
        },
      ],
      mikrotik: [
        {
          label: "R1 — RouterOS v7 OSPF",
          commands: [
            "/routing ospf instance add name=ospf1 router-id=1.1.1.1",
            "/routing ospf area add instance=ospf1 area-id=0.0.0.0",
            "/routing ospf interface-template add area=0.0.0.0 interfaces=ether2,ether3",
          ],
        },
        {
          label: "RouterOS v6 equivalent",
          commands: [
            "/routing ospf instance set default router-id=1.1.1.1",
            "/routing ospf network add network=10.0.1.0/24 area=backbone",
            "/routing ospf network add network=10.0.0.0/30 area=backbone",
          ],
        },
      ],
    },
    verification: {
      cisco: [
        "show ip ospf neighbor",
        "show ip route ospf",
        "show ip ospf interface brief",
      ],
      mikrotik: [
        "/routing ospf neighbor print",
        "/ip route print where protocol=ospf",
        "/routing ospf interface print",
      ],
    },
  },
  {
    title: "DHCP and NAT at the edge",
    topic: "Services",
    difficulty: "intermediate",
    vendor: "both",
    estimated_minutes: 35,
    description:
      "Configure a router to provide DHCP to a LAN and translate that LAN behind a single public address.",
    objectives: [
      "Create a DHCP pool with a gateway, DNS server, and excluded addresses",
      "Configure PAT on the outside interface",
      "Confirm a host receives a lease",
      "Confirm translated traffic leaves the edge",
    ],
    steps: [
      "Choose a LAN subnet and reserve the router address.",
      "Create the DHCP pool and exclude static addresses.",
      "Configure inside and outside NAT interfaces.",
      "Add an overload translation rule for the LAN.",
      "Renew a host lease and inspect the translation table.",
    ],
    cli: {
      cisco: [
        {
          label: "R1 — DHCP pool",
          commands: [
            "ip dhcp excluded-address 10.0.1.1 10.0.1.10",
            "ip dhcp pool LAN",
            " network 10.0.1.0 255.255.255.0",
            " default-router 10.0.1.1",
            " dns-server 1.1.1.1",
          ],
        },
        {
          label: "R1 — PAT",
          commands: [
            "interface GigabitEthernet0/1",
            " ip nat inside",
            "interface GigabitEthernet0/0",
            " ip nat outside",
            "access-list 10 permit 10.0.1.0 0.0.0.255",
            "ip nat inside source list 10 interface GigabitEthernet0/0 overload",
            "end",
            "write memory",
          ],
        },
      ],
      mikrotik: [
        {
          label: "R1 — DHCP server and pool",
          commands: [
            "/ip address add address=10.0.1.1/24 interface=ether2",
            "/ip pool add name=lan-pool ranges=10.0.1.11-10.0.1.254",
            "/ip dhcp-server add name=lan-dhcp interface=ether2 address-pool=lan-pool lease-time=8h",
            "/ip dhcp-server network add address=10.0.1.0/24 gateway=10.0.1.1 dns-server=1.1.1.1",
          ],
        },
        {
          label: "R1 — masquerade",
          commands: [
            "/ip firewall nat add chain=srcnat out-interface=ether1 action=masquerade",
          ],
        },
      ],
    },
    verification: {
      cisco: [
        "show ip dhcp binding",
        "show ip dhcp pool",
        "show ip nat translations",
        "show ip nat statistics",
      ],
      mikrotik: [
        "/ip dhcp-server lease print",
        "/ip firewall nat print",
        "/ip firewall connection print",
      ],
    },
  },
  {
    title: "Standard and extended ACLs",
    topic: "Security",
    difficulty: "intermediate",
    vendor: "both",
    estimated_minutes: 40,
    description:
      "Use a standard ACL to restrict management access and an extended ACL to filter application traffic between two LANs. Compare the equivalent RouterOS firewall rules.",
    objectives: [
      "Permit management access only from the admin subnet",
      "Block one application flow while allowing another",
      "Verify rule order and implicit deny behavior",
    ],
    steps: [
      "Draw the required traffic flows before writing rules.",
      "Place the standard ACL close to the destination.",
      "Place the extended ACL close to the source.",
      "Apply each ACL to the correct interface and direction.",
      "Test permitted and denied flows and inspect hit counters.",
    ],
    cli: {
      cisco: [
        {
          label: "R1 — management access",
          commands: [
            "access-list 20 permit 10.0.99.0 0.0.0.255",
            "access-list 20 deny any",
            "line vty 0 4",
            " access-class 20 in",
          ],
        },
        {
          label: "R1 — extended filter",
          commands: [
            "ip access-list extended WEB-FILTER",
            " permit tcp 10.0.1.0 0.0.0.255 10.0.2.10 0.0.0.0 eq 443",
            " deny tcp 10.0.1.0 0.0.0.255 10.0.2.10 0.0.0.0 eq 80",
            " permit ip any any",
            "interface GigabitEthernet0/1",
            " ip access-group WEB-FILTER in",
            "end",
            "write memory",
          ],
        },
      ],
      mikrotik: [
        {
          label: "R1 — management address list",
          commands: [
            '/ip firewall address-list add list=admins address=10.0.99.0/24 comment="Admin network"',
            "/ip firewall filter add chain=input protocol=tcp dst-port=22,8291 src-address-list=admins action=accept",
            "/ip firewall filter add chain=input protocol=tcp dst-port=22,8291 action=drop",
          ],
        },
        {
          label: "R1 — forward filter (order matters)",
          commands: [
            "/ip firewall filter add chain=forward src-address=10.0.1.0/24 dst-address=10.0.2.10 protocol=tcp dst-port=80 action=drop",
            "/ip firewall filter add chain=forward src-address=10.0.1.0/24 dst-address=10.0.2.10 protocol=tcp dst-port=443 action=accept",
          ],
        },
      ],
    },
    verification: {
      cisco: [
        "show access-lists",
        "show ip interface GigabitEthernet0/1",
        "show line vty 0 4",
      ],
      mikrotik: [
        "/ip firewall filter print stats",
        "/ip firewall address-list print",
        "/log print",
      ],
    },
  },
  {
    title: "Troubleshoot a trunk and VLAN mismatch",
    topic: "Troubleshooting",
    difficulty: "advanced",
    vendor: "both",
    estimated_minutes: 45,
    description:
      "A working lab has been deliberately broken: one trunk is misconfigured and one access port is in the wrong VLAN. Find and fix both faults with evidence.",
    objectives: [
      "Use show commands to build a fault hypothesis",
      "Compare the allowed VLAN list on both trunk ends",
      "Identify the incorrectly assigned access port",
      "Document the root cause and the fix",
    ],
    steps: [
      "Record the expected topology and addressing plan.",
      "Check interface status, trunk mode, and allowed VLANs.",
      "Check the MAC address table and VLAN assignments.",
      "Test connectivity and compare with the expected result.",
      "Apply one change at a time and retest.",
      "Write a short root-cause note.",
    ],
    cli: {
      cisco: [
        {
          label: "Evidence collection",
          commands: [
            "show interfaces status",
            "show interfaces trunk",
            "show vlan brief",
            "show mac address-table",
            "show interfaces GigabitEthernet0/24 switchport",
            "show interfaces GigabitEthernet0/1 switchport",
          ],
        },
        {
          label: "Candidate fixes",
          commands: [
            "configure terminal",
            "interface GigabitEthernet0/24",
            " switchport trunk allowed vlan add 20",
            "interface GigabitEthernet0/1",
            " switchport access vlan 10",
            "end",
          ],
        },
      ],
      mikrotik: [
        {
          label: "Evidence collection",
          commands: [
            "/interface print",
            "/interface bridge print",
            "/interface bridge port print",
            "/interface bridge vlan print",
            "/ip arp print",
          ],
        },
        {
          label: "Candidate fixes",
          commands: [
            "/interface bridge vlan add bridge=bridge1 vlan-ids=20 tagged=ether24",
            "/interface bridge port set [find interface=ether2] pvid=10",
          ],
        },
      ],
    },
    verification: {
      cisco: [
        "show interfaces trunk",
        "show vlan brief",
        "ping 10.0.1.10",
        "ping 10.0.2.10",
      ],
      mikrotik: [
        "/interface bridge vlan print",
        "/interface bridge port print",
        "/ping 10.0.1.10 count=4",
        "/ping 10.0.2.10 count=4",
      ],
    },
  },
  {
    title: "Cisco switch hardening: port security and BPDU Guard",
    topic: "Security",
    difficulty: "intermediate",
    vendor: "cisco",
    estimated_minutes: 30,
    description:
      "Harden the user-facing switch edge against MAC flooding, rogue devices, and rogue switches. Apply port security and BPDU Guard, then prove the protections trigger.",
    objectives: [
      "Limit learned MAC addresses on access ports",
      "Configure a violation action that preserves evidence",
      "Enable PortFast and BPDU Guard on edge ports",
      "Trigger and verify each protection",
    ],
    steps: [
      "Select the user-facing interface range.",
      "Enable port security and set a maximum of two MAC addresses.",
      "Use sticky learning and a restrict violation action.",
      "Enable PortFast and BPDU Guard.",
      "Connect an extra device and inspect the violation counters.",
      "Connect a rogue switch and confirm the port err-disables.",
    ],
    cli: {
      cisco: [
        {
          label: "Edge port hardening",
          commands: [
            "enable",
            "configure terminal",
            "interface range GigabitEthernet0/1-8",
            " switchport mode access",
            " switchport port-security",
            " switchport port-security maximum 2",
            " switchport port-security violation restrict",
            " switchport port-security mac-address sticky",
            " spanning-tree portfast",
            " spanning-tree bpduguard enable",
            "end",
            "write memory",
          ],
        },
        {
          label: "Recovery after an err-disable",
          commands: [
            "configure terminal",
            "interface GigabitEthernet0/1",
            " shutdown",
            " no shutdown",
            "end",
          ],
        },
      ],
      mikrotik: [],
    },
    verification: {
      cisco: [
        "show port-security interface GigabitEthernet0/1",
        "show port-security address",
        "show spanning-tree interface GigabitEthernet0/1 detail",
        "show interfaces status err-disabled",
      ],
      mikrotik: [],
    },
  },
  {
    title: "MikroTik firewall: input protection and address lists",
    topic: "Security",
    difficulty: "intermediate",
    vendor: "mikrotik",
    estimated_minutes: 30,
    description:
      "Build a default-deny input firewall for RouterOS: accept established traffic, ICMP, and management from a trusted address list, then drop everything else. Verify counters and rule order.",
    objectives: [
      "Create a management address list",
      "Accept established, related, and invalid handling correctly",
      "Permit ICMP and management only from trusted sources",
      "Finish with an explicit default-deny rule",
    ],
    steps: [
      "Add the admin network to an address list.",
      "Accept established and related connections first.",
      "Drop invalid connections.",
      "Allow ICMP and trusted management access.",
      "Add a final drop rule for input traffic.",
      "Inspect counters and confirm the order.",
    ],
    cli: {
      cisco: [],
      mikrotik: [
        {
          label: "Build the input firewall",
          commands: [
            '/ip firewall address-list add list=mgmt address=10.0.99.0/24 comment="Admin network"',
            '/ip firewall filter add chain=input connection-state=established,related action=accept comment="Established"',
            '/ip firewall filter add chain=input connection-state=invalid action=drop comment="Invalid"',
            '/ip firewall filter add chain=input protocol=icmp action=accept comment="ICMP"',
            '/ip firewall filter add chain=input src-address-list=mgmt protocol=tcp dst-port=22,8291 action=accept comment="Management"',
            '/ip firewall filter add chain=input action=drop comment="Default deny"',
          ],
        },
        {
          label: "Inspect and reorder if needed",
          commands: [
            "/ip firewall filter print",
            "/ip firewall filter move 5 destination=0",
            "/ip firewall connection print",
          ],
        },
      ],
    },
    verification: {
      cisco: [],
      mikrotik: [
        "/ip firewall filter print stats",
        "/ip firewall address-list print",
        "/log print",
      ],
    },
  },
  {
    title: "MikroTik wireless: SSID, security, and clients",
    topic: "Wireless",
    difficulty: "beginner",
    vendor: "mikrotik",
    estimated_minutes: 25,
    description:
      "Create a WPA2-PSK wireless network, bridge it to the LAN, and confirm that a client receives an address and reaches the gateway.",
    objectives: [
      "Create a WPA2-PSK security profile",
      "Publish a lab SSID on the wireless interface",
      "Bridge the wireless interface into the LAN",
      "Verify client registration and connectivity",
    ],
    steps: [
      "Create a WPA2-PSK security profile with a strong passphrase.",
      "Apply the profile and SSID to wlan1 and enable the interface.",
      "Add wlan1 to the LAN bridge.",
      "Associate a client and inspect the registration table.",
      "Confirm the client receives DHCP and can ping the gateway.",
    ],
    cli: {
      cisco: [],
      mikrotik: [
        {
          label: "Classic wireless package",
          commands: [
            '/interface wireless security-profiles add name=wpa2-lab mode=dynamic-keys authentication-types=wpa2-psk wpa2-pre-shared-key="ChangeMe-Strong-2026"',
            '/interface wireless set wlan1 ssid="NETLINGU-LAB" security-profile=wpa2-lab band=2ghz-b/g/n disabled=no',
            '/interface bridge port add bridge=bridge1 interface=wlan1 comment="Lab Wi-Fi"',
          ],
        },
        {
          label: "RouterOS v7 wifiwave2 equivalent",
          commands: [
            '/interface wifi security add name=wpa2-lab authentication-types=wpa2-psk passphrase="ChangeMe-Strong-2026"',
            "/interface wifi configuration add name=cfg-lab ssid=NETLINGU-LAB security=wpa2-lab",
            "/interface wifi add name=wlan1 master-interface=wifi1 configuration=cfg-lab disabled=no",
            "/interface bridge port add bridge=bridge1 interface=wlan1",
          ],
        },
      ],
    },
    verification: {
      cisco: [],
      mikrotik: [
        "/interface wireless print",
        "/interface wireless registration-table print",
        "/ip dhcp-server lease print",
        "/ping 192.168.88.1 count=4",
      ],
    },
  },
  {
    title: "IPv6 addressing and neighbor discovery",
    topic: "Addressing",
    difficulty: "intermediate",
    vendor: "both",
    estimated_minutes: 35,
    description:
      "Address two LANs with IPv6, enable routing, and verify neighbor discovery, router advertisements, and end-to-end reachability without NAT.",
    objectives: [
      "Assign global unicast /64 addresses to two interfaces",
      "Enable IPv6 routing and inspect the neighbor cache",
      "Add an IPv6 static route",
      "Verify router advertisements and end-to-end ping",
    ],
    steps: [
      "Enable IPv6 unicast routing.",
      "Assign a /64 to each LAN interface.",
      "Add a static route for the remote prefix.",
      "Inspect neighbor discovery and router advertisements.",
      "Ping across the routers using global addresses.",
    ],
    cli: {
      cisco: [
        {
          label: "R1 — IPv6 addressing and routing",
          commands: [
            "enable",
            "configure terminal",
            "ipv6 unicast-routing",
            "interface GigabitEthernet0/0",
            " ipv6 address 2001:db8:10:1::1/64",
            " ipv6 nd ra interval 30",
            " no shutdown",
            "interface GigabitEthernet0/1",
            " ipv6 address 2001:db8:10:2::1/64",
            " no shutdown",
            "ipv6 route 2001:db8:20::/64 2001:db8:10:2::2",
            "end",
            "write memory",
          ],
        },
      ],
      mikrotik: [
        {
          label: "R1 — IPv6 addressing and routing",
          commands: [
            "/ipv6 address add address=2001:db8:10:1::1/64 interface=ether2",
            "/ipv6 address add address=2001:db8:10:2::1/64 interface=ether3",
            "/ipv6 route add dst-address=2001:db8:20::/64 gateway=2001:db8:10:2::2",
            "/ipv6 nd add interface=ether2 ra-interval=30s",
          ],
        },
      ],
    },
    verification: {
      cisco: [
        "show ipv6 interface brief",
        "show ipv6 route",
        "show ipv6 neighbors",
        "ping 2001:db8:10:2::2",
      ],
      mikrotik: [
        "/ipv6 address print",
        "/ipv6 route print",
        "/ipv6 neighbor print",
        "/ping 2001:db8:10:2::2 count=4",
      ],
    },
  },
];
