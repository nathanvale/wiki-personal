# `wiki-personal`

A Bun command-line tool on the CLI kernel.

Source packet: `/Users/nathanvale/code/scratch/claude-obsidian-pilot`

```sh
bun install --frozen-lockfile
bun run start -- --help
bun run start -- status
bun run check
```

## Adding a command

Declare it in `src/commands.ts` and add it to the `commands` list there.
`src/cli.ts` hands that list to the kernel, which parses input, routes, and
prints the result.

## The kernel

The kernel repository owns the kernel. `package.json` pins it to one kernel
commit, and an install places it under `node_modules/`. Do not edit it there:
change the kernel in the kernel repository.

A command gets an add-on's capability only when `installedAddons` in
`src/cli.ts` lists it. The add-ons ship under `agent-cli-kernel/addons/`.

## Wiki commands

Every command only reads the wiki. `<wiki root>` is the folder that has the `wiki/` folder inside it.

```sh
bun run start families list
bun run start families render --json
bun run start families check --wiki <wiki root>
bun run start families drift --wiki <wiki root> [--gate-policy <gate policy>]
bun run start renames plan --wiki <wiki root>
bun run start duplicates check --wiki <wiki root>
bun run start find record --wiki <wiki root> --query <name, ID or source> [--filed-only]
bun run start evidence check --wiki <wiki root>
bun run start freshness report --wiki <wiki root> --engine <engine script> [--as-of <date>] [--within <days>]
bun run start sections history --wiki <wiki root> --record <record path>
bun run start filing plan --wiki <wiki root> --record <inbox note> --family <family> [--title "First Last"]
bun run start inbox shortlist --wiki <wiki root> [--person-cards]
```

`find record --filed-only` excludes `wiki/inbox/` and its descendants before selecting exact or partial matches, including source-ledger matches. Archive and other record folders remain eligible. Without the flag, lookup still includes inbox records. A missing or broken source ledger does not prevent name, alias, record ID or contact-source lookup.

`freshness report` runs the engine with `python3` from the path. `sections history` reads git history: for each section of one record, when it was added, when it last changed and how many times; it needs at least 3 commits over 30 days before it calls a section untouched. `GLOSSARY.md` owns this CLI's words.
