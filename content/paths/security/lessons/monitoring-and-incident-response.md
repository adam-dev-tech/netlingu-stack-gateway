# Monitoring and Incident Response

Detection is a data problem followed by a judgement problem. You need the right signals, and you need a process for what happens when one fires.

## Signals worth collecting

| Source | Signal | Why |
| --- | --- | --- |
| Firewall | Denied flows, new allow rules | Policy drift and scanning |
| DNS | High-volume or unusual queries | Beaconing and tunnelling |
| DHCP | New leases, duplicate addresses | Rogue devices and conflicts |
| Switch | MAC flapping, port up/down | Loops and unauthorised devices |
| Authentication | Failures followed by success | Credential attacks |
| Endpoint | New services, persistence | Malware execution |
| Backup | Job failures, restore tests | Ransomware and readiness |

A small network can start with syslog to one collector, NTP everywhere, and three alerts: management login from an unexpected source, a new device on the management VLAN, and a firewall rule change.

## Normalise time first

An incident timeline built from devices with different clocks is fiction. Before adding more dashboards, make NTP work on every device and record the timezone.

```
show ntp status
timedatectl status
/system ntp client print
```

## Triage an alert

1. **What fired, exactly?** Read the rule, not the summary.
2. **Is it a true positive?** Check the raw event and the asset owner.
3. **What is the scope?** One host, one subnet, one identity?
4. **What is the impact if confirmed?** Data, availability, safety.
5. **What is the containment action?** Isolate, disable, block, or monitor.
6. **Who needs to know?** Decide before the incident, not during it.

> [!IMPORTANT]
> Preserve evidence before you remediate. A reboot destroys memory; a wiped disk destroys logs. Capture the relevant logs, connections, and process list first.

## Contain, then eradicate

| Phase | Actions |
| --- | --- |
| Contain | Isolate the host, disable the account, block the destination |
| Preserve | Copy logs, capture memory, photograph the screen |
| Eradicate | Remove malware, patch the entry point, rotate credentials |
| Recover | Restore from a known-good backup, monitor closely |
| Learn | Update detections, controls, and the threat model |

Isolation should be reversible and logged. Pulling a cable is effective and also destroys your ability to observe the attacker.

## Write the timeline

Use a single table with UTC timestamps:

| Time (UTC) | Source | Event | Confidence |
| --- | --- | --- | --- |
| 02:14 | Firewall | Outbound connection to known C2 | High |
| 02:15 | Endpoint | New scheduled task created | High |
| 02:18 | Identity | Admin login from new country | Medium |
| 02:25 | Network | Host isolated from user VLAN | Confirmed |

Confidence matters. Do not present a hypothesis as a fact. The timeline is evidence, not a narrative.

## Metrics that improve the programme

- **Mean time to detect** — from first signal to acknowledgement.
- **Mean time to contain** — from acknowledgement to isolation.
- **Alert precision** — percentage of alerts that were true positives.
- **Restore test success** — did the last restore actually work?
- **Patch latency** — time from critical advisory to production.

Track a few honestly rather than a dashboard of numbers nobody trusts.

## Post-incident review

Ask:

- What was the entry point, and which control failed?
- What detection fired, and what should have fired earlier?
- What made containment slower than it needed to be?
- Which backup or access assumption turned out to be false?
- What will be different in 30 days, and who owns it?

A review that produces a document but no change is a meeting, not a control.

## Check yourself

- Which three alerts would you enable first in a small network?
- Why does NTP belong in an incident-response checklist?
- What evidence would you preserve before isolating a host?
- How would you measure whether detection improved?

> [!EXAM]
> Incident questions reward sequence and evidence handling. Contain, preserve, eradicate, recover, learn — and never claim certainty you do not have.
