export const htmlAttribute = `\\s+[^\\s"'<>/=]+(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'=<>\`]+))?`;

export const inertMarkup: readonly string[] = [
  "<!--[\\s\\S]*?(?:-->|$)",
  "<\\?[\\s\\S]*?(?:\\?>|$)",
  "<!\\[CDATA\\[[\\s\\S]*?(?:\\]\\]>|$)",
  "<![\\s\\S]*?(?:>|$)",
];

const namedEntities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  colon: ":",
  sol: "/",
  bsol: "\\",
};

export function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#[xX]([0-9a-fA-F]+)|#([0-9]+)|([A-Za-z]+));/g,
    (entity, hex?: string, decimal?: string, name?: string) => {
      if (name !== undefined) return namedEntities[name] ?? entity;
      const code = Number.parseInt(hex ?? decimal ?? "", hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    },
  );
}
