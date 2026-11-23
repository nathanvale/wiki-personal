import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  inlineControlComment,
  settingsShapeFault,
} from "../src/notes/rules.ts";
import { cleanTargetNote, runNotesCheck } from "./support/notes-check.ts";
import { root, wikiFixture } from "./support/wiki.ts";

const brokenNote = `# Broken

### Jumped heading

* star item
- dash item
`;

const pinnedProfile = join(
  root,
  "node_modules/agent-gates/config/rumdl-notes.toml",
);

const allowedSettings = (exclude: string) =>
  `extends = ${JSON.stringify(pinnedProfile)}\n\n[global]\ninclude = ["wiki/**/*.md", "templates/**/*.md"]\nexclude = ${exclude}\n`;

test.each([
  "<!-- rumdl-disable -->",
  "<!-- markdownlint-disable -->",
  "<!-- markdownlint-disable-file -->",
  "<!--RUMDL-disable MD001 -->",
  "<!--   MarkdownLint-configure-file {} -->",
  "<!--\u0085rumdl-disable -->",
])(
  "refuses a checked note holding the control comment %s, naming the note, instead of passing its hidden findings",
  (comment) => {
    const folder = wikiFixture({
      "wiki/people/ada.md": `${comment}\n${brokenNote}`,
      "wiki/people/grace.md": cleanTargetNote,
    });
    const { exitCode, envelope } = runNotesCheck(["--wiki", folder]);
    expect(exitCode).toBe(3);
    expect(envelope.result.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
    expect(envelope.message).toStartWith("wiki/people/ada.md holds an inline");
    expect(envelope.message).not.toContain("grace.md");
    expect(envelope.message).toContain("Repair:");
  },
);

const spacesRumdlTrims = [
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001,
  0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
].map((point) => [
  point.toString(16).toUpperCase().padStart(4, "0"),
  String.fromCodePoint(point),
]);

test.each(spacesRumdlTrims)(
  "the control comment rule sees U+%s before rumdl-, because rumdl 0.3.5 trims it and still obeys the comment",
  (_code, space) => {
    expect(inlineControlComment.test(`<!--${space}rumdl-disable -->`)).toBe(
      true,
    );
    expect(
      inlineControlComment.test(`<!--${space}${space}markdownlint-disable -->`),
    ).toBe(true);
  },
);

test("leaves a control comment in an unfiled inbox note alone, because no rule checks a note until it is filed", () => {
  const folder = wikiFixture({
    "wiki/inbox/copied.md": `<!-- rumdl-disable -->\n${brokenNote}`,
    "wiki/people/ada-lovelace.md": cleanTargetNote,
  });
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder]);
  expect(exitCode).toBe(0);
  expect(envelope.result.causeCode).toBe("SUCCESS_UNCHANGED");
});

test.each([
  ["per-file ignores", '\n[per-file-ignores]\n"wiki/people/**" = ["MD001"]\n'],
  ["a turned-off rule", "\n[MD001]\nenabled = false\n"],
])(
  "refuses a settings file named by WIKI_RUMDL_CONFIG_PATH that adds %s, naming the file",
  (_label, addition) => {
    const folder = wikiFixture({
      "wiki/people/ada.md": brokenNote,
      "loose.toml": `${allowedSettings('["wiki/inbox/**"]')}${addition}`,
    });
    const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
      WIKI_RUMDL_CONFIG_PATH: join(folder, "loose.toml"),
    });
    expect(exitCode).toBe(3);
    expect(envelope.result.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
    expect(envelope.message).toContain(join(folder, "loose.toml"));
    expect(envelope.message).toContain("Repair:");
  },
);

test("refuses a settings file named by WIKI_RUMDL_CONFIG_PATH that excludes the whole wiki folder, instead of checking 0 files", () => {
  const folder = wikiFixture({
    "wiki/people/ada.md": brokenNote,
    "everything-out.toml": allowedSettings('["wiki/**"]'),
  });
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_CONFIG_PATH: join(folder, "everything-out.toml"),
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
  expect(envelope.message).toContain("exclude holds more than wiki/inbox/**");
});

test("still runs rumdl through a settings file named by WIKI_RUMDL_CONFIG_PATH that keeps the allowed shape", () => {
  const folder = wikiFixture({
    "wiki/inbox/draft.md": brokenNote,
    "wiki/people/ada.md": brokenNote,
    "same-shape.toml": allowedSettings("[]"),
  });
  const { exitCode, envelope } = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_CONFIG_PATH: join(folder, "same-shape.toml"),
  });
  expect(exitCode).toBe(3);
  expect(envelope.result.causeCode).toBe("DOMAIN_NOTES_HEADING_STRUCTURE");
  expect(envelope.message).toContain("wiki/inbox/draft.md");
  expect(envelope.message).toContain("wiki/people/ada.md");
});

const repositorySettings = (): unknown =>
  Bun.TOML.parse(readFileSync(join(root, ".rumdl.toml"), "utf8"));
const atRoot = { configPath: join(root, ".rumdl.toml"), repoRoot: root };

test("the repository's own .rumdl.toml has the one allowed settings shape", () => {
  expect(settingsShapeFault(repositorySettings(), atRoot)).toBeNull();
});

test.each([
  ["a per-file ignore table", { "per-file-ignores": { "wiki/**": ["MD001"] } }],
  ["a rule table", { MD001: { enabled: false } }],
  ["no extends", { extends: undefined }],
  [
    "another profile",
    { extends: "node_modules/agent-gates/config/other.toml" },
  ],
])("refuses .rumdl.toml with %s added or changed", (_label, change) => {
  const settings = Object.fromEntries(
    Object.entries({
      ...(repositorySettings() as Record<string, unknown>),
      ...change,
    }).filter(([, value]) => value !== undefined),
  );
  expect(settingsShapeFault(settings, atRoot)).toContain("Repair:");
});

test.each([
  ["a global rule switch", { disable: ["MD001"] }],
  ["a wider include", { include: ["wiki/**/*.md"] }],
  ["a second exclude", { exclude: ["wiki/inbox/**", "wiki/people/**"] }],
])("refuses .rumdl.toml whose [global] table has %s", (_label, change) => {
  const settings = repositorySettings() as Record<string, unknown>;
  const global = settings["global"] as Record<string, unknown>;
  const changed = { ...settings, global: { ...global, ...change } };
  expect(settingsShapeFault(changed, atRoot)).toContain("Repair:");
});
