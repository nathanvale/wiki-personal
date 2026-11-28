import { expect, test } from "bun:test";
import { readObjectArray, readString } from "./support/json.ts";
import {
  envelopeData,
  repoFamilyTable,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

const everyFamilyName = [
  "me",
  "organization",
  "person",
  "pet",
  "place",
  "product",
  "project",
  "reference",
  "research",
  "system",
];

const conservedSourceValues = [
  { key: "title", value: "Zinnia Source Title", seenAs: "Zinnia Source Title" },
  { key: "type", value: "zz-kind-value", seenAs: "zz-kind-value" },
  { key: "slug", value: "zz-slug-value", seenAs: "zz-slug-value" },
  { key: "person_id", value: "zz_winning_id", seenAs: "zz_winning_id" },
  { key: "record_id", value: "zz_losing_id", seenAs: "zz_losing_id" },
  { key: "aliases", value: "Zinnia Alias", seenAs: "Zinnia Alias" },
  {
    key: "contact_sources",
    value: "google:people/c7770001",
    seenAs: "google:people/c7770001",
  },
  {
    key: "source_handles",
    value: "people/c7770002",
    seenAs: "people/c7770002",
  },
  {
    key: "source_handles",
    value: "zz-handle@example.invalid",
    seenAs: "zz-handle@example.invalid",
  },
  {
    key: "sources",
    value: "../../zz-older-vault/people/zinnia.md",
    seenAs: "../../zz-older-vault/people/zinnia.md",
  },
  {
    key: "sources",
    value: "qmd://vault/context/people/zinnia.md",
    seenAs: "my-second-brain-playground/people/zinnia.md",
  },
  { key: "constructor", value: "zz-constructor", seenAs: "zz-constructor" },
  { key: "toString", value: "zz-to-string", seenAs: "zz-to-string" },
  { key: "__proto__", value: "zz-proto", seenAs: "zz-proto" },
];

test("filing plan carries every source front matter value, a differing first heading and a section named after a built-in property into the planned record or an unmapped list, for every family", () => {
  const familyTable = repoFamilyTable();
  expect([...familyTable.families.map((item) => item.family)].sort()).toEqual(
    everyFamilyName,
  );
  const folder = wikiFixture({
    "wiki/inbox/zinnia.md": [
      "---",
      'title: "Zinnia Source Title"',
      "type: zz-kind-value",
      "slug: zz-slug-value",
      "status: active",
      "person_id: zz_winning_id",
      "record_id: zz_losing_id",
      "aliases:",
      "  - Zinnia Alias",
      "contact_sources:",
      "  - google:people/c7770001",
      "source_handles:",
      "  google_contacts:",
      "    - people/c7770002",
      "  imessage:",
      "    - zz-handle@example.invalid",
      "sources:",
      "  - ../../zz-older-vault/people/zinnia.md",
      "  - qmd://vault/context/people/zinnia.md",
      "constructor: zz-constructor",
      "toString: zz-to-string",
      "__proto__: zz-proto",
      "---",
      "",
      "# Zinnia Heading Text",
      "",
      "## Open Questions",
      "",
      "- Invented question.",
      "",
      "## Constructor",
      "",
      "Zinnia constructor section body.",
      "",
    ].join("\n"),
  });

  const outcomes = everyFamilyName.map((family) => {
    const { exitCode, envelope } = wiki(
      "filing",
      "plan",
      "--wiki",
      folder,
      "--record",
      "wiki/inbox/zinnia.md",
      "--family",
      family,
      "--title",
      "Zinnia Planned",
    );
    const data = envelopeData(envelope);
    const recordText = String(data["record"]);
    const unmappedProperties =
      data["unmappedProperties"] === undefined
        ? []
        : readObjectArray(
            data["unmappedProperties"],
            "data.unmappedProperties",
            (entry, path) => ({
              key: readString(entry["key"], `${path}.key`),
              value: readString(entry["value"], `${path}.value`),
            }),
          );
    const unmappedText =
      data["unmappedText"] === undefined
        ? []
        : readObjectArray(
            data["unmappedText"],
            "data.unmappedText",
            (entry, path) => ({
              section: readString(entry["section"], `${path}.section`),
              text: readString(entry["text"], `${path}.text`),
            }),
          );
    const lost = conservedSourceValues
      .filter(
        (item) =>
          !recordText.includes(item.seenAs) &&
          !unmappedProperties.some(
            (entry) =>
              entry.key.split(".")[0] === item.key &&
              entry.value === item.value,
          ),
      )
      .map((item) => `${item.key}: ${item.value}`);
    const kept = (text: string) =>
      recordText.includes(text) ||
      unmappedText.some((entry) => entry.text.includes(text));
    const headingKept = kept("Zinnia Heading Text");
    const sectionKept = kept("Zinnia constructor section body.");
    return { family, exitCode, lost, headingKept, sectionKept };
  });
  expect(outcomes).toEqual(
    everyFamilyName.map((family) => ({
      family,
      exitCode: 0,
      lost: [],
      headingKept: true,
      sectionKept: true,
    })),
  );
});
