import { expect, test } from "bun:test";
import { cpSync } from "node:fs";
import { join } from "node:path";
import { readObjectArray, readString } from "./support/json.ts";
import { plantIdentityWiki } from "./support/plant-identity-wiki.ts";
import { testFolder } from "./support/test-folder.ts";
import { envelopeData, root, wiki } from "./support/wiki.ts";

const expectedIdentityFindings: readonly (readonly [string, string])[] = [
  ["absolute-link", "wiki/people/abs-link-person.md"],
  ["base-tag-missing", "wiki/projects/no-base-tag.md"],
  ["created-missing", "wiki/projects/no-created.md"],
  ["email-in-body", "wiki/people/email-person.md"],
  ["evidence-without-link", "wiki/people/no-family.md"],
  ["family-mismatch", "wiki/places/mismatch.md"],
  ["family-missing", "wiki/people/no-family.md"],
  ["name-mismatch", "wiki/places/mismatch.md"],
  ["name-mismatch", "wiki/projects/wrong-name.md"],
  ["note-in-subfolder", "wiki/archive/2024/nested-archive.md"],
  ["note-in-subfolder", "wiki/projects/sub/nested-note.md"],
  ["note-in-subfolder", "wiki/source-artifacts/2026/nested-artifact.md"],
  ["outside-family-folder", "wiki/rooty.md"],
  ["person-title-incomplete", "wiki/people/solo.md"],
  ["phone-in-body", "wiki/people/phone-person.md"],
  ["replaced-by-unresolved", "wiki/research/old.md"],
  ["required-section-empty", "wiki/people/no-family.md"],
  ["required-section-empty", "wiki/people/no-family.md"],
  ["shared-note-name", "wiki/places/dup.md"],
  ["summary-missing", "wiki/archive/archived.md"],
  ["summary-missing", "wiki/projects/no-summary.md"],
  ["summary-too-long", "wiki/projects/too-long.md"],
  ["too-many-tags", "wiki/projects/four-tags.md"],
  ["too-many-tags", "wiki/projects/three-tags.md"],
  ["unapproved-tag", "wiki/projects/four-tags.md"],
  ["unknown-folder", "wiki/stuff/deep/deep-stray.md"],
  ["unknown-folder", "wiki/stuff/stray-folder.md"],
];

function comparePairs(
  left: readonly [string, string],
  right: readonly [string, string],
): number {
  if (left[0] !== right[0]) return left[0] < right[0] ? -1 : 1;
  if (left[1] !== right[1]) return left[1] < right[1] ? -1 : 1;
  return 0;
}

test("AC-08: planted identity wiki matches the spec 3 expected finding pairs through the real CLI", () => {
  const copy = testFolder("identity-trial-");
  cpSync(join(root, "wiki"), join(copy, "wiki"), { recursive: true });
  cpSync(join(root, "templates"), join(copy, "templates"), { recursive: true });
  cpSync(join(root, "family-table.json"), join(copy, "family-table.json"));

  const plantedCount = plantIdentityWiki(copy);
  expect(plantedCount).toBe(28);

  const ran = wiki("family", "check", "--wiki", copy);
  expect(ran.exitCode).toBe(0);

  const findings = readObjectArray(
    envelopeData(ran.envelope)["findings"],
    "data.findings",
    (item, path) => ({
      kind: readString(item["kind"], `${path}.kind`),
      path: readString(item["path"], `${path}.path`),
    }),
  )
    .map((item): readonly [string, string] => [item.kind, item.path])
    .toSorted(comparePairs);

  expect(findings).toEqual([...expectedIdentityFindings]);
});
