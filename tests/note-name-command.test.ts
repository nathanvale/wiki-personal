import { expect, test } from "bun:test";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import {
  readNullableString,
  readNumber,
  readObjectArray,
  readRecord,
  readString,
} from "./support/json.ts";
import { runNoteCheck } from "./support/note-check.ts";
import {
  envelopeData,
  fingerprint,
  researchRequiredBody,
  root,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

function rawWiki(...args: string[]): {
  readonly exitCode: number;
  readonly causeCode: string;
  readonly outcome: string;
  readonly repairAction: string | null;
  readonly message: string;
  readonly data: Record<string, unknown> | null;
} {
  const stateHome = wikiFixture({});
  const run = Bun.spawnSync(["bun", "src/cli.ts", ...args, "--json"], {
    cwd: root,
    env: {
      ...process.env,
      XDG_STATE_HOME: stateHome,
    },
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
      "variant: engineering",
      'summary: "A note that moves from reference to research."',
      "---",
      "",
      "# Moved note",
      "",
      ...researchRequiredBody,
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
      'created: "2026-09-09"',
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
      'created: "2026-09-09"',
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
      "variant: engineering",
      'summary: "Earlier research note."',
      "---",
      "",
      "# Earlier note",
      "",
      ...researchRequiredBody,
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

test("AC-05: note-name plan and apply move the note, rewrite all link forms, routes and replaced_by, and are idempotent", () => {
  const control = wikiFixture(ac05FixtureFiles());
  renameSync(
    join(control, "wiki/reference/old.md"),
    join(control, "wiki/research/moved-note.md"),
  );
  const brokenCheck = runNoteCheck(["--wiki", control]);
  expect(brokenCheck.exitCode).toBe(3);
  expect(brokenCheck.envelope.result.causeCode).toBe(
    "DOMAIN_NOTES_BROKEN_LINKS",
  );

  const fixture = wikiFixture(ac05FixtureFiles());
  const before = fingerprint(fixture);

  const planned = rawWiki("note-name", "plan", "--wiki", fixture);
  expect(planned.exitCode).toBe(0);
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
  expect(rewrites.filter((r) => r.kind === "startup-route")).toHaveLength(1);
  expect(rewrites.filter((r) => r.kind === "replaced-by")).toHaveLength(1);
  expect(
    rewrites.filter(
      (r) => r.kind === "link" && r.path === "wiki/systems/runbook.md",
    ),
  ).toHaveLength(6);
  expect(
    rewrites.filter(
      (r) => r.kind === "link" && r.path === "wiki/reference/old.md",
    ),
  ).toHaveLength(6);

  const applied = rawWiki("note-name", "apply", "--wiki", fixture);
  expect(applied.exitCode).toBe(0);
  expect(applied.causeCode).toBe("SUCCESS_COMPLETED");
  expect(existsSync(join(fixture, "wiki/reference/old.md"))).toBe(false);
  expect(existsSync(join(fixture, "wiki/research/moved-note.md"))).toBe(true);

  const notesAfter = runNoteCheck(["--wiki", fixture]);
  expect(notesAfter.exitCode).toBe(0);
  expect(
    envelopeData(wiki("family", "check", "--wiki", fixture).envelope)[
      "findings"
    ],
  ).toEqual([]);

  const startupAfter = readFileSync(join(fixture, "startup.md"), "utf8");
  expect(startupAfter).toContain(
    "$HOME/code/wiki-personal/wiki/research/moved-note.md#details",
  );

  const runbookAfter = readFileSync(
    join(fixture, "wiki/systems/runbook.md"),
    "utf8",
  );
  expect(runbookAfter).toContain("[old](../research/moved-note.md)");
  expect(runbookAfter).toContain("[old](<../research/moved-note.md>)");
  expect(runbookAfter).toContain(
    '[old](../research/moved-note.md "Old title")',
  );
  expect(runbookAfter).toContain("[old](../research/moved-note.md#details)");
  expect(runbookAfter).toContain("![old-img](../research/moved-note.md)");
  expect(runbookAfter).toContain(
    "[old-ref]: ../research/moved-note.md#details",
  );
  expect(runbookAfter).toContain("`[keep](../reference/old.md)`");

  const movedAfter = readFileSync(
    join(fixture, "wiki/research/moved-note.md"),
    "utf8",
  );
  expect(movedAfter).toContain("[peer](../reference/peer-note.md)");
  expect(movedAfter).toContain("[peer](<../reference/peer-note.md>)");
  expect(movedAfter).toContain(
    '[peer](../reference/peer-note.md "Peer title")',
  );
  expect(movedAfter).toContain(
    "[peer](../reference/peer-note.md#peer-section)",
  );
  expect(movedAfter).toContain("![chart](../reference/chart.png)");
  expect(movedAfter).toContain(
    '[peer-ref]: ../reference/peer-note.md "Peer ref title"',
  );
  expect(movedAfter).toContain("`[ignore](./peer-note.md)`");
  expect(movedAfter).toContain("<!-- [ignore](./peer-note.md) -->");
  expect(movedAfter).toContain("[fence](./peer-note.md)");

  const secondApply = rawWiki("note-name", "apply", "--wiki", fixture);
  expect(secondApply.exitCode).toBe(0);
  expect(readNumber(secondApply.data?.["changeCount"], "changeCount")).toBe(0);
});

test("AC-06: note-name plan and apply refuse collisions, empty titles, unrewritable links and cross-family shared names without changing files", () => {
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
  for (const verb of ["plan", "apply"] as const) {
    const res = rawWiki("note-name", verb, "--wiki", collision);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
    expect(res.repairAction).not.toBeNull();
    expect(fingerprint(collision)).toBe(collisionBefore);
  }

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
  for (const verb of ["plan", "apply"] as const) {
    const res = rawWiki("note-name", verb, "--wiki", crossFamilyShared);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_COLLISION");
    expect(res.repairAction).not.toBeNull();
    expect(fingerprint(crossFamilyShared)).toBe(crossBefore);
  }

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
  for (const verb of ["plan", "apply", "apply"] as const) {
    const res = rawWiki("note-name", verb, "--wiki", emptyTitle);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_TITLE_EMPTY");
    expect(res.repairAction).not.toBeNull();
    expect(fingerprint(emptyTitle)).toBe(emptyBefore);
    expect(existsSync(join(emptyTitle, "wiki/research/study.md"))).toBe(true);
  }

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
  for (const verb of ["plan", "apply"] as const) {
    const res = rawWiki("note-name", verb, "--wiki", unrewritable);
    expect(res.exitCode).toBe(3);
    expect(res.causeCode).toBe("DOMAIN_NOTE_NAME_LINK_UNREWRITABLE");
    expect(res.repairAction).not.toBeNull();
    expect(res.message).toContain("wiki/systems/linker.md");
    expect(res.message).toContain("../reference/old.md");
    expect(fingerprint(unrewritable)).toBe(unrewritableBefore);
  }
});

test("note-name plan honours table noteNames and rewrites replaced_by targeting any filed family", () => {
  const baseTable = readRecord(
    JSON.parse(readFileSync(join(root, "family-table.json"), "utf8")),
    "family-table.json",
  );
  const datedTable = JSON.stringify(
    { ...baseTable, noteNames: "dated-title" },
    null,
    2,
  );
  const folder = wikiFixture({
    "family-table.json": datedTable,
    "wiki/research/2026-01-10-old-study.md": [
      "---",
      "family: research",
      'title: "Old Study"',
      'created: "2026-01-10"',
      'replaced_by: "old-project.md"',
      "tags: [vault-pilot]",
      'summary: "Superseded research note."',
      "---",
      "",
      "# Old Study",
      "",
    ].join("\n"),
    "wiki/projects/old-project.md": [
      "---",
      "family: project",
      'title: "New Project"',
      'created: "2026-02-01"',
      "tags: [vault-pilot]",
      'summary: "Project that replaces the research note."',
      "---",
      "",
      "# New Project",
      "",
      "## Purpose",
      "",
      "Carry the decision forward.",
      "",
      "## Plan",
      "",
      "Ship it.",
      "",
      "## Evidence",
      "",
      "See [study](../research/2026-01-10-old-study.md).",
      "",
    ].join("\n"),
  });

  const plan = wiki("note-name", "plan", "--wiki", folder);
  expect(plan.exitCode).toBe(0);
  const data = envelopeData(plan.envelope);
  const moves = readObjectArray(data["moves"], "data.moves", (item, path) => ({
    from: readString(item["from"], `${path}.from`),
    to: readString(item["to"], `${path}.to`),
  }));
  const rewrites = readObjectArray(
    data["rewrites"],
    "data.rewrites",
    (item, path) => ({
      path: readString(item["path"], `${path}.path`),
      kind: readString(item["kind"], `${path}.kind`),
      from: readString(item["from"], `${path}.from`),
      to: readString(item["to"], `${path}.to`),
    }),
  );

  expect(moves).toEqual([
    {
      from: "wiki/projects/old-project.md",
      to: "wiki/projects/new-project.md",
    },
  ]);
  expect(rewrites).toEqual([
    {
      path: "wiki/research/2026-01-10-old-study.md",
      kind: "replaced-by",
      from: "old-project.md",
      to: "new-project.md",
    },
  ]);
});
