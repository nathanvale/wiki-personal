import { asWritten, parseHeader } from "../wiki/markdown-files.ts";
import type { Note } from "../wiki/markdown-files.ts";
import { indexPeople, matchPeople, mentionText } from "./person-mentions.ts";
import type { PersonMatch } from "./person-mentions.ts";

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
) {
  const people = indexPeople(filedPeople);
  const readyForReview = [];
  const hold = [];
  for (const note of inbox) {
    const { block, body } = parseHeader(note.text);
    const ids = [
      ...new Set(
        [asWritten(block, "person_id"), note.recordId].filter(
          (id) => id !== null,
        ),
      ),
    ];
    const candidates = matchPeople(people, mentionText(note.title, body), ids);
    const row = { path: note.path, title: note.title, candidates };
    const reason = holdReason(ids, candidates);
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
