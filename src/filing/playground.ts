import { posix } from "node:path";
import type { Family, FamilyTable, Variant } from "agent-wiki-core/family";
import { isoDate } from "../shared/ledgers.ts";
import {
  asWritten,
  parseHeader,
  parseNote,
  splitMarkdownSections,
} from "agent-wiki-core/notes";
import type { Note } from "agent-wiki-core/notes";
import type { MarkdownSection } from "agent-wiki-core/notes";
import { collectContactHandles } from "../shared/contact-handles.ts";
import { expectedNotePath, firstHeading } from "agent-wiki-core/note-name";
import { nonBlank, texts } from "../shared/values.ts";
import {
  buildFrontMatter,
  collectAliases,
  collectTags,
  collectUnmappedProperties,
  dateValue,
  playgroundSourceLink,
  rebasedLinks,
  slugOf,
} from "./front-matter.ts";
import type { UnmappedProperty } from "./front-matter.ts";
import { headingKey, selectPlannedVariant } from "./variant.ts";
import type { PlannedHeading } from "./variant.ts";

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

export type FilingPlan<RecordFinding> = {
  readonly source: string;
  readonly targetPath: string;
  readonly family: string;
  readonly proposedVariant?: string | null;
  readonly sourceFormat: "playground";
  readonly record: string;
  readonly unmappedHeadings: readonly string[];
  readonly unmappedText: readonly UnmappedText[];
  readonly unmappedProperties: readonly UnmappedProperty[];
  readonly droppedHandles: readonly string[];
  readonly borrowedDates: readonly BorrowedDate[];
  readonly findings: readonly RecordFinding[];
};

type FilingPlanInput = {
  readonly sourcePath: string;
  readonly sourceText: string;
  readonly family: Family;
  readonly explicitVariant: Variant | null;
  readonly explicitTitle: string | null;
  readonly canonicalPath: string | null;
  readonly today: string;
};

type SectionMappingState = {
  readonly familyHeadingKeys: ReadonlySet<string>;
  readonly variantHeadingKeys: ReadonlySet<string>;
  readonly sourceUpdated: string | null;
  readonly playgroundLink: string;
  readonly sourceFolder: string;
  readonly recordFolder: string;
  readonly mapped: Map<string, string>;
  readonly unmappedHeadings: string[];
  readonly unmappedText: UnmappedText[];
  readonly borrowedDates: BorrowedDate[];
  readonly provenanceParts: string[];
};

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
  const bullet = /^[-*+]\s+(.*)$/.exec(line);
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

function unmappedPreamble(preamble: string, title: string): UnmappedText[] {
  const heading = /^#[ \t]+(.*)$/m.exec(preamble);
  const headingCarried =
    heading !== null && (heading[1] ?? "").trim() === title.trim();
  const rest = (
    headingCarried ? preamble.replace(heading[0], "") : preamble
  ).trim();
  return rest === "" ? [] : [{ section: "(preamble)", text: rest }];
}

function mapRelationshipProfile(
  body: string,
  unmappedHeadings: string[],
  unmappedText: UnmappedText[],
): string | null {
  const { preamble, sections } = splitMarkdownSections(body, 3);
  const parts = preamble === "" ? [] : [preamble];
  for (const sub of sections) {
    if (sub.key === "relationship") {
      if (sub.body !== "") parts.push(sub.body);
    } else {
      const heading = `Relationship Profile > ${sub.name}`;
      unmappedHeadings.push(heading);
      if (sub.body !== "")
        unmappedText.push({ section: heading, text: sub.body });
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

const sectionMappers: ReadonlyMap<string, SectionMapper> = new Map(
  Object.entries({
    provenance: (section, state) => {
      if (section.body !== "")
        state.provenanceParts.push(
          rebasedLinks(section.body, state.sourceFolder, state.recordFolder),
        );
      return true;
    },
    "relationship profile": (section, state) => {
      if (!state.familyHeadingKeys.has("context")) return false;
      const mapped = mapRelationshipProfile(
        section.body,
        state.unmappedHeadings,
        state.unmappedText,
      );
      appendIfPresent(
        state.mapped,
        "context",
        mapped === null
          ? null
          : rebasedLinks(mapped, state.sourceFolder, state.recordFolder),
      );
      return true;
    },
    context: (section, state) => {
      if (!state.familyHeadingKeys.has("context")) return false;
      appendIfPresent(
        state.mapped,
        "context",
        rebasedLinks(section.body, state.sourceFolder, state.recordFolder),
      );
      return true;
    },
    "nathan told us": (section, state) => {
      if (!state.familyHeadingKeys.has("current relationship context"))
        return false;
      appendIfPresent(
        state.mapped,
        "current relationship context",
        mapNathanToldUs(
          rebasedLinks(section.body, state.sourceFolder, state.recordFolder),
          state.sourceUpdated,
          state.playgroundLink,
          state.borrowedDates,
        ),
      );
      return true;
    },
    "open questions": (section, state) => {
      if (!state.familyHeadingKeys.has("open questions")) return false;
      appendIfPresent(
        state.mapped,
        "open questions",
        rebasedLinks(section.body, state.sourceFolder, state.recordFolder),
      );
      return true;
    },
  } satisfies Record<string, SectionMapper>),
);

function mapSourceSection(
  section: MarkdownSection,
  state: SectionMappingState,
): void {
  const key = headingKey(section.name);
  const mapper = sectionMappers.get(key);
  if (mapper !== undefined && mapper(section, state)) return;
  if (state.variantHeadingKeys.has(key)) {
    appendIfPresent(
      state.mapped,
      key,
      rebasedLinks(section.body, state.sourceFolder, state.recordFolder),
    );
    return;
  }
  state.unmappedHeadings.push(section.name);
  if (section.body !== "")
    state.unmappedText.push({ section: section.name, text: section.body });
}

function renderSectionBlocks(
  headings: readonly PlannedHeading[],
  mapped: ReadonlyMap<string, string>,
): string[] {
  return headings.flatMap((heading) => {
    const content = mapped.get(headingKey(heading.name));
    if (content !== undefined) return [`## ${heading.name}\n\n${content}`];
    return heading.optional
      ? []
      : heading.hint === undefined || heading.hint.trim() === ""
        ? [`## ${heading.name}`]
        : [`## ${heading.name}\n\n<!-- ${heading.hint} -->`];
  });
}

export function isPlaygroundNote(sourceText: string): boolean {
  return (
    playgroundSourceLink(
      texts(parseHeader(sourceText).properties["sources"]),
    ) !== null
  );
}

function resolveTargetPath(
  input: FilingPlanInput,
  title: string,
  created: string | null,
  table: FamilyTable,
): { readonly slug: string; readonly targetPath: string } {
  const expected = expectedNotePath(
    { family: input.family.family, title, currentPath: null, created },
    table,
  );
  const slug = slugOf(title, input.sourcePath);
  const targetPath =
    input.canonicalPath ?? expected ?? `${input.family.folder}${slug}.md`;
  return { slug, targetPath };
}

function composeRecordText(
  frontMatter: string,
  title: string,
  sectionBlocks: readonly string[],
): string {
  return sectionBlocks.length === 0
    ? `${frontMatter}\n\n# ${title}\n`
    : `${frontMatter}\n\n# ${title}\n\n${sectionBlocks.join("\n\n")}\n`;
}

export function planPlaygroundFiling<RecordFinding>(
  input: FilingPlanInput,
  table: FamilyTable,
  checkPlannedRecord: (note: Note) => readonly RecordFinding[],
): FilingPlan<RecordFinding> {
  const { block, properties, body } = parseHeader(input.sourceText);
  const sourceTitle = nonBlank(properties["title"]) ?? firstHeading(body);
  const title = nonBlank(input.explicitTitle) ?? sourceTitle ?? "";
  const aliases = collectAliases(
    sourceTitle,
    title,
    texts(properties["aliases"]),
  );
  const { contactSources, droppedHandles } = collectContactHandles(properties);
  const summary = nonBlank(properties["summary"]);
  const playgroundLink = playgroundSourceLink(texts(properties["sources"]));
  if (playgroundLink === null)
    throw new Error(
      "Source note has no qmd://vault/context/ playground source.",
    );
  const split = splitMarkdownSections(body, 2);
  const variant = selectPlannedVariant(
    input.family,
    input.explicitVariant,
    split.sections,
  );
  const state: SectionMappingState = {
    familyHeadingKeys: new Set(
      variant.headings.map((heading) => headingKey(heading.name)),
    ),
    variantHeadingKeys: variant.variantHeadingKeys,
    sourceUpdated: dateValue(properties["updated"]),
    playgroundLink,
    sourceFolder: posix.join(
      input.family.folder,
      posix.dirname(playgroundLink),
    ),
    recordFolder: input.family.folder,
    mapped: new Map<string, string>(),
    unmappedHeadings: [],
    unmappedText: [],
    borrowedDates: [],
    provenanceParts: [],
  };
  for (const section of split.sections) mapSourceSection(section, state);
  const unmappedText = [
    ...unmappedPreamble(split.preamble, title),
    ...state.unmappedText,
  ];
  if (state.familyHeadingKeys.has("evidence"))
    appendIfPresent(
      state.mapped,
      "evidence",
      mapProvenance(state.provenanceParts, input.today, playgroundLink),
    );
  const researchCreated =
    dateValue(properties["created"]) ?? dateValue(properties["date"]);
  const created =
    input.family.family === "research" ? researchCreated : input.today;
  const frontMatter = buildFrontMatter({
    title,
    status: nonBlank(properties["status"]) ?? "active",
    created,
    today: input.today,
    tags: collectTags(texts(properties["tags"]), table),
    variant: variant.activeName,
    recordId: asWritten(block, "person_id") ?? asWritten(block, "record_id"),
    family: input.family,
    aliases,
    contactSources,
    summary,
  });
  const sectionBlocks = renderSectionBlocks(variant.headings, state.mapped);
  const record = composeRecordText(frontMatter, title, sectionBlocks);
  const { slug, targetPath } = resolveTargetPath(input, title, created, table);
  const unmappedProperties = collectUnmappedProperties(properties, {
    properties: parseHeader(record).properties,
    text: record,
    slug,
    updatedBorrowed: state.borrowedDates.length > 0,
  });
  return {
    source: input.sourcePath,
    targetPath,
    family: input.family.family,
    ...(variant.hasVariants ? { proposedVariant: variant.proposedName } : {}),
    sourceFormat: "playground",
    record,
    unmappedHeadings: state.unmappedHeadings,
    unmappedText,
    unmappedProperties,
    droppedHandles,
    borrowedDates: state.borrowedDates,
    findings: checkPlannedRecord(parseNote(targetPath, record)),
  };
}
