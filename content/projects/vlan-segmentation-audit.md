---
title: VLAN Segmentation Audit
summary: Audit an existing flat network, design trust zones, and produce an enforcement plan with test evidence instead of a diagram.
difficulty: Intermediate
minutes: 90
tags: vlan, segmentation, acl, audit
---

# VLAN Segmentation Audit

A site has grown from one switch to four, and every device still sits on `192.168.1.0/24`. You have been asked to "add VLANs" without breaking anything.

## Deliverables

- [ ] Inventory of devices by function and sensitivity
- [ ] Proposed trust zones with justification
- [ ] VLAN and subnet plan that does not require renumbering printers twice
- [ ] Enforcement matrix: source zone → destination zone → allowed ports
- [ ] Migration order with a rollback point for each step
- [ ] Verification plan, including scans from untrusted zones
- [ ] List of assumptions that need owner confirmation

## Step 1: Discover before designing

Collect:

| Source | What it tells you |
| --- | --- |
| ARP and MAC tables | Who is actually talking |
| DHCP leases | Device names and current addresses |
| Firewall logs | Existing flows and shadowed policy |
| Switch port descriptions | Physical location and owner |
| Business owners | Which devices are critical |

A device you cannot identify is a risk. Put it in a quarantine VLAN until its owner explains it.

## Step 2: Define zones

Start with these and merge only with a reason:

- Management
- Staff
- Voice
- Guest
- IoT / building systems
- Servers
- Printers (often forgotten, often noisy)

## Step 3: Build the enforcement matrix

| From | To | Allowed | Denied |
| --- | --- | --- | --- |
| Staff | Internet | 80, 443, 53 | Everything else |
| Staff | Printers | 9100, 631 | Management |
| Staff | Servers | App ports only | SSH, RDP, databases |
| Guest | Internet | 80, 443, 53 | Staff, management, IoT |
| IoT | Vendor cloud | Allowlisted | Staff, management |
| Management | All | Admin ports | Internet browsing from admin hosts |

Every "allow" needs a test. Every "deny" needs a logged counter.

## Step 4: Migrate in slices

1. Create the new VLANs and gateways.
2. Move management first, during a window, with console access.
3. Move printers, then IoT, then staff.
4. Move servers last, one application at a time.
5. Keep the old subnet routed to the new one during the transition.
6. Remove the old gateway only after lease expiry and verification.

> [!WARNING]
> Do not change the default gateway and the switchport VLAN on the same device in the same step unless you have physical access. If the change fails, you cannot reach the device to undo it.

## Step 5: Verify

- Scan from guest to staff and confirm every port is filtered.
- Scan from staff to management and confirm admin ports are closed.
- Confirm printers still print from staff.
- Confirm voice quality with a call during peak hours.
- Export the configuration and attach the evidence to the audit.

## Success criteria

- No device is reachable from a zone that does not need it.
- Every allow rule has an owner and a test.
- The migration can be paused after any step without a half-migrated subnet.
- The as-built document matches the running configuration.

::: hint If the site cannot tolerate a window
Build a parallel VLAN and move one pilot group at a time. Keep the old subnet routed so the pilot can still reach unmigrated services. Measure, then repeat. Segmentation is a sequence of small reversible moves, not a single cutover.
:::
