import { expect, test } from "bun:test";
import {
  parseJsonRecord,
  readNullableRecord,
  readObject,
  readObjectArray,
  readOptionalRecord,
  readRecord,
  readString,
  readStringRecord,
} from "./support/json.ts";
import { readNotesCheckEnvelope } from "./support/notes-check.ts";
import { readEnvelope } from "./support/wiki.ts";

type ReaderCase = {
  readonly name: string;
  readonly actual: unknown;
  readonly withoutExtra: unknown;
  readonly withExtra: unknown;
};

test("every object-returning JSON reader preserves unlisted fields so exact equality catches extra keys", () => {
  const flatWithExtra = { path: "wiki/people/alex.md", extra: "unexpected" };
  const flatWithoutExtra = { path: "wiki/people/alex.md" };

  const nestedWithExtra = {
    path: "wiki/people/alex.md",
    outerExtra: "outer",
    child: { name: "Context", innerExtra: "inner" },
  };
  const nestedWithoutExtra = {
    path: "wiki/people/alex.md",
    child: { name: "Context" },
  };

  const findingWithExtra = {
    path: "wiki/people/alex.md",
    kind: "fact-without-link",
    detail: "- Shares the shed key.",
    extra: "unexpected",
  };
  const findingWithoutExtra = {
    path: "wiki/people/alex.md",
    kind: "fact-without-link",
    detail: "- Shares the shed key.",
  };

  const envelopeWithExtra = {
    contractVersion: "3.0.0",
    message: "ok",
    envelopeExtra: "envelope-extra",
    result: {
      outcome: "ok",
      resultExtra: "result-extra",
      data: { count: 1 },
    },
  };
  const envelopeWithoutExtra = {
    contractVersion: "3.0.0",
    message: "ok",
    result: {
      outcome: "ok",
      data: { count: 1 },
    },
  };

  const notesEnvelopeWithExtra = {
    contractVersion: "3.0.0",
    message: "ok",
    envelopeExtra: "envelope-extra",
    result: {
      commandIdentity: "wiki-personal.notes.check",
      causeCode: "OK",
      outcome: "ok",
      repairAction: null,
      resultExtra: "result-extra",
      data: { filesChecked: 1 },
    },
  };
  const notesEnvelopeWithoutExtra = {
    contractVersion: "3.0.0",
    message: "ok",
    result: {
      commandIdentity: "wiki-personal.notes.check",
      causeCode: "OK",
      outcome: "ok",
      repairAction: null,
      data: { filesChecked: 1 },
    },
  };

  const notesEnvelopeWithDiagnosticsExtra = {
    ...notesEnvelopeWithExtra,
    diagnostics: {
      status: "written",
      file: "diag.jsonl",
      diagnosticsExtra: "diagnostics-extra",
    },
  };
  const notesEnvelopeWithDiagnosticsWithoutExtra = {
    ...notesEnvelopeWithoutExtra,
    diagnostics: {
      status: "written",
      file: "diag.jsonl",
    },
  };

  const cases: readonly ReaderCase[] = [
    {
      name: "readRecord",
      actual: readRecord(flatWithExtra, "flat"),
      withoutExtra: flatWithoutExtra,
      withExtra: flatWithExtra,
    },
    {
      name: "parseJsonRecord",
      actual: parseJsonRecord(JSON.stringify(flatWithExtra), "flat"),
      withoutExtra: flatWithoutExtra,
      withExtra: flatWithExtra,
    },
    {
      name: "readNullableRecord",
      actual: readNullableRecord(flatWithExtra, "flat"),
      withoutExtra: flatWithoutExtra,
      withExtra: flatWithExtra,
    },
    {
      name: "readOptionalRecord",
      actual: readOptionalRecord(flatWithExtra, "flat"),
      withoutExtra: flatWithoutExtra,
      withExtra: flatWithExtra,
    },
    {
      name: "readStringRecord",
      actual: readStringRecord(flatWithExtra, "flat"),
      withoutExtra: flatWithoutExtra,
      withExtra: flatWithExtra,
    },
    {
      name: "readObject",
      actual: readObject(nestedWithExtra, "nested", (entry, path) => ({
        path: readString(entry["path"], `${path}.path`),
        child: readObject(entry["child"], `${path}.child`, (child, cPath) => ({
          name: readString(child["name"], `${cPath}.name`),
        })),
      })),
      withoutExtra: nestedWithoutExtra,
      withExtra: nestedWithExtra,
    },
    {
      name: "readObjectArray",
      actual: readObjectArray([findingWithExtra], "findings", (item, path) => ({
        path: readString(item["path"], `${path}.path`),
        kind: readString(item["kind"], `${path}.kind`),
        detail: readString(item["detail"], `${path}.detail`),
      })),
      withoutExtra: [findingWithoutExtra],
      withExtra: [findingWithExtra],
    },
    {
      name: "readEnvelope",
      actual: readEnvelope(JSON.stringify(envelopeWithExtra)),
      withoutExtra: envelopeWithoutExtra,
      withExtra: envelopeWithExtra,
    },
    {
      name: "readNotesCheckEnvelope",
      actual: readNotesCheckEnvelope(JSON.stringify(notesEnvelopeWithExtra)),
      withoutExtra: notesEnvelopeWithoutExtra,
      withExtra: notesEnvelopeWithExtra,
    },
    {
      name: "readNotesCheckEnvelopeWithDiagnostics",
      actual: readNotesCheckEnvelope(
        JSON.stringify(notesEnvelopeWithDiagnosticsExtra),
      ),
      withoutExtra: notesEnvelopeWithDiagnosticsWithoutExtra,
      withExtra: notesEnvelopeWithDiagnosticsExtra,
    },
  ];

  expect(cases.map((entry) => entry.name)).toEqual([
    "readRecord",
    "parseJsonRecord",
    "readNullableRecord",
    "readOptionalRecord",
    "readStringRecord",
    "readObject",
    "readObjectArray",
    "readEnvelope",
    "readNotesCheckEnvelope",
    "readNotesCheckEnvelopeWithDiagnostics",
  ]);

  for (const entry of cases) {
    expect(entry.actual).not.toEqual(entry.withoutExtra);
    expect(entry.actual).toEqual(entry.withExtra);
  }
});

test("readEnvelope preserves null result.data instead of replacing it with an empty object", () => {
  const stdout = JSON.stringify({
    contractVersion: "3.0.0",
    message: "refused",
    result: {
      outcome: "refused",
      data: null,
    },
  });
  expect(readEnvelope(stdout).result.data).toBeNull();
});
