import type { FamilyTable } from "agent-wiki-core/family";

export type UnfiledFolderResult =
  | { readonly ok: true; readonly folder: string }
  | { readonly ok: false; readonly message: string };

export function requireUnfiledFolder(table: FamilyTable): UnfiledFolderResult {
  if (table.unfiledFolder === null) {
    return {
      ok: false,
      message:
        "family-table.json sets unfiledFolder to null; this command requires an unfiled folder.",
    };
  }
  return { ok: true, folder: table.unfiledFolder };
}
