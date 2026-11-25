import { expect, test } from "bun:test";
import { existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import {
  readNullableString,
  readNumber,
  readObjectArray,
  readRecord,
  readString,
} from "./support/json.ts";
import { runNotesCheck } from "./support/notes-check.ts";
import { fingerprint, root, wikiFixture } from "./support/wiki.ts";

function rawWiki(...args: string[]): {
  readonly exitCode: number;
  readonly causeCode: string;
  readonly outcome: string;
  readonly repairAction: string | null;
  readonly message: string;
  readonly data: Record<string, unknown> | null;
} {
  const run = Bun.spawnSync(["bun", "src/cli.ts", ...args, "--json"], {
    cwd: root,
    env: process.env,
    stdout: "pipe",
    stderr: "pipe",
  });
  const parsed = readRecord(JSON.parse(run.stdout.toString()), "envelope");
  const result = readRecord(parsed["result"], "envelope.result");
  const rawData = result["data"];
  return {
    exitCode: run.exitCode,
    causeCode: readString(result["causeCode"], "envelope.result.causeCode"),
    outcome: readString(result["outcome"], "envelope.result.outcome"),
    repairAction: readNullableString(
      result["repairAction"],
      "envelope.result.repairAction",
    ),
    message: readString(parsed["message"], "envelope.message"),
    data: rawData === null ? null : readRecord(rawData, "envelope.result.data"),
  };
}

function ac05FixtureFiles(): Record<string, string> {
  return {
    "wiki/reference/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "A note that moves from reference to research."',
      "---",
      "",
      "# Moved note",
      "",
      "## Details",
      "",
      "Outgoing to sibling system note:",
      "",
      "- Plain [sys](../systems/runbook.md)",
      "- Angle [sys](<../systems/runbook.md>)",
      '- Titled [sys](../systems/runbook.md "Runbook title")',
      "- Fragment [sys](../systems/runbook.md#details)",
      "- Ref [sys][runbook-ref]",
      "- Image ![diagram](../systems/diagram.png)",
      "",
      "Outgoing whose relative path changes on move:",
      "",
      "- Peer plain [peer](./peer-note.md)",
      "- Peer angle [peer](<./peer-note.md>)",
      '- Peer titled [peer](./peer-note.md "Peer title")',
      "- Peer fragment [peer](./peer-note.md#peer-section)",
      "- Peer ref [peer][peer-ref]",
      "- Peer image ![chart](./chart.png)",
      "",
      "Code span `[ignore](./peer-note.md)` and comment <!-- [ignore](./peer-note.md) --> stay untouched.",
      "",
      "```markdown",
      "[fence](./peer-note.md)",
      "```",
      "",
      "[runbook-ref]: ../systems/runbook.md",
      '[peer-ref]: ./peer-note.md "Peer ref title"',
      "",
    ].join("\n"),
    "wiki/reference/peer-note.md": [
      "---",
      "family: reference",
      "tags: [vault-pilot]",
      'summary: "Peer note staying in reference."',
      "---",
      "",
      "# Peer note",
      "",
      "## Peer section",
      "",
      "Durable reference fact.",
      "",
    ].join("\n"),
    "wiki/reference/chart.png": "png-bytes",
    "wiki/systems/diagram.png": "png-bytes",
    "wiki/systems/runbook.md": [
      "---",
      "family: system",
      "tags: [vault-pilot]",
      'summary: "Runbook linking to the moved note."',
      "---",
      "",
      "# Runbook",
      "",
      "## Details",
      "",
      "- Plain [old](../reference/old.md)",
      "- Angle [old](<../reference/old.md>)",
      '- Titled [old](../reference/old.md "Old title")',
      "- Fragment [old](../reference/old.md#details)",
      "- Ref [old][old-ref] and [again][old-ref]",
      "- Image ![old-img](../reference/old.md)",
      "",
      "Code span `[keep](../reference/old.md)` stays untouched.",
      "",
      "[old-ref]: ../reference/old.md#details",
      "",
    ].join("\n"),
    "wiki/research/earlier-note.md": [
      "---",
      "family: research",
      'created: "2026-09-01"',
      'replaced_by: "old.md"',
      "tags: [vault-pilot]",
      'summary: "Earlier research note."',
      "---",
      "",
      "# Earlier note",
      "",
      "Superseded.",
      "",
    ].join("\n"),
    "startup.md": [
      "# Startup",
      "",
      "- Read `$HOME/code/wiki-personal/wiki/reference/old.md#details` first.",
      "",
    ].join("\n"),
  };
}

test("AC-05: note-name plan lists the move and every link, route and replaced_by rewrite without changing files", () => {
  const control = wikiFixture(ac05FixtureFiles());
  renameSync(
    join(control, "wiki/reference/old.md"),
    join(control, "wiki/research/moved-note.md"),
  );
  const brokenCheck = runNotesCheck(["--wiki", control]);
  expect(brokenCheck.exitCode).toBe(3);
  expect(brokenCheck.envelope.result.causeCode).toBe(
    "DOMAIN_NOTES_BROKEN_LINKS",
  );

  const fixture = wikiFixture(ac05FixtureFiles());
  const before = fingerprint(fixture);

  const planned = rawWiki("note-name", "plan", "--wiki", fixture);
  expect(planned.exitCode).toBe(0);
  expect(planned.causeCode).toBe("SUCCESS_UNCHANGED");
  expect(fingerprint(fixture)).toBe(before);
  expect(planned.data).not.toBeNull();
  const moves = readObjectArray(
    planned.data?.["moves"],
    "data.moves",
    (item, path) => ({
      from: readString(item["from"], `${path}.from`),
      to: readString(item["to"], `${path}.to`),
    }),
  );
  expect(moves).toEqual([
    { from: "wiki/reference/old.md", to: "wiki/research/moved-note.md" },
  ]);
  const rewrites = readObjectArray(
    planned.data?.["rewrites"],
    "data.rewrites",
    (item, path) => ({
      path: readString(item["path"], `${path}.path`),
      kind: readString(item["kind"], `${path}.kind`),
      from: readString(item["from"], `${path}.from`),
      to: readString(item["to"], `${path}.to`),
    }),
  );
  const unrewritable = readObjectArray(
    planned.data?.["unrewritable"],
    "data.unrewritable",
    (item, path) => ({
      path: readString(item["path"], `${path}.path`),
      target: readString(item["target"], `${path}.target`),
    }),
  );
  expect(unrewritable).toEqual([]);
  expect(readNumber(planned.data?.["changeCount"], "data.changeCount")).toBe(
    15,
  );
  expect(rewrites).toEqual([
    {
      path: "wiki/reference/old.md",
      kind: "link",
      from: "./peer-note.md",
      to: "../reference/peer-note.md",
    },
    {
      path: "wiki/reference/old.md",
      kind: "link",
      from: "./peer-note.md",
      to: "../reference/peer-note.md",
    },
    {
      path: "wiki/reference/old.md",
      kind: "link",
      from: "./peer-note.md",
      to: "../reference/peer-note.md",
    },
    {
      path: "wiki/reference/old.md",
      kind: "link",
      from: "./peer-note.md#peer-section",
      to: "../reference/peer-note.md#peer-section",
    },
    {
      path: "wiki/reference/old.md",
      kind: "link",
      from: "./chart.png",
      to: "../reference/chart.png",
    },
    {
      path: "wiki/reference/old.md",
      kind: "link",
      from: "./peer-note.md",
      to: "../reference/peer-note.md",
    },
    {
      path: "wiki/research/earlier-note.md",
      kind: "replaced-by",
      from: "old.md",
      to: "moved-note.md",
    },
    {
      path: "wiki/systems/runbook.md",
      kind: "link",
      from: "../reference/old.md",
      to: "../research/moved-note.md",
    },
    {
      path: "wiki/systems/runbook.md",
      kind: "link",
      from: "../reference/old.md",
      to: "../research/moved-note.md",
    },
    {
      path: "wiki/systems/runbook.md",
      kind: "link",
      from: "../reference/old.md",
      to: "../research/moved-note.md",
    },
    {
      path: "wiki/systems/runbook.md",
      kind: "link",
      from: "../reference/old.md#details",
      to: "../research/moved-note.md#details",
    },
    {
      path: "wiki/systems/runbook.md",
      kind: "link",
      from: "../reference/old.md",
      to: "../research/moved-note.md",
    },
    {
      path: "wiki/systems/runbook.md",
      kind: "link",
      from: "../reference/old.md#details",
      to: "../research/moved-note.md#details",
    },
    {
      path: "startup.md",
      kind: "startup-route",
      from: "$HOME/code/wiki-personal/wiki/reference/old.md#details",
      to: "$HOME/code/wiki-personal/wiki/research/moved-note.md#details",
    },
  ]);
});

test("AC-06: note-name plan refuses collisions, empty titles, unrewritable links and cross-family shared names without changing files", () => {
  const collision = wikiFixture({
    "wiki/systems/first.md": [
      "---",
      "family: system",
      "tags: [vault-pilot]",
      'summary: "First."',
      "---",
      "",
      "# Same Title",
      "",
    ].join("\n"),
    "wiki/systems/second.md": [
      "---",
      "family: system",
      "tags: [vault-pilot]",
      'summary: "Second."',
      "---",
      "",
      "# Same Title",
      "",
    ].join("\n"),
  });
  const collisionBefore = fingerprint(collision);
  const collisionRes = rawWiki("note-name", "plan", "--wiki", collision);
  expect(collisionRes.exitCode).toBe(3);
  expect(collisionRes.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
  expect(collisionRes.repairAction).not.toBeNull();
  expect(fingerprint(collision)).toBe(collisionBefore);

  const crossFamilyShared = wikiFixture({
    "wiki/systems/shared-name.md": [
      "---",
      "family: system",
      "tags: [vault-pilot]",
      'summary: "System copy."',
      "---",
      "",
      "# Shared Name",
      "",
    ].join("\n"),
    "wiki/archive/shared-name.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Archived copy."',
      "---",
      "",
      "# Shared Name",
      "",
    ].join("\n"),
  });
  const crossBefore = fingerprint(crossFamilyShared);
  const crossRes = rawWiki("note-name", "plan", "--wiki", crossFamilyShared);
  expect(crossRes.exitCode).toBe(3);
  expect(crossRes.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
  expect(crossRes.repairAction).not.toBeNull();
  expect(fingerprint(crossFamilyShared)).toBe(crossBefore);

  const emptyTitle = wikiFixture({
    "wiki/research/study.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Non-ASCII title."',
      "---",
      "",
      "# 研究",
      "",
    ].join("\n"),
  });
  const emptyBefore = fingerprint(emptyTitle);
  const emptyRes = rawWiki("note-name", "plan", "--wiki", emptyTitle);
  expect(emptyRes.exitCode).toBe(3);
  expect(emptyRes.causeCode).toBe("DOMAIN_NOTE_NAME_TITLE_EMPTY");
  expect(emptyRes.repairAction).not.toBeNull();
  expect(fingerprint(emptyTitle)).toBe(emptyBefore);
  expect(existsSync(join(emptyTitle, "wiki/research/study.md"))).toBe(true);

  const unrewritable = wikiFixture({
    "wiki/reference/old.md": [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      'summary: "Moved note."',
      "---",
      "",
      "# Moved note",
      "",
    ].join("\n"),
    "wiki/systems/linker.md": [
      "---",
      "family: system",
      "tags: [vault-pilot]",
      'summary: "Raw HTML link."',
      "---",
      "",
      "# Linker",
      "",
      '<a href="../reference/old.md">Old note</a>',
      "",
    ].join("\n"),
  });
  const unrewritableBefore = fingerprint(unrewritable);
  const unrewritableRes = rawWiki("note-name", "plan", "--wiki", unrewritable);
  expect(unrewritableRes.exitCode).toBe(3);
  expect(unrewritableRes.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
  expect(unrewritableRes.repairAction).not.toBeNull();
  expect(unrewritableRes.message).toContain("wiki/systems/linker.md");
  expect(unrewritableRes.message).toContain("../reference/old.md");
  expect(fingerprint(unrewritable)).toBe(unrewritableBefore);
});
