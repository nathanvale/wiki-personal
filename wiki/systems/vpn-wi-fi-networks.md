---
family: system
title: "VPN Wi-Fi Networks"
summary: "Home-Private sends a device through Mullvad by joining its Wi-Fi; Home-Torrent will do the same through AirVPN. How routing, the kill switch and DNS work, and how to test them."
created: "2026-12-09"
tags: [vault-pilot]
status: active
updated: "2026-12-09"
---

# VPN Wi-Fi Networks

A VPN Wi-Fi network (the glossary's **Routed Scope**) is a separate network
with its own Wi-Fi name. Joining it sends that device through an **Egress
Tunnel**; leaving it puts the device back on the normal
internet path. Nothing is installed on the device. In the
[vpn-setup glossary](https://github.com/nathanvale/vpn-setup/blob/main/GLOSSARY.md)
each one is a **Routed Scope**.

It is part of [Home Networking](home-networking.md).

## The two networks

| | Home-Private | Home-Torrent |
| --- | --- | --- |
| Use | Everyday private browsing | Torrenting only |
| Wi-Fi | `Home-Private` (live) | Not created yet |
| Network | VLAN 20, `192.168.20.0/24` | VLAN 30, `192.168.30.0/24` |
| VPN | Mullvad, server `au-mel-wg-401` (`163.47.16.146:51820`) | AirVPN (not set up) |
| Router tunnel interface | `wgclt1`, address `10.67.250.247/32` | None yet |
| DNS handed to devices | `10.64.0.1` (Mullvad's resolver, inside the tunnel) | Router default for now |
| Kill switch | On | Not routed yet |
| Can reach the Mac Mini and smart devices | Not directly; through the device's Mini link (see [Home Remote Access](home-remote-access.md)) | No |

## How routing works

The UniFi policy-based route "Home-Private via Mullvad" adds two rules on the router:

1. Anything from Home-Private going to a non-local address uses routing table
   178, whose only route is `default dev wgclt1`.
2. DNS from Home-Private to the router (port 53) also uses table 178.

Both rules are strict. If the Mullvad tunnel is down, table 178 has no route
and the traffic is dropped instead of leaking out through the ISP. That is the
kill switch.

## How DNS works (and why a firewall block is not needed)

A device on Home-Private is told to use `10.64.0.1`, which is only reachable
through the tunnel. If a device ignores that and asks the router instead
(`192.168.20.1` port 53), UniFi redirects the query to a separate dnsmasq
that forwards only to `10.64.0.1` over `wgclt1`. This redirect happens before
the zone firewall, which is why the "Block Tunnelled DNS to Gateway" policy
never matched and is now paused. Leave it paused: turning it on changes
nothing, and the redirect is what keeps DNS inside the tunnel.

Every DNS query from Home-Private is answered by Mullvad's resolver, even one
addressed to another server such as `1.1.1.1` or a Cloudflare nameserver (the
reply lacks the authoritative flag). Mullvad caches "name not found", so a
DNS record created minutes ago can look missing from Home-Private. Check new
records over DNS-over-HTTPS instead:
`curl -s -H 'accept: application/dns-json' 'https://cloudflare-dns.com/dns-query?name=<name>&type=A'`.

Proof, 9 December 2026: ten probe queries to the router from Home-Private
produced zero packets on the ISP link (`ppp0`) and three upstream queries on
`wgclt1`. The resolver seen by a public leak test was `163.47.16.146`, the
Mullvad server itself.

## Runbooks

### Prove it is working

From a device on `Home-Private`:

1. Open `https://mullvad.net/en/check`. It must say the device is using
   Mullvad, with no DNS leak.
2. Check the device's public IP is not the home ISP address (the **Baseline
   IP**, Lightning Broadband PPPoE).
3. Try `http://192.168.1.100:8123`. It must fail: Home-Private cannot reach
   the **Home Network**.

Turn off Mini link and the Mullvad app on the device first. Mini link would
make step 3 pass through the tunnel, and the Mullvad app hides the router's
result. The retired All via home profile on the MacBook hid the result during
the first test.

On an iPhone, also turn off **Use Connectivity Assist** for Home-Private
(Settings, Wi-Fi, Home-Private). Home-Private has no IPv6, and with it on the
phone sent IPv6 and DNS over Telstra mobile data, so the check failed.

### Failure Test (not done yet)

In UniFi (Settings, VPN, VPN Client) pause the Mullvad entry, then confirm a Home-Private
device has no internet at all, rather than falling back to the ISP. Re-enable
it and confirm the connection returns.

### Rotate or replace the Mullvad config

1. In Mullvad's account page, create a new WireGuard key and download its
   `.conf`.
2. Save it to the Mullvad item in 1Password (API Credentials vault).
3. In UniFi: Settings, VPN, VPN Client, Mullvad, upload the new file.
4. Run the proof steps above and the drift check in Home Networking.

### Add Home-Torrent (to do)

Tracked on the [vpn-setup Wayfinder map](https://github.com/nathanvale/vpn-setup/issues/1):
AirVPN account and config, VPN Client entry, policy-based route with kill switch for
Home-Torrent, DNS set to AirVPN's resolver, the `Home-Torrent` Wi-Fi with the
password from 1Password, then the same proofs.

## Evidence

Read from the live router on 9 December 2026: policy routing rules 10001 and
10002 (`firewall/pbr`), `ip route show table 178`,
`/run/resolv.conf.d/wgclt1`, the WireGuard client config with keys removed,
and the UniFi traffic route "Home-Private via Mullvad" (kill switch true).
Leak test and capture results came from the same session. The iPhone Connectivity Assist finding is recorded on
[vpn-setup#12](https://github.com/nathanvale/vpn-setup/issues/12).
