# Repository commands

The kernel's skills are installed under `.agents/skills/` (and linked under `.claude/skills/`). Read the matching skill before working:

- Write commands on the agent-cli-kernel package: read `.agents/skills/agent-cli-kernel/SKILL.md`.
- Prove that a CLI built on agent-cli-kernel really works, the way a user meets it: read `.agents/skills/verify-cli/SKILL.md`.
- Create, import, rename or check a note: read `.agents/skills/wiki/SKILL.md`.

Use the existing repository CLI at src/cli.ts. Add commands through src/commands.ts.
Keep domain implementation in separate files and preserve one public application CLI.

Check command: bun run check
Smoke: bun run start --help
Source packet: /Users/nathanvale/code/scratch/claude-obsidian-pilot
Template source: c300ddfa58311700af355d2829f8854924d4e626

## Personal home

This repository is Nathan's private Personal home: its wiki, its CLI and its instructions.

- Read `wiki/README.md` for what belongs in each folder. Most folders are still empty: look in the folder, or run `record find`, before you report context as missing.
- Read `wiki/me/` only for the part a task needs. The me note is not written yet.
- Run `bun run start record find --wiki . --query <name or contact source ID>` before drafting a note, so an existing record is updated instead of duplicated.
- Create and import notes only through this CLI (`bun run start family render --wiki .` for family templates, `bun run start note create` to create a note, and `bun run start note file` to file an inbox note), never by copying files in with git or by hand.
- Before renaming or moving any filed note, run `bun run start note-name plan --wiki .` and apply with `note-name apply` so relative links, `startup.md` routes and `replaced_by` stay intact.
- Leave `wiki/inbox/` to Nathan: he files each copied note himself. Sort or move unfiled notes only when he asks.
- Plans, specs, tickets and Wayfinder maps for this repository are GitHub issues here (see `docs/agents/issue-tracker.md`), which Linear syncs into team myagentdojo, project "Agent ecosystem", epic MAG-90 for management.
- Change code, templates and these instructions on a task branch in `.worktrees/` with a draft pull request.
- File confirmed wiki content straight to `main` (Nathan's accepted rule). Ask Nathan before filing an interpretation he has not confirmed.
- Keep personal content inside this repository and local tools; send none to an outside service. One exception: `startup.md` and the wiki files it points to, which agent sessions read.

Repositories: this one is `~/code/wiki-personal`, remote `nathanvale/wiki-personal`. Its Linux path is not chosen yet. Reach any other repository only when a task names it.

## Comments

Lint refuses a comment in code, so say it in a name, a type or a test title.
A comment that opens with `Platform:` or `Interface:` makes a claim that a reviewer checks. It is not a way to keep a comment.

The lint rule files in config/ are the template's. Change a lint rule in the template, not here.

## Agent skills

### Issue tracker

GitHub issues in `nathanvale/wiki-personal`, synced to Linear for management. See `docs/agents/issue-tracker.md`.

### Domain docs

Root `GLOSSARY.md` for this repository's words plus `GLOSSARY-MAP.md` pointing to external glossaries. See `docs/agents/domain.md`.
