import { expect, test } from "bun:test";
import { wiki, wikiFixture } from "./support/wiki.ts";

test("F1: filing plan rebases relative Markdown links in carried sections while leaving URLs, schemes and anchors intact", () => {
  const folder = wikiFixture({
    "wiki/inbox/morgan.md": [
      "---",
      'title: "Morgan"',
      "type: person",
      "status: active",
      "updated: 2026-08-06",
      'summary: "Invented neighbour."',
      "person_id: person_morgan",
      "sources:",
      "  - qmd://vault/context/people/morgan.md",
      "---",
      "",
      "# Morgan",
      "",
      "## Relationship Profile",
      "",
      "### Relationship",
      "",
      "See [sibling](other.md), [web](https://example.com/a), [anchor](#top) and [qmd](qmd://vault/x).",
      "",
      "## Nathan told us",
      "",
      "- Referenced [old note](../../my-second-brain-vault-spike/people/ref.md).",
      "",
      "## Open Questions",
      "",
      "- Check [draft](../notes/q.md#open).",
      "",
      "## Provenance",
      "",
      "Promoted on 2026-09-30 from the [historical person note](../../my-second-brain-vault-spike/people/morgan.md) for the People dashboard.",
      "",
    ].join("\n"),
  });

  const { exitCode, envelope } = wiki(
    "filing",
    "plan",
    "--wiki",
    folder,
    "--record",
    "wiki/inbox/morgan.md",
    "--family",
    "person",
    "--title",
    "Morgan Reid",
  );

  expect(exitCode).toBe(0);
  const recordText = String(envelope.result.data["record"]);
  expect(recordText).toContain(
    "See [sibling](../../../my-second-brain-playground/people/other.md), [web](https://example.com/a), [anchor](#top) and [qmd](qmd://vault/x).",
  );
  expect(recordText).toContain(
    "[old note](../../../my-second-brain-vault-spike/people/ref.md)",
  );
  expect(recordText).toContain(
    "[draft](../../../my-second-brain-playground/notes/q.md#open)",
  );
  expect(recordText).toContain(
    "[historical person note](../../../my-second-brain-vault-spike/people/morgan.md)",
  );
  expect(recordText).not.toContain("](../../my-second-brain-vault-spike/");
});
