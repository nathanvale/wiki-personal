# `wiki-personal`

A Bun command-line tool on the CLI kernel.

Source packet: `/Users/nathanvale/code/scratch/claude-obsidian-pilot`

```sh
bun install --frozen-lockfile
bun run start -- --help
bun run start -- state report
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

`<wiki root>` is the folder that has the `wiki/` folder inside it.

```sh
bun run start family list --wiki <wiki root>
bun run start family render --wiki <wiki root> --json
bun run start family check --wiki <wiki root>
bun run start family drift --wiki <wiki root>
bun run start family example --wiki <wiki root> --family <family>
bun run start note check --wiki <wiki root> --record <record path>
bun run start note create --wiki <wiki root> --family <family> --title <title>
bun run start note file --wiki <wiki root> --record <inbox note> --family <family>
bun run start state report
bun run start record find --wiki <wiki root> --query <name, ID or contact source> [--filed-only]
bun run start note-name plan --wiki <wiki root>
bun run start note-name apply --wiki <wiki root>
bun run start contact check --wiki <wiki root>
bun run start inbox shortlist --wiki <wiki root> [--person-cards]
```

`family check` runs the core note contract, heading, variant and note-name checks together with this wiki's evidence and duplicate rules. `GLOSSARY.md` owns this CLI's words.
