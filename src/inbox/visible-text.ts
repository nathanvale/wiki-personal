import {
  decodeEntities,
  htmlAttribute,
  inertMarkup,
} from "../shared/html-markup.ts";

const hiddenMarkup = new RegExp(
  [
    ...inertMarkup,
    `</?([A-Za-z][A-Za-z0-9-]*)(?:${htmlAttribute})*\\s*/?>`,
  ].join("|"),
  "g",
);

const blockElements = new Set(
  "address article aside blockquote br caption dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main nav ol p pre section summary table tbody td tfoot th thead tr ul".split(
    " ",
  ),
);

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
