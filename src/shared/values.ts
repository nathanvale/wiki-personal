export function fieldsOf(value: unknown): Record<string, unknown> | null {
  const isMap =
    typeof value === "object" && value !== null && !Array.isArray(value);
  return isMap ? Object.fromEntries(Object.entries(value)) : null;
}

export function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

export function nonBlank(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

export function texts(value: unknown): string[] {
  const items: unknown[] = Array.isArray(value) ? value : [value];
  return items.flatMap((item) => {
    const text = nonBlank(item);
    return text === null ? [] : [text];
  });
}

export function unixLineEndings(text: string): string {
  return text.replaceAll("\r\n", "\n");
}

const melbourneDateParts = new Intl.DateTimeFormat("en-US", {
  timeZone: "Australia/Melbourne",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function melbourneDay(date: Date): string {
  const parts = Object.fromEntries(
    melbourneDateParts
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts["year"] ?? ""}-${parts["month"] ?? ""}-${parts["day"] ?? ""}`;
}

export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
