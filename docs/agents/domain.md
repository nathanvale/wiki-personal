# Domain Docs

How the engineering skills consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root: owns every word defined by this repository's wiki CLI.
- **`GLOSSARY-MAP.md`** at the repo root: points to the glossaries that own every other word (wiki core, kernel, template, Command Contract 3, agent ecosystem, vault context, engine, design words). Read each glossary relevant to the topic.
- **`docs/adr/`**: read ADRs that touch the area you are about to work in.

If any of these files do not exist, **proceed silently**. Do not flag their absence or suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions are resolved.

## File structure

This repository keeps both `GLOSSARY.md` and `GLOSSARY-MAP.md` at the root:

```text
/
├── GLOSSARY.md       # owns this repository's words
├── GLOSSARY-MAP.md   # points to the other glossaries
└── docs/adr/         # optional; created lazily when ADRs are recorded
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, or a test name), use the term as defined in `GLOSSARY.md` or the owning glossary named in `GLOSSARY-MAP.md`. Avoid synonyms the glossary explicitly rejects.

If the concept you need is not in the glossary yet, treat that as a signal: either you are inventing language the project does not use (reconsider) or there is a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because..._
