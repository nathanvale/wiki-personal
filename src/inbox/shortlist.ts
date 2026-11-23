import { parseHeader } from "../wiki/markdown-files.ts";
import type { Note } from "../wiki/markdown-files.ts";
import { fieldsOf } from "../wiki/values.ts";
import {
  indexPeople,
  matchPeople,
  mentionText,
  recordIdsIn,
} from "./person-mentions.ts";
import type { PersonMatch } from "./person-mentions.ts";

function headerFields(block: string): Record<string, unknown> | null {
  try {
    return fieldsOf(Bun.YAML.parse(block)) ?? {};
  } catch {
    return null;
  }
}

function headerIds(fields: Record<string, unknown>): string[] {
  return ["person_id", "record_id"].flatMap((key) => {
    const value = fields[key];
    return (Array.isArray(value) ? value : [value]).flatMap((item: unknown) => {
      if (typeof item === "number") return [String(item)];
      return typeof item === "string" && item.trim() !== ""
        ? [item.trim()]
        : [];
    });
  });
}

const unreadableHeader =
  "The note's front matter could not be read, so its record IDs are unknown.";

function holdReason(
  ids: readonly string[],
  candidates: readonly PersonMatch[],
): string | null {
  if (ids.length > 1)
    return `Conflicting IDs on the unfiled note: ${ids.join(", ")}.`;
  const [id] = ids;
  if (
    id !== undefined &&
    !candidates.some((match) => match.matchedOn === "record-id")
  )
    return `No filed person has record ID ${id}. Check the source ID before choosing a person.`;
  const uncertain = candidates.flatMap(({ name, followedBy }) =>
    followedBy === null
      ? []
      : [
          `“${followedBy.mention}” is followed by “${followedBy.word}”, so the note may name someone other than ${name}.`,
        ],
  );
  if (uncertain.length > 0) return uncertain.join(" ");
  if (candidates.length === 0)
    return "No filed person's title or alias matched.";
  if (candidates.length > 1) {
    const names = candidates.map((person) => person.name).join(", ");
    if (id === undefined)
      return `More than one filed person matches: ${names}.`;
    const idOwners = candidates
      .filter((match) => match.matchedOn === "record-id")
      .map((person) => person.name);
    const mentioned = candidates
      .filter((match) => match.matchedOn !== "record-id")
      .map((person) => person.name);
    const explanation = `Record ID ${id} matches ${idOwners.join(", ")}.`;
    return mentioned.length > 0
      ? `${explanation} The note also names ${mentioned.join(", ")}.`
      : explanation;
  }
  return null;
}

export function inboxShortlist(
  inbox: readonly Note[],
  filedPeople: readonly Note[],
  personCardsOnly: boolean,
) {
  const people = indexPeople(filedPeople);
  const readyForReview = [];
  const hold = [];
  for (const note of inbox) {
    const { block, body } = parseHeader(note.text);
    const fields = headerFields(block);
    if (personCardsOnly && fields?.["type"] !== "person") {
      hold.push({
        path: note.path,
        title: note.title,
        candidates: [],
        reason:
          "The source needs a readable type: person header for this view. Review its family.",
      });
      continue;
    }
    const text = mentionText(note.title, body);
    const ids = [
      ...new Set([...headerIds(fields ?? {}), ...recordIdsIn(people, text)]),
    ];
    const candidates = matchPeople(people, text, ids);
    const row = { path: note.path, title: note.title, candidates };
    const reason =
      fields === null ? unreadableHeader : holdReason(ids, candidates);
    const [candidate] = candidates;
    if (reason !== null) hold.push({ ...row, reason });
    else if (candidate !== undefined) {
      const field =
        candidate.matchedOn === "record-id" ? "record ID" : candidate.matchedOn;
      readyForReview.push({
        ...row,
        reason: `“${candidate.mention}” matches the ${field} of ${candidate.name}.`,
      });
    }
  }
  return { readyForReview, hold };
}
