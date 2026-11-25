import { posix } from "node:path";

export type LinkRewriteEntry = {
  readonly from: string;
  readonly to: string;
};

export type RewriteBodyResult = {
  readonly text: string;
  readonly rewrites: readonly LinkRewriteEntry[];
};

const schemePattern = /^[a-z][a-z0-9+.-]*:/i;

function decodeSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isRelativeLinkTarget(target: string): boolean {
  if (target === "" || target.startsWith("#") || target.startsWith("/"))
    return false;
  if (target.startsWith("\\") || target.startsWith("~")) return false;
  if (/^[A-Za-z]:[\\/]/.test(target)) return false;
  return !schemePattern.test(target);
}

export function computeRewrittenTarget(
  rawDestination: string,
  fromDir: string,
  toDir: string,
  movedMap: ReadonlyMap<string, string>,
): string | null {
  if (!isRelativeLinkTarget(rawDestination)) return null;
  const suffixIndex = rawDestination.search(/[?#]/);
  const rawPath =
    suffixIndex === -1 ? rawDestination : rawDestination.slice(0, suffixIndex);
  const suffix = suffixIndex === -1 ? "" : rawDestination.slice(suffixIndex);
  if (rawPath === "") return null;
  const decodedPath = decodeSafe(rawPath);
  const resolved = posix.normalize(posix.join(fromDir, decodedPath));
  const movedTarget = movedMap.get(resolved);
  const nextTarget = movedTarget ?? resolved;
  const oldRel = posix.relative(fromDir, resolved);
  const newRel = posix.relative(toDir, nextTarget);
  if (movedTarget === undefined && oldRel === newRel) return null;
  const keepDotSlash = rawPath.startsWith("./") && !newRel.startsWith("..");
  const formatted = keepDotSlash ? `./${newRel}` : newRel;
  const nextDestination = `${formatted}${suffix}`;
  return nextDestination === rawDestination ? null : nextDestination;
}

function skipWhitespace(text: string, start: number): number {
  let cursor = start;
  while (cursor < text.length && /[ \t\n\r]/.test(text[cursor] ?? ""))
    cursor += 1;
  return cursor;
}

function skipFencedBlock(text: string, start: number): number | null {
  const lineEnd = text.indexOf("\n", start);
  const line = lineEnd === -1 ? text.slice(start) : text.slice(start, lineEnd);
  const open = /^[ ]{0,3}(`{3,}|~{3,})/.exec(line);
  if (open === null) return null;
  const fence = open[1] ?? "";
  const char = fence[0] ?? "`";
  const closePattern = new RegExp(`^[ ]{0,3}${char}{${fence.length},}[ \\t]*$`);
  let cursor = lineEnd === -1 ? text.length : lineEnd + 1;
  while (cursor < text.length) {
    const nextEnd = text.indexOf("\n", cursor);
    const currentLine =
      nextEnd === -1 ? text.slice(cursor) : text.slice(cursor, nextEnd);
    cursor = nextEnd === -1 ? text.length : nextEnd + 1;
    if (closePattern.test(currentLine)) return cursor;
  }
  return text.length;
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
    if (ch === "\n") return null;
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

type RewriteContext = {
  readonly fromDir: string;
  readonly toDir: string;
  readonly movedMap: ReadonlyMap<string, string>;
  readonly rewrites: LinkRewriteEntry[];
};

type StepResult = { readonly chunk: string; readonly nextIndex: number };

function tryRewriteRefDef(
  text: string,
  lineStart: number,
  ctx: RewriteContext,
): StepResult | null {
  const lineEnd = text.indexOf("\n", lineStart);
  const line =
    lineEnd === -1 ? text.slice(lineStart) : text.slice(lineStart, lineEnd);
  const prefix = /^([ ]{0,3}\[[^\]]+\]:[ \t]*)/.exec(line);
  if (prefix === null) return null;
  const destStart = lineStart + (prefix[1]?.length ?? 0);
  const span =
    text[destStart] === "<"
      ? parseAngleDestination(text, destStart)
      : parsePlainDestination(text, destStart, false);
  const nextIndex = lineEnd === -1 ? text.length : lineEnd + 1;
  if (span === null || span.rawEnd > nextIndex) return null;
  const rawDest = text.slice(span.rawStart, span.rawEnd);
  const nextDest = computeRewrittenTarget(
    rawDest,
    ctx.fromDir,
    ctx.toDir,
    ctx.movedMap,
  );
  if (nextDest === null) return null;
  ctx.rewrites.push({ from: rawDest, to: nextDest });
  return {
    chunk:
      text.slice(lineStart, span.rawStart) +
      nextDest +
      text.slice(span.rawEnd, nextIndex),
    nextIndex,
  };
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
  const rawDest = text.slice(span.rawStart, span.rawEnd);
  const nextDest = computeRewrittenTarget(
    rawDest,
    ctx.fromDir,
    ctx.toDir,
    ctx.movedMap,
  );
  if (nextDest === null) {
    return { chunk: text.slice(openParenIndex, closeEnd), nextIndex: closeEnd };
  }
  ctx.rewrites.push({ from: rawDest, to: nextDest });
  return {
    chunk:
      text.slice(openParenIndex, span.rawStart) +
      nextDest +
      text.slice(span.rawEnd, closeEnd),
    nextIndex: closeEnd,
  };
}

function tryStepAtLineStart(
  body: string,
  index: number,
  ctx: RewriteContext,
): StepResult | null {
  const afterFence = skipFencedBlock(body, index);
  if (afterFence !== null) {
    return { chunk: body.slice(index, afterFence), nextIndex: afterFence };
  }
  return tryRewriteRefDef(body, index, ctx);
}

function tryStepInline(
  body: string,
  index: number,
  ctx: RewriteContext,
): StepResult | null {
  if (body.startsWith("<!--", index)) {
    const close = body.indexOf("-->", index + 4);
    const end = close === -1 ? body.length : close + 3;
    return { chunk: body.slice(index, end), nextIndex: end };
  }
  if (body[index] === "`") {
    const end = skipCodeSpan(body, index);
    return { chunk: body.slice(index, end), nextIndex: end };
  }
  if (
    body[index] === "]" &&
    body[index + 1] === "(" &&
    body[index - 1] !== "\\"
  ) {
    const inline = tryRewriteInlineLink(body, index + 1, ctx);
    if (inline !== null) {
      return { chunk: `]${inline.chunk}`, nextIndex: inline.nextIndex };
    }
  }
  return null;
}

export function rewriteMarkdownBodyLinks(
  body: string,
  fromDir: string,
  toDir: string,
  movedMap: ReadonlyMap<string, string>,
): RewriteBodyResult {
  const rewrites: LinkRewriteEntry[] = [];
  const ctx: RewriteContext = { fromDir, toDir, movedMap, rewrites };
  const parts: string[] = [];
  let index = 0;
  while (index < body.length) {
    const lineStep =
      index === 0 || body[index - 1] === "\n"
        ? tryStepAtLineStart(body, index, ctx)
        : null;
    const step = lineStep ?? tryStepInline(body, index, ctx);
    if (step !== null) {
      parts.push(step.chunk);
      index = step.nextIndex;
    } else {
      parts.push(body[index] ?? "");
      index += 1;
    }
  }
  return { text: parts.join(""), rewrites };
}
