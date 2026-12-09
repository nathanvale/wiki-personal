---
family: system
title: "Home Remote Access"
summary: "Reaching the home network from outside through the router's WireGuard server; the Reach home profile runs automatically on the MacBook and iPhone, with Tailscale on the Mac Mini as the fallback."
created: "2026-12-09"
tags: [vault-pilot]
status: active
updated: "2026-12-09"
---

# Home Remote Access

Remote access lets Nathan's own devices reach the home network from anywhere,
as if they were at home. It is the **Remote Access Tunnel** in the
[vpn-setup glossary](https://github.com/nathanvale/vpn-setup/blob/main/GLOSSARY.md),
and part of [Home Networking](home-networking.md).

It is not a privacy VPN. Anything it carries to the internet leaves through
the home ISP, not Mullvad.

## Setup

| Setting | Value |
| --- | --- |
| Server | UniFi "WireGuard Server 1" on the router |
| Listens on | The router's ISP address (Internet 1, `ppp0`), UDP port 51820 |
| Tunnel network | `192.168.2.0/24`, router at `192.168.2.1` |
| DNS given to peers | The router, so `ha.nathanvale.com` resolves to the Mac Mini privately |
| Firewall zone | VPN: can reach Home, cannot reach Home-Private or Home-Torrent |

## Peers

| Peer name in UniFi | Tunnel address |
| --- | --- |
| Nathan MacBook | `192.168.2.2` |
| Nathan iPhone | `192.168.2.3` |
| Nathan iPhone 18 Pro Max | `192.168.2.4` |

Each peer's private key lives only on that device, in the WireGuard app.

## Profiles

A device can hold more than one tunnel setup (a profile) for its peer. Only one
runs at a time.

| Profile | Carries | Runs | Devices |
| --- | --- | --- | --- |
| **Reach home** | Only `192.168.1.0/24` and `192.168.2.0/24`; no DNS line | Automatically (On-Demand) | MacBook, iPhone 18 Pro Max |
| **All via home** | Everything (`0.0.0.0/0`), DNS from the router | By hand, on Wi-Fi Nathan does not trust | MacBook |

On-Demand rules:

| Device | Rule |
| --- | --- |
| MacBook, Reach home | Wi-Fi, except `Telstra55EA33`; Ethernet off |
| iPhone, Reach home | Mobile data on; Wi-Fi, except `Telstra55EA33` |
| MacBook, All via home | Off |

What each place gets:

| Where | Browsing goes out through | Mac Mini |
| --- | --- | --- |
| `Telstra55EA33` or a home cable | Telstra (Home has no Mullvad) | Direct, no tunnel |
| `Home-Private` | Mullvad | Through Reach home |
| Mobile data or other Wi-Fi | That network, with no VPN | Through Reach home |

Reach home gives no privacy away from home. On Wi-Fi Nathan does not trust,
switch to the Mullvad app; it replaces Reach home (iOS runs one VPN at a time),
so the Mini is out of reach until he switches back. The router cannot send
remote access peers out through Mullvad: in UniFi Network 11.1.61 a
policy-based route takes only home networks or devices as its source, not
WireGuard Server 1
([vpn-setup#17](https://github.com/nathanvale/vpn-setup/issues/17)).

## Fallback

Tailscale runs on the Mac Mini (Homebrew, machine name `mac-mini-server`,
address `100.87.227.1`). It shares no subnet routes, so it reaches the Mini
only, not the rest of the home network. Use it when the WireGuard server is
down or the ISP address is unreachable.

## Runbooks

### Add a device

1. Install the WireGuard app on the new device from its app store.
2. On another screen (the MacBook), open UniFi: Settings, VPN, VPN Server,
   WireGuard Server 1, and add a client named after the device. UniFi picks
   the next free tunnel address and shows a QR code.
3. In the WireGuard app on the new device, add a tunnel from the QR code.
4. To make it Reach home: edit the tunnel, set Allowed IPs to
   `192.168.1.0/24, 192.168.2.0/24`, clear DNS, and turn on On-Demand as in
   the rules table above. Keep a screenshot of the edit screen to yourself,
   because it shows the private key.
5. Away from home Wi-Fi, turn the tunnel on and open
   `https://ha.nathanvale.com`. It should open without the Google login.
6. Add the device to the peer table above. The drift check expects the number
   of peers to match this table, so it will report drift until both agree.

### Gotcha: All via home on Home-Private

All via home sends everything through the home ISP, not Mullvad, even while
the device is on `Home-Private`. Never give it an On-Demand rule, and turn it
off before VPN leak tests.

### Gotcha: iPhone leaks over mobile data on Home-Private

Home-Private has IPv4 only. With **Use Connectivity Assist** on for that
network, the iPhone sent IPv6 and DNS over Telstra mobile data, and Mullvad's
check showed "Not using Mullvad VPN" and "Leaking DNS servers". Fix: Settings,
Wi-Fi, Home-Private, Use Connectivity Assist off. After that the check passed
(9 December 2026). This iOS version has no separate Wi-Fi Assist switch.

## Evidence

Read from the live router on 9 December 2026: the WireGuard server config with
keys removed (port, tunnel address, peer names and addresses) and
`ip -br addr show wgsrv1`. Tailscale state from `tailscale status --json` on
the Mini, same day.

Profiles tested the same afternoon: on Home-Private the MacBook reached the
Mini over Reach home (seen by the Mini as `192.168.2.2`) while
am.i.mullvad.net still showed Mullvad; the iPhone's Reach home handshake came
from a Telstra mobile address with Wi-Fi off; Mullvad's connection check
passed on both devices on Home-Private
([vpn-setup#12](https://github.com/nathanvale/vpn-setup/issues/12)).
