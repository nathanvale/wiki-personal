import { withoutCode } from "./markdown-files.ts";

const linkTarget =
  /\]\([ \t]*(<[^>\n]*>|[^\s)]+)|^ {0,3}\[(?!\^)[^\]\n]+\]:[ \t]*(<[^>\n]*>|\S+)|<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*)>/gm;

const absoluteForms: readonly RegExp[] = [
  /^file:/i,
  /^\//,
  /^~/,
  /^[A-Za-z]:[\\/]/,
];

function unbracketed(target: string): string {
  return target.startsWith("<") && target.endsWith(">")
    ? target.slice(1, -1)
    : target;
}

function linkTargets(markdown: string): string[] {
  return [...withoutCode(markdown).matchAll(linkTarget)].map((match) =>
    unbracketed(match[1] ?? match[2] ?? match[3] ?? ""),
  );
}

export function absoluteLinkTargets(markdown: string): string[] {
  return linkTargets(markdown).filter((target) =>
    absoluteForms.some((form) => form.test(target)),
  );
}
