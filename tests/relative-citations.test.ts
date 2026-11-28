import { expect, test } from "bun:test";
import { readObjectArray, readString } from "./support/json.ts";
import { envelopeData, wiki, wikiFixture } from "./support/wiki.ts";

type Finding = { path: string; check?: string; kind: string; detail: string };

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
    form: "an HTML anchor to a file URL",
    path: filed("html-anchor"),
    lines: ['- <a href="file:///garden/evidence/shed.txt">receipt</a>'],
    absoluteTarget: "file:///garden/evidence/shed.txt",
  },
  {
    form: "an HTML image with an absolute path",
    path: filed("html-image"),
    lines: ['- <img src="/garden/evidence/shed.png">'],
    absoluteTarget: "/garden/evidence/shed.png",
  },
  {
    form: "an HTML anchor with an entity-encoded scheme",
    path: filed("html-entity"),
    lines: ["- <a href='&#102;ile:///garden/evidence/shed.txt'>receipt</a>"],
    absoluteTarget: "file:///garden/evidence/shed.txt",
  },
  {
    form: "a link whose target sits on the next line",
    path: filed("split-link"),
    lines: ["", "[receipt](", "  file:///garden/evidence/shed.txt", ")"],
    absoluteTarget: "file:///garden/evidence/shed.txt",
  },
  {
    form: "a reference definition whose target sits on the next line",
    path: filed("split-reference"),
    lines: [
      "",
      "[receipt][shed]",
      "",
      "[shed]:",
      "  file:///garden/evidence/shed.txt",
    ],
    absoluteTarget: "file:///garden/evidence/shed.txt",
  },
  {
    form: "a link with an entity-encoded scheme",
    path: filed("entity-scheme"),
    lines: ["- [receipt](&#102;ile:///garden/evidence/shed.txt)"],
    absoluteTarget: "file:///garden/evidence/shed.txt",
  },
  {
    form: "a reference label with escaped brackets",
    path: filed("escaped-label"),
    lines: [
      "",
      "[receipt][shed \\[1\\]]",
      "",
      "[shed \\[1\\]]: file:///garden/evidence/shed.txt",
    ],
    absoluteTarget: "file:///garden/evidence/shed.txt",
  },
  {
    form: "a reference definition in a blockquote",
    path: filed("quoted-reference"),
    lines: [
      "",
      "> [receipt][shed]",
      ">",
      "> [shed]: file:///garden/evidence/shed.txt",
    ],
    absoluteTarget: "file:///garden/evidence/shed.txt",
  },
  {
    form: "a Windows network path",
    path: filed("network-path"),
    lines: ["- [receipt](\\\\server\\share\\shed.txt)"],
    absoluteTarget: "\\server\\share\\shed.txt",
  },
  {
    form: "a file URL inside a double-backtick code span",
    path: filed("double-backtick"),
    lines: ["- Example: ``[receipt](file:///garden/evidence/shed.txt)``"],
    absoluteTarget: null,
  },
  {
    form: "a file URL inside a code span over two lines",
    path: filed("multi-line-span"),
    lines: [
      "- Example: `see",
      "  [receipt](file:///garden/evidence/shed.txt)`",
    ],
    absoluteTarget: null,
  },
  {
    form: "a file URL inside a fence indented under a list item",
    path: filed("list-fence"),
    lines: [
      "- Example:",
      "",
      "  ```md",
      "  [receipt](file:///garden/evidence/shed.txt)",
      "  ```",
    ],
    absoluteTarget: null,
  },
  {
    form: "a file URL inside a four-backtick fence",
    path: filed("four-backticks"),
    lines: [
      "",
      "````md",
      "```",
      "[receipt](file:///garden/evidence/shed.txt)",
      "````",
    ],
    absoluteTarget: null,
  },
  {
    form: "a file URL inside an HTML comment",
    path: filed("html-comment"),
    lines: ["", "<!-- [receipt](file:///garden/evidence/shed.txt) -->"],
    absoluteTarget: null,
  },
  {
    form: "bracket and parenthesis text that is not a link",
    path: filed("not-a-link"),
    lines: ["- See section 1](/2) or note](~10)"],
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
  return readObjectArray(
    envelopeData(run.envelope)["findings"],
    "data.findings",
    (item, path) => ({
      path: readString(item["path"], `${path}.path`),
      kind: readString(item["kind"], `${path}.kind`),
      detail: readString(item["detail"], `${path}.detail`),
    }),
  );
}

function citationFixture(): string {
  return wikiFixture({
    "wiki/index.md": "# Index\n",
    ...Object.fromEntries(
      citationRows.map((row) => [row.path, citingRecord(row.lines)]),
    ),
  });
}

let familiesFindings: Finding[] | undefined;

function absoluteFindingsAt(path: string): Finding[] {
  familiesFindings ??= findings("family", citationFixture());
  return familiesFindings.filter(
    (row) => row.kind === "absolute-link" && row.path === path,
  );
}

test.each(citationRows)(
  "family check reads $form the way the Markdown renderer does",
  (row) => {
    expect(absoluteFindingsAt(row.path)).toEqual(
      row.absoluteTarget === null
        ? []
        : [
            {
              path: row.path,
              check: "wiki-rule",
              kind: "absolute-link",
              detail: `${row.absoluteTarget} is not a relative link; cite it with a path relative to wiki/people/`,
            },
          ],
    );
  },
);

test("evidence check leaves absolute citations to the family check", () => {
  const reported = findings("evidence", citationFixture());
  expect(reported).toEqual([]);
});

test("family check names the record's own folder in the repair for a record filed directly under wiki/", () => {
  const folder = wikiFixture({
    "wiki/index.md": "# Index\n",
    "wiki/alex-river.md": citingRecord([
      "- [receipt](file:///garden/evidence/shed.txt)",
    ]),
  });
  expect(
    findings("family", folder).filter((row) => row.kind === "absolute-link"),
  ).toEqual([
    {
      path: "wiki/alex-river.md",
      check: "wiki-rule",
      kind: "absolute-link",
      detail:
        "file:///garden/evidence/shed.txt is not a relative link; cite it with a path relative to wiki/",
    },
  ]);
});
