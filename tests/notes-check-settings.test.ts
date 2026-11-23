import { expect, test } from "bun:test";
import { chmodSync } from "node:fs";
import { join } from "node:path";
import { markdownTargets } from "../src/wiki/markdown-files.ts";
import {
  cleanTargetNote,
  makeFakeRumdl,
  runNotesCheck,
} from "./support/notes-check.ts";
import { wikiFixture } from "./support/wiki.ts";

test("refuses malformed or unreadable rumdl settings files through notes check with DOMAIN_NOTES_LINTER_FAILED and the reason", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
    "wiki/inbox/draft.md": cleanTargetNote,
    "broken.toml": "[global\nexclude = [\n",
    "unreadable.toml": '[global]\nexclude = ["**/wiki/inbox/**"]\n',
  });
  const passingRumdl = makeFakeRumdl(`
if [ "$1" = "--version" ]; then
  echo "rumdl 0.3.5"
  exit 0
fi
printf '[]\\n'
exit 0
`);

  const malformedRun = runNotesCheck(["--wiki", folder], {
    WIKI_RUMDL_PATH: passingRumdl,
    WIKI_RUMDL_CONFIG_PATH: join(folder, "broken.toml"),
  });
  expect(malformedRun.exitCode).toBe(3);
  expect(malformedRun.envelope.result.outcome).toBe("refused");
  expect(malformedRun.envelope.result.causeCode).toBe(
    "DOMAIN_NOTES_LINTER_FAILED",
  );
  expect(malformedRun.envelope.message).toContain(
    "Could not parse rumdl settings file",
  );
  expect(malformedRun.envelope.message).toContain("TOML");
  expect(malformedRun.envelope.message).toContain("Repair:");
  expect(malformedRun.envelope.result.repairAction).toContain(".rumdl.toml");

  const unreadablePath = join(folder, "unreadable.toml");
  chmodSync(unreadablePath, 0o000);
  try {
    const unreadableRun = runNotesCheck(["--wiki", folder], {
      WIKI_RUMDL_PATH: passingRumdl,
      WIKI_RUMDL_CONFIG_PATH: unreadablePath,
    });
    expect(unreadableRun.exitCode).toBe(3);
    expect(unreadableRun.envelope.result.outcome).toBe("refused");
    expect(unreadableRun.envelope.result.causeCode).toBe(
      "DOMAIN_NOTES_LINTER_FAILED",
    );
    expect(unreadableRun.envelope.message).toContain(
      "Could not read rumdl settings file",
    );
    expect(unreadableRun.envelope.message).toContain("EACCES");
    expect(unreadableRun.envelope.message).toContain("Repair:");
    expect(unreadableRun.envelope.result.repairAction).toContain(".rumdl.toml");
  } finally {
    chmodSync(unreadablePath, 0o644);
  }
});

test("treats a missing optional settings file as no exclusions while reporting read and parse errors with their reason", () => {
  const folder = wikiFixture({
    "wiki/people/ada-lovelace.md": cleanTargetNote,
    "wiki/inbox/draft.md": cleanTargetNote,
    "broken.toml": "[global\nexclude = [\n",
  });
  const omitted = markdownTargets(folder);
  expect(omitted).toMatchObject({ ok: true, filesChecked: 2 });

  const missing = markdownTargets(folder, join(folder, "does-not-exist.toml"));
  expect(missing).toMatchObject({ ok: true, filesChecked: 2 });

  const malformed = markdownTargets(folder, join(folder, "broken.toml"));
  expect(malformed).toMatchObject({ ok: false });
  if (!malformed.ok) {
    expect(malformed.reason).toContain("Could not parse rumdl settings file");
    expect(malformed.reason).toContain("TOML");
  }
});
