---
"wiki-personal": minor
---

Added `contacts check --wiki <wiki root> [--client <name>]`, which looked up each person note's Contact source in Google contacts through gog, read-only. A note with a Google contact source was grouped agree, partly, differs or stale; a note without one was searched by the first word of its title and grouped attach, ask or none; a note with a one-word title was never attach, only ask with every contact whose first or last name was that word. It refused with a cause and a repair when gog was missing, when the gog client had no OAuth credentials or stored login, when the network failed, or when gog answered with a contact or search result whose fields had the wrong type. It refused a `--client` name made of anything but letters, digits, dots, underscores and hyphens, or starting with anything but a letter or digit, before calling gog. `WIKI_GOG_PATH` pointed it at another gog program.
