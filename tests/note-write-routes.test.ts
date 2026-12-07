import { expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { testFolder } from "./support/test-folder.ts";
import { readEnvelope, root, wikiFixture } from "./support/wiki.ts";

function runWithState(stateHome: string, ...args: string[]) {
  const ran = Bun.spawnSync(["bun", "src/cli.ts", ...args, "--json"], {
    cwd: root,
    env: { ...process.env, XDG_STATE_HOME: stateHome },
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: ran.exitCode,
    stderr: ran.stderr.toString(),
    envelope: readEnvelope(ran.stdout.toString()),
  };
}

test("note create creates a valid family note and passes family check and note check", () => {
  const stateHome = testFolder("note-create-state-");
  const fixture = wikiFixture({ "wiki/.gitkeep": "" });

  const created = runWithState(
    stateHome,
    "note",
    "create",
    "--wiki",
    fixture,
    "--family",
    "reference",
    "--title",
    "Bass Tuning Guide",
  );
  expect({ exitCode: created.exitCode, stderr: created.stderr }).toEqual({
    exitCode: 0,
    stderr: "",
  });

  const targetPath = join(fixture, "wiki/reference/bass-tuning-guide.md");
  expect(existsSync(targetPath)).toBe(true);
  const rendered = readFileSync(targetPath, "utf8");
  expect(rendered).toContain("family: reference");
  expect(rendered).toContain('title: "Bass Tuning Guide"');

  writeFileSync(
    targetPath,
    rendered.replace(
      'summary: ""',
      'summary: "Standard four-string bass tuning reference."',
    ) + "\nStandard four-string bass tuning is E-A-D-G.\n",
  );

  const familyCheck = runWithState(
    stateHome,
    "family",
    "check",
    "--wiki",
    fixture,
  );
  expect(familyCheck.exitCode).toBe(0);
  expect(familyCheck.envelope.result.data?.["findings"]).toEqual([]);

  const noteCheck = runWithState(stateHome, "note", "check", "--wiki", fixture);
  expect(noteCheck.exitCode).toBe(0);
});

test("note file files an unfiled inbox note into its family folder and passes family check and note check", () => {
  const stateHome = testFolder("note-file-state-");
  const fixture = wikiFixture({
    "wiki/inbox/Buy a Precision Bass.md": [
      "---",
      'title: "Buy a Precision Bass"',
      'summary: "Choose a beginner Fender Precision Bass."',
      "---",
      "",
      "# Buy a Precision Bass",
      "",
      "## Purpose",
      "",
      "Pick a reliable first bass guitar.",
      "",
      "## Plan",
      "",
      "Compare local Australian retailers and warranty terms.",
      "",
      "## Evidence",
      "",
      "- [Amazon AU listing](https://www.amazon.com.au/dp/B0CSLZXWNG)",
      "",
    ].join("\n"),
  });

  const filed = runWithState(
    stateHome,
    "note",
    "file",
    "--wiki",
    fixture,
    "--record",
    "wiki/inbox/Buy a Precision Bass.md",
    "--family",
    "project",
  );
  expect({ exitCode: filed.exitCode, stderr: filed.stderr }).toEqual({
    exitCode: 0,
    stderr: "",
  });

  expect(existsSync(join(fixture, "wiki/inbox/Buy a Precision Bass.md"))).toBe(
    false,
  );
  const filedPath = join(fixture, "wiki/projects/buy-a-precision-bass.md");
  expect(existsSync(filedPath)).toBe(true);
  const contents = readFileSync(filedPath, "utf8");
  expect(contents).toContain("family: project");

  const familyCheck = runWithState(
    stateHome,
    "family",
    "check",
    "--wiki",
    fixture,
  );
  expect(familyCheck.exitCode).toBe(0);
  expect(familyCheck.envelope.result.data?.["findings"]).toEqual([]);

  const noteCheck = runWithState(stateHome, "note", "check", "--wiki", fixture);
  expect(noteCheck.exitCode).toBe(0);
});

test("state report runs cleanly on a fresh state folder", () => {
  const stateHome = testFolder("state-report-state-");
  const reported = runWithState(stateHome, "state", "report");
  expect({ exitCode: reported.exitCode, stderr: reported.stderr }).toEqual({
    exitCode: 0,
    stderr: "",
  });
  expect(reported.envelope.result.outcome).toBe("success");
});
