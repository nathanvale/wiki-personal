---
"wiki-personal": minor
---

Moved the `agent-wiki-core` pin from `1c7c2cb` to `b955457` (agent-wiki-core#21, spec 5) and added optional `--variant <name>` and heading-match variant proposal (`proposedVariant`) to `filing plan`, writing `variant: <name>` after `tags` and ordering planned headings in the core's rendered order while refusing unknown variants or `--variant` on families without variants with `DOMAIN_PRECONDITION_UNMET`.
