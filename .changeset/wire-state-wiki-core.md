---
"wiki-personal": minor
---

Wire `state` into `wikiCoreFor` in `src/commands.ts` and switch `src/cli.ts` to `stateReportIdentity("wiki-personal")` so `note create`, `note file`, and `state report` are mounted on the `wiki-personal` CLI alongside `status`.
