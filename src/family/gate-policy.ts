import { readFileSync } from "node:fs";
import { isFile } from "agent-wiki-core/shared/markdown-files";
import { fieldsOf } from "agent-wiki-core/shared/values";

export type InstalledHeadingRules =
  | { readonly ok: true; readonly rules: ReadonlyMap<string, unknown> }
  | { readonly ok: false; readonly detail: string };

function mapOf(value: unknown): Map<string, unknown> | null {
  const fields = fieldsOf(value);
  return fields === null ? null : new Map(Object.entries(fields));
}

export function readHeadingRules(
  gatePolicyPath: string,
  pilot: string,
): InstalledHeadingRules {
  if (!isFile(gatePolicyPath))
    return { ok: false, detail: "the gate policy path is not a file" };
  try {
    const pilots = mapOf(
      mapOf(JSON.parse(readFileSync(gatePolicyPath, "utf8")))?.get("pilots"),
    );
    const rules = mapOf(mapOf(pilots?.get(pilot))?.get("heading_templates"));
    return rules === null
      ? {
          ok: false,
          detail: `the gate policy has no heading_templates for pilot ${pilot}`,
        }
      : { ok: true, rules };
  } catch {
    return { ok: false, detail: "the gate policy file is not valid JSON" };
  }
}
