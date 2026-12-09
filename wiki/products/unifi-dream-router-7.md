---
family: product
title: "UniFi Dream Router 7"
summary: "The home router, Wi-Fi access point and firewall: UniFi Dream Router 7 at 192.168.1.1, firmware 6.0.19, Network app 11.1.61, SSH on with an agent key."
created: "2026-12-09"
tags: [vault-pilot]
status: active
updated: "2026-12-09"
---

# UniFi Dream Router 7

## Item

A Ubiquiti UniFi Dream Router 7: the only router, Wi-Fi access point and
firewall in the house. It runs everything described in
[Home Networking](../systems/home-networking.md).

## Current state

| Setting | Value (9 December 2026) |
| --- | --- |
| Address | `https://192.168.1.1` (also `192.168.20.1` and `192.168.30.1` on the other networks) |
| Firmware (UniFi OS) | 6.0.19 |
| UniFi Network app | 11.1.61 |
| Internet | Internet 1: PPPoE to Lightning Broadband (`ppp0`). Internet 2: DHCP, unused |
| Wi-Fi | 2.4, 5 and 6 GHz from the built-in radios |
| Wired ports | Four 2.5 GbE LAN ports (see Home Networking for what is plugged in) |
| Console login | Nathan's UI account |
| SSH | On. User `root`. Password in 1Password: Dream Router 7 SSH |

### SSH access for agents

An agent key lets tools read the router without a password:

- Private key: `~/.ssh/id_ed25519_udr7` on Nathan's MacBook (comment
  `udr7-gateway-diagnostics`).
- Public key: appended to `/root/.ssh/authorized_keys` on the router.
- Connect: `ssh -i ~/.ssh/id_ed25519_udr7 -o IdentitiesOnly=yes root@192.168.1.1`
  (use `192.168.20.1` from Home-Private).

Use SSH for reading only. Change settings in the UniFi app, because the app
rewrites the router's own files and would undo a manual change.

Enabling SSH required accepting Ubiquiti's warning that SSH changes can
affect the warranty. Nathan accepted it on 9 December 2026.

### Reinstall the SSH key (after a reset or firmware update)

```sh
ssh-copy-id -i ~/.ssh/id_ed25519_udr7.pub root@192.168.1.1
```

Paste the password from 1Password when asked, then confirm the agent key
works with the connect command above.

### Where the router keeps its settings

- `/data/udapi-config/udapi-net-cfg-*.json`: the full network config. It
  contains Wi-Fi passwords and WireGuard private keys, so never copy it out
  whole; filter it on the router.
- `/run/resolv.conf.d/` and `/run/dnsmasq.*.conf.d/`: generated DNS and DHCP
  files, rebuilt whenever settings change.

### Backups

Take a UniFi backup (Settings, Control Plane, Backups) before firmware updates
or large changes. A backup holds every secret above, so store it like a
password: in 1Password, not in this wiki or a repository.

## Evidence

- `/usr/lib/version` and `ubnt-device-info` over SSH, 9 December 2026.
- UniFi Network settings pages and local API, same day.
- Setup history: [vpn-setup Wayfinder map](https://github.com/nathanvale/vpn-setup/issues/1).
