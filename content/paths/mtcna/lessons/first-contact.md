# First Contact: Access, Identity, and Backups

RouterOS is a Linux-based router OS with a unified configuration tree. You can reach it over WinBox, SSH, the web interface, or the API. The terminal is the only interface that shows you exactly what changed.

## Before you touch anything

On an unfamiliar device, collect four facts:

1. **Management address and reachability** — can you get back in if you break routing?
2. **RouterOS version** — menu paths and defaults differ between v6 and v7.
3. **Current configuration** — export it before editing.
4. **Physical port map** — which interface is the uplink, which is the LAN, which is unused.

```
/system resource print
/system identity print
/interface print
/ip address print
/ip route print
```

> [!NOTE]
> RouterOS v7 changed many defaults and added new drivers. When a command from a tutorial fails, check the version before assuming the syntax is wrong.

## Access methods

| Method | Port | Notes |
| --- | --- | --- |
| WinBox | 8291/TCP | GUI; can connect by MAC address on the local segment |
| SSH | 22/TCP | Preferred for remote administration |
| WebFig | 80/443 | Browser UI; disable or restrict in production |
| API | 8728/8729 | Automation; secure with TLS and a restricted user |

A minimal hardening pass:

```
/ip service disable telnet,ftp,www,api
/ip service set ssh address=10.10.99.0/24
/ip service set winbox address=10.10.99.0/24
```

Do not disable every service until you have confirmed an alternative path in. WinBox over MAC is a useful rescue route on the local segment.

## Users and groups

```
/user group print
/user add name=netops group=full password=<strong-secret>
/user disable admin
```

Create a named account before disabling the default one. Test it in a second session. Keep a break-glass account with a long password stored in a password manager, and document who can use it.

RouterOS groups map to policies. `full` is convenient and dangerous. For monitoring, create a read-only group:

```
/user group add name=readonly policy=ssh,read,winbox,web,test
/user add name=monitor group=readonly password=<secret>
```

## Safe mode

RouterOS has a feature most platforms lack: **safe mode**. If you lose your session while safe mode is active, the device rolls back the uncommitted changes.

Press `Ctrl+X` in the terminal to toggle it. The prompt shows `[safe mode]`.

Use it for remote routing or firewall changes. It is not a substitute for a maintenance window, but it turns a lockout into an inconvenience.

## Export and backup

Two different things:

| Command | Output | Use |
| --- | --- | --- |
| `/export` | Text commands | Human-readable configuration, diffable |
| `/system backup save` | Binary `.backup` | Full restore on the same or compatible device |

```
/export file=config-2026-11-09
/system backup save name=backup-2026-11-09
```

Download both off the device. A backup on the device you are about to wipe is not a backup.

> [!WARNING]
> A binary backup is version- and model-sensitive. A text export is portable but may not capture everything (certificates, some secrets). Keep both, and test a restore on a lab device.

## Upgrading safely

1. Read the release notes for the version you are installing.
2. Export and download the configuration.
3. Check free space with `/system resource print`.
4. Schedule a window; upgrades reboot the device.
5. After reboot, verify interfaces, routes, firewall counters, and VPN tunnels.
6. Keep the previous firmware available for rollback.

```
/system package update check-for-updates
/system package update install
```

## The first ten minutes checklist

- [ ] Record model, serial, and RouterOS version.
- [ ] Export the configuration and store it off-device.
- [ ] Create a named admin account and test it.
- [ ] Restrict management services to the management subnet.
- [ ] Confirm the uplink and LAN interfaces by description, not by guessing.
- [ ] Draw the current topology before changing it.
- [ ] Identify a rollback path and a local rescue method.

## Check yourself

- What does safe mode do if your SSH session drops?
- Why is `/export` preferable to a binary backup for review and version control?
- Which service would you disable first on an internet-facing router, and why?
- How would you recover access if you disabled WinBox and lost SSH?

> [!EXAM]
> MTCNA questions often test safe operational order: back up, restrict services, create a named user, verify with print commands. Know the difference between `/export` and `/system backup`.
