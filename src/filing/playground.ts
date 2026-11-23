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

type UnmappedText = {
  readonly section: string;
  readonly text: string;
};

export type FilingPlan = {
  readonly source: string;
  readonly targetPath: string;
  readonly family: string;
  readonly sourceFormat: "playground";
  readonly record: string;
  readonly unmappedHeadings: readonly string[];
  readonly unmappedText: readonly UnmappedText[];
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
  readonly mapped: Map<string, string>;
  readonly unmappedHeadings: string[];
  readonly borrowedDates: BorrowedDate[];
  readonly provenanceParts: string[];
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

type ClaimBlock = {
  readonly kind: "bullet" | "prose";
  text: string;
};

function appendClaimLine(
  line: string,
  open: ClaimBlock | null,
  blocks: ClaimBlock[],
): ClaimBlock | null {
  if (line.trim() === "") return null;
  const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
  if (bullet !== null) {
    const next: ClaimBlock = { kind: "bullet", text: bullet[1] ?? "" };
    blocks.push(next);
    return next;
  }
  const canContinue =
    open !== null && (open.kind === "prose" || /^\s+\S/.test(line));
  if (canContinue) {
    open.text = `${open.text}\n${line}`;
    return open;
  }
  const prose: ClaimBlock = { kind: "prose", text: line };
  blocks.push(prose);
  return prose;
}

function claimBlocks(body: string): ClaimBlock[] {
  const blocks: ClaimBlock[] = [];
  let open: ClaimBlock | null = null;
  for (const line of body.split("\n"))
    open = appendClaimLine(line, open, blocks);
  return blocks.filter((block) => block.text.trim() !== "");
}

function unmappedPreamble(preamble: string): UnmappedText[] {
  const rest = preamble.replace(/^#[ \t]+.*$/m, "").trim();
  return rest === "" ? [] : [{ section: "(preamble)", text: rest }];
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

function formatClaimBullet(
  raw: string,
  sourceUpdated: string | null,
  playgroundLink: string,
  borrowedDates: BorrowedDate[],
): string {
  const own = /^as of (\d{4}-\d{2}-\d{2})[,.:;\s]+([\s\S]*)$/i.exec(raw);
  const ownDate = own === null ? null : isoDate(own[1]);
  const bodyText = ownDate === null ? raw : (own?.[2] ?? "").trimStart();
  const cleaned = bodyText.replace(/^nathan['\u2019]s report:\s*/i, "");
  const linkSuffix = `([playground note](${playgroundLink}))`;
  if (ownDate !== null)
    return `- As of ${ownDate}, Nathan's report: ${cleaned} ${linkSuffix}`;
  if (sourceUpdated !== null) {
    borrowedDates.push({
      section: "Current relationship context",
      date: sourceUpdated,
      from: "source front matter updated",
      detail: cleaned,
    });
    return `- As of ${sourceUpdated}, Nathan's report: ${cleaned} ${linkSuffix}`;
  }
  return `- Nathan's report: ${cleaned} ${linkSuffix}`;
}

function mapNathanToldUs(
  body: string,
  sourceUpdated: string | null,
  playgroundLink: string,
  borrowedDates: BorrowedDate[],
): string | null {
  const blocks = claimBlocks(body);
  if (blocks.length === 0) return null;
  let output = "";
  let previousKind: ClaimBlock["kind"] | null = null;
  for (const block of blocks) {
    const rendered =
      block.kind === "bullet"
        ? formatClaimBullet(
            block.text,
            sourceUpdated,
            playgroundLink,
            borrowedDates,
          )
        : block.text;
    const separator =
      previousKind === null
        ? ""
        : previousKind === "bullet" && block.kind === "bullet"
          ? "\n"
          : "\n\n";
    output = `${output}${separator}${rendered}`;
    previousKind = block.kind;
  }
  return output;
}

function mapProvenance(
  provenanceParts: readonly string[],
  today: string,
  playgroundLink: string,
): string {
  const filingLine = `- Filed on ${today} from the [playground note](${playgroundLink}).`;
  const retained = provenanceParts.filter((part) => part !== "");
  return retained.length === 0
    ? filingLine
    : `${retained.join("\n\n")}\n\n${filingLine}`;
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

function appendIfPresent(
  mapped: Map<string, string>,
  key: string,
  value: string | null,
): void {
  if (value === null || value === "") return;
  const existing = mapped.get(key);
  mapped.set(key, existing === undefined ? value : `${existing}\n\n${value}`);
}

type SectionMapper = (
  section: MarkdownSection,
  state: SectionMappingState,
) => boolean;

const sectionMappers: Readonly<Record<string, SectionMapper>> = {
  provenance: (section, state) => {
    if (section.body !== "") state.provenanceParts.push(section.body);
    return true;
  },
  "relationship profile": (section, state) => {
    if (!state.familyHeadingKeys.has("context")) return false;
    appendIfPresent(
      state.mapped,
      "context",
      mapRelationshipProfile(section.body, state.unmappedHeadings),
    );
    return true;
  },
  context: (section, state) => {
    if (!state.familyHeadingKeys.has("context")) return false;
    appendIfPresent(state.mapped, "context", section.body);
    return true;
  },
  "nathan told us": (section, state) => {
    if (!state.familyHeadingKeys.has("current relationship context"))
      return false;
    appendIfPresent(
      state.mapped,
      "current relationship context",
      mapNathanToldUs(
        section.body,
        state.sourceUpdated,
        state.playgroundLink,
        state.borrowedDates,
      ),
    );
    return true;
  },
  "open questions": (section, state) => {
    if (!state.familyHeadingKeys.has("open questions")) return false;
    appendIfPresent(state.mapped, "open questions", section.body);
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
  const summary = nonBlank(properties["summary"]);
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
    mapped: new Map<string, string>(),
    unmappedHeadings: [],
    borrowedDates: [],
    provenanceParts: [],
  };
  const split = splitMarkdownSections(body, 2);
  for (const section of split.sections) mapSourceSection(section, state);
  const unmappedText = unmappedPreamble(split.preamble);
  if (state.familyHeadingKeys.has("evidence"))
    appendIfPresent(
      state.mapped,
      "evidence",
      mapProvenance(state.provenanceParts, input.today, playgroundLink),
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
    unmappedText,
    droppedHandles,
    borrowedDates: state.borrowedDates,
    findings: checkRecord(parseNote(targetPath, record), table),
  };
}
