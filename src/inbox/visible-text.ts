const attribute = `\\s+[^\\s"'<>/=]+(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'=<>\`]+))?`;

const hiddenMarkup = new RegExp(
  [
    "<!--[\\s\\S]*?(?:-->|$)",
    "<\\?[\\s\\S]*?(?:\\?>|$)",
    "<!\\[CDATA\\[[\\s\\S]*?(?:\\]\\]>|$)",
    "<![\\s\\S]*?(?:>|$)",
    `</?([A-Za-z][A-Za-z0-9-]*)(?:${attribute})*\\s*/?>`,
  ].join("|"),
  "g",
);

const blockElements = new Set(
  "address article aside blockquote br caption dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main nav ol p pre section summary table tbody td tfoot th thead tr ul".split(
    " ",
  ),
);

const namedEntities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#[xX]([0-9a-fA-F]+)|#([0-9]+)|([A-Za-z]+));/g,
    (entity, hex?: string, decimal?: string, name?: string) => {
      if (name !== undefined) return namedEntities[name] ?? entity;
      const code = Number.parseInt(hex ?? decimal ?? "", hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    },
  );
}

function withoutWebAddressLabels(html: string): string {
  return html.replace(
    /<a href="([^"]*)"(?: title="[^"]*")?>([^<]*)<\/a>/g,
    (link, href: string, label: string) =>
      [label, `http://${label}`, `mailto:${label}`].includes(href) ? " " : link,
  );
}

export function visibleText(markdown: string): string {
  const html = Bun.markdown.html(markdown, {
    autolinks: true,
    wikiLinks: true,
  });
  const text = withoutWebAddressLabels(html)
    .replace(/\s+/g, " ")
    .replace(hiddenMarkup, (_, tag?: string) =>
      tag !== undefined && blockElements.has(tag.toLowerCase()) ? "\n" : "",
    );
  return decodeEntities(text);
}
