---
family: system
title: "Home Remote Access"
summary: "Reaching the home network from outside through the router's WireGuard server; three peers (MacBook and two iPhones), with Tailscale on the Mac Mini as the fallback."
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

It is not a privacy VPN. Traffic leaves through the home ISP, not Mullvad.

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

The iPhones use WireGuard on demand, so the Home Assistant app works away from
home (see [Home Web Access](home-web-access.md)).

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
4. Optional: in the app's tunnel settings, turn on On-Demand for mobile data
   and Wi-Fi other than home, as the iPhones do.
5. Away from home Wi-Fi, turn the tunnel on and open
   `https://ha.nathanvale.com`. It should open without the Google login.
6. Add the device to the peer table above. The drift check expects the number
   of peers to match this table, so it will report drift until both agree.

### Gotcha: the MacBook tunnel at home

When the MacBook's WireGuard tunnel is active, all its traffic goes through
the home ISP, even while it is on `Home-Private`. Turn it off at home,
especially before VPN leak tests.

## Evidence

Read from the live router on 9 December 2026: the WireGuard server config with
keys removed (port, tunnel address, peer names and addresses) and
`ip -br addr show wgsrv1`. Tailscale state from `tailscale status --json` on
the Mini, same day.
