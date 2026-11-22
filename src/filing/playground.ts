import type { Family, FamilyTable } from "../families/family-table.ts";
import { checkRecord } from "../records/check-record.ts";
import type { Finding } from "../records/check-record.ts";
import { isoDate } from "../wiki/ledgers.ts";
import {
  asWritten,
  normalized,
  parseHeader,
  parseNote,
  splitMarkdownSections,
} from "../wiki/markdown-files.ts";
import type { MarkdownSection } from "../wiki/markdown-files.ts";
import { fieldsOf, nonBlank } from "../wiki/values.ts";

export type BorrowedDate = {
  readonly section: string;
  readonly date: string;
  readonly from: string;
  readonly detail: string;
};

export type FilingPlan = {
  readonly source: string;
  readonly targetPath: string;
  readonly family: string;
  readonly sourceFormat: "playground";
  readonly record: string;
  readonly unmappedHeadings: readonly string[];
  readonly droppedHandles: readonly string[];
  readonly borrowedDates: readonly BorrowedDate[];
  readonly findings: readonly Finding[];
};

type FilingPlanInput = {
  readonly sourcePath: string;
  readonly sourceText: string;
  readonly family: Family;
  readonly explicitTitle: string | null;
  readonly today: string;
};

type SectionMappingState = {
  readonly familyHeadingKeys: ReadonlySet<string>;
  readonly sourceUpdated: string | null;
  readonly playgroundLink: string;
  readonly keepWords: ReadonlySet<string>;
  readonly mapped: Map<string, string>;
  readonly unmappedHeadings: string[];
  readonly borrowedDates: BorrowedDate[];
  provenanceBody: string | null;
};

function stringList(value: unknown): string[] {
  const items: unknown[] = Array.isArray(value) ? value : [value];
  return items.map(nonBlank).filter((item): item is string => item !== null);
}

function dateValue(value: unknown): string | null {
  if (value instanceof Date) return isoDate(value.toISOString().slice(0, 10));
  return isoDate(nonBlank(value));
}

function slugOf(text: string, fallbackPath: string): string {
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

function shiftRelativeLinks(text: string): string {
  return text.replace(/\]\(\.\.\/\.\.\/([^.)][^)]*)\)/g, "](../../../$1)");
}

function playgroundSourceLink(
  sourcePath: string,
  family: Family,
  sources: readonly string[],
): string {
  const qmd = sources.find((item) => item.startsWith("qmd://vault/context/"));
  if (qmd !== undefined) {
    const relative = qmd.slice("qmd://vault/context/".length);
    return `../../../my-second-brain-playground/${relative}`;
  }
  const folder = family.folder.replace(/^wiki\//, "");
  const file = sourcePath.split("/").at(-1) ?? "note.md";
  return `../../../my-second-brain-playground/${folder}${file}`;
}

function uniqueStrings(items: readonly string[]): string[] {
  return [...new Set(items)];
}

function googleContactSources(value: unknown): string[] {
  return stringList(value).map((item) =>
    item.includes(":") ? item : `google:${item}`,
  );
}

function collectContactHandles(properties: Record<string, unknown>): {
  readonly contactSources: string[];
  readonly droppedHandles: string[];
} {
  const existing = stringList(properties["contact_sources"]);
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
        entry.key !== "google_contacts" && stringList(entry.value).length > 0,
    )
    .map((entry) => entry.key);
  return {
    contactSources: uniqueStrings([...existing, ...google]),
    droppedHandles: uniqueStrings(dropped),
  };
}

function collectAliases(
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

function collectTags(
  sourceTags: readonly string[],
  table: FamilyTable,
): string[] {
  const approved = uniqueStrings(
    sourceTags.filter((tag) => table.discoveryTags.includes(tag)),
  ).slice(0, table.discoveryTagLimit);
  return [table.baseTag, ...approved];
}

function lowerSentenceStart(
  text: string,
  keepWords: ReadonlySet<string>,
): string {
  const word = /^([A-Za-z][A-Za-z'\u2019-]*)/.exec(text)?.[1];
  if (word === undefined || word === "I" || word === "Nathan") return text;
  if (word.length >= 2 && word === word.toUpperCase()) return text;
  if (keepWords.has(word.toLowerCase())) return text;
  return `${word.slice(0, 1).toLowerCase()}${text.slice(1)}`;
}

function bulletItems(body: string): string[] {
  const items: string[] = [];
  for (const line of body.split("\n")) {
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    if (bullet !== null) {
      items.push((bullet[1] ?? "").trim());
    } else if (items.length > 0 && /^\s+\S/.test(line)) {
      const last = items.pop() ?? "";
      items.push(`${last} ${line.trim()}`);
    }
  }
  return items.filter((item) => item !== "");
}

function mapRelationshipProfile(
  body: string,
  unmapped: string[],
): string | null {
  const { preamble, sections } = splitMarkdownSections(body, 3);
  const parts = preamble === "" ? [] : [preamble];
  for (const sub of sections) {
    if (sub.key === "relationship") {
      if (sub.body !== "") parts.push(sub.body);
    } else {
      unmapped.push(`Relationship Profile > ${sub.name}`);
    }
  }
  return parts.length > 0 ? parts.join("\n\n") : null;
}

function mapNathanToldUs(
  body: string,
  sourceUpdated: string | null,
  playgroundLink: string,
  keepWords: ReadonlySet<string>,
  borrowedDates: BorrowedDate[],
): string | null {
  const claims = bulletItems(body);
  if (claims.length === 0) return null;
  return claims
    .map((raw) => {
      const own = /^as of (\d{4}-\d{2}-\d{2})[,.:;\s]+(.*)$/i.exec(raw);
      const ownDate = own === null ? null : isoDate(own[1]);
      const bodyText = ownDate === null ? raw : (own?.[2] ?? "").trim();
      const cleaned = bodyText.replace(/^nathan['\u2019]s report:\s*/i, "");
      const phrased = lowerSentenceStart(cleaned, keepWords);
      const linkSuffix = `([playground note](${playgroundLink}))`;
      if (ownDate !== null)
        return `- As of ${ownDate}, Nathan's report: ${phrased} ${linkSuffix}`;
      if (sourceUpdated !== null) {
        borrowedDates.push({
          section: "Current relationship context",
          date: sourceUpdated,
          from: "source front matter updated",
          detail: phrased,
        });
        return `- As of ${sourceUpdated}, Nathan's report: ${phrased} ${linkSuffix}`;
      }
      return `- Nathan's report: ${phrased} ${linkSuffix}`;
    })
    .join("\n");
}

function mapProvenance(
  provenanceBody: string | null,
  today: string,
  playgroundLink: string,
): string {
  const base = `Filed on ${today} from the [playground note](${playgroundLink})`;
  if (provenanceBody === null || provenanceBody === "") return `- ${base}.`;
  const promoted =
    /Promoted\b.*?\bon\s+(\d{4}-\d{2}-\d{2})\s+from\s+the\s+(\[[^\]]+\]\([^)]+\))/i.exec(
      provenanceBody,
    );
  if (promoted !== null) {
    const promotedDate = promoted[1] ?? "";
    const historicalLink = shiftRelativeLinks(promoted[2] ?? "");
    const notReverified =
      /does not reverify the source claims|not reverified/i.test(provenanceBody)
        ? " The source claims were not reverified."
        : "";
    return `- ${base}, which was promoted on ${promotedDate} from the ${historicalLink}.${notReverified}`;
  }
  const shifted = shiftRelativeLinks(provenanceBody)
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => (part.startsWith("- ") ? part : `- ${part}`));
  return [`- ${base}.`, ...shifted].join("\n");
}

function formatRecordId(recordId: string | null): string {
  if (recordId === null) return 'record_id: ""';
  return /^[A-Za-z0-9_.-]+$/.test(recordId)
    ? `record_id: ${recordId}`
    : `record_id: ${JSON.stringify(recordId)}`;
}

function buildFrontMatter(options: {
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

function keepNameWords(
  title: string,
  aliases: readonly string[],
): ReadonlySet<string> {
  return new Set(
    [title, ...aliases]
      .flatMap((name) => name.split(/\s+/))
      .map((word) => word.toLowerCase())
      .filter((word) => word !== ""),
  );
}

function setIfPresent(
  mapped: Map<string, string>,
  key: string,
  value: string | null,
): void {
  if (value !== null && value !== "") mapped.set(key, value);
}

type SectionMapper = (
  section: MarkdownSection,
  state: SectionMappingState,
) => boolean;

const sectionMappers: Readonly<Record<string, SectionMapper>> = {
  provenance: (section, state) => {
    state.provenanceBody = section.body;
    return true;
  },
  "relationship profile": (section, state) => {
    if (!state.familyHeadingKeys.has("context")) return false;
    setIfPresent(
      state.mapped,
      "context",
      mapRelationshipProfile(section.body, state.unmappedHeadings),
    );
    return true;
  },
  context: (section, state) => {
    if (!state.familyHeadingKeys.has("context")) return false;
    setIfPresent(state.mapped, "context", section.body);
    return true;
  },
  "nathan told us": (section, state) => {
    if (!state.familyHeadingKeys.has("current relationship context"))
      return false;
    setIfPresent(
      state.mapped,
      "current relationship context",
      mapNathanToldUs(
        section.body,
        state.sourceUpdated,
        state.playgroundLink,
        state.keepWords,
        state.borrowedDates,
      ),
    );
    return true;
  },
  "open questions": (section, state) => {
    if (!state.familyHeadingKeys.has("open questions")) return false;
    setIfPresent(state.mapped, "open questions", section.body);
    return true;
  },
};

function mapSourceSection(
  section: MarkdownSection,
  state: SectionMappingState,
): void {
  const mapper = sectionMappers[section.key];
  if (mapper === undefined || !mapper(section, state))
    state.unmappedHeadings.push(section.name);
}

function renderSectionBlocks(
  family: Family,
  mapped: ReadonlyMap<string, string>,
): string[] {
  return family.headings.flatMap((heading) => {
    const content = mapped.get(heading.name.toLowerCase());
    if (content !== undefined) return [`## ${heading.name}\n\n${content}`];
    return heading.optional
      ? []
      : [`## ${heading.name}\n\n<!-- ${heading.hint} -->`];
  });
}

export function planPlaygroundFiling(
  input: FilingPlanInput,
  table: FamilyTable,
): FilingPlan {
  const { block, properties, body } = parseHeader(input.sourceText);
  const sourceTitle = nonBlank(properties["title"]);
  const title = nonBlank(input.explicitTitle) ?? sourceTitle ?? "";
  const aliases = collectAliases(
    sourceTitle,
    title,
    stringList(properties["aliases"]),
  );
  const { contactSources, droppedHandles } = collectContactHandles(properties);
  const rawSummary = nonBlank(properties["summary"]);
  const summary =
    rawSummary === null
      ? null
      : rawSummary.replace(/\bthis pilot note\b/gi, "this note");
  const playgroundLink = playgroundSourceLink(
    input.sourcePath,
    input.family,
    stringList(properties["sources"]),
  );
  const state: SectionMappingState = {
    familyHeadingKeys: new Set(
      input.family.headings.map((heading) => heading.name.toLowerCase()),
    ),
    sourceUpdated: dateValue(properties["updated"]),
    playgroundLink,
    keepWords: keepNameWords(title, aliases),
    mapped: new Map<string, string>(),
    unmappedHeadings: [],
    borrowedDates: [],
    provenanceBody: null,
  };
  for (const section of splitMarkdownSections(body, 2).sections)
    mapSourceSection(section, state);
  if (state.familyHeadingKeys.has("evidence"))
    state.mapped.set(
      "evidence",
      mapProvenance(state.provenanceBody, input.today, playgroundLink),
    );
  const frontMatter = buildFrontMatter({
    title,
    status: nonBlank(properties["status"]) ?? "active",
    today: input.today,
    tags: collectTags(stringList(properties["tags"]), table),
    recordId: asWritten(block, "person_id") ?? asWritten(block, "record_id"),
    family: input.family,
    aliases,
    contactSources,
    summary,
  });
  const sectionBlocks = renderSectionBlocks(input.family, state.mapped);
  const record = `${frontMatter}\n\n# ${title}\n\n${sectionBlocks.join("\n\n")}\n`;
  const targetPath = `${input.family.folder}${slugOf(title, input.sourcePath)}.md`;
  return {
    source: input.sourcePath,
    targetPath,
    family: input.family.family,
    sourceFormat: "playground",
    record,
    unmappedHeadings: state.unmappedHeadings,
    droppedHandles,
    borrowedDates: state.borrowedDates,
    findings: checkRecord(parseNote(targetPath, record), table),
  };
}
