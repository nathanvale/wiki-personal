import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseJson, readRecord, readString } from "./support/json.ts";
import { testFolder } from "./support/test-folder.ts";
import { fingerprint, root, wikiFixture } from "./support/wiki.ts";

test("note-name plan and apply refuse titles exceeding the 214-byte safe filename limit without touching files or leaving unfinished state", () => {
  for (const length of [220, 260]) {
    const longTitle = "z".repeat(length);
    const fixture = wikiFixture({
      "wiki/reference/short.md": [
        "---",
        "family: reference",
        `title: "${longTitle}"`,
        'created: "2026-05-01"',
        "tags: [vault-pilot]",
        'summary: "Oversized filename fixture."',
        "---",
        "",
        `# ${longTitle}`,
        "",
        "Body.",
        "",
      ].join("\n"),
    });
    const stateHome = testFolder("note-name-limit-state-");
    const before = fingerprint(fixture);

    for (const verb of ["plan", "apply"] as const) {
      const ran = Bun.spawnSync(
        [
          process.execPath,
          join(root, "src/cli.ts"),
          "note-name",
          verb,
          "--wiki",
          fixture,
          "--json",
        ],
        {
          cwd: root,
          env: { ...process.env, XDG_STATE_HOME: stateHome },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      expect(ran.exitCode).toBe(3);
      expect(ran.stderr.toString()).toBe("");
      const envelope = readRecord(
        parseJson(ran.stdout.toString(), "envelope"),
        "envelope",
      );
      const result = readRecord(envelope["result"], "envelope.result");
      expect(readString(result["causeCode"], "result.causeCode")).toBe(
        "DOMAIN_PRECONDITION_UNMET",
      );
      expect(readString(envelope["message"], "envelope.message")).toContain(
        "214",
      );
      expect(fingerprint(fixture)).toBe(before);
    }

    const reportRun = Bun.spawnSync(
      [process.execPath, join(root, "src/cli.ts"), "state", "report", "--json"],
      {
        cwd: root,
        env: { ...process.env, XDG_STATE_HOME: stateHome },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    expect(reportRun.exitCode).toBe(0);
    const reportEnvelope = readRecord(
      parseJson(reportRun.stdout.toString(), "state-report"),
      "state-report",
    );
    const reportResult = readRecord(
      reportEnvelope["result"],
      "state-report.result",
    );
    const reportData = readRecord(
      reportResult["data"],
      "state-report.result.data",
    );
    expect(reportData["unfinished"]).toEqual([]);
  }
});

test("note-name apply writes privacy-safe kernel diagnostics JSONL on completed and refused runs", () => {
  const secretTitle = "Private Diagnostic Verification Title";
  const fixture = wikiFixture({
    "wiki/reference/old-note.md": [
      "---",
      "family: reference",
      `title: "${secretTitle}"`,
      'created: "2026-05-01"',
      "tags: [vault-pilot]",
      'summary: "Diagnostics fixture."',
      "---",
      "",
      `# ${secretTitle}`,
      "",
      "Body.",
      "",
    ].join("\n"),
  });
  const stateHome = testFolder("note-name-diag-state-");

  const okRun = Bun.spawnSync(
    [
      process.execPath,
      join(root, "src/cli.ts"),
      "note-name",
      "apply",
      "--wiki",
      fixture,
      "--json",
    ],
    {
      cwd: root,
      env: { ...process.env, XDG_STATE_HOME: stateHome },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  expect(okRun.exitCode).toBe(0);

  const refusedRun = Bun.spawnSync(
    [
      process.execPath,
      join(root, "src/cli.ts"),
      "note-name",
      "apply",
      "--wiki",
      join(root, "package.json"),
      "--json",
    ],
    {
      cwd: root,
      env: { ...process.env, XDG_STATE_HOME: stateHome },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  expect(refusedRun.exitCode).toBe(3);

  const diagDir = join(
    stateHome,
    "my-agent-dojo",
    "wiki-personal",
    "diagnostics",
  );
  const files = readdirSync(diagDir)
    .filter((name) => name.endsWith(".jsonl"))
    .sort();
  expect(files).toHaveLength(2);

  const records = files.map((name) => {
    const raw = readFileSync(join(diagDir, name), "utf8");
    expect(raw).not.toContain(secretTitle);
    expect(raw).not.toContain("old-note.md");
    return readRecord(parseJson(raw.trim(), name), name);
  });
  const events = records
    .map((entry) => ({
      command: readString(entry["command"], "diag.command"),
      event: readString(entry["event"], "diag.event"),
    }))
    .sort((left, right) =>
      left.event < right.event ? -1 : left.event > right.event ? 1 : 0,
    );
  expect(events).toEqual([
    {
      command: "wiki-personal.note-name.apply",
      event: "note-name.apply.completed",
    },
    {
      command: "wiki-personal.note-name.apply",
      event: "note-name.apply.refused",
    },
  ]);
});
