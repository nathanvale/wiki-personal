---
"wiki-personal": patch
---

Installed the `wiki` pointer skill from `agent-wiki-core` at `.agents/skills/wiki/SKILL.md` with a relative symlink at `.claude/skills/wiki`, added its trigger line to `AGENTS.md`, and added `tests/wiki-install.test.ts` to run `installFindings` from `agent-wiki-core/consumer-guard` during `bun run check`.
