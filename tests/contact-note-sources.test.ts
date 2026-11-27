import { expect, test } from "bun:test";
import { contactSourcesOf } from "../src/shared/contact-note-sources.ts";
import { parseNote } from "agent-wiki-core/shared/markdown-files";

test("contactSourcesOf derives contact_sources and Google contact handles from the parsed header fields of a note", () => {
  const note = parseNote(
    "wiki/people/ada-lovelace.md",
    [
      "---",
      'title: "Ada Lovelace"',
      "family: person",
      'contact_sources: ["google:people/c1001", "google:people/c1002"]',
      "source_handles:",
      "  google_contacts:",
      "    - people/c1002",
      "    - people/c1003",
      "    - google:people/c1004",
      "  slack:",
      "    - U12345",
      "---",
      "",
      "# Ada Lovelace",
      "",
    ].join("\n"),
  );
  const plain = parseNote(
    "wiki/people/grace-hopper.md",
    '---\ntitle: "Grace Hopper"\nfamily: person\n---\n\n# Grace Hopper\n',
  );

  expect(contactSourcesOf(note)).toEqual([
    "google:people/c1001",
    "google:people/c1002",
    "google:people/c1003",
    "google:people/c1004",
  ]);
  expect(contactSourcesOf(plain)).toEqual([]);
});
