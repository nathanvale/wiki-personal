import { renderedLinkInspection } from "../shared/link-targets.ts";
import { computeRewrittenTarget, isVerifiedLinkEdit } from "./link-target.ts";
import type { CandidateLinkEdit } from "./link-target.ts";

export type LinkRewriteEntry = {
  readonly from: string;
  readonly to: string;
};

export type RewriteBodyResult = {
  readonly text: string;
  readonly rewrites: readonly LinkRewriteEntry[];
};

function lineAt(
  text: string,
  start: number,
): { readonly line: string; readonly nextIndex: number } {
  const lineEnd = text.indexOf("\n", start);
  const rawLine =
    lineEnd === -1 ? text.slice(start) : text.slice(start, lineEnd);
  return {
    line: rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine,
    nextIndex: lineEnd === -1 ? text.length : lineEnd + 1,
  };
}

function leadingIndentWidth(line: string): number {
  let width = 0;
  for (const ch of line) {
    if (ch === " ") width += 1;
    else if (ch === "\t") width += 4 - (width % 4);
    else break;
  }
  return width;
}

function skipUpToThreeSpaces(text: string, start: number): number {
  let cursor = start;
  const limit = Math.min(start + 3, text.length);
  while (cursor < limit && text[cursor] === " ") cursor += 1;
  return cursor;
}

function skipWhitespace(text: string, start: number): number {
  let cursor = start;
  while (cursor < text.length && /[ \t\n\r]/.test(text[cursor] ?? ""))
    cursor += 1;
  return cursor;
}

function skipHorizontalSpace(text: string, start: number): number {
  let cursor = start;
  while (
    cursor < text.length &&
    (text[cursor] === " " || text[cursor] === "\t")
  )
    cursor += 1;
  return cursor;
}

function skipFencedBlock(text: string, start: number): number | null {
  const first = lineAt(text, start);
  const open = /^[ ]{0,3}(`{3,}|~{3,})/.exec(first.line);
  if (open === null) return null;
  const fence = open[1] ?? "";
  const char = fence[0] ?? "`";
  const closePattern = new RegExp(`^[ ]{0,3}${char}{${fence.length},}[ \\t]*$`);
  let cursor = first.nextIndex;
  while (cursor < text.length) {
    const current = lineAt(text, cursor);
    cursor = current.nextIndex;
    if (closePattern.test(current.line)) return cursor;
  }
  return text.length;
}

function skipIndentedCodeBlock(
  text: string,
  start: number,
  minIndent: number,
): number | null {
  const first = lineAt(text, start);
  if (
    /^[ \t]*$/.test(first.line) ||
    leadingIndentWidth(first.line) < minIndent
  ) {
    return null;
  }
  let cursor = first.nextIndex;
  let lastCodeEnd = first.nextIndex;
  while (cursor < text.length) {
    const current = lineAt(text, cursor);
    if (/^[ \t]*$/.test(current.line)) {
      cursor = current.nextIndex;
      continue;
    }
    if (leadingIndentWidth(current.line) < minIndent) break;
    cursor = current.nextIndex;
    lastCodeEnd = current.nextIndex;
  }
  return lastCodeEnd;
}

function skipCodeSpan(text: string, start: number): number {
  let ticks = 0;
  while (start + ticks < text.length && text[start + ticks] === "`") ticks += 1;
  const closer = "`".repeat(ticks);
  let cursor = start + ticks;
  while (cursor < text.length) {
    const found = text.indexOf(closer, cursor);
    if (found === -1) return start + ticks;
    const beforeOk = found === start + ticks || text[found - 1] !== "`";
    const afterOk = text[found + ticks] !== "`";
    if (beforeOk && afterOk) return found + ticks;
    cursor = found + 1;
  }
  return start + ticks;
}

type DestinationSpan = {
  readonly rawStart: number;
  readonly rawEnd: number;
  readonly afterDestination: number;
};

function parseAngleDestination(
  text: string,
  start: number,
): DestinationSpan | null {
  let cursor = start + 1;
  while (cursor < text.length) {
    const ch = text[cursor];
    if (ch === "\n" || ch === "\r") return null;
    if (ch === "\\") {
      cursor += 2;
      continue;
    }
    if (ch === ">") {
      return {
        rawStart: start + 1,
        rawEnd: cursor,
        afterDestination: cursor + 1,
      };
    }
    cursor += 1;
  }
  return null;
}

function parsePlainDestination(
  text: string,
  start: number,
  stopAtParen: boolean,
): DestinationSpan | null {
  let cursor = start;
  let depth = 0;
  while (cursor < text.length) {
    const ch = text[cursor] ?? "";
    if (/[ \t\n\r]/.test(ch)) break;
    if (ch === "\\") {
      cursor += 2;
      continue;
    }
    if (stopAtParen && ch === "(") depth += 1;
    else if (stopAtParen && ch === ")") {
      if (depth === 0) break;
      depth -= 1;
    }
    cursor += 1;
  }
  return cursor === start
    ? null
    : { rawStart: start, rawEnd: cursor, afterDestination: cursor };
}

function scanQuotedTitle(
  text: string,
  start: number,
  closer: string,
): number | null {
  let cursor = start;
  while (cursor < text.length) {
    const ch = text[cursor];
    if (ch === "\\") {
      cursor += 2;
      continue;
    }
    if (ch === closer) return cursor + 1;
    cursor += 1;
  }
  return null;
}

function skipOptionalTitleAndClose(text: string, start: number): number | null {
  const cursor = skipWhitespace(text, start);
  if (text[cursor] === ")") return cursor + 1;
  const opener = text[cursor];
  if (opener !== '"' && opener !== "'" && opener !== "(") return null;
  const closer = opener === "(" ? ")" : opener;
  const afterTitle = scanQuotedTitle(text, cursor + 1, closer);
  if (afterTitle === null) return null;
  const closePos = skipWhitespace(text, afterTitle);
  return text[closePos] === ")" ? closePos + 1 : null;
}

function skipBlockquotePrefix(text: string, start: number): number {
  let cursor = start;
  while (cursor < text.length) {
    const afterSpaces = skipUpToThreeSpaces(text, cursor);
    if (text[afterSpaces] !== ">") break;
    cursor = afterSpaces + 1;
    if (text[cursor] === " " || text[cursor] === "\t") cursor += 1;
  }
  return cursor;
}

function nextRefLabelLine(
  text: string,
  afterNewline: number,
  inBlockquote: boolean,
): number | null {
  const cursor = inBlockquote
    ? skipBlockquotePrefix(text, afterNewline)
    : afterNewline;
  return /^[ \t]*$/.test(lineAt(text, cursor).line) ? null : cursor;
}

function stepRefLabel(
  text: string,
  cursor: number,
  inBlockquote: boolean,
): number | null {
  const ch = text[cursor];
  if (ch === "\\") return cursor + 2;
  if (ch === "[") return null;
  if (ch === "\n") return nextRefLabelLine(text, cursor + 1, inBlockquote);
  return cursor + 1;
}

function scanRefLabelEnd(
  text: string,
  openBracket: number,
  inBlockquote: boolean,
): number | null {
  let cursor = openBracket + 1;
  while (cursor < text.length) {
    if (text[cursor] === "]") {
      const label = text.slice(openBracket + 1, cursor);
      return text[cursor + 1] === ":" && /\S/.test(label) ? cursor : null;
    }
    const next = stepRefLabel(text, cursor, inBlockquote);
    if (next === null) return null;
    cursor = next;
  }
  return null;
}

function isLineEndAt(text: string, index: number): boolean {
  return index >= text.length || text[index] === "\n" || text[index] === "\r";
}

function refDefLineEnd(text: string, afterDest: number): number | null {
  const cursor = skipHorizontalSpace(text, afterDest);
  if (isLineEndAt(text, cursor)) return cursor;
  if (cursor === afterDest) return null;
  const opener = text[cursor];
  if (opener !== '"' && opener !== "'" && opener !== "(") return null;
  const afterTitle = scanQuotedTitle(
    text,
    cursor + 1,
    opener === "(" ? ")" : opener,
  );
  if (afterTitle === null) return null;
  const tail = skipHorizontalSpace(text, afterTitle);
  return isLineEndAt(text, tail) ? tail : null;
}

type RewriteContext = {
  readonly fromDir: string;
  readonly toDir: string;
  readonly movedMap: ReadonlyMap<string, string>;
  readonly candidates: CandidateLinkEdit[];
};

type StepResult = { readonly nextIndex: number };

function rewriteDestinationSpan(
  text: string,
  chunkEnd: number,
  span: DestinationSpan,
  ctx: RewriteContext,
): StepResult {
  const rawDest = text.slice(span.rawStart, span.rawEnd);
  const nextDest = computeRewrittenTarget(
    rawDest,
    ctx.fromDir,
    ctx.toDir,
    ctx.movedMap,
  );
  if (nextDest !== null) {
    ctx.candidates.push({
      start: span.rawStart,
      end: span.rawEnd,
      from: rawDest,
      to: nextDest,
    });
  }
  return { nextIndex: chunkEnd };
}

function advanceToRefDestination(
  text: string,
  afterColon: number,
  inBlockquote: boolean,
): number {
  let cursor = skipHorizontalSpace(text, afterColon);
  if (text[cursor] === "\r" && text[cursor + 1] === "\n") cursor += 2;
  else if (text[cursor] === "\n") cursor += 1;
  else return cursor;
  if (inBlockquote) cursor = skipBlockquotePrefix(text, cursor);
  return skipHorizontalSpace(text, cursor);
}

function tryRewriteRefDef(
  text: string,
  lineStart: number,
  ctx: RewriteContext,
): StepResult | null {
  const afterBq = skipBlockquotePrefix(text, lineStart);
  const inBlockquote = afterBq > lineStart;
  const openBracket = skipUpToThreeSpaces(text, afterBq);
  if (text[openBracket] !== "[") return null;
  const closeBracket = scanRefLabelEnd(text, openBracket, inBlockquote);
  if (closeBracket === null) return null;
  const destStart = advanceToRefDestination(
    text,
    closeBracket + 2,
    inBlockquote,
  );
  const span =
    text[destStart] === "<"
      ? parseAngleDestination(text, destStart)
      : parsePlainDestination(text, destStart, false);
  const lineEnd =
    span === null ? null : refDefLineEnd(text, span.afterDestination);
  if (span === null || lineEnd === null) return null;
  return rewriteDestinationSpan(text, lineEnd, span, ctx);
}

function tryRewriteInlineLink(
  text: string,
  openParenIndex: number,
  ctx: RewriteContext,
): StepResult | null {
  const cursor = skipWhitespace(text, openParenIndex + 1);
  const span =
    text[cursor] === "<"
      ? parseAngleDestination(text, cursor)
      : parsePlainDestination(text, cursor, true);
  if (span === null) return null;
  const closeEnd = skipOptionalTitleAndClose(text, span.afterDestination);
  if (closeEnd === null) return null;
  return rewriteDestinationSpan(text, closeEnd, span, ctx);
}

type LineState = {
  canStartIndentedCode: boolean;
  listContentIndent: number;
};

function updateLineStateForRegularLine(line: string, state: LineState): void {
  if (/^[ ]{0,3}#{1,6}(?:[ \t]|$)/.test(line)) {
    state.canStartIndentedCode = true;
    state.listContentIndent = 0;
    return;
  }
  const listMarker = /^([ ]{0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+)/.exec(line);
  if (listMarker !== null) {
    state.listContentIndent = (listMarker[1] ?? "").length;
    state.canStartIndentedCode = false;
    return;
  }
  if (leadingIndentWidth(line) < state.listContentIndent) {
    state.listContentIndent = 0;
  }
  state.canStartIndentedCode = false;
}

function tryStepAtLineStart(
  body: string,
  index: number,
  ctx: RewriteContext,
  state: LineState,
): StepResult | null {
  const current = lineAt(body, index);
  if (/^[ \t]*$/.test(current.line)) {
    state.canStartIndentedCode = true;
    return { nextIndex: current.nextIndex };
  }
  if (state.canStartIndentedCode) {
    const afterCode = skipIndentedCodeBlock(
      body,
      index,
      state.listContentIndent + 4,
    );
    if (afterCode !== null) {
      state.canStartIndentedCode = true;
      return { nextIndex: afterCode };
    }
  }
  const afterFence = skipFencedBlock(body, index);
  if (afterFence !== null) {
    state.canStartIndentedCode = true;
    return { nextIndex: afterFence };
  }
  const refDef = tryRewriteRefDef(body, index, ctx);
  if (refDef !== null) {
    state.canStartIndentedCode = true;
    return refDef;
  }
  updateLineStateForRegularLine(current.line, state);
  return null;
}

function tryStepInline(
  body: string,
  index: number,
  ctx: RewriteContext,
): StepResult | null {
  if (body.startsWith("<!--", index)) {
    const close = body.indexOf("-->", index + 4);
    return { nextIndex: close === -1 ? body.length : close + 3 };
  }
  if (body[index] === "`") {
    return { nextIndex: skipCodeSpan(body, index) };
  }
  if (
    body[index] === "]" &&
    body[index + 1] === "(" &&
    body[index - 1] !== "\\"
  ) {
    const inline = tryRewriteInlineLink(body, index + 1, ctx);
    if (inline !== null) return inline;
  }
  return null;
}

export function rewriteMarkdownBodyLinks(
  body: string,
  fromDir: string,
  toDir: string,
  movedMap: ReadonlyMap<string, string>,
): RewriteBodyResult {
  const candidates: CandidateLinkEdit[] = [];
  const ctx: RewriteContext = { fromDir, toDir, movedMap, candidates };
  const state: LineState = {
    canStartIndentedCode: true,
    listContentIndent: 0,
  };
  let index = 0;
  while (index < body.length) {
    const lineStep =
      index === 0 || body[index - 1] === "\n"
        ? tryStepAtLineStart(body, index, ctx, state)
        : null;
    const step = lineStep ?? tryStepInline(body, index, ctx);
    index = step === null ? index + 1 : step.nextIndex;
  }
  if (candidates.length === 0) return { text: body, rewrites: [] };
  const before = renderedLinkInspection(body);
  const rewrites: LinkRewriteEntry[] = [];
  const parts: string[] = [];
  let cursor = 0;
  for (const candidate of candidates) {
    if (candidate.start < cursor) continue;
    if (
      !isVerifiedLinkEdit(body, before, candidate, fromDir, toDir, movedMap)
    ) {
      continue;
    }
    parts.push(body.slice(cursor, candidate.start), candidate.to);
    cursor = candidate.end;
    rewrites.push({ from: candidate.from, to: candidate.to });
  }
  if (rewrites.length === 0) return { text: body, rewrites: [] };
  parts.push(body.slice(cursor));
  return { text: parts.join(""), rewrites };
}
