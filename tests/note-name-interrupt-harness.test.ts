import { expect, test } from "bun:test";
import { killApplyAtPausePoint } from "./support/note-name-interrupt.ts";
import { wikiFixture } from "./support/wiki.ts";

test("killApplyAtPausePoint rejects with pause point and child exit code when apply finishes without reaching the pause point", async () => {
  const fixture = wikiFixture({
    "wiki/reference/already-named.md": [
      "---",
      "family: reference",
      "tags: [vault-pilot]",
      'summary: "Note already at its canonical path."',
      "---",
      "",
      "# Already named",
      "",
      "Nothing to move.",
      "",
    ].join("\n"),
  });
  const stateHome = wikiFixture({});

  const failure = await killApplyAtPausePoint(fixture, stateHome, "stage").then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(failure).toBeInstanceOf(Error);
  if (!(failure instanceof Error)) return;
  expect(failure.message).toContain('"stage"');
  expect(failure.message).toContain("exitCode=0");
});
