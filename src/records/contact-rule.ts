type DigitGroup = {
  readonly start: number;
  readonly end: number;
  readonly digits: string;
  readonly separatorBefore: string;
};

type Span = { readonly start: number; readonly end: number };

const separatorCharacters = String.raw`[\p{Zs}\t.()\-]`;
const separator = String.raw`(?:${separatorCharacters}*\r?\n${separatorCharacters}*|${separatorCharacters}+)`;
const digitRun = new RegExp(
  String.raw`(?<![\p{L}\p{N}_+])(\+?)\d+(?:${separator}\d+)*(?![\p{L}\p{N}_])`,
  "gu",
);
const digitGroup = /\d+/g;

const googleContactId =
  /(?<![\p{L}\p{N}_-])google:(?:people\/c\d+|(\d+))(?=[.,;:!?]?(?:[\s)\]]|$))/giu;

const day = "(?:0?[1-9]|[12]\\d|3[01])";
const month = "(?:0?[1-9]|1[0-2])";
const year = "(?:19|20)\\d{2}";
const datePatterns: readonly RegExp[] = [
  new RegExp(`(?<!\\p{N})${day}([-/. ])${month}\\1${year}(?!\\p{N})`, "gu"),
  new RegExp(`(?<!\\p{N})${year}([-/.])${month}\\1${day}(?!\\p{N})`, "gu"),
];
const webAddress = /https?:\/\/[^\s)]+/g;

const emailPattern =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.([A-Za-z]{2,})(?![A-Za-z0-9_-])/g;
const nonEmailExtensions = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "pdf",
  "md",
  "txt",
  "json",
  "ts",
  "js",
  "css",
  "html",
]);

const internationalDigits = /^[1-9]\d{7,14}$/;
const domesticNumberShapes: readonly RegExp[] = [
  /^04\d{8}$/,
  /^0[2378]\d{8}$/,
  /^1[38]00\d{6}$/,
  /^07\d{9}$/,
];
const longestPhoneDigits = 17;

function blanked(text: string, patterns: readonly RegExp[]): string {
  return patterns.reduce(
    (cleaned, pattern) =>
      cleaned.replace(pattern, (token) => "#".repeat(token.length)),
    text,
  );
}

function northAmericanShape(groups: readonly DigitGroup[]): boolean {
  const [area, exchange, line] = groups;
  if (groups.length !== 3 || area === undefined || exchange === undefined)
    return false;
  if (line === undefined || !/^[2-9]\d{2}$/.test(area.digits)) return false;
  if (exchange.digits.length !== 3 || line.digits.length !== 4) return false;
  if (/^\)[ .-]?$/.test(exchange.separatorBefore))
    return /^[ .-]$/.test(line.separatorBefore);
  return (
    /^[.-]$/.test(exchange.separatorBefore) &&
    exchange.separatorBefore === line.separatorBefore
  );
}

function isPhoneNumber(
  groups: readonly DigitGroup[],
  plusPrefix: boolean,
): boolean {
  const digits = groups.map((group) => group.digits).join("");
  if (plusPrefix) return internationalDigits.test(digits);
  if (digits.startsWith("00")) return internationalDigits.test(digits.slice(2));
  return (
    domesticNumberShapes.some((shape) => shape.test(digits)) ||
    northAmericanShape(groups)
  );
}

function groupsOf(run: string, offset: number): DigitGroup[] {
  const groups: DigitGroup[] = [];
  let previousEnd = 0;
  for (const match of run.matchAll(digitGroup)) {
    groups.push({
      start: offset + match.index,
      end: offset + match.index + match[0].length,
      digits: match[0],
      separatorBefore: run.slice(previousEnd, match.index),
    });
    previousEnd = match.index + match[0].length;
  }
  return groups;
}

function insideContactId(span: Span, contactIds: readonly Span[]): boolean {
  return contactIds.some((id) => id.start <= span.start && span.end <= id.end);
}

function longestPhoneFrom(
  groups: readonly DigitGroup[],
  first: number,
  plusPrefix: boolean,
  contactIds: readonly Span[],
): number | null {
  let found: number | null = null;
  let digitCount = 0;
  for (let last = first; last < groups.length; last += 1) {
    digitCount += groups[last]?.digits.length ?? 0;
    if (digitCount > longestPhoneDigits) break;
    const candidate = groups.slice(first, last + 1);
    const span = {
      start: candidate[0]?.start ?? 0,
      end: candidate.at(-1)?.end ?? 0,
    };
    if (
      !insideContactId(span, contactIds) &&
      isPhoneNumber(candidate, plusPrefix)
    )
      found = last;
  }
  return found;
}

function phoneSpansInRun(
  groups: readonly DigitGroup[],
  plusPrefix: boolean,
  contactIds: readonly Span[],
): Span[] {
  const spans: Span[] = [];
  let first = 0;
  while (first < groups.length) {
    const last = longestPhoneFrom(
      groups,
      first,
      plusPrefix && first === 0,
      contactIds,
    );
    const start = groups[first]?.start ?? 0;
    if (last === null) {
      first += 1;
      continue;
    }
    spans.push({ start, end: groups[last]?.end ?? start });
    first = last + 1;
  }
  return spans;
}

function googleContactIdDigits(body: string): Span[] {
  const spans: Span[] = [];
  for (const match of body.matchAll(googleContactId)) {
    const digits = match[1];
    if (digits === undefined) continue;
    const end = match.index + match[0].length;
    spans.push({ start: end - digits.length, end });
  }
  return spans;
}

export function phoneMatches(body: string): string[] {
  const contactIds = googleContactIdDigits(body);
  const cleaned = blanked(body, [webAddress, ...datePatterns]);
  const found: string[] = [];
  for (const run of cleaned.matchAll(digitRun)) {
    const plusPrefix = run[1] === "+";
    const groups = groupsOf(run[0], run.index);
    for (const span of phoneSpansInRun(groups, plusPrefix, contactIds)) {
      const withPlus =
        plusPrefix && span.start === run.index + 1 ? run.index : span.start;
      const start = body[withPlus - 1] === "(" ? withPlus - 1 : withPlus;
      found.push(body.slice(start, span.end));
    }
  }
  return found;
}

export function emailMatches(body: string): string[] {
  const cleaned = blanked(body, [googleContactId]);
  const found: string[] = [];
  for (const match of cleaned.matchAll(emailPattern)) {
    const tld = (match[1] ?? "").toLowerCase();
    if (!nonEmailExtensions.has(tld)) found.push(match[0]);
  }
  return found;
}
