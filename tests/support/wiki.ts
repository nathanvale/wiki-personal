import { createHash } from "node:crypto";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { readFamilyTable } from "agent-wiki-core/family";
import type { FamilyTable } from "agent-wiki-core/family";
import {
  parseJson,
  readNullableRecord,
  readNullableString,
  readObject,
  readString,
  readStringRecord,
} from "./json.ts";
import { testFolder } from "./test-folder.ts";

export const root = join(import.meta.dir, "../..");

export function repoFamilyTable(): FamilyTable {
  const loaded = readFamilyTable(root);
  if (!loaded.ok) throw new Error(`${loaded.path}: ${loaded.detail}`);
  return loaded.table;
}

export type Envelope = {
  readonly contractVersion: string;
  readonly message: string;
  readonly result: {
    readonly outcome: string;
    readonly data: Record<string, unknown> | null;
  };
};

export function readEnvelope(stdout: string): Envelope {
  return readObject(parseJson(stdout, "envelope"), "envelope", (envelope) => ({
    contractVersion: readString(
      envelope["contractVersion"],
      "envelope.contractVersion",
    ),
    message: readString(envelope["message"], "envelope.message"),
    result: readObject(
      envelope["result"],
      "envelope.result",
      (result, resultPath) => ({
        outcome: readString(result["outcome"], `${resultPath}.outcome`),
        data: readNullableRecord(result["data"], `${resultPath}.data`),
      }),
    ),
  }));
}

export function readResultFields(
  record: Record<string, unknown>,
  path: string,
): {
  readonly causeCode: string;
  readonly outcome: string;
  readonly repairAction: string | null;
  readonly data: Record<string, unknown> | null;
} {
  return {
    causeCode: readString(record["causeCode"], `${path}.causeCode`),
    outcome: readString(record["outcome"], `${path}.outcome`),
    repairAction: readNullableString(
      record["repairAction"],
      `${path}.repairAction`,
    ),
    data: readNullableRecord(record["data"], `${path}.data`),
  };
}

export function envelopeData(envelope: Envelope): Record<string, unknown> {
  if (envelope.result.data === null)
    throw new Error("Expected record at envelope.result.data, got null");
  return envelope.result.data;
}

export function wiki(...args: string[]): {
  exitCode: number;
  envelope: Envelope;
} {
  const run = Bun.spawnSync(["bun", "src/cli.ts", ...args, "--json"], {
    cwd: root,
    env: process.env,
  });
  return {
    exitCode: run.exitCode,
    envelope: readEnvelope(run.stdout.toString()),
  };
}

export function wikiText(...args: string[]): {
  exitCode: number;
  text: string;
} {
  const run = Bun.spawnSync(["bun", "src/cli.ts", ...args], {
    cwd: root,
    env: process.env,
  });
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
  return `---\n${familyLine}title: "T"\ncreated: 2026-11-19\ntags: [${tags}]\nstatus: active\nupdated: 2026-11-19\nrecord_id: r\n---\n\n# T\n\n${body}`;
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

export function wikiFixture(files: Record<string, string>): string {
  const folder = testFolder("wiki-cli-test-");
  const withTable: Record<string, string> = Object.hasOwn(
    files,
    "family-table.json",
  )
    ? files
    : {
        "family-table.json": readFileSync(
          join(root, "family-table.json"),
          "utf8",
        ),
        ...files,
      };
  for (const [path, text] of Object.entries(withTable)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  return folder;
}

export function fingerprint(folder: string): string {
  const walk = (path: string): string[] =>
    readdirSync(path)
      .sort()
      .flatMap((name) => {
        const child = join(path, name);
        return statSync(child).isDirectory()
          ? walk(child)
          : [
              `${child}:${createHash("sha256").update(readFileSync(child)).digest("hex")}`,
            ];
      });
  return walk(folder).join("\n");
}

export const approved = (name: string) =>
  readFileSync(join(root, "tests/fixtures/approved-templates", name), "utf8");

export const personTemplate = `---
family: person
title: "{{title}}"
summary: ""
created: "{{date}}"
tags: [vault-pilot]
status: active
updated: "{{date}}"
record_id: ""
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

const addedTemplatePaths = [
  "templates/me.md",
  "templates/organization.md",
  "templates/pet.md",
  "templates/place.md",
  "templates/system.md",
  "templates/reference.md",
  "templates/research-engineering.md",
  "templates/research-holiday.md",
  "templates/research-product.md",
  "templates/research-personal.md",
];

function rendered(): Record<string, unknown> {
  return envelopeData(wiki("family", "render", "--wiki", root).envelope);
}

export const researchRequiredBody = [
  "## Question",
  "",
  "What was checked?",
  "",
  "## Answer",
  "",
  "Confirmed.",
  "",
  "## Findings",
  "",
  "- Finding from the check.",
  "",
  "## Evidence",
  "",
  "- [Source](https://example.invalid/source)",
];

export function addedFamilyTemplates(): Record<string, string> {
  const templates = readStringRecord(
    rendered()["familyTemplates"],
    "data.familyTemplates",
  );
  return Object.fromEntries(
    addedTemplatePaths.map((path) => [path, templates[path] ?? ""]),
  );
}
