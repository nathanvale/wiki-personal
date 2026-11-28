import { expect, test } from "bun:test";
import { join } from "node:path";
import {
  readBoolean,
  readNumber,
  readObjectArray,
  readRecordArray,
  readString,
  readStringRecord,
} from "./support/json.ts";
import { testFolder } from "./support/test-folder.ts";
import {
  addedFamilyTemplates,
  approved,
  envelopeData,
  fingerprint,
  note,
  personTemplate,
  root,
  wiki,
  wikiFixture,
} from "./support/wiki.ts";

test("render reproduces the approved family templates with the accepted family names", () => {
  const { exitCode, envelope } = wiki("family", "render", "--wiki", root);
  expect(exitCode).toBe(0);
  expect(envelope.contractVersion).toBe("3.0.0");
  const templates = readStringRecord(
    envelopeData(envelope)["familyTemplates"],
    "data.familyTemplates",
  );
  expect(Object.keys(templates).sort()).toEqual([
    "templates/me.md",
    "templates/organization.md",
    "templates/person.md",
    "templates/pet.md",
    "templates/place.md",
    "templates/product.md",
    "templates/project.md",
    "templates/reference.md",
    "templates/research-engineering.md",
    "templates/research-holiday.md",
    "templates/research-personal.md",
    "templates/research-product.md",
    "templates/system.md",
  ]);
  expect(templates["templates/product.md"]).toBe(
    approved("product.md").replace("family: purchase", "family: product"),
  );
  expect(templates["templates/project.md"]).toBe(
    approved("trip.md").replace("family: trip", "family: project"),
  );
  expect(templates["templates/person.md"]).toBe(personTemplate);
});

test("list reports the families, the tag rules and a table whose rows cannot collide", () => {
  const data = envelopeData(wiki("family", "list", "--wiki", root).envelope);
  const rows = readObjectArray(
    data["families"],
    "data.families",
    (row, path) => ({
      family: readString(row["family"], `${path}.family`),
      folder: readString(row["folder"], `${path}.folder`),
      headings: readObjectArray(
        row["headings"],
        `${path}.headings`,
        (heading, headingPath) => ({
          name: readString(heading["name"], `${headingPath}.name`),
        }),
      ),
    }),
  );
  expect(rows.map((row) => `${row.family} ${row.folder}`)).toEqual([
    "project wiki/projects/",
    "product wiki/products/",
    "person wiki/people/",
    "me wiki/me/",
    "organization wiki/organizations/",
    "pet wiki/pets/",
    "place wiki/places/",
    "system wiki/systems/",
    "reference wiki/reference/",
    "research wiki/research/",
  ]);
  expect(data["baseTag"]).toBe("vault-pilot");
  expect(data["discoveryTags"]).toEqual(["home", "travel"]);
  expect(data["tagLimit"]).toBe(2);
  const reservedFamilies = readStringRecord(
    data["reservedFamilies"],
    "data.reservedFamilies",
  );
  expect(reservedFamilies["wiki/areas/"]).toBe("area");
  const folders = [
    ...rows.map((row) => row.folder),
    ...Object.keys(reservedFamilies),
  ];
  expect(new Set(folders).size).toBe(folders.length);
  expect(folders.every((folder) => /^wiki\/[a-z-]+\/$/.test(folder))).toBe(
    true,
  );
  expect(
    folders.some((a) => folders.some((b) => a !== b && b.startsWith(a))),
  ).toBe(false);
  expect(
    rows.every(
      (row) =>
        new Set(row.headings.map((h) => h.name)).size === row.headings.length,
    ),
  ).toBe(true);
});

test("check reports each folder, family and tag defect and nothing else", () => {
  const filed = (
    family: string | null,
    tags: string,
    body: string,
    title = "Alex River",
  ) => {
    const familyLine = family === null ? "" : `family: ${family}\n`;
    return `---\n${familyLine}title: "${title}"\nsummary: "Invented fixture summary."\ncreated: 2026-11-19\ntags: [${tags}]\nstatus: active\nupdated: 2026-11-19\nrecord_id: r\n---\n\n# ${title}\n\n${body}`;
  };
  const projectBody =
    "## Purpose\n\nStop.\n\n## Plan\n\nBooked.\n\n## Evidence\n\n- [a](b)\n";
  const productBody = "## Item\n\nLamp.\n\n## Evidence\n\n- [a](b)\n";
  const personBody = "## Context\n\nNeighbour.\n\n## Evidence\n\n- [a](b)\n";
  const folder = wikiFixture({
    "wiki/index.md": "# Index\n",
    "wiki/projects/good.md": filed(
      "project",
      "vault-pilot, travel",
      projectBody,
      "Good",
    ),
    "wiki/projects/crlf-trip.md":
      '\uFEFF---\r\nfamily: project # carried over\r\ntitle: "CRLF Trip"\r\nsummary: "Invented CRLF note."\r\ncreated: "2026-11-19"\r\ntags:\r\n- "vault-pilot"\r\n- "home"\r\n---\r\n\r\n# CRLF Trip\r\n\r\n## Purpose\r\n\r\nStop.\r\n\r\n## Plan\r\n\r\nBooked.\r\n\r\n## Evidence\r\n\r\n- [a](b)\r\n',
    "wiki/products/wrong-family.md": filed(
      "system",
      "vault-pilot",
      productBody,
      "Wrong Family",
    ),
    "wiki/products/no-family.md": filed(
      null,
      "vault-pilot",
      productBody,
      "No Family",
    ),
    "wiki/entities/old-folder.md": filed(
      "person",
      "vault-pilot",
      personBody,
      "Old Folder",
    ),
    "wiki/areas/not-defined.md": filed(
      "ghost",
      "vault-pilot",
      "## Purpose\n\nRun.\n",
      "Not Defined",
    ),
    "wiki/people/tags-person.md": filed(
      "person",
      "vault-pilot, home, travel, misc-stuff",
      personBody,
      "Tags Person",
    ),
    "wiki/people/no-base.md": filed("person", '"home"', personBody, "No Base"),
    "wiki/people/block-person.md":
      '---\ntitle: "Block Person"\ncreated: "2026-11-19"\nfamily: person\nsummary: "Invented block tags note."\ntags:\n- vault-pilot\n- junk\n---\n\n# Block Person\n\n## Context\n\nNeighbour.\n\n## Evidence\n\n- [a](b)\n',
    "wiki/stray-person.md": filed(
      "person",
      "vault-pilot",
      personBody,
      "Stray Person",
    ),
  });
  const before = fingerprint(folder);
  const { exitCode, envelope } = wiki("family", "check", "--wiki", folder);
  const data = envelopeData(envelope);
  const findings = readRecordArray(
    data["findings"],
    "data.findings",
    (f, path) =>
      `${readString(f["path"], `${path}.path`)} ${readString(f["kind"], `${path}.kind`)}`,
  ).sort();
  expect(exitCode).toBe(0);
  expect(data["notes"]).toBe(10);
  expect(findings).toEqual([
    "wiki/areas/not-defined.md family-not-defined",
    "wiki/entities/old-folder.md unknown-folder",
    "wiki/people/block-person.md unapproved-tag",
    "wiki/people/no-base.md base-tag-missing",
    "wiki/people/tags-person.md too-many-tags",
    "wiki/people/tags-person.md unapproved-tag",
    "wiki/products/no-family.md family-missing",
    "wiki/products/wrong-family.md family-mismatch",
    "wiki/stray-person.md outside-family-folder",
  ]);
  expect(fingerprint(folder)).toBe(before);
});

test("rename plan lists every accepted rename, flags collisions and changes nothing", () => {
  const folder = wikiFixture({
    "wiki/index.md":
      "- [[wiki/entities/alex|Alex]]\n- [[entities/alex]]\n- [[wiki/projects/stop|Stop]]\n",
    "wiki/projects/stop.md": note("trip", "vault-pilot", "## Purpose\n"),
    "wiki/products/lamp.md": note("purchase", "vault-pilot", "## Item\n"),
    "wiki/entities/alex.md": note("person", "vault-pilot", "## Context\n"),
    "wiki/people/alex.md": note("person", "vault-pilot", "## Context\n"),
    "wiki/systems/calendar.md":
      note("system", "vault-pilot", "## Purpose\n\nx\n").replaceAll(
        "\n",
        "\r\n",
      ) + "\r\n## Operating status \r\n\r\ny\r\n",
    "wiki/meta/ledgers/source-ledger.json":
      '{"sources":{"s":{"pages":["wiki/entities/alex.md"]}}}\n',
    "templates/trip.md": "---\nfamily: trip\n---\n",
    "templates/product.md": "---\nfamily: purchase\n---\n",
  });
  const before = fingerprint(folder);
  const data = envelopeData(wiki("rename", "plan", "--wiki", folder).envelope);
  const changes = readRecordArray(
    data["changes"],
    "data.changes",
    (c, path) => {
      const collision = readBoolean(c["collision"], `${path}.collision`);
      return `${readString(c["path"], `${path}.path`)} ${readString(c["kind"], `${path}.kind`)} -> ${readString(c["to"], `${path}.to`)} x${readNumber(c["occurrences"], `${path}.occurrences`)}${collision ? " COLLISION" : ""}`;
    },
  ).sort();
  expect(changes).toEqual([
    "templates/product.md family-property -> product x1",
    "templates/trip.md family-property -> project x1",
    "templates/trip.md move-template -> templates/project.md x1",
    "wiki/entities/alex.md move-note -> wiki/people/alex.md x1 COLLISION",
    "wiki/index.md path-reference -> wiki/people/ x2",
    "wiki/meta/ledgers/source-ledger.json path-reference -> wiki/people/ x1",
    "wiki/products/lamp.md family-property -> product x1",
    "wiki/projects/stop.md family-property -> project x1",
    "wiki/systems/calendar.md heading -> Current state x1",
  ]);
  expect(fingerprint(folder)).toBe(before);
});

test("a path with no wiki folder is refused with exit code 3, for family and rename commands", () => {
  const inside = join(wikiFixture({ "wiki/index.md": "# Index\n" }), "wiki");
  for (const path of [
    join(testFolder("wiki-cli-"), "no-such-wiki-root"),
    inside,
    join(root, "package.json"),
  ])
    for (const command of [
      ["family", "list"],
      ["family", "check"],
      ["rename", "plan"],
    ] as const) {
      const { exitCode, envelope } = wiki(...command, "--wiki", path);
      expect(exitCode).toBe(3);
      expect(envelope.result.outcome).toBe("refused");
    }
});

test("family drift reports each family template that differs from the family table", () => {
  const folder = wikiFixture({
    "wiki/index.md": "# Index\n",
    "templates/product.md": approved("product.md"),
    "templates/trip.md": approved("trip.md"),
    ...addedFamilyTemplates(),
  });
  const before = fingerprint(folder);
  const { exitCode, envelope } = wiki("family", "drift", "--wiki", folder);
  expect(exitCode).toBe(0);
  const findings = readRecordArray(
    envelopeData(envelope)["findings"],
    "data.findings",
    (f, path) =>
      `${readString(f["path"], `${path}.path`)} ${readString(f["kind"], `${path}.kind`)}`,
  ).sort();
  expect(findings).toEqual([
    "templates/person.md template-missing",
    "templates/product.md template-differs",
    "templates/project.md template-missing",
    "templates/trip.md template-unexpected",
  ]);
  expect(fingerprint(folder)).toBe(before);
});

test("family drift is silent once the family templates carry the accepted family names", () => {
  const folder = wikiFixture({
    "wiki/index.md": "# Index\n",
    "templates/product.md": approved("product.md").replace(
      "family: purchase",
      "family: product",
    ),
    "templates/project.md": approved("trip.md").replace(
      "family: trip",
      "family: project",
    ),
    "templates/person.md": personTemplate,
    ...addedFamilyTemplates(),
  });
  expect(
    envelopeData(wiki("family", "drift", "--wiki", folder).envelope)[
      "findings"
    ],
  ).toEqual([]);
});

test("family drift names what is wrong when a template path is a folder or differs", () => {
  const folder = wikiFixture({
    "wiki/index.md": "# Index\n",
    "templates/product.md": approved("product.md")
      .replace("family: purchase", "family: product")
      .replaceAll("\n", "\r\n"),
    "templates/project.md": approved("trip.md").replace(
      "family: trip",
      "family: project",
    ),
    "templates/person.md/keep.txt": "a folder where a file should be",
    ...addedFamilyTemplates(),
  });
  const data = envelopeData(wiki("family", "drift", "--wiki", folder).envelope);
  const findings = readRecordArray(
    data["findings"],
    "data.findings",
    (f, path) =>
      `${readString(f["path"], `${path}.path`)} ${readString(f["kind"], `${path}.kind`)}: ${readString(f["detail"], `${path}.detail`)}`,
  ).sort();
  expect(findings).toEqual([
    "templates/person.md template-differs: the path is not a file",
    "templates/product.md template-differs: Installed family template differs from the rendered template.",
  ]);
});
