import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isFile } from "./markdown-files.ts";
import { fieldsOf, nonEmpty, utcDay } from "./values.ts";

export type Source = {
  readonly id: string;
  readonly title: string;
  readonly locator: string;
  readonly fingerprint: string | null;
  readonly refreshDue: string | null;
  readonly notePaths: readonly string[];
  readonly dates: readonly string[];
};

export type LedgerClaim = {
  readonly id: string;
  readonly path: string | null;
  readonly anchor: string | null;
  readonly assessment: string | null;
  readonly dates: readonly string[];
};

export type Ledgers =
  | {
      readonly status: "read";
      readonly sources: readonly Source[];
      readonly ledgerClaims: readonly LedgerClaim[];
    }
  | { readonly status: "missing"; readonly detail: string }
  | { readonly status: "invalid"; readonly detail: string };

type Rows =
  | { readonly ok: true; readonly rows: [string, Record<string, unknown>][] }
  | { readonly ok: false; readonly ledger: Ledgers };

function fields(value: unknown): Record<string, unknown> {
  return fieldsOf(value) ?? {};
}

export function isoDate(value: unknown): string | null {
  const date = nonEmpty(value);
  if (date === null || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const real = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(real.getTime()) && utcDay(real) === date ? date : null;
}

function dates(...values: unknown[]): string[] {
  return values.flatMap((value) => {
    const date = isoDate(value);
    return date === null ? [] : [date];
  });
}

function rowsOf(wikiRoot: string, name: string, key: string): Rows {
  const path = join(wikiRoot, "wiki/meta/ledgers", name);
  if (!isFile(path))
    return {
      ok: false,
      ledger: {
        status: "missing",
        detail: `wiki/meta/ledgers/${name} is not a file`,
      },
    };
  try {
    const rows = fields(fields(JSON.parse(readFileSync(path, "utf8")))[key]);
    return {
      ok: true,
      rows: Object.entries(rows).map(([id, row]) => [id, fields(row)]),
    };
  } catch {
    return {
      ok: false,
      ledger: {
        status: "invalid",
        detail: `wiki/meta/ledgers/${name} is not valid JSON`,
      },
    };
  }
}

function sourceOf([id, row]: [string, Record<string, unknown>]): Source {
  const listed: unknown[] = Array.isArray(row["pages"]) ? row["pages"] : [];
  return {
    id,
    title: nonEmpty(row["title"]) ?? id,
    locator: nonEmpty(fields(row["origin"])["locator"]) ?? "",
    fingerprint: nonEmpty(row["content_sha256"]),
    refreshDue: isoDate(row["refresh_due"]),
    notePaths: listed.flatMap((item) => {
      const path = nonEmpty(item);
      return path === null ? [] : [path];
    }),
    dates: dates(row["refresh_due"], row["retrieved_at"], row["ingested_at"]),
  };
}

function ledgerClaimOf([id, row]: [
  string,
  Record<string, unknown>,
]): LedgerClaim {
  const location = fields(row["location"]);
  return {
    id,
    path: nonEmpty(location["path"]),
    anchor: nonEmpty(location["anchor"]),
    assessment: nonEmpty(row["assessment"]),
    dates: dates(row["reviewed_at"]),
  };
}

export function readSourceLedger(wikiRoot: string): readonly Source[] {
  const sources = rowsOf(wikiRoot, "source-ledger.json", "sources");
  return sources.ok ? sources.rows.map(sourceOf) : [];
}

export function readLedgers(wikiRoot: string): Ledgers {
  const sources = rowsOf(wikiRoot, "source-ledger.json", "sources");
  if (!sources.ok) return sources.ledger;
  const ledgerClaims = rowsOf(wikiRoot, "claim-ledger.json", "claims");
  if (!ledgerClaims.ok) return ledgerClaims.ledger;
  return {
    status: "read",
    sources: sources.rows.map(sourceOf),
    ledgerClaims: ledgerClaims.rows.map(ledgerClaimOf),
  };
}
