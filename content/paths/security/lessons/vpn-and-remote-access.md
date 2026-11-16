# Remote Access Without a Moat of Hopes

Remote access is where convenience and exposure collide. The goal is not "no remote access"; it is remote access that is authenticated, authorised, monitored, and removable.

## Choose the pattern

| Pattern | Good for | Watch out for |
| --- | --- | --- |
| Full-tunnel VPN | Managed workforce, legacy apps | Backhauling all traffic; capacity |
| Split-tunnel VPN | Cloud-first apps | Endpoint becomes the boundary |
| Zero-trust proxy | SaaS and internal web apps | Coverage gaps for non-web protocols |
| Bastion host | Admin access to a segment | It becomes a high-value target |
| Vendor support tunnel | Third-party maintenance | Standing access and shared credentials |

Most organisations need at least two: a user-access pattern and an admin pattern. Do not let them share the same appliance or the same credentials.

## Authenticate the human

- **MFA is the baseline.** Prefer phishing-resistant factors (FIDO2, passkeys, certificate-backed) over push approvals.
- **Per-user accounts.** Shared accounts destroy accountability. Break-glass accounts are the exception, stored and monitored.
- **Device posture** where possible: managed, patched, disk-encrypted, screen lock.
- **Short sessions** with re-authentication for sensitive actions.
- **Revocation** must work in minutes, not at the next password change.

> [!IMPORTANT]
> MFA does not fix a compromised endpoint. If malware runs on an authenticated laptop, the attacker inherits the session. Pair MFA with endpoint detection and least privilege.

## Authorise the action

Authentication answers "who are you". Authorisation answers "what may you reach".

- Map groups to specific applications and subnets.
- Default deny for admin protocols.
- Do not grant a whole /16 because one application lives there.
- Review access quarterly, and remove it when a role changes.
- Log every session's source, user, destination, and duration.

## Admin access

Administrators should not browse the internet from the same session they use to manage infrastructure.

- Use a dedicated admin workstation or a jump host.
- Require MFA at the jump host, then a separate credential for the target.
- Restrict management protocols to the admin network.
- Record sessions where regulation or risk requires it.
- Keep a documented break-glass path with physical or out-of-band access.

## Vendor access

Third-party support is a common breach path.

1. Vendor requests access with a specific purpose and duration.
2. You create a time-bound account or tunnel.
3. Access is limited to the affected system.
4. The session is logged.
5. Access is removed at the end of the window.
6. Standing access is reviewed and removed.

A vendor with a permanent VPN account and no owner is an unmonitored door.

## Logging and detection

Collect at minimum:

- Successful and failed authentication
- MFA challenges and bypasses
- Session start, end, and bytes transferred
- New device registrations
- Configuration changes on the access appliance
- Impossible-travel or concurrent-session anomalies

Alert on repeated failures followed by success, logins from new countries, and sessions to unusual destinations.

> [!TIP]
> Test revocation. Disable a test account while it has an active session and confirm the session dies. If it does not, your offboarding process has a gap.

## Common mistakes

- VPN appliance exposed with a local admin account and no MFA.
- Split tunnel that also exposes the internal network to the endpoint's untrusted traffic.
- One shared account for the whole IT team.
- Vendor accounts that never expire.
- No logging of who accessed which internal host.
- Treating "inside the VPN" as "trusted" and allowing any-any.

## Check yourself

- Which remote-access pattern would you choose for contractors, and why?
- How quickly can you revoke a departed employee's access?
- What would you log to detect a stolen session?
- Why should admin access and internet browsing be separated?

> [!EXAM]
> Security scenarios often ask you to choose a control and justify it. Prefer phishing-resistant MFA, least privilege, time-bound access, and central logging; explain the residual risk.
