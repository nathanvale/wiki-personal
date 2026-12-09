---
family: system
title: "Home Remote Access"
summary: "Reaching home from outside through the router's WireGuard server; Mini link runs automatically on the MacBook and iPhone, the Mullvad app covers untrusted Wi-Fi; Tailscale is the fallback."
created: "2026-12-09"
tags: [vault-pilot]
status: active
updated: "2026-12-09"
---

# Home Remote Access

Remote access lets Nathan's own devices reach the **Home Network** from any
other network, as if they were plugged in there. It is the **Remote Access Tunnel** in the
[vpn-setup glossary](https://github.com/nathanvale/vpn-setup/blob/main/GLOSSARY.md),
and part of [Home Networking](home-networking.md).

It gives no privacy. Mini link carries only home addresses, so nothing it
carries reaches the internet.

## Setup

| Setting | Value |
| --- | --- |
| Server | UniFi "WireGuard Server 1" on the router |
| Listens on | The router's ISP address (Internet 1, `ppp0`), UDP port 51820 |
| Tunnel Subnet | `192.168.2.0/24`, router at `192.168.2.1` |
| DNS offered to clients | The router (`192.168.2.1`). Mini link has no DNS line, so it does not use it: `ha.nathanvale.com` takes the public path over Mini link (checked 9 December 2026) |
| Firewall zone | VPN: can reach Home, cannot reach Home-Private or Home-Torrent |

## Remote access clients

Each device is a **Remote Access Client** in the vpn-setup glossary.

| Client name in UniFi | Tunnel address |
| --- | --- |
| Nathan MacBook 2026-12 | `192.168.2.5` |
| Nathan iPhone 18 2026-12b | `192.168.2.7` |

Each client's private key lives only on that device, in the WireGuard app,
with one key per device (see **Remote Access Client** in the glossary).

Both keys were replaced on 9 December 2026 after screenshots showed the old
ones; the old clients (`192.168.2.2`, `192.168.2.3`, `192.168.2.4`) and an
unused new one (`192.168.2.6`) were removed.

## Profiles

Each device has one **Remote Access Profile** (the WireGuard app calls it a
tunnel): Mini link (glossary **Mini Link**), which carries only `192.168.1.0/24` and `192.168.2.0/24`
(no DNS line), so it reaches the Mac Mini and changes nothing else. It turns
itself on (On-Demand):

| Device | On-Demand rule |
| --- | --- |
| MacBook | Wi-Fi, except `Telstra55EA33`; Ethernet off |
| iPhone | Mobile data on; Wi-Fi, only `Home-Private` |

The iPhone rule leaves other Wi-Fi out on purpose (set 9 December 2026): iOS
runs one VPN at a time, so an automatic Mini link on café Wi-Fi could knock
the Mullvad app off without Nathan noticing. The MacBook keeps the wider rule
because a narrow one cannot work there: macOS shows Wi-Fi names only to apps
with Location Services, and WireGuard never asks for it, so a rule naming
`Home-Private` never fires (tested 9 December 2026). The wider rule works
because an unreadable name never matches the exception.

At a café the MacBook joins the iPhone's Personal Hotspot instead of the café's
Wi-Fi (Nathan's choice, 9 December 2026). The hotspot shares only the phone's
mobile data, not its VPN, so the MacBook's own Mini link still reaches the Mac
Mini, and the café sees nothing. If mobile data does not work, the MacBook
falls back to café Wi-Fi with no Mullvad: the café can see which sites it
visits (pages stay encrypted), and Mini link still reaches the Mac Mini.
Nathan accepts that for the rare times it happens. The MacBook also has the
Mullvad app (see [Mullvad app](#mullvad-app)), to connect by hand on café Wi-Fi.
On the MacBook, Mullvad and Mini link cannot work together: with Mullvad
connected the Mac Mini is out of reach, even with Local network sharing on.
Disconnect Mullvad to reach the Mini.

Until 9 December 2026 the profiles were named "Reach home" and "All via home".
"Home" read as the house, so Nathan picked the wrong one at home. All via home
(everything out through the home ISP) was deleted: the Mullvad app covers
untrusted Wi-Fi instead.

What each place gets:

| Where | Browsing goes out through | Mac Mini |
| --- | --- | --- |
| `Telstra55EA33` or a cable at the house | The ISP, Lightning Broadband (no Mullvad) | Direct, no tunnel |
| `Home-Private` | Mullvad | Through Mini link |
| Mobile data | That network, with no VPN | Through Mini link |
| Other Wi-Fi (café, hotel) | The Mullvad app | iPhone: tap Mini link on by hand, which disconnects Mullvad. MacBook: disconnect Mullvad; Mini link is on automatically |
| MacBook on the iPhone's hotspot | The iPhone's mobile data (not its VPN) | MacBook: Mini link, automatically |

Mini link gives no privacy away from the house. On an **Untrusted Network**,
connect the Mullvad app (see [Mullvad app](#mullvad-app)); it replaces Mini
link (iOS runs one VPN at a time), so the Mini is out of reach until he
disconnects it. The router cannot send
remote access clients out through Mullvad: in UniFi Network 11.1.61 a
policy-based route takes only local networks (VLANs) or devices as its source, not
WireGuard Server 1
([vpn-setup#17](https://github.com/nathanvale/vpn-setup/issues/17)).

## Mullvad app

The Mullvad VPN app on the iPhone is its **Provider App**, for an **Untrusted
Network** such as café or hotel Wi-Fi. It uses
the same Mullvad account as the router; Mullvad lists the phone as the device
"Cute Ghost". It stays disconnected at home.

The MacBook has the Mullvad app too (device "Agile Clam"), installed with
`mise run install:mullvad-desktop` in vpn-setup, with Local network sharing,
Auto-connect and Lockdown mode off. Nathan connects it by hand on café Wi-Fi
and leaves it disconnected otherwise.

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
| Who can see which sites | Mullvad only | Mullvad only (the router) | The ISP (Lightning Broadband) |
| Mac Mini | No (disconnect the Mullvad app first) | Through Mini link | Direct |
| App needed | Mullvad app | None | None |

### Gotcha: updating the Mullvad app

With Force all apps on, an App Store update of Mullvad while it is connected
cuts the phone's internet until the phone restarts. Disconnect the app before
updating it, or restart the phone if the internet stops after an update.

## Fallback

Tailscale runs on the Mac Mini (Homebrew, machine name `mac-mini-server`,
address `100.87.227.1`). It shares no subnet routes, so it reaches the Mini
only, not the rest of the **Home Network**. Use it when the WireGuard server is
down or the ISP address is unreachable.

## Runbooks

### Add a device

1. Install the WireGuard app on the new device from its app store.
2. On another screen (the MacBook), open UniFi: Settings, VPN, VPN Server,
   WireGuard Server 1, and add a client named after the device. UniFi picks
   the next free tunnel address and shows a QR code.
3. In the WireGuard app on the new device, add a tunnel (a Remote Access
   Profile) from the QR code.
4. To make it Mini link: rename the tunnel `Mini link`, set Allowed IPs to
   `192.168.1.0/24, 192.168.2.0/24`, clear DNS, and turn on On-Demand as in
   the rules table above. Keep a screenshot of the edit screen to yourself,
   because it shows the private key.
   UniFi shows the QR code and config only once. Scan the QR on the device it
   belongs to; a downloaded `.conf` lands in the browser's download folder,
   which on the MacBook syncs to Google Drive, so delete it (and empty the
   Drive bin) after importing.
5. On mobile data, check Mini link connects and `ssh mac-mini` works.
   `https://ha.nathanvale.com` shows the Google login, because Mini link has
   no DNS line. The Home Assistant app uses `http://192.168.1.100:8123`
   instead (see [Home Web Access](home-web-access.md)).
6. Add the device to the client table above. The drift check expects the number
   of clients to match this table, so it will report drift until both agree.

### Replace a device's key

1. Add a new client for the device (as in "Add a device") and set it up.
2. Check the router sees its first handshake from that device:
   `wg show wgsrv1 dump` over SSH, looking at its tunnel address.
3. In UniFi, WireGuard Server 1, Manage, tick the old client, Remove, Apply
   Changes.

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
Mini over Mini link (then named Reach home; seen by the Mini as
`192.168.2.2`) while
am.i.mullvad.net still showed Mullvad; the iPhone's handshake came
from a Telstra mobile address with Wi-Fi off; Mullvad's connection check
passed on both devices on Home-Private
([vpn-setup#12](https://github.com/nathanvale/vpn-setup/issues/12)).

Key replacement the same evening: the router showed first handshakes from
`192.168.2.5` (MacBook, from `192.168.20.180`) and `192.168.2.7` (iPhone,
from `192.168.20.138`), SSH to the Mini worked from `192.168.2.5`, and after
removal `wg show wgsrv1` listed only those two clients. The iPhone's Mullvad app
passed Mullvad's connection check with Force all apps on.
