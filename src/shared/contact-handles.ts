import { fieldsOf, texts } from "agent-wiki-core/shared/values";

function uniqueStrings(items: readonly string[]): string[] {
  return [...new Set(items)];
}

export function googleContactSources(value: unknown): string[] {
  return texts(value)
    .map((item) => item.trim())
    .map((item) => (item.includes(":") ? item : `google:${item}`));
}

export function collectContactHandles(properties: Record<string, unknown>): {
  readonly contactSources: string[];
  readonly droppedHandles: string[];
} {
  const existing = texts(properties["contact_sources"]);
  const handles = fieldsOf(properties["source_handles"]);
  if (handles === null)
    return { contactSources: uniqueStrings(existing), droppedHandles: [] };
  const entries = Object.entries(handles).map(([key, value]) => ({
    key: key.toLowerCase(),
    value,
  }));
  const google = entries
    .filter((entry) => entry.key === "google_contacts")
    .flatMap((entry) => googleContactSources(entry.value));
  const dropped = entries
    .filter(
      (entry) =>
        entry.key !== "google_contacts" && texts(entry.value).length > 0,
    )
    .map((entry) => entry.key);
  return {
    contactSources: uniqueStrings([...existing, ...google]),
    droppedHandles: uniqueStrings(dropped),
  };
}
