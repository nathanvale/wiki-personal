# Glossary map

Each word has one owner. Find the glossary that owns the word you need, and
use its word.

This repository's `GLOSSARY.md` is the source of truth for every word it
defines. Where another glossary shows one of them, `GLOSSARY.md` is right.

| Glossary                | Owns                                                                                                                                                                                                                                                                                                          | Where                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| This repository         | Every word that `GLOSSARY.md` defines: the wiki and its records, families and the family table, fact lines and relationship claims, and what a check reports                                                                                                                                                  | [GLOSSARY.md](GLOSSARY.md)                                                                                                      |
| Vault context           | The words for durable knowledge and its evidence: Canonical note, Canonical owner, Evidence, Source evidence, Source handle, Source artifact note, Interpretation, Proposal, Accepted decision, Authority of a claim, Area, Capture and Route                                                                 | `CONTEXT.md` at the root of the `my-second-brain-playground` repository                                                         |
| Agent ecosystem         | Words shared across projects: Domain, Domain home, Cockpit and Connectors, and the Command Contract 3 words: Application CLI, Command, Command identity, Command route, Station, Cause code, Envelope, Effect class, Inspect, Changing command, Outcome and Handoff. Private, so only its name and owner here | "Agent ecosystem glossary (living)" in Linear, owner Engineering                                                                |
| Personal wiki decisions | Fact: a confirmed statement that an agent may commit, set against an uncertain interpretation that goes to Nathan                                                                                                                                                                                             | "Personal Wiki foundations and accepted decisions" in Linear                                                                    |
| Template                | The template's own words that this glossary leans on: Template, Gate, Verdict and Refusal. The kernel split's words: Pin, Pinned commit, Stamp, Stamped source, Stamp root, Stamp record, Stamp check, Add-on and Add-on selection                                                                            | `GLOSSARY.md` in the `bun-typescript-template` repository                                                                       |
| Engine                  | The engine's own words: Source ledger, Claim ledger, Raw capture, Inbox, Transaction, Lint, Mode and Freshness. Its word for a wiki is vault, and it appears here only where the CLI passes the engine's `--vault` option                                                                                     | `WIKI.md` in Claude Obsidian v3.0.1. That file does not use the word Freshness. The engine's lint tests and its ingest guide do |
| Personal plugin         | The gate policy file's own words: pilot, for a wiki registered with the ingest gate, and `heading_templates`, for its heading rules. They appear here only where the CLI reads the gate policy, as with its `--pilot` option                                                                                  | The ingest gate and routing verifier skills in the Personal plugin                                                              |
| Design words            | Module, Interface, Seam and Adapter, with Implementation, Depth, Leverage and Locality                                                                                                                                                                                                                        | The codebase-design skill                                                                                                       |

Use **wiki root** for the folder and **domain home** for the repository that
holds it. Use **record** for a note that owns one thing, and **note** for any
Markdown file inside the wiki folder. A record is what the vault context calls a canonical note.

Two words mean something else here than in the vault context, by Nathan's
ruling of 19 November 2026 (22:23 AEDT). **Project** here is a record family:
one record for a holiday or a home project. The vault context's Project is an
undertaking that holds Goals. **Freshness** here is the engine's: whether a
source still supports a ledger claim on a given date. The wiki's own word for
the day that stops is first failing day. The vault context's Freshness is the
time context of a claim or view.
