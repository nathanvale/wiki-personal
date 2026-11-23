import { posix } from "node:path";
import type { Family, FamilyTable } from "../families/family-table.ts";
import { isoDate } from "../wiki/ledgers.ts";
import { normalized, texts } from "../wiki/markdown-files.ts";
import { fieldsOf, nonBlank } from "../wiki/values.ts";

export type UnmappedProperty = {
  readonly key: string;
  readonly value: string;
};

export type PlannedRecord = {
  readonly properties: Record<string, unknown>;
  readonly text: string;
  readonly slug: string;
  readonly updatedBorrowed: boolean;
};

function propertyText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.trim() === "" ? null : value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  return JSON.stringify(value);
}

function propertyValues(value: unknown): string[] {
  const items: unknown[] = Array.isArray(value) ? value : [value];
  return items
    .map(propertyText)
    .filter((item): item is string => item !== null);
}

function ownProperty(
  properties: Readonly<Record<string, unknown>>,
  key: string,
): unknown {
  return Object.hasOwn(properties, key) ? properties[key] : undefined;
}

function holds(planned: PlannedRecord, key: string, value: string): boolean {
  return propertyValues(ownProperty(planned.properties, key)).includes(value);
}

function holdsName(planned: PlannedRecord, value: string): boolean {
  const names = [
    ...propertyValues(planned.properties["title"]),
    ...propertyValues(planned.properties["aliases"]),
  ].map(normalized);
  return names.includes(normalized(value));
}

type CarriedCheck = (value: string, planned: PlannedRecord) => boolean;

const carriedChecks: ReadonlyMap<string, CarriedCheck> = new Map(
  Object.entries({
    title: (value, planned) => holdsName(planned, value),
    aliases: (value, planned) => holdsName(planned, value),
    person_id: (value, planned) => holds(planned, "record_id", value),
    record_id: (value, planned) => holds(planned, "record_id", value),
    sources: (value, planned) => {
      const link = playgroundSourceLink([value]);
      return link !== null && planned.text.includes(`](${link})`);
    },
    slug: (value, planned) => value === planned.slug,
    updated: (value, planned) =>
      planned.updatedBorrowed || holds(planned, "updated", value),
  } satisfies Record<string, CarriedCheck>),
);

function uncarriedHandleValues(
  raw: unknown,
  planned: PlannedRecord,
): UnmappedProperty[] {
  const handles = fieldsOf(raw);
  if (handles === null)
    return propertyValues(raw).map((value) => ({
      key: "source_handles",
      value,
    }));
  return Object.entries(handles).flatMap(([handle, values]) => {
    const isGoogle = handle.toLowerCase() === "google_contacts";
    return propertyValues(values)
      .filter(
        (value) =>
          !isGoogle ||
          !googleContactSources(value).every((source) =>
            holds(planned, "contact_sources", source),
          ),
      )
      .map((value) => ({ key: `source_handles.${handle}`, value }));
  });
}

function uncarriedValues(
  key: string,
  raw: unknown,
  planned: PlannedRecord,
): UnmappedProperty[] {
  if (key === "source_handles") return uncarriedHandleValues(raw, planned);
  const carried =
    carriedChecks.get(key) ?? ((value: string) => holds(planned, key, value));
  return propertyValues(raw)
    .filter((value) => !carried(value, planned))
    .map((value) => ({ key, value }));
}

export function collectUnmappedProperties(
  properties: Record<string, unknown>,
  planned: PlannedRecord,
): UnmappedProperty[] {
  const seen = new Set<string>();
  return Object.entries(properties)
    .flatMap(([key, raw]) => uncarriedValues(key, raw, planned))
    .filter((item) => {
      const identity = JSON.stringify([item.key, item.value]);
      if (seen.has(identity)) return false;
      seen.add(identity);
      return true;
    });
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
