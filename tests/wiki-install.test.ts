import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { root } from "./support/wiki.ts";

const installedCore = join(root, "node_modules", "agent-wiki-core");

test("the installed wiki core and pointer skill pass the consumer guard", async () => {
  expect(
    existsSync(installedCore)
      ? []
      : [
          "node_modules/agent-wiki-core is missing. Repair: run bun install --frozen-lockfile.",
        ],
  ).toEqual([]);
  const { installFindings } = await import("agent-wiki-core/consumer-guard");
  const findings = installFindings(root);
  expect(
    findings.map(
      (finding) =>
        `${finding.kind} (${finding.path}): ${finding.detail} Repair: ${finding.repair}`,
    ),
  ).toEqual([]);
});
