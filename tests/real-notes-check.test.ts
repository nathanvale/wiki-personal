import { expect, test } from "bun:test";
import { runNoteCheck } from "./support/note-check.ts";
import { root } from "./support/wiki.ts";

test("the real wiki-personal repository passes note check with zero findings", () => {
  const { exitCode, envelope } = runNoteCheck(["--wiki", root]);
  expect(exitCode).toBe(0);
  expect(envelope.result.causeCode).toBe("SUCCESS_UNCHANGED");
  expect(envelope.result.data).toMatchObject({
    rumdlVersion: "0.3.5",
    configPath: ".rumdl.toml",
    budgetMilliseconds: 10_000,
    findingCount: 0,
    findings: [],
  });
});
