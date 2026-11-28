---
"wiki-personal": minor
---

Moved the `agent-wiki-core` pin from `83d3dce` to `1c7c2cb` (agent-wiki-core#20, spec 4): switched `evidence check` and `inbox shortlist` to `wikiReadCommand`, wrapped `contact check`, `section history`, `freshness report`, `filing plan`, `note-name plan` and `note-name apply` reads in `withWikiRoot`, unified their `DOMAIN_PRECONDITION_UNMET` stations onto `wikiStations`, and removed all `isWikiRoot` and `noWikiRoot` usage so hostile entries and linked `wiki/` roots refuse cleanly.
