import { expect, test } from "bun:test";
import { chmodSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { contractFor, runInProcess } from "agent-cli-kernel";
import { diagnosticsAddon } from "agent-cli-kernel/addons/diagnostics";
import { programsAddon } from "agent-cli-kernel/addons/programs";
import { stateAddon } from "agent-cli-kernel/addons/state";
import { stateReportIdentity, usePathParser } from "agent-wiki-core/commands";
import { commandsFor } from "../src/commands.ts";
import { wikiCauses } from "../src/shared/causes.ts";
import { parseJson, readRecord, readString } from "./support/json.ts";
import { testFolder } from "./support/test-folder.ts";
import { fingerprint, root, wikiFixture } from "./support/wiki.ts";

function runCliJson(stateHome: string, args: readonly string[]) {
  const ran = Bun.spawnSync(
    [process.execPath, join(root, "src/cli.ts"), ...args, "--json"],
    {
      cwd: root,
      env: { ...process.env, XDG_STATE_HOME: stateHome },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const envelope = readRecord(
    parseJson(ran.stdout.toString(), "envelope"),
    "envelope",
  );
  const result = readRecord(envelope["result"], "envelope.result");
  return {
    exitCode: ran.exitCode,
    stderr: ran.stderr.toString(),
    message: readString(envelope["message"], "envelope.message"),
    causeCode: readString(result["causeCode"], "result.causeCode"),
    data: result["data"],
  };
}

function readDiagnosticRecords(stateHome: string): {
  readonly rawTexts: readonly string[];
  readonly records: readonly Record<string, unknown>[];
} {
  const diagDir = join(
    stateHome,
    "my-agent-dojo",
    "wiki-personal",
    "diagnostics",
  );
  const files = readdirSync(diagDir)
    .filter((name) => name.endsWith(".jsonl"))
    .sort();
  const rawTexts: string[] = [];
  const records: Record<string, unknown>[] = [];
  for (const name of files) {
    const raw = readFileSync(join(diagDir, name), "utf8");
    rawTexts.push(raw);
    for (const line of raw.trim().split("\n").filter(Boolean)) {
      records.push(readRecord(parseJson(line, name), name));
    }
  }
  return { rawTexts, records };
}

function leakedCanaries(
  texts: readonly string[],
  canaries: readonly string[],
): string[] {
  const combined = texts.join("\n").toLowerCase();
  return canaries.filter((canary) => combined.includes(canary.toLowerCase()));
}

function noteWithTitle(title: string, family = "reference"): string {
  return [
    "---",
    `family: ${family}`,
    `title: "${title}"`,
    'created: "2026-05-01"',
    "tags: [vault-pilot]",
    'summary: "Fixture note for note-name checks."',
    "---",
    "",
    `# ${title}`,
    "",
    "Body.",
    "",
  ].join("\n");
}

test("note-name plan and apply enforce exact 214/215-byte limit, dated-title overhead, and collision precedence", () => {
  const exactLimitTitle = "a".repeat(211);
  const exactFixture = wikiFixture({
    "wiki/reference/short.md": noteWithTitle(exactLimitTitle),
  });
  const exactState = testFolder("note-name-214-state-");
  expect(
    runCliJson(exactState, ["note-name", "plan", "--wiki", exactFixture])
      .exitCode,
  ).toBe(0);
  expect(
    runCliJson(exactState, ["note-name", "apply", "--wiki", exactFixture])
      .exitCode,
  ).toBe(0);

  const overLimitTitle = "z".repeat(212);
  const overFixture = wikiFixture({
    "wiki/reference/short.md": noteWithTitle(overLimitTitle),
  });
  const overState = testFolder("note-name-215-state-");
  const before = fingerprint(overFixture);
  for (const verb of ["plan", "apply"] as const) {
    const res = runCliJson(overState, [
      "note-name",
      verb,
      "--wiki",
      overFixture,
    ]);
    expect(res.exitCode).toBe(3);
    expect(res.stderr).toBe("");
    expect(res.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
    expect(res.message).toContain("wiki/reference/short.md");
    expect(res.message).toContain("215 UTF-8 bytes");
    expect(res.message).toContain("214");
    expect(res.message).toContain("Repair:");
    expect(fingerprint(overFixture)).toBe(before);
  }
  const report = runCliJson(overState, ["state", "report"]);
  expect(report.exitCode).toBe(0);
  expect(readRecord(report.data, "report.data")["unfinished"]).toEqual([]);

  const datedFixture = wikiFixture({
    "wiki/reference/2026-05-01-short.md": noteWithTitle("d".repeat(201)),
  });
  const rawTable = readRecord(
    parseJson(readFileSync(join(root, "family-table.json"), "utf8"), "table"),
    "table",
  );
  writeFileSync(
    join(datedFixture, "family-table.json"),
    JSON.stringify({ ...rawTable, noteNames: "dated-title" }, null, 2),
  );
  const datedRes = runCliJson(overState, [
    "note-name",
    "plan",
    "--wiki",
    datedFixture,
  ]);
  expect(datedRes.exitCode).toBe(3);
  expect(datedRes.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
  expect(datedRes.message).toContain("215 UTF-8 bytes");

  const collisionFixture = wikiFixture({
    "wiki/reference/one.md": noteWithTitle("c".repeat(220)),
    "wiki/reference/two.md": noteWithTitle("c".repeat(220)),
  });
  const collisionRes = runCliJson(overState, [
    "note-name",
    "plan",
    "--wiki",
    collisionFixture,
  ]);
  expect(collisionRes.exitCode).toBe(3);
  expect(collisionRes.causeCode).toBe("DOMAIN_PRECONDITION_UNMET");
});

test("note-name apply writes privacy-safe diagnostics with level and facts across completed, refused, and unconfirmed runs", () => {
  const secretTitle = "Private Diagnostic Verification Title";
  const secretSlug = "private-diagnostic-verification-title.md";
  const fixture = wikiFixture({
    "wiki/reference/old-note.md": noteWithTitle(secretTitle),
  });
  const stateHome = testFolder("note-name-diag-state-");

  expect(
    runCliJson(stateHome, ["note-name", "apply", "--wiki", fixture]).exitCode,
  ).toBe(0);
  expect(
    runCliJson(stateHome, [
      "note-name",
      "apply",
      "--wiki",
      join(root, "package.json"),
    ]).exitCode,
  ).toBe(3);

  const oversizedFixture = wikiFixture({
    "wiki/reference/oversized.md": noteWithTitle("q".repeat(220)),
  });
  expect(
    runCliJson(stateHome, ["note-name", "apply", "--wiki", oversizedFixture])
      .exitCode,
  ).toBe(3);

  const unconfirmedFixture = wikiFixture({
    "wiki/reference/move-me.md": noteWithTitle("Unconfirmed Target", "system"),
    "wiki/systems/.gitkeep": "",
  });
  const systemsDir = join(unconfirmedFixture, "wiki/systems");
  chmodSync(systemsDir, 0o555);
  const unconfirmedRes = (() => {
    try {
      return runCliJson(stateHome, [
        "note-name",
        "apply",
        "--wiki",
        unconfirmedFixture,
      ]);
    } finally {
      chmodSync(systemsDir, 0o755);
    }
  })();
  expect(unconfirmedRes.causeCode).toBe("DOMAIN_NOTE_NAME_APPLY_UNCONFIRMED");

  const { rawTexts, records } = readDiagnosticRecords(stateHome);
  const canaries = [
    secretTitle,
    secretSlug,
    "old-note.md",
    "move-me.md",
    "oversized.md",
    fixture,
    root,
    "package.json",
  ];
  expect(leakedCanaries([`synthetic ${secretSlug}`], canaries)).toContain(
    secretSlug,
  );
  expect(leakedCanaries(rawTexts, canaries)).toEqual([]);

  const summarized = records
    .map((entry) => ({
      command: readString(entry["command"], "diag.command"),
      level: readString(entry["level"], "diag.level"),
      event: readString(entry["event"], "diag.event"),
      facts: readRecord(entry["facts"], "diag.facts"),
    }))
    .sort((left, right) => {
      const leftReason =
        typeof left.facts["reason"] === "string" ? left.facts["reason"] : "";
      const rightReason =
        typeof right.facts["reason"] === "string" ? right.facts["reason"] : "";
      const keyLeft = `${left.event}:${leftReason}`;
      const keyRight = `${right.event}:${rightReason}`;
      return keyLeft < keyRight ? -1 : keyLeft > keyRight ? 1 : 0;
    });
  expect(summarized).toEqual([
    {
      command: "wiki-personal.note-name.apply",
      level: "info",
      event: "note-name.apply.completed",
      facts: {
        command: "note-name apply",
        outcome: "completed",
        causeCode: "SUCCESS_COMPLETED",
        moves: 1,
        rewrites: 0,
        changeCount: 1,
      },
    },
    {
      command: "wiki-personal.note-name.apply",
      level: "info",
      event: "note-name.apply.refused",
      facts: {
        command: "note-name apply",
        outcome: "refused",
        causeCode: "DOMAIN_PRECONDITION_UNMET",
        reason: "plan",
      },
    },
    {
      command: "wiki-personal.note-name.apply",
      level: "info",
      event: "note-name.apply.refused",
      facts: {
        command: "note-name apply",
        outcome: "refused",
        causeCode: "DOMAIN_PRECONDITION_UNMET",
        reason: "wiki-root",
      },
    },
    {
      command: "wiki-personal.note-name.apply",
      level: "error",
      event: "note-name.apply.unconfirmed",
      facts: {
        command: "note-name apply",
        outcome: "unconfirmed",
        causeCode: "DOMAIN_NOTE_NAME_APPLY_UNCONFIRMED",
        transactionState: "unknown",
        putBack: true,
        moves: 1,
        rewrites: 0,
      },
    },
  ]);
});

test("note-name apply records safe errorKind without leaking error message or custom name on unexpected throws", async () => {
  const customFault = new Error("secret-error-payload-beta");
  customFault.name = "SecretCustomFault";
  const cases = [
    {
      thrown: new Error("secret-error-payload-alpha"),
      expectedKind: "Error",
    },
    {
      thrown: customFault,
      expectedKind: "custom-error",
    },
  ] as const;

  for (const item of cases) {
    const stateHome = testFolder("note-name-throw-diag-");
    const fixture = wikiFixture({
      "wiki/reference/throw-src.md": noteWithTitle("Throw Target"),
    });
    const baseState = stateAddon({
      root: join(stateHome, "state"),
      report: stateReportIdentity("wiki-personal"),
    });
    const failingState: typeof baseState = {
      ...baseState,
      transaction: () => Promise.reject(item.thrown),
    };
    const contract = contractFor({
      cli: "wiki-personal",
      commands: commandsFor(failingState),
      causes: wikiCauses,
      state: failingState.descriptor,
      installedAddons: ["state", "programs", "diagnostics"],
    });
    usePathParser(contract.boundary.path);
    const run = runInProcess(contract, {
      addons: {
        programs: programsAddon(),
        diagnostics: diagnosticsAddon({
          cli: "wiki-personal",
          environment: { ...process.env, XDG_STATE_HOME: stateHome },
          argv: [],
        }),
      },
    });
    const res = await run(["note-name", "apply", "--wiki", fixture]);
    expect(res).toMatchObject({ kind: "envelope", exitCode: 1 });

    const { rawTexts, records } = readDiagnosticRecords(stateHome);
    expect(
      leakedCanaries(rawTexts, [
        "secret-error-payload-alpha",
        "secret-error-payload-beta",
        "SecretCustomFault",
        "Throw Target",
        "throw-src.md",
      ]),
    ).toEqual([]);
    expect(records).toHaveLength(1);
    const first = records[0];
    if (first === undefined) throw new Error("expected one diagnostic record");
    expect(readString(first["command"], "diag.command")).toBe(
      "wiki-personal.note-name.apply",
    );
    expect(readString(first["level"], "diag.level")).toBe("error");
    expect(readString(first["event"], "diag.event")).toBe(
      "note-name.apply.failed",
    );
    expect(readRecord(first["facts"], "diag.facts")).toEqual({
      command: "note-name apply",
      outcome: "failed",
      causeCode: "INTERNAL_RESULT_UNKNOWN",
      errorKind: item.expectedKind,
    });
  }
});
