---
family: system
title: "Home Networking"
summary: "As-built map of home networking: router, internet connection, networks, Wi-Fi, firewall zones, wired devices and where each credential lives."
created: "2026-12-09"
tags: [vault-pilot]
status: active
updated: "2026-12-09"
---

# Home Networking

This note is the map of all home networking as built on 9 December 2026.
Read it first, then follow the linked note for the part you need. Values here
were read from the live router, not copied from older notes; run the drift
check below before trusting them on a later date.

Words follow the [vpn-setup glossary](https://github.com/nathanvale/vpn-setup/blob/main/GLOSSARY.md).
In that glossary **Home Network** means one network (`192.168.1.0/24`), so
this note says "home networking" for the whole setup.

## Words used here

- **VLAN**: a separate network carried over the same cables and Wi-Fi radios.
  Each network below has its own number.
- **Firewall zone**: a group of networks that share the same rules about what
  they may reach.
- **Policy-based route**: a rule that sends one network's traffic down a
  chosen path, here an **Egress Tunnel**, instead of the normal internet
  connection. UniFi shows it under Policy Table and as a traffic route.
- **Kill Switch**: see the vpn-setup glossary.
- **Gateway drift**: the live router no longer matches what these notes say.
  (Not the wiki's own "Drift", which is about family templates.)
- `ppp0` is the router's internet connection; `wgclt1` is its Mullvad tunnel;
  `wgsrv1` is its WireGuard server.

The router answers on a different address in each network: `192.168.1.1` from
the **Home Network** (UniFi name `Home`), `192.168.20.1` from Home-Private, `192.168.30.1` from Home-Torrent. Use
the one for the network the device is on.

## Parts

| Part | What it covers | Note |
| --- | --- | --- |
| Router | The UniFi Dream Router 7, its firmware, SSH and recovery | [UniFi Dream Router 7](../products/unifi-dream-router-7.md) |
| VPN Wi-Fi networks | `Home-Private` (Mullvad) and `Home-Torrent` (AirVPN, not built yet) | [VPN Wi-Fi Networks](vpn-wi-fi-networks.md) |
| Remote access | Reaching the **Home Network** from outside through Mini link; Tailscale as fallback | [Home Remote Access](home-remote-access.md) |
| Web access | Home Assistant at `ha.nathanvale.com` through Caddy and a Cloudflare tunnel | [Home Web Access](home-web-access.md) |

## Diagram

```mermaid
flowchart LR
  ISP["Lightning Broadband<br/>PPPoE, public IP"] --- WAN["Router WAN<br/>Internet 1 (ppp0)"]
  WAN --- GW["UniFi Dream Router 7<br/>192.168.1.1"]
  GW --- HOME["Home<br/>VLAN 1, 192.168.1.0/24<br/>Wi-Fi Telstra55EA33"]
  GW --- PRIV["Home-Private<br/>VLAN 20, 192.168.20.0/24<br/>Wi-Fi Home-Private"]
  GW --- TOR["Home-Torrent<br/>VLAN 30, 192.168.30.0/24<br/>no Wi-Fi yet"]
  GW --- WGS["WireGuard Server 1<br/>192.168.2.0/24"]
  PRIV -->|policy-based route, kill switch| MUL["Mullvad tunnel<br/>au-mel-wg-401"]
  HOME --- MINI["Mac Mini Server<br/>192.168.1.100, port 3"]
  MINI -->|outbound tunnel| CF["Cloudflare<br/>ha.nathanvale.com"]
```

## Addressing plan

| Network (UniFi name) | VLAN | Subnet | Gateway | DNS handed out | Firewall zone | Exits through |
| --- | --- | --- | --- | --- | --- | --- |
| Home | 1 | `192.168.1.0/24` | `192.168.1.1` | Router (forwards to Cloudflare) | Internal | ISP |
| Home-Private | 20 | `192.168.20.0/24` | `192.168.20.1` | `10.64.0.1` (Mullvad) | Tunnelled | Mullvad, kill switch on |
| Home-Torrent | 30 | `192.168.30.0/24` | `192.168.30.1` | Router (not yet set) | Tunnelled | Not routed yet |
| WireGuard Server 1 | none | `192.168.2.0/24` | `192.168.2.1` | Router | VPN | ISP |
| Mullvad (UniFi "VPN Client": the **Egress Tunnel**) | none | `10.67.250.247/32` | none | `10.64.0.1` | External | Mullvad server `163.47.16.146` |

IPv6 is off on every local network. The router does not hand out IPv6
addresses.

## Wi-Fi

| Wi-Fi name | Network | Security | Bands | Password in 1Password |
| --- | --- | --- | --- | --- |
| `Telstra55EA33` | Home | WPA2 with WPA3 transition | 2.4, 5 and 6 GHz | Home Wi-Fi |
| `Home-Private` | Home-Private | WPA2 with WPA3 transition | 2.4, 5 and 6 GHz | Home-Private Wi-Fi |
| `Home-Torrent` | none yet | Not created | | Home-Torrent Wi-Fi (no password yet) |

`Telstra55EA33` is a leftover name from an old Telstra modem. Renaming it
would disconnect every device until each one rejoins, so it stays.

## Firewall zones

| Zone | Holds | Can reach |
| --- | --- | --- |
| Internal | Home | Everything |
| Tunnelled | Home-Private, Home-Torrent | The internet and the router only; blocked from Internal and VPN, and they are blocked from it |
| VPN | WireGuard Server 1 | Home, the router and the internet; not Tunnelled |
| External | Internet 1, Internet 2, Mullvad | Return traffic only |

Custom policies on top of UniFi's defaults:

| Policy | State | Why |
| --- | --- | --- |
| Block BitTorrent on Home Network | On | Torrent apps must not use the ISP path from Home |
| Block Tunnelled DNS to Gateway | Paused | Never matched: UniFi redirects Tunnelled DNS before the zone firewall (see VPN Wi-Fi Networks) |

## Wired devices

The router is the only UniFi device. Its four 2.5 GbE ports carry:

| Port | Device | Address |
| --- | --- | --- |
| 1 | Philips Hue bridge | `192.168.1.67` (DHCP) |
| 2 | Somfy Connexoon | `192.168.1.55` (DHCP) |
| 3 | Mac Mini Server | `192.168.1.100` (fixed) |
| 4 | Empty | |

Fixed addresses also exist for the Bunnings MacBook Pro (`192.168.1.18`) and
one unnamed device (`192.168.1.20`). Everything else uses Wi-Fi with DHCP.

## Where credentials live

Never copy a secret into a note. Each one has a single home:

| Secret | Kept in |
| --- | --- |
| Wi-Fi passwords | 1Password Personal: Home Wi-Fi, Home-Private Wi-Fi, Home-Torrent Wi-Fi (field: wireless network password) |
| Router SSH password | 1Password Personal: Dream Router 7 SSH (field: password) |
| Router SSH key for agents | `~/.ssh/id_ed25519_udr7` on Nathan's MacBook; public half in the router's `/root/.ssh/authorized_keys` |
| Mullvad account number and WireGuard config | 1Password API Credentials: Mullvad (config attached); the router holds the only live copy |
| UniFi console login | Nathan's UI account (not recorded here) |

## Runbooks

### Check these notes against the live router

Run the gateway drift check from a device on Home or Home-Private. It reads
the router over SSH and changes nothing. Its prototype lives in the session
scratchpad and is waiting for a home in the vpn-setup repository; until then
the values it checks are the addressing plan above, the Mullvad endpoint and
DNS, the kill switch flag, the WireGuard server port and client count, and the
Mac Mini reservation. Any line that says DRIFT means this note is out of date.

### After a firmware update

1. Check that SSH still accepts the agent key; updates can wipe
   `/root/.ssh/authorized_keys`. If it fails, reinstall it as in the router
   note.
2. Run the drift check.
3. Re-run the leak and Failure Tests in VPN Wi-Fi Networks.

### Which Wi-Fi should a device use

- Everyday devices, smart home devices and anything that needs the Mac Mini:
  `Telstra55EA33`.
- Private browsing on a laptop or phone: `Home-Private`. It cannot reach the
  Mac Mini, printers or smart devices directly; the device's Mini link reaches
  the Mac Mini (see [Home Remote Access](home-remote-access.md)).
- Torrenting: `Home-Torrent` once it is built. Until then, do not torrent:
  the **Home Network** blocks torrent apps, and Home-Private's Mullvad tunnel is
  kept for everyday browsing.

## Evidence

Read from the live system on 9 December 2026, about 14:40 to 14:55 AEDT:

- Router over SSH: `ip -br addr`, `ip route show table 178`, `iptables-save`,
  `/run/resolv.conf.d/wgclt1`, `/run/dnsmasq.dhcp.conf.d/`, and the router's
  network config JSON filtered on the router so no secret left it.
- UniFi Network local API through Nathan's signed-in browser session:
  networks, Wi-Fi, firewall zones and policies, traffic routes, clients. Every
  field whose name suggests a secret was dropped before reading.
- Build history and decisions: [vpn-setup Wayfinder map](https://github.com/nathanvale/vpn-setup/issues/1).
