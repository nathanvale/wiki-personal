import { collectContactHandles } from "../shared/contact-handles.ts";
import type { indexPeople, PersonMatch } from "./person-mentions.ts";

type ContactOwner = { name: string; path: string; source: string };

function trimmed(sources: readonly string[]): string[] {
  return sources.map((source) => source.trim());
}

export function contactOwners(
  people: ReturnType<typeof indexPeople>,
  fields: Record<string, unknown>,
): ContactOwner[] {
  const sources = new Set(
    trimmed(collectContactHandles(fields).contactSources),
  );
  return people.flatMap(({ name, path, contactSources }) => {
    const source = trimmed(contactSources).find((item) => sources.has(item));
    return source === undefined ? [] : [{ name, path, source }];
  });
}

export function withContactOwners(
  candidates: readonly PersonMatch[],
  owners: readonly ContactOwner[],
): PersonMatch[] {
  const named = new Set(candidates.map((match) => match.path));
  return [
    ...candidates,
    ...owners
      .filter((owner) => !named.has(owner.path))
      .map(({ name, path, source }) => ({
        name,
        path,
        mention: source,
        matchedOn: "contact-source" as const,
        followedBy: null,
      })),
  ];
}

export function contactConflict(
  owners: readonly ContactOwner[],
  candidates: readonly PersonMatch[],
): string | null {
  const [owner, ...otherOwners] = owners;
  if (owner === undefined) return null;
  if (otherOwners.length > 0)
    return `The note's contact sources belong to more than one filed person: ${owners.map((item) => item.name).join(", ")}.`;
  const lead = `Contact source ${owner.source} belongs to ${owner.name}`;
  const idOwner = candidates.find(
    (match) => match.matchedOn === "record-id" && match.path !== owner.path,
  );
  if (idOwner !== undefined)
    return `${lead}, but record ID ${idOwner.mention} belongs to ${idOwner.name}.`;
  const others = candidates
    .filter((match) => match.path !== owner.path)
    .map((match) => match.name);
  return others.length > 0
    ? `${lead}, but the note also names ${others.join(", ")}.`
    : null;
}
