import { decodeEntities, htmlAttribute, inertMarkup } from "./html-markup.ts";

const inert = new RegExp(inertMarkup.join("|"), "g");

const linkingTag = new RegExp(`<(a|img)((?:${htmlAttribute})*)\\s*/?>`, "gi");

const htmlToken = new RegExp(
  `(${inertMarkup.join("|")})|<(a|img)((?:${htmlAttribute})*)(\\s*/?)>`,
  "gi",
);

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

function maskTagTargets(
  tag: string,
  attributes: string,
  targets: string[],
): string {
  const wanted = tag.toLowerCase() === "a" ? "href" : "src";
  return attributes.replace(
    attributeParts,
    (
      full,
      name: string,
      doubleQuoted?: string,
      singleQuoted?: string,
      unquoted?: string,
    ) => {
      if (name.toLowerCase() !== wanted) return full;
      const raw = doubleQuoted ?? singleQuoted ?? unquoted ?? "";
      targets.push(decodeEntities(raw));
      return ` ${name}="\0LINK\0"`;
    },
  );
}

export type RenderedLinkInspection = {
  readonly skeleton: string;
  readonly targets: readonly string[];
};

export function renderedLinkInspection(
  markdown: string,
): RenderedLinkInspection {
  const html = Bun.markdown.html(markdown, {
    autolinks: true,
    wikiLinks: true,
  });
  const targets: string[] = [];
  const skeleton = html.replace(
    htmlToken,
    (
      full,
      inertMatch: string | undefined,
      tag: string | undefined,
      attributes: string | undefined,
      closing: string | undefined,
    ) => {
      if (inertMatch !== undefined || tag === undefined) return full;
      const masked = maskTagTargets(tag, attributes ?? "", targets);
      return `<${tag}${masked}${closing ?? ""}>`;
    },
  );
  return { skeleton, targets };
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
