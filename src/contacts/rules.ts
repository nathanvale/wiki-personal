export type ContactName = { readonly id: string; readonly name: string };

export type SourceGroup = "agree" | "partly" | "stale" | "differs";

export type SearchAnswer =
  | { readonly group: "attach"; readonly contact: ContactName }
  | { readonly group: "ask"; readonly candidates: readonly ContactName[] }
  | { readonly group: "none" };

const googleContactSource = /^google:(people\/c[0-9]+)$/;

export function googleResourceOf(contactSource: string): string | null {
  return googleContactSource.exec(contactSource.trim())?.[1] ?? null;
}

export function contactSourceOf(resource: string): string {
  return `google:${resource}`;
}

function nameWords(name: string): string[] {
  return name
    .normalize("NFC")
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== "");
}

function sameName(left: string, right: string): boolean {
  const leftWords = nameWords(left);
  return (
    leftWords.length > 0 && leftWords.join(" ") === nameWords(right).join(" ")
  );
}

function sharesFirstOrLastName(left: string, right: string): boolean {
  const leftWords = nameWords(left);
  const rightWords = nameWords(right);
  const [first] = leftWords;
  if (first === undefined || rightWords.length === 0) return false;
  if (leftWords.length === 1)
    return first === rightWords[0] || first === rightWords.at(-1);
  if (first === rightWords[0]) return true;
  return rightWords.length > 1 && leftWords.at(-1) === rightWords.at(-1);
}

export function searchQuery(title: string): string | null {
  return (
    title
      .trim()
      .split(/\s+/)
      .find((word) => word !== "") ?? null
  );
}

export function groupWithSource(
  title: string,
  googleName: string | null,
): SourceGroup {
  if (googleName === null) return "stale";
  if (sameName(title, googleName)) return "agree";
  return sharesFirstOrLastName(title, googleName) ? "partly" : "differs";
}

function uniqueById(contacts: readonly ContactName[]): ContactName[] {
  const seen = new Set<string>();
  return contacts.filter((contact) => {
    if (seen.has(contact.id)) return false;
    seen.add(contact.id);
    return true;
  });
}

export function groupWithoutSource(
  title: string,
  found: readonly ContactName[],
): SearchAnswer {
  const contacts = uniqueById(found);
  const same = contacts.filter((contact) => sameName(title, contact.name));
  const [only, ...others] = same;
  const fullTitle = nameWords(title).length > 1;
  if (fullTitle && only !== undefined && others.length === 0)
    return { group: "attach", contact: only };
  const candidates = contacts.filter((contact) =>
    sharesFirstOrLastName(title, contact.name),
  );
  return candidates.length === 0
    ? { group: "none" }
    : { group: "ask", candidates };
}
