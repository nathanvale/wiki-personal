---
family: system
title: "Home Web Access"
summary: "How ha.nathanvale.com reaches Home Assistant on the Mac Mini: locally through router DNS and Caddy on the Home Network, publicly through a Cloudflare tunnel behind a Google login."
created: "2026-12-09"
tags: [vault-pilot]
status: active
updated: "2026-12-09"
---

# Home Web Access

One address, `https://ha.nathanvale.com`, opens Home Assistant from anywhere.
Where the request comes from decides which path it takes. This note is part
of [Home Networking](home-networking.md).

```mermaid
flowchart LR
  subgraph private["Home Network"]
    D1["Device"] -->|router DNS: CNAME to mini.home.arpa| C["Caddy on the Mini<br/>192.168.1.100:443"]
  end
  subgraph public["Anywhere else"]
    D2["Browser"] -->|public DNS| CF["Cloudflare<br/>Google login (Access)"] --> T["cloudflared tunnel<br/>ovis-mini"]
  end
  C --> HA["Home Assistant<br/>port 8123 in Docker (OrbStack)"]
  T --> HA
```

## Who gets what

| Where you are | Path | Login |
| --- | --- | --- |
| **Home Network** (`Telstra55EA33`) | Router DNS, then Caddy | Signed in automatically as Nathan |
| Mini link (remote access) | Public path: Mini link has no DNS line | Google login, then Home Assistant login |
| Home-Private | Public path: Mullvad's DNS gives the public answer | Google login, then Home Assistant login |
| Anywhere else | Cloudflare tunnel | Google login (`hi@nathanvale.com` only), then Home Assistant login |

The automatic sign-in for the Home Network and the Tunnel Subnet is an accepted
trust boundary: any device on those two networks reaches Nathan's Home
Assistant account without a login. Adding another network to that list is a
new access decision.

The Home Assistant iPhone app cannot pass the Google login, so it skips the
domain: its Internal URL and External URL are both `http://192.168.1.100:8123`,
with `Telstra55EA33` as its home Wi-Fi (set 9 December 2026). That works on
`Telstra55EA33` directly and anywhere Mini link is on (see
[Home Remote Access](home-remote-access.md)). It does not work while the
Mullvad app is connected. Mini link keeps no DNS line on purpose: the router
forwards lookups to the ISP's resolvers, so router DNS would leak every
Home-Private lookup to the ISP.

Home Assistant also listens on port 8123 on every interface of the Mini
(OrbStack, checked 9 December 2026), so any device on the Home Network can
open `http://192.168.1.100:8123` without Caddy.

## Local path

- The router's DNS answers `ha.nathanvale.com` with a CNAME to
  `mini.home.arpa`, which is `192.168.1.100`. Keep it a CNAME: a plain address
  override once left the public IPv6 and HTTPS answers visible.
- Caddy listens only on `192.168.1.100`. It serves Home Assistant to
  `192.168.1.0/24` (Home Network) and `192.168.2.0/24` (Tunnel Subnet) and answers every
  other source with a 403.
- Certificate: a Let's Encrypt wildcard for `*.nathanvale.com`, renewed by
  DNS challenge through Cloudflare, so no inbound port is needed. It expires
  9 March 2027 and renews automatically.

## Public path

- Cloudflare tunnel `ovis-mini` runs on the Mini and connects outward, so no
  port is open on the router.
- The tunnel sends `ha.nathanvale.com` to `127.0.0.1:8123` and requires a
  valid Cloudflare Access login. It also carries `books-mcp.nathanvale.com`
  (port 8787), the world-library MCP server, which requires its own bearer
  key. `books.nathanvale.com` is reserved for a future books web app.
- MCP hostnames follow `<service>-mcp.nathanvale.com` with the endpoint at
  `/mcp`: one level deep so the wildcard certificates cover it, and separate
  from the app's hostname so each can have its own login rule.
- The tunnel's `cert.pem` belongs to the `myagentdojo.com` DNS zone, so
  `cloudflared tunnel route dns` puts records in the wrong zone (it created
  `books-mcp.nathanvale.com.myagentdojo.com`). Add `nathanvale.com` records in
  the Cloudflare dashboard instead, as a proxied CNAME to the tunnel.
- Cloudflare Access allows only Google sign-in as `hi@nathanvale.com`.

## Where it is configured

| Part | Location on the Mini (user `server`) | Runs as |
| --- | --- | --- |
| Caddy (private HTTPS) | Live: `/usr/local/etc/ovis-gateway/Caddyfile` (root only). Editable copy: `~/.config/ovis-gateway/Caddyfile` | Root service `com.user.ovis-gateway`, a custom Caddy build with the Cloudflare DNS module |
| Cloudflare DNS token for certificates | `/usr/local/etc/ovis-gateway/cloudflare-dns-token` (root only) | Read by Caddy |
| Cloudflare tunnel | `~/.cloudflared/ovis-mini.yml` | User service `com.user.ovis-cloudflare` |
| Home Assistant | Docker container `homeassistant`; config in `~/docker/homeassistant-config/`; Compose file `~/docker/docker-compose.yml` | Docker |
| Private DNS records | UniFi router: Settings, Policy Table, DNS records | Router |
| Google login rule | Cloudflare Zero Trust, Access application `ha.nathanvale.com` | Cloudflare |

Caddy is a custom build. Upgrading it with Homebrew would drop the Cloudflare
DNS module and stop certificate renewal; rebuild it from
`~/.local/state/ovis-gateway/build/caddy-cf` instead.

## Runbooks

### Google login appears at home

The device is probably using a cached public answer, for example after moving
from `Home-Private` to the Home Wi-Fi. On a Mac:

```sh
sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder
```

Then check: `dig +short ha.nathanvale.com` should give `mini.home.arpa.` and
`192.168.1.100`. Seen on 9 December 2026: `dig` already gave the private
answer while the Mac's cache still sent browsers to Cloudflare.

### Check both paths

- Private, from the Mini: `curl -s -o /dev/null -w '%{http_code}\n' --resolve ha.nathanvale.com:443:192.168.1.100 https://ha.nathanvale.com/`
  should print `200`.
- Public, from Home-Private, Mini link or mobile data: the same address should redirect
  to `nathanvale.cloudflareaccess.com`.

## Evidence

Read on 9 December 2026, about 14:55 AEDT:

- On the Mini over SSH: user launch agents for Caddy and the tunnel, the
  editable Caddyfile, the tunnel config without its credentials file, the
  running `homeassistant` container, and the served certificate (subject
  `*.nathanvale.com`, issuer Let's Encrypt, ends 9 March 2027). The live root
  Caddyfile could not be read without sudo, so the editable copy is assumed
  to match it.
- On the router: dnsmasq records `cname=ha.nathanvale.com,mini.home.arpa`,
  `host-record=mini.home.arpa,192.168.1.100` and
  `host-record=ha.home.arpa,192.168.1.100`, read the same way as the drift
  check in [Home Networking](home-networking.md).
- Public DNS and the 302 redirect to Cloudflare Access, from Home-Private.
- Design history and the 23 October and 9 December changes are in Nathan's
  vault note "Home web access", used here as reference only.
- Port 8123 on every interface (`lsof` on the Mini) and the public path over
  Mini link (`dig` and a 302 to Cloudflare Access from the MacBook), checked
  9 December 2026 about 19:05 AEDT.
