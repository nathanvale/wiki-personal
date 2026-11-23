import { posix } from "node:path";
import type { Family, FamilyTable } from "../families/family-table.ts";
import { isoDate } from "../wiki/ledgers.ts";
import { normalized, texts } from "../wiki/markdown-files.ts";
import { fieldsOf, nonBlank } from "../wiki/values.ts";

export type UnmappedProperty = {
  readonly key: string;
  readonly value: string;
};

const mappedFrontMatterKeys = new Set([
  "title",
  "type",
  "status",
  "summary",
  "person_id",
  "record_id",
  "aliases",
  "contact_sources",
  "source_handles",
  "sources",
  "tags",
  "updated",
  "slug",
]);

function propertyText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.trim() === "" ? null : value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  return JSON.stringify(value);
}

export function collectUnmappedProperties(options: {
  readonly properties: Record<string, unknown>;
  readonly sourceTags: readonly string[];
  readonly keptTags: readonly string[];
  readonly updatedBorrowed: boolean;
}): UnmappedProperty[] {
  const result: UnmappedProperty[] = [];
  for (const [key, raw] of Object.entries(options.properties)) {
    if (mappedFrontMatterKeys.has(key)) continue;
    const text = propertyText(raw);
    if (text !== null) result.push({ key, value: text });
  }
  const kept = new Set(options.keptTags);
  for (const tag of uniqueStrings(options.sourceTags)) {
    if (!kept.has(tag)) result.push({ key: "tags", value: tag });
  }
  if (!options.updatedBorrowed) {
    const updated = propertyText(options.properties["updated"]);
    if (updated !== null) result.push({ key: "updated", value: updated });
  }
  return result;
}

export function dateValue(value: unknown): string | null {
  if (value instanceof Date) return isoDate(value.toISOString().slice(0, 10));
  return isoDate(nonBlank(value));
}

export function slugOf(text: string, fallbackPath: string): string {
  const slug = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug !== "") return slug;
  const base = fallbackPath.split("/").at(-1) ?? "record";
  return base.replace(/\.md$/i, "");
}

export function rebasedLinks(
  text: string,
  sourceFolder: string,
  recordFolder: string,
): string {
  return text.replace(
    /\]\((?![a-z][a-z0-9+.-]*:|#|\/)([^)\s]+)\)/gi,
    (_all, target: string) =>
      `](${posix.relative(recordFolder, posix.join(sourceFolder, target))})`,
  );
}

export function playgroundSourceLink(
  sources: readonly string[],
): string | null {
  const qmd = sources.find((item) => item.startsWith("qmd://vault/context/"));
  if (qmd === undefined) return null;
  const relative = qmd.slice("qmd://vault/context/".length);
  return relative === ""
    ? null
    : `../../../my-second-brain-playground/${relative}`;
}

function uniqueStrings(items: readonly string[]): string[] {
  return [...new Set(items)];
}

function googleContactSources(value: unknown): string[] {
  return texts(value).map((item) =>
    item.includes(":") ? item : `google:${item}`,
  );
}

export function collectContactHandles(properties: Record<string, unknown>): {
  readonly contactSources: string[];
  readonly droppedHandles: string[];
} {
  const existing = texts(properties["contact_sources"]);
  const handles = fieldsOf(properties["source_handles"]);
  if (handles === null)
    return { contactSources: uniqueStrings(existing), droppedHandles: [] };
  const entries = Object.entries(handles).map(([key, value]) => ({
    key: key.toLowerCase(),
    value,
  }));
  const google = entries
    .filter((entry) => entry.key === "google_contacts")
    .flatMap((entry) => googleContactSources(entry.value));
  const dropped = entries
    .filter(
      (entry) =>
        entry.key !== "google_contacts" && texts(entry.value).length > 0,
    )
    .map((entry) => entry.key);
  return {
    contactSources: uniqueStrings([...existing, ...google]),
    droppedHandles: uniqueStrings(dropped),
  };
}

export function collectAliases(
  sourceTitle: string | null,
  finalTitle: string,
  sourceAliases: readonly string[],
): string[] {
  const seen = new Set<string>([normalized(finalTitle)]);
  const aliases: string[] = [];
  const candidates = [
    ...(sourceTitle === null ? [] : [sourceTitle]),
    ...sourceAliases,
  ];
  for (const name of candidates) {
    const key = normalized(name);
    if (key === "" || seen.has(key)) continue;
    seen.add(key);
    aliases.push(name);
  }
  return aliases;
}

export function collectTags(
  sourceTags: readonly string[],
  table: FamilyTable,
): string[] {
  const approved = uniqueStrings(
    sourceTags.filter((tag) => table.discoveryTags.includes(tag)),
  ).slice(0, table.discoveryTagLimit);
  return [table.baseTag, ...approved];
}

function formatRecordId(recordId: string | null): string {
  if (recordId === null) return 'record_id: ""';
  return /^[A-Za-z0-9_.-]+$/.test(recordId)
    ? `record_id: ${recordId}`
    : `record_id: ${JSON.stringify(recordId)}`;
}

export function buildFrontMatter(options: {
  readonly title: string;
  readonly status: string;
  readonly today: string;
  readonly tags: readonly string[];
  readonly recordId: string | null;
  readonly family: Family;
  readonly aliases: readonly string[];
  readonly contactSources: readonly string[];
  readonly summary: string | null;
}): string {
  const lines = [
    "---",
    "type: entity",
    `title: ${JSON.stringify(options.title)}`,
    `status: ${options.status}`,
    `created: "${options.today}"`,
    `updated: "${options.today}"`,
    `tags: [${options.tags.join(", ")}]`,
    formatRecordId(options.recordId),
    `family: ${options.family.family}`,
  ];
  if (options.family.extraProperties.includes("aliases: []"))
    lines.push(
      `aliases: [${options.aliases.map((item) => JSON.stringify(item)).join(", ")}]`,
    );
  if (options.family.extraProperties.includes("contact_sources: []"))
    lines.push(
      `contact_sources: [${options.contactSources.map((item) => JSON.stringify(item)).join(", ")}]`,
    );
  if (options.summary !== null)
    lines.push(`summary: ${JSON.stringify(options.summary)}`);
  lines.push("---");
  return lines.join("\n");
}
