import { afterAll } from "bun:test";
import { createHash } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { testFolder } from "./test-folder.ts";

export const root = join(import.meta.dir, "../..");

export type Envelope = {
  readonly contractVersion: string;
  readonly message: string;
  readonly result: {
    readonly outcome: string;
    readonly data: Record<string, unknown>;
  };
};

export function wikiIn(
  tree: string,
  ...args: string[]
): {
  exitCode: number;
  envelope: Envelope;
} {
  const run = Bun.spawnSync(["bun", "src/cli.ts", ...args, "--json"], {
    cwd: tree,
  });
  return {
    exitCode: run.exitCode,
    envelope: JSON.parse(run.stdout.toString()) as Envelope,
  };
}

export function wiki(...args: string[]): {
  exitCode: number;
  envelope: Envelope;
} {
  return wikiIn(root, ...args);
}

export function wikiText(...args: string[]): {
  exitCode: number;
  text: string;
} {
  const run = Bun.spawnSync(["bun", "src/cli.ts", ...args], { cwd: root });
  return {
    exitCode: run.exitCode,
    text: run.stdout.toString() + run.stderr.toString(),
  };
}

export function note(
  family: string | null,
  tags: string,
  body: string,
): string {
  const familyLine = family === null ? "" : `family: ${family}\n`;
  return `---\ntype: entity\ntitle: "T"\nstatus: active\ncreated: 2026-11-19\nupdated: 2026-11-19\ntags: [${tags}]\nrecord_id: r\n${familyLine}---\n\n# T\n\n${body}`;
}

export function record(
  family: string | null,
  title: string,
  recordId: string,
  aliases: string[] = [],
  contactSources: string[] = [],
): string {
  const familyLine = family === null ? "" : `family: ${family}\n`;
  const sourcesLine =
    contactSources.length === 0
      ? ""
      : `contact_sources: ${JSON.stringify(contactSources)}\n`;
  return `---\ntitle: "${title}"\n${familyLine}record_id: ${recordId}\naliases: ${JSON.stringify(aliases)}\n${sourcesLine}tags: [vault-pilot]\n---\n\n# ${title}\n`;
}

const created: string[] = [];
afterAll(() => {
  for (const folder of created)
    rmSync(folder, { recursive: true, force: true });
});

export function writeFiles(
  folder: string,
  files: Record<string, string>,
): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
}

export function wikiFixture(files: Record<string, string>): string {
  const folder = testFolder("wiki-cli-test-");
  created.push(folder);
  writeFiles(folder, files);
  return folder;
}

function entryPrint(path: string): string {
  const entry = lstatSync(path);
  if (entry.isSymbolicLink()) return `${path} -> ${readlinkSync(path)}`;
  if (entry.isDirectory()) return `${path}/`;
  return `${path}:${createHash("sha256").update(readFileSync(path)).digest("hex")}`;
}

export function fingerprint(folder: string): string {
  const walk = (path: string): string[] =>
    readdirSync(path)
      .sort()
      .flatMap((name) => {
        const child = join(path, name);
        const isFolder = lstatSync(child).isDirectory();
        return [entryPrint(child), ...(isFolder ? walk(child) : [])];
      });
  return walk(folder).join("\n");
}

export const approved = (name: string) =>
  readFileSync(join(root, "tests/fixtures/approved-templates", name), "utf8");

export const personTemplate = `---
type: entity
title: "{{title}}"
status: active
created: "{{date}}"
updated: "{{date}}"
tags: [vault-pilot]
record_id: ""
family: person
aliases: []
contact_sources: []
---

# {{title}}

## Context

<!-- Say who this person is to Nathan and why the record exists, in one or two sentences. -->

## Facts

<!-- One supported fact per line, each linked to its evidence. Omit this section if empty. -->

## Current relationship context

<!-- At most three claims that matter for a decision. Give each an "As of" date, one provenance label (Confirmed fact, Nathan's report or Approved interpretation) and a link. Omit this section if empty. -->

## Open questions

<!-- Details that are unverified, in conflict or of unclear origin. Say what is not recorded. Omit this section if empty. -->

## Evidence

<!-- Link the original evidence for the retained facts. -->
`;

const addedFamilies = ["me", "organization", "pet", "place"];

function rendered(): Record<string, unknown> {
  return wiki("families", "render").envelope.result.data;
}

export function addedFamilyTemplates(): Record<string, string> {
  const templates = rendered()["familyTemplates"] as Record<string, string>;
  return Object.fromEntries(
    addedFamilies.map((family) => {
      const path = `templates/${family}.md`;
      return [path, templates[path] ?? ""];
    }),
  );
}

export function addedFamilyRules(): Record<string, unknown> {
  const rules = rendered()["heading_templates"] as Record<
    string,
    { family: string }
  >;
  return Object.fromEntries(
    Object.entries(rules).filter(([, rule]) =>
      addedFamilies.includes(rule.family),
    ),
  );
}
