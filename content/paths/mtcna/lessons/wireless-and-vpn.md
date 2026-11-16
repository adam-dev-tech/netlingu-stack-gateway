# Wireless and VPN Tunnels

Wireless is a shared, half-duplex medium with a legal power limit. VPNs are overlays that carry private traffic across an untrusted network. Both reward a simple, documented design.

## Wireless modes

| Mode | Role |
| --- | --- |
| ap-bridge | Access point serving clients |
| station | Client joining an access point |
| station-bridge | Transparent layer-2 bridge to an AP |
| ap-bridge + WDS | Legacy layer-2 extension |

For a normal branch, one radio is an `ap-bridge` and clients associate to it. Do not use `station-bridge` unless both ends support it and you have tested roaming and loop prevention.

## A WPA2 access point

```
/interface wireless security-profiles add name=staff-wpa2 \
  mode=dynamic-keys authentication-types=wpa2-psk \
  wpa2-pre-shared-key=<long-passphrase>

/interface wireless set wlan1 mode=ap-bridge ssid=Netlingu-Staff \
  band=5ghz-a/n/ac frequency=auto security-profile=staff-wpa2 disabled=no
```

Verify:

```
/interface wireless print
/interface wireless registration-table print
/interface wireless security-profiles print
```

> [!NOTE]
> WPA3 support depends on RouterOS version and hardware. Check the device capability before promising it. A mixed WPA2/WPA3 transition mode can be useful but may confuse older clients.

## Guest wireless without leaking into staff

1. Create a guest bridge or VLAN.
2. Put the guest SSID on that interface.
3. Give it its own DHCP pool and subnet.
4. Block guest-to-staff and guest-to-router-management traffic.
5. Allow guest-to-internet only.
6. Cap guest bandwidth with a queue.

```
/ip firewall filter add chain=forward src-address=192.168.20.0/24 dst-address=192.168.88.0/24 action=drop
/ip firewall filter add chain=forward src-address=192.168.20.0/24 dst-address=192.168.30.0/24 action=drop
/ip firewall filter add chain=forward src-address=192.168.20.0/24 action=accept
```

Client isolation on the AP prevents guest-to-guest traffic. Use it unless the venue explicitly needs peer discovery.

## Signal, noise, and channel width

- **Signal strength** alone is not quality. SNR (signal minus noise) predicts throughput.
- **20 MHz channels** are more reliable in crowded spectrum; 40/80 MHz can be faster but cover less and interfere more.
- **5 GHz** has more non-overlapping channels and is the better default for density.
- **2.4 GHz** is for range and legacy devices, not for high-density offices.
- **Site survey** before promising coverage. A heat map from a planning tool is not a substitute for a survey.

## VPN options on RouterOS

| Type | Use | Notes |
| --- | --- | --- |
| WireGuard | Site-to-site and road warrior | Fast, simple keys, UDP only |
| IPsec | Interoperable site-to-site | More knobs, strong ecosystem support |
| L2TP/IPsec | Legacy client VPN | Convenient, weaker than modern alternatives |
| OpenVPN | Client compatibility | CPU-heavy on small routers |
| SSTP | Windows-native client | TLS-based, easy through proxies |

### WireGuard site-to-site sketch

```
/interface wireguard add name=wg-site listen-port=51820 private-key=<key>
/ip address add address=10.255.0.1/30 interface=wg-site
/interface wireguard peers add interface=wg-site public-key=<peer-key> \
  endpoint-address=<peer-public-ip> endpoint-port=51820 \
  allowed-address=10.20.0.0/24 persistent-keepalive=25s
/ip route add dst-address=10.20.0.0/24 gateway=wg-site
```

Both sides need mirror-image peers, allowed-address entries covering the remote subnet, and routes pointing at the tunnel interface. A missing allowed-address is the usual reason one direction works and the other does not.

> [!WARNING]
> WireGuard has no built-in user authentication beyond keys. Protect the private key, rotate it if a device is lost, and do not reuse a key across sites.

## Testing a tunnel

1. **Is the interface up?** `/interface print`.
2. **Is the handshake recent?** `/interface wireguard peers print` (or IPsec SA status).
3. **Is the route present and active?** `/ip route print where active=yes`.
4. **Does the firewall allow the tunnel traffic?** Check input for the VPN port and forward for the subnets.
5. **Is NAT excluding the tunnel traffic?** Hairpin or masquerade rules can rewrite addresses you intended to route.
6. **Can you ping the far tunnel address?** Then test a host behind it.

## Operational documentation

Record for each tunnel:

- Local and remote subnets
- Public endpoints and ports
- Keys or certificates and their owners
- Route entries
- Firewall rules that permit the flow
- Monitoring and alerting
- Rotation and revocation procedure

A tunnel without an owner is a future incident.

## Check yourself

- Why is 5 GHz usually the better choice for a dense office?
- What must the guest firewall policy block before it permits internet access?
- Which WireGuard setting is the usual cause of one-way site-to-site traffic?
- Why is a VPN not automatically a substitute for segmentation?

> [!EXAM]
> MTCNA wireless questions focus on modes, security profiles, and basic troubleshooting. VPN questions usually test tunnel addressing, keys, and routes rather than obscure options.
