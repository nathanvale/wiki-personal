import { decodeEntities, htmlAttribute, inertMarkup } from "./html-markup.ts";

const inert = new RegExp(inertMarkup.join("|"), "g");

const linkingTag = new RegExp(`<(a|img)((?:${htmlAttribute})*)\\s*/?>`, "gi");

const attributeParts =
  /\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

const absoluteForms: readonly RegExp[] = [
  /^file:/i,
  /^\//,
  /^\\/,
  /^~/,
  /^[A-Za-z]:[\\/]/,
];

function percentDecoded(target: string): string {
  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}

function tagTargets(tag: string, attributes: string): string[] {
  const wanted = tag.toLowerCase() === "a" ? "href" : "src";
  return [...attributes.matchAll(attributeParts)]
    .filter((match) => match[1]?.toLowerCase() === wanted)
    .map((match) => decodeEntities(match[2] ?? match[3] ?? match[4] ?? ""));
}

function renderedTargets(markdown: string): string[] {
  const html = Bun.markdown
    .html(markdown, { autolinks: true, wikiLinks: true })
    .replace(inert, "");
  return [...html.matchAll(linkingTag)].flatMap((match) =>
    tagTargets(match[1] ?? "", match[2] ?? ""),
  );
}

function isAbsolute(target: string): boolean {
  const backslashed = target.replace(/%5c/gi, "\\");
  return absoluteForms.some((form) => form.test(backslashed));
}

export function absoluteLinkTargets(markdown: string): string[] {
  return renderedTargets(markdown).filter(isAbsolute).map(percentDecoded);
}

export type LinkTarget = {
  readonly target: string;
  readonly pathBeforeAnchor: string;
};

export function linkTargets(markdown: string): LinkTarget[] {
  return renderedTargets(markdown).map((target) => ({
    target: percentDecoded(target),
    pathBeforeAnchor: percentDecoded(target.replace(/[#?].*$/s, "")),
  }));
}
