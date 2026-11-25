export type CrashScenario = {
  readonly name: string;
  readonly files: Readonly<Record<string, string>>;
};

function research(title: string, body: string, extra = ""): string {
  return `---\nfamily: research\ncreated: "2026-09-09"\ntags: [vault-pilot]\nsummary: "About ${title}."\n${extra}---\n\n# ${title}\n\n${body}\n`;
}

function plain(family: string, title: string, body: string): string {
  return `---\nfamily: ${family}\ntags: [vault-pilot]\nsummary: "About ${title}."\n---\n\n# ${title}\n\n${body}\n`;
}

export const rewriteHeavyScenario: CrashScenario = {
  name: "rewrite-heavy",
  files: {
    "wiki/reference/old.md": research(
      "Moved note",
      '## Anchor here\n\nSee [stay](./stay.md), [second](./old-two.md "t"), <a-not-link> and [chain](../research/link-a.md#top).',
    ),
    "wiki/reference/old-two.md": research(
      "Second moved",
      "Back to [old](<./old.md>) and ![img](./stay.md).\n\n[ref]: ./old.md",
    ),
    "wiki/research/link-a.md": research(
      "Link B",
      "Mutual [b](./link-b.md) and [old](../reference/old.md#anchor-here).",
    ),
    "wiki/research/link-b.md": research(
      "Link C",
      "Mutual [a](./link-a.md) and [two](../reference/old-two.md).",
    ),
    "wiki/research/older.md": research(
      "Older",
      "Superseded.",
      'replaced_by: "old.md"\n',
    ).replace('created: "2026-09-09"', 'created: "2026-01-01"'),
    "wiki/reference/stay.md": plain(
      "reference",
      "Stay",
      "Links in: [old](./old.md), [two](./old-two.md), [a](../research/link-a.md), [b](../research/link-b.md).",
    ),
    "wiki/systems/hub.md": plain(
      "system",
      "Hub",
      'Hub links: [old](../reference/old.md), [a](../research/link-a.md "A"), [b](<../research/link-b.md>).\n\n[two]: ../reference/old-two.md',
    ),
    "startup.md":
      "# Startup\n\n- Read `$HOME/code/wiki-personal/wiki/reference/old.md#anchor-here` first.\n- Then `$HOME/code/wiki-personal/wiki/research/link-a.md`.\n",
  },
};

export const crashScenarios: readonly CrashScenario[] = [
  {
    name: "chain",
    files: {
      "wiki/research/note-a.md": research("Note B", "Unique body CHAIN-A."),
      "wiki/research/note-b.md": research("Note C", "Unique body CHAIN-B."),
      "wiki/research/note-c.md": research("Note D", "Unique body CHAIN-C."),
      "wiki/reference/stay.md": plain("reference", "Stay", "Unmoved."),
    },
  },
  {
    name: "swap",
    files: {
      "wiki/research/swap-a.md": research("Swap B", "Unique body SWAP-A."),
      "wiki/research/swap-b.md": research("Swap A", "Unique body SWAP-B."),
      "wiki/reference/stay.md": plain("reference", "Stay", "Unmoved."),
    },
  },
  rewriteHeavyScenario,
];
