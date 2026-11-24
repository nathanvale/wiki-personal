---
"wiki-personal": minor
---

Added `contacts check --wiki <wiki root> [--client <name>]`, which looked up each person note's Contact source in Google contacts through gog, read-only. A note with a Google contact source was grouped agree, partly, differs or stale; a note without one was searched by the first word of its title and grouped attach, ask or none. It refused with a cause and a repair when gog was missing, when the gog client had no OAuth credentials or stored login, or when the network failed. `WIKI_GOG_PATH` pointed it at another gog program.
