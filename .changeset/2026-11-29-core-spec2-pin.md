---
"wiki-personal": major
---

Moved `agent-wiki-core` to `83d3dce` and switched `family check`, `family drift`, `family list` and `family render` to the core's family engine backed by `family-table.json`. Removed `--gate-policy`, `--pilot`, `heading_templates`, `gate-policy-unreadable`, `extraProperties`, `discoveryTagLimit` and `type: entity`, required `--wiki` on `family list` and `family render`, mounted wiki-personal's per-note and cross-record rules through `wikiCoreFor`, and re-rendered the ten family templates.

Action: Pass `--wiki <root>` to `family list` and `family render`, drop `--gate-policy` and `--pilot` from any `family drift` calls, and keep `family-table.json` at the wiki root.
