import type {
  CrossRecordRules,
  NoteRules,
  WikiRuleFinding,
} from "agent-wiki-core/commands";
import type { Family } from "agent-wiki-core/family";
import { bodyOf, folderOf } from "agent-wiki-core/notes";
import type { Note } from "agent-wiki-core/notes";
import { recordEvidenceFindings } from "./check-record.ts";
import { emailMatches, phoneMatches } from "./contact-rule.ts";
import { findDuplicates } from "./duplicate-groups.ts";
import { absoluteLinkTargets } from "./link-targets.ts";

const contactFamilies: readonly string[] = ["person", "me", "organization"];

const nameWord = /^(?=.*\p{L})[\p{L}\p{M}'\u2019.-]+$/u;

function isFullPersonName(title: string | null): boolean {
  if (title === null) return false;
  const words = title.trim().split(/\s+/);
  return words.length >= 2 && words.every((word) => nameWord.test(word));
}

function personTitleFindings(
  note: Note,
  family: Family | null,
): WikiRuleFinding[] {
  if (family?.family !== "person") return [];
  if (isFullPersonName(note.title)) return [];
  const detail =
    note.title === null
      ? "person title is missing; expected first and last name"
      : `person title "${note.title}" needs first and last name`;
  return [{ path: note.path, kind: "person-title-incomplete", detail }];
}

function contactBodyFindings(
  note: Note,
  family: Family | null,
): WikiRuleFinding[] {
  if (family === null || !contactFamilies.includes(family.family)) return [];
  const body = bodyOf(note);
  const phones = phoneMatches(body).map(
    (phone): WikiRuleFinding => ({
      path: note.path,
      kind: "phone-in-body",
      detail: `phone number in body: ${phone}`,
    }),
  );
  const emails = emailMatches(body).map(
    (email): WikiRuleFinding => ({
      path: note.path,
      kind: "email-in-body",
      detail: `email address in body: ${email}`,
    }),
  );
  return [...phones, ...emails];
}

function absoluteLinkFindings(note: Note): WikiRuleFinding[] {
  const folder = note.path.slice(0, note.path.lastIndexOf("/") + 1);
  return absoluteLinkTargets(bodyOf(note)).map((target) => ({
    path: note.path,
    kind: "absolute-link",
    detail: `${target} is not a relative link; cite it with a path relative to ${folder}`,
  }));
}

export const noteRules: NoteRules = (note, family, table) => [
  ...personTitleFindings(note, family),
  ...contactBodyFindings(note, family),
  ...absoluteLinkFindings(note),
  ...recordEvidenceFindings(note, folderOf(note.path), table),
];

export const crossRecordRules: CrossRecordRules = (records, table) => {
  const unfiledPrefix =
    table.unfiledFolder === null
      ? null
      : table.unfiledFolder.endsWith("/")
        ? table.unfiledFolder
        : `${table.unfiledFolder}/`;
  const filed =
    unfiledPrefix === null
      ? records
      : records.filter((note) => !note.path.startsWith(unfiledPrefix));
  return findDuplicates(filed).duplicates.flatMap((group) => {
    const familySuffix =
      group.family === null ? "" : ` in family ${group.family}`;
    return group.paths.map((path): WikiRuleFinding => {
      const others = group.paths.filter((peer) => peer !== path).join(", ");
      return {
        path,
        kind: `duplicate-${group.kind}`,
        detail: `shares ${group.kind} "${group.value}"${familySuffix} with ${others}`,
      };
    });
  });
};
