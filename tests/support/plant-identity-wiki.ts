import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const requiredHeadingsByFamily: Readonly<Record<string, readonly string[]>> = {
  project: ["Purpose", "Plan", "Evidence"],
  place: ["Context", "Evidence"],
  person: ["Context", "Evidence"],
  research: ["Question", "Answer", "Findings", "Evidence"],
  system: [],
};

type PlantedNote = {
  readonly path: string;
  readonly family?: string | null;
  readonly title?: string | null;
  readonly summary?: string | null;
  readonly created?: string | null;
  readonly tags?: readonly string[];
  readonly replacedBy?: string;
  readonly headings?: readonly string[];
  readonly body?: string;
};

const plantedNotes: readonly PlantedNote[] = [
  { path: "wiki/projects/no-created.md", title: "No Created", created: null },
  {
    path: "wiki/places/mismatch.md",
    family: "person",
    title: "Mismatch Example",
  },
  {
    path: "wiki/people/no-family.md",
    family: null,
    title: "No Family",
    headings: [],
  },
  { path: "wiki/areas/area-note.md", family: "area", title: "Area Note" },
  { path: "wiki/projects/wrong-name.md", title: "Right Name" },
  { path: "wiki/rooty.md", title: "Rooty" },
  {
    path: "wiki/research/old.md",
    family: "research",
    title: "Old",
    created: "2026-02-01",
    replacedBy: "new.md",
  },
  {
    path: "wiki/research/new.md",
    family: "research",
    title: "New",
    created: "2026-01-01",
  },
  { path: "wiki/places/dup.md", family: "place", title: "Dup" },
  { path: "wiki/projects/dup.md", title: "Dup" },
  {
    path: "wiki/archive/archived.md",
    family: null,
    title: "Archived",
    summary: null,
  },
  { path: "wiki/projects/no-summary.md", title: "No Summary", summary: null },
  {
    path: "wiki/projects/four-tags.md",
    title: "Four Tags",
    tags: ["vault-pilot", "home", "travel", "other"],
  },
  { path: "wiki/stuff/stray-folder.md", family: null, title: "Stray Folder" },
  {
    path: "wiki/projects/too-long.md",
    title: "Too Long",
    summary: "x".repeat(201),
  },
  { path: "wiki/people/solo.md", family: "person", title: "Solo" },
  {
    path: "wiki/people/abs-link-person.md",
    family: "person",
    title: "Abs Link Person",
    body: "See [home](/Users/example/file.md).",
  },
  {
    path: "wiki/people/phone-person.md",
    family: "person",
    title: "Phone Person",
    body: "Call 0400 000 000 later.",
  },
  {
    path: "wiki/inbox/inbox-mess.md",
    family: null,
    title: null,
    summary: null,
    created: null,
    tags: ["junk"],
  },
  { path: "wiki/projects/sub/nested-note.md", title: "Nested Note" },
  {
    path: "wiki/projects/three-tags.md",
    title: "Three Tags",
    tags: ["vault-pilot", "home", "travel"],
  },
  {
    path: "wiki/projects/target-project.md",
    title: "Target Project",
    created: "2026-03-01",
  },
  {
    path: "wiki/research/points-at-project.md",
    family: "research",
    title: "Points At Project",
    created: "2026-01-01",
    replacedBy: "target-project.md",
  },
  {
    path: "wiki/archive/2024/nested-archive.md",
    family: null,
    title: "Nested Archive",
  },
  {
    path: "wiki/source-artifacts/2026/nested-artifact.md",
    family: "source-artifact",
    title: "Nested Artifact",
  },
  {
    path: "wiki/stuff/deep/deep-stray.md",
    family: null,
    title: "Deep Stray",
  },
  {
    path: "wiki/projects/no-base-tag.md",
    title: "No Base Tag",
    tags: ["home"],
  },
  {
    path: "wiki/people/email-person.md",
    family: "person",
    title: "Email Person",
    body: "Write to sample@example.com later.",
  },
];

function writePlantedNote(wikiRoot: string, note: PlantedNote): void {
  const family = note.family === undefined ? "project" : note.family;
  const lines: string[] = ["---"];
  if (family !== null) lines.push(`family: ${family}`);
  if (note.title !== null) {
    lines.push(`title: "${note.title ?? "Plain Example"}"`);
  }
  if (note.summary !== null) {
    lines.push(`summary: "${note.summary ?? "A short test summary."}"`);
  }
  if (note.created !== null) {
    lines.push(`created: "${note.created ?? "2026-01-10"}"`);
  }
  lines.push(`tags: [${(note.tags ?? ["vault-pilot"]).join(", ")}]`);
  if (family === "research") {
    lines.push("variant: engineering");
  }
  if (note.replacedBy !== undefined) {
    lines.push(`replaced_by: ${note.replacedBy}`);
  }
  lines.push("---", "", `# ${note.title ?? "Plain Example"}`, "");
  const headings =
    note.headings ?? requiredHeadingsByFamily[family ?? ""] ?? [];
  for (const section of headings) {
    lines.push(
      `## ${section}`,
      "",
      "See [the example](../reference/example-source.md).",
      "",
    );
  }
  if (note.body !== undefined) lines.push(note.body, "");
  const target = `${wikiRoot}/${note.path}`;
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, lines.join("\n"));
}

export function plantIdentityWiki(wikiRoot: string): number {
  for (const note of plantedNotes) {
    writePlantedNote(wikiRoot, note);
  }
  mkdirSync(`${wikiRoot}/wiki/reference`, { recursive: true });
  return plantedNotes.length;
}

if (import.meta.main) {
  const wikiRoot = process.argv[2];
  if (wikiRoot === undefined || wikiRoot === "") {
    throw new Error(
      "Usage: bun tests/support/plant-identity-wiki.ts <wiki root>",
    );
  }
  const count = plantIdentityWiki(wikiRoot);
  process.stdout.write(`planted ${String(count)}\n`);
}
