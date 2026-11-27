---
family: system
created: "2026-09-15"
tags: [vault-pilot]
summary: "Where each of Nathan's skills lives, how to add or change one, how it is installed in Claude Code, Codex and Antigravity, and how to make it typed-only."
---

# Skills

Source: `dotfiles@185e19da:docs/agents/skills.md`

Place a skill before you write it. The rule that decides where it lives is
agent-engineering ADR 0003 (`docs/adr/0003-where-a-skill-lives.md`). This page
points to it and does not copy it. Read the ADR when a case is unclear.

## Where a skill lives

| Skill | Home | Notes |
| --- | --- | --- |
| Describes one repository's own code or workflow | That repository, `.agents/skills/<name>/` | Add a `.claude/skills/<name>` link. It loads only in that repository. |
| Shipped by a package (for example `agent-cli-kernel`) | The installed package | Never copy it. It upgrades with the package. |
| Nathan's public skill | Plugin `nathanvale-skills` (repo `nathanvale/skills`, public) | Buckets under `skills/`: `engineering`, `experimental`, `productivity`, `in-progress`. |
| Nathan's private skill | Plugin `nathanvale-skills-private` (repo `nathanvale/skills-private`, marketplace `nathanvale-private`) | Use it when the skill must stay private. |
| Third-party skill, copied unchanged | Plugin `nathanvale-skills-vendored` (repo `nathanvale/skills-vendored`, private) | See [third-party skills](third-party-skills.md). |
| Skill for the Experience SDK project | Plugin `monash-tools` (repo `nathanvale/monash-plugins`) | Project plugin only. It is enabled for that project, not everywhere. |
| Connectors skill | Plugin `connectors` (repo `nathanvale/connectors`) | The one named exception. It ships its own command-line tool and release pin. |

- Every plugin home carries two manifests: `.claude-plugin/plugin.json` (read
  by Claude Code and Codex) and root `plugin.json` (read by Antigravity).
- Every plugin home is installed in Claude Code, Codex and Antigravity.
- No `SKILL.md` sits in a user folder: `~/.claude/skills`, `~/.agents/skills`,
  `~/.codex/skills` or `~/.gemini/config/skills`.
- A repository-local skill that shares a name with a plugin skill is a clash.
  Rename one.
- The dotfiles personal plugin is on its way out. It now holds only
  `last30days` and `summarize`, which are queued to move to the vendored plugin.
- Matt Pocock's skills and pstack stay in their own native plugins (see
  [third-party skills](third-party-skills.md)).

## Add or change a skill

1. Pick the home from the table. Do not start in the folder you happen to be in.
2. Work on a task branch in a worktree of that repository.
3. Edit the skill source. Use `writing-for-agents` for skill content.
4. Declare the skill in the repository's catalog and docs. In
   `nathanvale/skills`, every promoted skill (`engineering`, `experimental`,
   `productivity`) must appear in `.claude-plugin/plugin.json`, `plugin.json`,
   the root `README.md` and its bucket `README.md`.
5. If the skill ships an executable CLI, build it with `bun run build:skills`.
6. Run `bun run check`. It includes the skills catalog check.
7. Open a draft pull request. Merging is a separate decision.

A source edit or a green check does not prove the skill is installed. Refresh
the installed plugin (below) and confirm it in a fresh session.

## Typed-only skills

A typed-only skill is hidden from automatic model selection and runs only when
you invoke it by name. It carries both markers:

```yaml
# SKILL.md front matter (Claude Code and Antigravity)
disable-model-invocation: true
```

```yaml
# agents/openai.yaml (Codex)
policy:
  allow_implicit_invocation: false
```

- Codex ignores `disable-model-invocation`, and the other tools ignore
  `agents/openai.yaml`. That is why both are needed.
- The skills catalog check fails when the two drift apart. An automatic skill
  with either marker also fails.
- Keep typed-only skills in an enabled plugin. In Antigravity, a turned-off
  plugin's skills cannot be invoked by typing.

How to invoke one by name:

| Tool | Syntax |
| --- | --- |
| Claude Code | `/plugin:skill` |
| Antigravity | `/plugin:skill` |
| Codex | `$skill` |

## Install and update a plugin

Use the private plugin as the example. Other homes use the same shape with
their own repository and marketplace name.

Claude Code:

```sh
claude plugin marketplace add git@github.com:nathanvale/skills-private.git
claude plugin install nathanvale-skills-private@nathanvale-private

claude plugin marketplace update nathanvale-private
claude plugin update nathanvale-skills-private@nathanvale-private
```

Codex:

```sh
codex plugin marketplace add git@github.com:nathanvale/skills-private.git
codex plugin add nathanvale-skills-private@nathanvale-private
```

Antigravity (from a clone of the plugin repository; it copies the plugin into
`~/.gemini/config/plugins`):

```sh
agy plugin validate <dir>
agy plugin install <dir>
```

- The public plugin installs from `nathanvale/skills` with marketplace
  `nathanvale` (see that repository's README).
- Read the installed CLI's `--help` before registering a candidate.
- To test a candidate in Claude Code, run `claude --plugin-dir <candidate>`
  and `/reload-plugins`.
- Keep candidate testing separate from promoting to the installed plugin.

## Project-only plugins

A project plugin loads only in its project. Each tool wires it differently:

- Claude Code: enable the plugin in the project's `.claude/settings.local.json`.
- Codex (planned, not yet proven): `enabled = false` in user settings and
  `enabled = true` in the trusted project's `.codex/config.toml`.
- Antigravity (planned, not yet proven): the plugin folder in the project's
  `.agents/plugins/`, kept out of git with `.git/info/exclude`.

## Archive a skill

Remove the skill at its source: its plugin or folder. Do not use a settings
toggle. A toggle hides it in one tool only, and the skill returns elsewhere.
Nathan's rule is "a true archival".

## Pi

Pi is the fourth tool (Nathan, 26 November 2026: "Keep Pi"). The same homes
apply: Pi should load each plugin home as a Pi package, never from a loose
folder. The pointer cutover is tracked in MAG-230.

How Pi loads skills:

- Packages listed under `packages` in `~/.pi/agent/settings.json`, each with a
  `pi.skills` list in its `package.json`. Install with
  `pi install git:git@github.com:nathanvale/<repo>@<commit>`; `-l` installs for
  one project only (`.pi/settings.json`).
- Folders listed under `skills` in the same settings file.
- Folders in `~/.pi/agent/skills`, and Pi also discovers `~/.agents/skills` and
  a project's `.agents/skills/`, searched from the working directory up to the
  repository root
  ([Pi docs](https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/skills.md)).
- `pi --skill <path>` for one session.

Today (read 26 November 2026), before the cutover:

- `skills` loads `one-password` and `timesheets` from an old dotfiles worktree.
  Both now live in `nathanvale-skills-private`.
- `~/.pi/agent/skills` holds 22 entries, mostly links into `~/.agents/skills`.
  These are floating skills.
- `packages` holds connectors and pstack as local copies, and `monash-plugins`
  from git, whose Pi list names only `bitbucket`.

Target under ADR 0003:

- Each plugin home ships a `pi.skills` list in its `package.json` naming its
  promoted skill folders, and Pi installs it as a package at an exact commit.
  `nathanvale/skills` and `nathanvale/skills-private` do not have one yet.
- `monash-tools` installs with `-l` inside the Experience SDK project only.
- The `skills` list in settings is empty, and `~/.pi/agent/skills` holds no
  skill. Repository-local skills load only in their repository.
- pstack stays its own package; its Pi skill names keep the `pstack-<name>`
  form so Matt Pocock's unprefixed names stay free. Invoke a skill by name
  with `/skill:<name>`.
- Pi honours `disable-model-invocation: true` only as a plain boolean: a probe
  on 26 November 2026 left such a skill out of Pi's model prompt, while the
  quoted string `'true'` did not. Write the marker unquoted.

## Checks

Find strays in user folders from a checkout of `nathanvale/skills`:

```sh
bun run start -- floating-skill check
```

- It exits 3 when any `SKILL.md` sits in a user skills folder.
- `bun run start -- floating-skill list` gives the full report as data and
  exits 0.
- A stray is a placement mistake. Move the skill to its home, then delete the
  stray. Do not delete before the skill has a home.

## Decisions on record

- Native plugins are the install route. Skillshare was considered and rejected
  (Nathan, 25 November 2026).
- Where a skill lives follows ADR 0003, accepted 25 November 2026.
