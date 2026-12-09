---
family: system
title: "Home Remote Access"
summary: "Reaching home from outside through the router's WireGuard server; Reach home runs automatically on the MacBook and iPhone, the Mullvad app covers untrusted Wi-Fi; Tailscale is the fallback."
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
| DNS given to clients | The router, so `ha.nathanvale.com` resolves to the Mac Mini privately |
| Firewall zone | VPN: can reach Home, cannot reach Home-Private or Home-Torrent |

## Remote access clients

Each device is a **Remote Access Client** in the vpn-setup glossary.

| Client name in UniFi | Tunnel address |
| --- | --- |
| Nathan MacBook 2026-12 | `192.168.2.5` |
| Nathan iPhone 18 2026-12b | `192.168.2.7` |

Each client's private key lives only on that device, in the WireGuard app. One
key per device: two devices on one key knock each other off the tunnel.

Both keys were replaced on 9 December 2026 after screenshots showed the old
ones; the old clients (`192.168.2.2`, `192.168.2.3`, `192.168.2.4`) and an
unused new one (`192.168.2.6`) were removed.

## Profiles

A **Remote Access Profile** is one tunnel setup on a device; a device can hold
more than one, and only one runs at a time. The WireGuard app labels them
"Reach home" (the **Reach-Home Profile**) and "All via home" (the
**All-Via-Home Profile**).

| Profile | Carries | Runs | Devices |
| --- | --- | --- | --- |
| **Reach home** | Only `192.168.1.0/24` and `192.168.2.0/24`; no DNS line | Automatically (On-Demand) | MacBook, iPhone |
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
connect the Mullvad app (see [Mullvad app](#mullvad-app)); it replaces Reach
home (iOS runs one VPN at a time), so the Mini is out of reach until he
disconnects it. The router cannot send
remote access clients out through Mullvad: in UniFi Network 11.1.61 a
policy-based route takes only home networks or devices as its source, not
WireGuard Server 1
([vpn-setup#17](https://github.com/nathanvale/vpn-setup/issues/17)).

## Mullvad app

The Mullvad VPN app on the iPhone is its **Provider App**, for an **Untrusted
Network** such as café or hotel Wi-Fi. It uses
the same Mullvad account as the router; Mullvad lists the phone as the device
"Cute Ghost". It stays disconnected at home.

| Setting | Value | Why |
| --- | --- | --- |
| Force all apps | On | No app can send traffic around the tunnel |
| Local network sharing | Off | Nothing else on café Wi-Fi can reach the phone |
| Quantum-resistant tunnel | On | Default |
| DAITA, custom DNS, DNS content blockers | Off | Defaults |

While it is connected with Local network sharing off, iPhone Mirroring,
AirDrop and AirPlay stop working. That is fine, because the app is only used
away from home.

| | Café Wi-Fi with Mullvad | Home-Private | `Telstra55EA33` |
| --- | --- | --- | --- |
| Who can see which sites | Mullvad only | Mullvad only (the router) | Telstra |
| Mac Mini | No (disconnect Mullvad first) | Through Reach home | Direct |
| App needed | Mullvad app | None | None |

### Gotcha: updating the Mullvad app

With Force all apps on, an App Store update of Mullvad while it is connected
cuts the phone's internet until the phone restarts. Disconnect Mullvad before
updating it, or restart the phone if the internet stops after an update.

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
   UniFi shows the QR code and config only once. Scan the QR on the device it
   belongs to; a downloaded `.conf` lands in the browser's download folder,
   which on the MacBook syncs to Google Drive, so delete it (and empty the
   Drive bin) after importing.
5. Away from home Wi-Fi, turn the tunnel on and open
   `https://ha.nathanvale.com`. It should open without the Google login.
6. Add the device to the client table above. The drift check expects the number
   of clients to match this table, so it will report drift until both agree.

### Replace a device's key

1. Add a new client for the device (as in "Add a device") and set it up.
2. Check the router sees its first handshake from that device:
   `wg show wgsrv1 dump` over SSH, looking at its tunnel address.
3. In UniFi, WireGuard Server 1, Manage, tick the old client, Remove, Apply
   Changes.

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
keys removed (port, tunnel address, client names and addresses) and
`ip -br addr show wgsrv1`. Tailscale state from `tailscale status --json` on
the Mini, same day.

Profiles tested the same afternoon: on Home-Private the MacBook reached the
Mini over Reach home (seen by the Mini as `192.168.2.2`) while
am.i.mullvad.net still showed Mullvad; the iPhone's Reach home handshake came
from a Telstra mobile address with Wi-Fi off; Mullvad's connection check
passed on both devices on Home-Private
([vpn-setup#12](https://github.com/nathanvale/vpn-setup/issues/12)).

Key replacement the same evening: the router showed first handshakes from
`192.168.2.5` (MacBook, from `192.168.20.180`) and `192.168.2.7` (iPhone,
from `192.168.20.138`), SSH to the Mini worked from `192.168.2.5`, and after
removal `wg show wgsrv1` listed only those two clients. The iPhone's Mullvad app
passed Mullvad's connection check with Force all apps on.
