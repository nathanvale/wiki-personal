---
family: system
created: "2026-08-19"
tags: [vault-pilot]
summary: "How third-party skills are kept: vendored unchanged in one private plugin, or left in their own native plugin. Covers adding, updating, typed-only markers and the review of unfamiliar authors."
---

# Third-Party Skills

Source: `dotfiles@185e19da:docs/agents/third-party-skills.md`

A third-party skill is one Nathan did not write. Keep it separate from his own
skills so licences and updates stay easy to track. The placement rule is
agent-engineering ADR 0003 (`docs/adr/0003-where-a-skill-lives.md`). For the
wider map, see [skills](skills.md).

## Two routes

| Route | Use it for | Where it lives |
| --- | --- | --- |
| Vendored copy | A standalone third-party skill | Plugin `nathanvale-skills-vendored` (repo `nathanvale/skills-vendored`, private) |
| Native plugin | A complete upstream plugin package, such as Matt Pocock's `mattpocock-skills` or pstack | The upstream plugin, installed through each tool's own manager |

- Do not put a third-party skill in a user folder such as `~/.agents/skills`.
- Do not use `npx skills` to install into user folders. It would create the
  floating skills the layout forbids.
- Do not copy a native plugin's skills into the vendored plugin. Installing
  only the skill folders of a package loses its shared documents, agents and
  namespaces.

## Vendor a skill

Vendored skills are copied unchanged. Keep these beside each one:

- the upstream licence
- the source repository and exact source commit
- an entry in the plugin's `PROVENANCE.md`

Steps:

1. Read the upstream skill. For an author you do not know, read every file
   first. Stage the copy in a scratch folder and do not install it yet.
2. Check the licence allows the copy.
3. Copy the skill folder unchanged into `nathanvale-skills-vendored` on a task
   branch. Record the licence, source commit and a `PROVENANCE.md` entry.
4. Run the repository check, then open a draft pull request.
5. After merge, refresh the installed plugin in each tool. Commands are in
   [skills](skills.md#install-and-update-a-plugin).

The one allowed change is a typed-only marker, below. Record it in
`PROVENANCE.md` as a patch that changes only the `SKILL.md` front matter and
adds `agents/openai.yaml`.

## Update a vendored skill

- Updating is a new copy at a new source commit. Never edit the body by hand.
- Compare the new commit with the recorded one and read the diff before
  accepting it. A version label can stay the same while content changes.
- Update the recorded commit and `PROVENANCE.md` in the same change.
- Reapply any recorded typed-only patch.

## Typed-only third-party skills

A third-party skill that should not be picked automatically needs both markers.
The full rule is in [skills](skills.md#typed-only-skills).

- `disable-model-invocation: true` in `SKILL.md` front matter (Claude Code and
  Antigravity).
- `agents/openai.yaml` with `policy:` then `allow_implicit_invocation: false`
  (Codex).
- Add them as one recorded patch that changes only the `SKILL.md` front matter
  and adds `agents/openai.yaml`, so the copy stays otherwise unchanged.
- Without the Codex file, Codex still lists the skill automatically. That is
  why the patch adds it, instead of leaving vendored skills exempt.

## Native plugins

- Matt Pocock: `mattpocock-skills` from his marketplace. Skills appear as
  `mattpocock-skills:<name>`.
- pstack: its own plugin in each tool. Keep the whole package.
- Run each native plugin at one exact revision on every tool and machine. Update
  on purpose, all machines together.
- Use the owning plugin's own install and update commands.

## Review for unfamiliar authors

Review is practice, not a gate. For an author you do not know:

1. Stage the exact skill in scratch and read every file.
2. Look for commands, network calls and broad permissions.
3. Vendor it only after that read.

## Pending moves

- `last30days` and `summarize` are in the dotfiles personal plugin. They are
  queued to move to the vendored plugin.
