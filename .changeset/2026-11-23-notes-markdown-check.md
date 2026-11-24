---
"wiki-personal": minor
---

Added the `notes check` CLI command backed by pinned rumdl 0.3.5 and `.rumdl.toml` extending the shared `agent-gates` notes profile, reporting note and template findings with wiki repair guidance, enforcing a 10 s duration budget with kernel diagnostics, adding VS Code rumdl settings, and wiring `check:notes` into `bun run check` right after `format:check`.

Action: Run `bun install --frozen-lockfile` to install pinned `rumdl@0.3.5` and `agent-gates`; no changes to existing notes or templates are required.
