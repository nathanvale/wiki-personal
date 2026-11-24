---
"wiki-personal": patch
---

Upgrade the starter kit to 80a63a7, which restores the kernel's lint bans. Tests now read CLI JSON through checked readers in tests/support/json.ts instead of type assertions, and three source filters drop nulls without type predicates; behaviour is unchanged.
