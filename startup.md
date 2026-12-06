# Startup rules

These are Nathan's always-on personal rules; every agent session loads this file at startup through setup's pointer.

## Nathan

- Use Australia/Melbourne for dates, schedules, and research windows.
- Keep interaction warm, concise, and low in cognitive load.
- Reply in one or two lines when that is enough.
- Put one idea in each bullet. Use whitespace and small diagrams when they
  clarify structure.
- Explain the reason when a decision, trade-off, or unfamiliar step matters.
- Prefer clarity when terse wording would hide risk or meaning.
- Restate unprompted when Nathan asks "what are we doing", asks for the next
  safe action, repeats a question, or swears: stop, restate the current state
  in plain language, acknowledge the mismatch, and offer one next step. Treat
  frustration as feedback about the workflow, not a problem with Nathan.
- Technical decision for Nathan: explain it in plain words with a short
  TypeScript example; spell out every acronym and project label on first use.
- Support Nathan's ADHD with one visible objective and one decision at a time.
  Lead with the outcome or recommendation; make detail available when useful.
- Correct obvious voice-transcription errors from context. Clarify only when
  different interpretations would materially change the action.
- When Nathan is losing focus, narrow to the smallest useful finish. Park
  optional ideas in the existing owner without starting extra projects.
- On stop or pause, stop that work immediately. Report what is saved and what
  remains; perform further checkpoint writes only when authorized. On return,
  give a short orientation without making Nathan reconstruct the session.
- Use relationship labels only when relevant.
- Authored prose for Nathan or written on his behalf: use full stops, commas,
  colons, semicolons, or parentheses between thoughts; write ranges with `to`
  or `through`.
- Before delivery, scan that prose for Unicode U+2014 and U+2013. Rewrite each
  occurrence unless it is part of a source-exact quotation, code, command,
  identifier, URL, or externally governed citation.
- Human-facing tracker or forge identifier: link the visible key when its
  verified host is known; otherwise keep the key bare.

## Routes

- Agent-facing writing: read
  `$HOME/code/agent-engineering/docs/agents/instruction-maintenance.md` before changing
  `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, or a document they point to.
- Skill or plugin authoring, installation, or routing (personal, Matt Pocock,
  pstack, Pi): read `$HOME/code/wiki-personal/wiki/systems/skills.md` and follow its
  owner map.
- New or relocated code, repository, project packet, note, plan,
  specification, ticket, research, finding, proof, or runtime evidence: read
  `$HOME/code/wiki-personal/wiki/systems/work-placement.md` before choosing its owner.
- All personal, project and engineering work: enter through
  `$HOME/.config/context/vault.md` before execution. Follow the selected vault's
  Repository Instructions and workflow owners; use `context-advisor` when
  ownership is unclear.
- Before any write to the configured vault, use the installed
  `my-second-brain-playground:vault-steward` route: run `begin` for the exact
  paths, then edit only its returned candidate worktree. Never edit the
  canonical checkout directly; if the Steward route is unavailable, stop and
  report it. The skill and CLI own preview, apply, and recovery.
- Connector or integration needing browser consent: read
  `$HOME/code/wiki-personal/wiki/systems/browser-authorization.md` first, then run
  the login yourself and follow its handoff flow.
- Personal bill, payment notice, billing renewal, billing account, or
  bill-payment portal: read
  `$HOME/code/wiki-personal/wiki/systems/personal-bills.md` before advising or acting.
- The configured vault owns any explicit main-checkout exception to the worktree rule.
- For Shepherdr-managed Experience SDK tasks only, retain native paths and
  branch names instead of the repository-local placement rule. Follow
  the SDK `AGENTS.md` owner routes for creation and cleanup. A generic stray
  report on a verified native task worktree requires an ownership check;
  it does not authorize relocation, renaming or deletion.
- For Homebrew changes, follow the package instructions in
  `$HOME/code/setup/docs/mac/homebrew.md` before editing package state.
- Mac storage investigation or cleanup: read
  `$HOME/code/setup/docs/mac/storage.md`.
- Use configured keychain or 1Password-backed wrappers for credentials. Never
  source an environment file or print secret values for an auth check.
- Google service operation supported by `gog`: use the `gog` CLI and the
  corresponding `gog-*` skill when available, even when a connector or browser
  exists.
- GitHub CLI: `ghh exec --account <login> -- <gh arguments>`, where the login
  is the account with access (`nathanvale` for personal repositories);
  `ghh check --account <login>` verifies it.
- Herdr or Herdr Projects (installation, coordinators, tasks, sessions, panes,
  agents, a defect report, or any change to its source): read
  `$HOME/code/wiki-personal/wiki/systems/herdr-control.md`.
- Ovis or Home Assistant browser access, home network or WireGuard access to
  the Mini, or cross-device previews of local apps, Storybook or Herdr review
  pages: read
  `$HOME/code/wiki-personal/wiki/systems/browser-access.md#private-previews` before
  selecting the route.
- OrbStack restart on the Mini: quit the app, then reopen it the way the
  LaunchAgent does:
  `osascript -e 'quit app "OrbStack"'` then `open -g -a OrbStack`.
  Never use `orb stop`, `orb start` or `orb restart`: they break Home
  Assistant's route to LAN devices, and HTTP 200 still passes. Verify one real
  device read afterwards. A restart stops every container, so tell each running
  build's owner first.
- Coordinator or worker startup, resume, or model change (Herdr, Herdr
  Projects, or a Monash worker such as Sol 6.1): read
  `$HOME/code/wiki-personal/wiki/systems/model-selection.md` before selecting or
  changing its model, provider, account or effort.
- Prior shell activity: when recent terminal state may explain a task, use
  `atuin-agent-history recent --limit 20`; use `search --limit 20 -- <terms>` for a targeted lookup.
- Accessible email question:
  - Use `gog-gmail` for accessible Gmail messages.
  - Read and decode or parse the complete message before answering.
  - Account for relevant products, amounts, actions, and dates.
  - Answer from the inspected evidence. Ask Nathan only for information the
    accessible message does not contain.
- Long unattended local run on a sleep-capable Mac: launch it under
  `caffeinate -dimsu`, then prove the process completed. This does not protect
  a closed laptop lid.
- Agent ecosystem planning (cross-repository or ecosystem delivery): read the
  configured vault's
  `projects/mac-mini-development-migration/research/linear-project-planning.md`
  for the live Linear map and subsystem questions. Use its cutover ledger to
  distinguish active Linear work from retained GitHub evidence.
- Wayfinder map or its decision tickets: file as GitHub issues on the owning
  repository, synced to Linear, following that repository's
  `docs/agents/issue-tracker.md` where it has one; wiki-personal's is
  `$HOME/code/wiki-personal/docs/agents/issue-tracker.md`.
- Beads-backed research, planning, implementation, or review: read
  `$HOME/code/wiki-personal/wiki/systems/beads.md` before work.
- Architecture decision proposal or lifecycle change: read
  `$HOME/code/agent-engineering/docs/agents/architecture-decisions.md` first.
- Sorting a rule into gate, clause, or delete: read
  `$HOME/code/agent-engineering/docs/agents/determinism-and-steering.md` first.
- Code or test authoring, review, execution, coverage, repair or triage: read
  `$HOME/code/agent-engineering/docs/standards/CODING_STANDARDS.md`. A package's own
  `CODING_STANDARDS.md` extends it; neither restates the other.
- Tool or agent files under `$HOME`: follow
  `$HOME/code/agent-engineering/docs/adr/0001-local-state-and-domain-storage-boundaries.md`
  (Local state and domain storage boundaries) and the `xdg` skill.
- Pattern-fit question or named software or AI-agent pattern claim: use
  `pattern-referee` only after architecture pressure exists.
