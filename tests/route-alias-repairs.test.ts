import { expect, setDefaultTimeout, test } from "bun:test";
import { symlinkSync } from "node:fs";
import { join } from "node:path";
import {
  parseJson,
  readNullableString,
  readObject,
  readString,
} from "./support/json.ts";
import { testFolder } from "./support/test-folder.ts";
import { root, wikiFixture } from "./support/wiki.ts";

setDefaultTimeout(30_000);

const cliPath = join(root, "src/cli.ts");

function runCli(
  argv: readonly string[],
  extraEnv: Readonly<Record<string, string | undefined>> = {},
): {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
} {
  const ran = Bun.spawnSync([process.execPath, cliPath, ...argv], {
    cwd: root,
    env: {
      ...process.env,
      XDG_STATE_HOME: testFolder("route-alias-repair-state-"),
      ...extraEnv,
    },
    stdout: "pipe",
    stderr: "pipe",
    timeout: 20_000,
  });
  return {
    exitCode: ran.exitCode,
    stdout: ran.stdout.toString(),
    stderr: ran.stderr.toString(),
  };
}

function readRefusalRepairFields(stdout: string): {
  readonly message: string;
  readonly repairAction: string | null;
  readonly nextText: string;
} {
  return readObject(parseJson(stdout, "envelope"), "envelope", (envelope) => {
    const result = readObject(
      envelope["result"],
      "envelope.result",
      (record, path) => ({
        repairAction: readNullableString(
          record["repairAction"],
          `${path}.repairAction`,
        ),
        next: readObject(record["next"], `${path}.next`, (next, nextPath) => ({
          text: readString(next["text"], `${nextPath}.text`),
        })),
      }),
    );
    return {
      message: readString(envelope["message"], "envelope.message"),
      repairAction: result.repairAction,
      nextText: result.next.text,
    };
  });
}

test("repair text on contact check, contacts check, note check and notes check names the route that ran", () => {
  const wikiRoot = wikiFixture({
    "wiki/people/ada-lovelace.md": "# Ada\n",
  });
  const missingGog = join(testFolder("no-gog-"), "no-such-gog");

  const contactRoutes: readonly (readonly [
    readonly [string, string],
    string,
    string,
  ])[] = [
    [["contact", "check"], "contact check", "contacts check"],
    [["contacts", "check"], "contacts check", "contact check"],
  ];

  for (const [route, expectedRoute, otherRoute] of contactRoutes) {
    const ran = runCli([...route, "--wiki", wikiRoot, "--json"], {
      WIKI_GOG_PATH: missingGog,
    });
    expect(ran.exitCode).toBe(3);
    const fields = readRefusalRepairFields(ran.stdout);
    expect(fields.message).toContain(`then run ${expectedRoute} again.`);
    expect(fields.message).not.toContain(`then run ${otherRoute} again.`);
    expect(fields.repairAction).toContain(`then run ${expectedRoute} again.`);
    expect(fields.repairAction).not.toContain(`then run ${otherRoute} again.`);
    expect(fields.nextText).toContain(`then run ${expectedRoute} again.`);
    expect(fields.nextText).not.toContain(`then run ${otherRoute} again.`);
  }

  const symlinkWiki = wikiFixture({
    "wiki/people/ada-lovelace.md": "# Ada\n",
  });
  const linkedTemplatesTarget = testFolder("linked-templates-");
  symlinkSync(linkedTemplatesTarget, join(symlinkWiki, "templates"));

  const noteRoutes: readonly (readonly [
    readonly [string, string],
    string,
    string,
  ])[] = [
    [["note", "check"], "note check", "notes check"],
    [["notes", "check"], "notes check", "note check"],
  ];

  for (const [route, expectedRoute, otherRoute] of noteRoutes) {
    const envRefusal = runCli([...route, "--wiki", wikiRoot, "--json"], {
      WIKI_NOTES_CHECK_BUDGET_MS: "0",
    });
    expect(envRefusal.exitCode).toBe(3);
    const envFields = readRefusalRepairFields(envRefusal.stdout);
    expect(envFields.message).toContain(`then run ${expectedRoute} again.`);
    expect(envFields.message).not.toContain(`then run ${otherRoute} again.`);
    expect(envFields.repairAction).toContain(
      `then run ${expectedRoute} again.`,
    );
    expect(envFields.repairAction).not.toContain(
      `then run ${otherRoute} again.`,
    );
    expect(envFields.nextText).toContain(`then run ${expectedRoute} again.`);
    expect(envFields.nextText).not.toContain(`then run ${otherRoute} again.`);

    const symlinkRefusal = runCli([...route, "--wiki", symlinkWiki, "--json"]);
    expect(symlinkRefusal.exitCode).toBe(3);
    const symlinkFields = readRefusalRepairFields(symlinkRefusal.stdout);
    expect(symlinkFields.message).toContain(`then run ${expectedRoute} again.`);
    expect(symlinkFields.message).not.toContain(
      `then run ${otherRoute} again.`,
    );
  }
});
