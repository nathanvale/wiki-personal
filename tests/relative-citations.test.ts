import { expect, test } from "bun:test";
import { wiki, wikiFixture } from "./support/wiki.ts";

type Finding = { path: string; kind: string; detail: string };

type CitationRow = {
  readonly form: string;
  readonly path: string;
  readonly lines: readonly string[];
  readonly absoluteTarget: string | null;
};

function citingRecord(lines: readonly string[]): string {
  return [
    "---",
    'title: "Alex River"',
    "family: person",
    "tags: [vault-pilot]",
    'summary: "Invented neighbour who shares the garden shed."',
    "---",
    "",
    "# Alex River",
    "",
    "## Context",
    "",
    "A neighbour who shares the garden shed.",
    "",
    "## Evidence",
    "",
    "- [note](../../evidence/shed.txt)",
    ...lines,
    "",
  ].join("\n");
}

const filed = (slug: string) => `wiki/people/${slug}.md`;

const citationRows: readonly CitationRow[] = [
  {
    form: "a file URL",
    path: filed("file-url"),
    lines: ["- [receipt](file:///garden/evidence/shed.txt)"],
    absoluteTarget: "file:///garden/evidence/shed.txt",
  },
  {
    form: "a file URL in capitals",
    path: filed("file-url-capitals"),
    lines: ["- [receipt](FILE:///garden/evidence/shed.txt)"],
    absoluteTarget: "FILE:///garden/evidence/shed.txt",
  },
  {
    form: "a file URL in angle brackets with a space",
    path: filed("file-url-angle"),
    lines: ["- [receipt](<file:///garden/garden shed.txt>)"],
    absoluteTarget: "file:///garden/garden shed.txt",
  },
  {
    form: "an absolute path with a title",
    path: filed("absolute-path"),
    lines: ['- [receipt](/garden/evidence/shed.txt "Shed receipt")'],
    absoluteTarget: "/garden/evidence/shed.txt",
  },
  {
    form: "a home path",
    path: filed("home-path"),
    lines: ["- [receipt](~/evidence/shed.txt)"],
    absoluteTarget: "~/evidence/shed.txt",
  },
  {
    form: "a Windows drive path with a backslash",
    path: filed("drive-backslash"),
    lines: ["- [receipt](C:\\evidence\\shed.txt)"],
    absoluteTarget: "C:\\evidence\\shed.txt",
  },
  {
    form: "a Windows drive path with a slash",
    path: filed("drive-slash"),
    lines: ["- [receipt](d:/evidence/shed.txt)"],
    absoluteTarget: "d:/evidence/shed.txt",
  },
  {
    form: "an image with a file URL",
    path: filed("image"),
    lines: ["- ![shed](file:///garden/evidence/shed.png)"],
    absoluteTarget: "file:///garden/evidence/shed.png",
  },
  {
    form: "a reference-style link to a file URL",
    path: filed("reference"),
    lines: [
      "- [receipt][shed]",
      "",
      "[shed]: file:///garden/evidence/shed.txt",
    ],
    absoluteTarget: "file:///garden/evidence/shed.txt",
  },
  {
    form: "an autolink to a file URL",
    path: filed("autolink"),
    lines: ["- <file:///garden/evidence/shed.txt>"],
    absoluteTarget: "file:///garden/evidence/shed.txt",
  },
  {
    form: "a web link",
    path: filed("web"),
    lines: [
      "- [listing](https://example.com/shed) and [old](http://example.com)",
    ],
    absoluteTarget: null,
  },
  {
    form: "a mail link",
    path: filed("mail"),
    lines: ["- [write](mailto:alex@example.com)"],
    absoluteTarget: null,
  },
  {
    form: "an in-page anchor",
    path: filed("anchor"),
    lines: ["- [context](#context)"],
    absoluteTarget: null,
  },
  {
    form: "a relative path from the record's folder",
    path: filed("relative"),
    lines: ["- [note](./shed.md) and [[alex-river]]"],
    absoluteTarget: null,
  },
  {
    form: "a file URL inside a code span",
    path: filed("code-span"),
    lines: ["- Example: `[receipt](file:///garden/evidence/shed.txt)`"],
    absoluteTarget: null,
  },
  {
    form: "a file URL inside a fenced block",
    path: filed("fenced"),
    lines: ["", "```md", "[receipt](file:///garden/evidence/shed.txt)", "```"],
    absoluteTarget: null,
  },
  {
    form: "a file URL in an unfiled inbox note",
    path: "wiki/inbox/alex-river.md",
    lines: ["- [receipt](file:///garden/evidence/shed.txt)"],
    absoluteTarget: null,
  },
];

function findings(check: string, folder: string): Finding[] {
  const run = wiki(check, "check", "--wiki", folder);
  expect(run.exitCode).toBe(0);
  return run.envelope.result.data["findings"] as Finding[];
}

function citationFixture(): string {
  return wikiFixture({
    "wiki/index.md": "# Index\n",
    ...Object.fromEntries(
      citationRows.map((row) => [row.path, citingRecord(row.lines)]),
    ),
  });
}

test("families check reports each absolute citation in a filed record with a relative repair, and nothing for allowed links, code or the inbox", () => {
  expect(citationRows.length).toBe(17);
  const reported = findings("families", citationFixture()).filter(
    (row) => row.kind === "absolute-link",
  );
  const expected = citationRows.flatMap((row): Finding[] =>
    row.absoluteTarget === null
      ? []
      : [
          {
            path: row.path,
            kind: "absolute-link",
            detail: `${row.absoluteTarget} is not a relative link; cite it with a path relative to wiki/people/`,
          },
        ],
  );
  expect(expected.length).toBe(10);
  const byPath = (left: Finding, right: Finding) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0;
  expect([...reported].sort(byPath)).toEqual([...expected].sort(byPath));
});

test("evidence check leaves absolute citations to the families check", () => {
  const reported = findings("evidence", citationFixture());
  expect(reported).toEqual([]);
});

test("families check names the record's own folder in the repair for a record filed directly under wiki/", () => {
  const folder = wikiFixture({
    "wiki/index.md": "# Index\n",
    "wiki/alex-river.md": citingRecord([
      "- [receipt](file:///garden/evidence/shed.txt)",
    ]),
  });
  expect(
    findings("families", folder).filter((row) => row.kind === "absolute-link"),
  ).toEqual([
    {
      path: "wiki/alex-river.md",
      kind: "absolute-link",
      detail:
        "file:///garden/evidence/shed.txt is not a relative link; cite it with a path relative to wiki/",
    },
  ]);
});
