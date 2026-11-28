---
"wiki-personal": patch
---

Moved the `agent-wiki-core` pin from `90c1aca` to `6c89347` (agent-wiki-core#17, spec 1): mounted `wikiCoreFor` with `repoRoot` and `process.env`, switched cause registration to `wikiCoreCauses`, moved core imports to `agent-wiki-core/commands` and `agent-wiki-core/notes`, and added local `src/shared/values.ts`, `src/shared/routes.ts`, `isExecutableFile` and `coreApplyMovesStagePath`.
