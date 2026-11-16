# A Threat Model You Can Defend

A threat model is not a document you write once. It is the set of assumptions that explain why each control exists and what would have to change for it to stop working.

## Start with assets, not tools

List what would actually hurt if it were disclosed, altered, or unavailable:

| Asset | Why it matters | Owner |
| --- | --- | --- |
| Customer database | Regulatory and reputational harm | Application team |
| Domain controller | Controls identity for everything | IT operations |
| Network management plane | Can reconfigure the entire estate | Network team |
| Backups | Recovery from ransomware | IT operations |
| Building access logs | Physical safety | Facilities |

If an asset has no owner, it has no policy. The first finding in many assessments is not a technical flaw; it is an unowned system.

## Describe the adversary

| Adversary | Capability | Typical entry |
| --- | --- | --- |
| Opportunistic scanner | Low | Exposed service, default password |
| Phishing operator | Medium | Credential theft, malicious attachment |
| Insider | High context | Legitimate access, data exfiltration |
| Ransomware affiliate | High | Phishing, exposed RDP/VPN, supply chain |
| Nation-state | Very high | Supply chain, zero-day, long dwell time |

You cannot defend against every adversary equally. Decide which ones matter, then choose controls that raise their cost.

## Map entry points

Walk the path from the internet inward:

1. Public DNS and web services
2. Remote access (VPN, RDP, management portals)
3. Email and collaboration
4. Wireless and guest networks
5. Supply chain and third-party integrations
6. Physical ports and contractor access
7. Cloud identities and API keys

For each, ask three questions:

- **Who can reach it?** Internet, partner, employee, anyone on the LAN?
- **What authenticates them?** Password, certificate, device posture, nothing?
- **What can they reach after landing?** That is the blast radius.

> [!IMPORTANT]
> Most breaches are not a single control failing. They are a chain: a phished credential, a flat network, an unpatched host, and a service account with too much access. Break any link and the chain stops.

## Controls that change the outcome

| Control | Reduces | Limit |
| --- | --- | --- |
| MFA on remote access | Credential reuse | Cannot stop session theft |
| Segmentation | Lateral movement | Useless if rules are any-any |
| Patch management | Known exploitation | Does not stop zero-days |
| Least privilege | Blast radius | Requires ongoing review |
| Backups with restore tests | Ransomware impact | Only if offline and tested |
| Logging and alerting | Dwell time | Only if someone reads it |
| Egress filtering | Data exfiltration, C2 | Needs a maintained allowlist |

A control that has never been tested is a hypothesis. Test MFA by trying to bypass it. Test backups by restoring one. Test segmentation with a real scan from an untrusted zone.

## Assume breach

Design as if an attacker is already on a workstation:

- Can that workstation reach the domain controller directly?
- Can it reach the hypervisor management interface?
- Can it reach the backup server?
- Can it reach the internet on any port?

If the answer is yes to any of these, segmentation is the next project.

## A one-page threat model

For each system, record:

```
System:
Owner:
Data classification:
Internet exposure:
Authentication:
Trusted networks:
Allowed outbound:
Logging destination:
Recovery objective (RTO/RPO):
Top three threats:
Controls and their tests:
Last reviewed:
```

This fits on a page and forces the questions that architecture diagrams usually skip.

## Check yourself

- Which asset in your environment has no named owner?
- What is the blast radius of a stolen staff laptop?
- Which control would you test first, and how would you know it worked?
- Why is "we have a firewall" not a threat-model answer?

> [!EXAM]
> Security questions reward reasoning about impact and likelihood. Name the asset, the adversary, the entry point, and the control — in that order.
