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

export function unixLineEndings(text: string): string {
  return text.replaceAll("\r\n", "\n");
}

export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
