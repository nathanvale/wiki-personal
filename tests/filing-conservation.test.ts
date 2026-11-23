import { expect, test } from "bun:test";
import { familyTable } from "../src/families/family-table.ts";
import { wiki, wikiFixture } from "./support/wiki.ts";

const everyFamilyName = [
  "me",
  "organization",
  "person",
  "pet",
  "place",
  "product",
  "project",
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
];

test("filing plan carries every source front matter value and a differing first heading into the planned record or an unmapped list, for every family", () => {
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
      "---",
      "",
      "# Zinnia Heading Text",
      "",
      "## Open Questions",
      "",
      "- Invented question.",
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
    const data = envelope.result.data;
    const recordText = String(data["record"]);
    const unmappedProperties = data["unmappedProperties"] as {
      key: string;
      value: string;
    }[];
    const unmappedText = data["unmappedText"] as {
      section: string;
      text: string;
    }[];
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
    const headingKept =
      recordText.includes("Zinnia Heading Text") ||
      unmappedText.some((entry) => entry.text.includes("Zinnia Heading Text"));
    return { family, exitCode, lost, headingKept };
  });
  expect(outcomes).toEqual(
    everyFamilyName.map((family) => ({
      family,
      exitCode: 0,
      lost: [],
      headingKept: true,
    })),
  );
});
