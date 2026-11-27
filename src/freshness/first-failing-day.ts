import type { LedgerClaim, Source } from "../shared/ledgers.ts";
import { utcDay } from "agent-wiki-core/shared/values";

export type EngineFailure = {
  readonly field: string;
  readonly message: string;
};
export type EngineRun = {
  readonly date: string;
  readonly failures: readonly EngineFailure[];
};

export type SourceRow = {
  readonly id: string;
  readonly title: string;
  readonly refreshDue: string | null;
  readonly due: "undated" | "past" | "soon" | "later";
  readonly notePaths: readonly string[];
};

export type LedgerClaimRow = {
  readonly id: string;
  readonly path: string | null;
  readonly anchor: string | null;
  readonly state: "failing" | "fails-soon" | "holds";
  readonly firstFailingDay: string | null;
  readonly reason: string | null;
};

export function addDays(date: string, days: number): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return utcDay(next);
}

export function datesToAsk(
  sources: readonly Source[],
  ledgerClaims: readonly LedgerClaim[],
  asOf: string,
  horizon: string,
): string[] {
  const named = [...sources, ...ledgerClaims].flatMap((row) => row.dates);
  const turning = named
    .flatMap((date) => [date, addDays(date, 1)])
    .filter((date) => date > asOf && date <= horizon);
  return [...new Set([asOf, ...turning])].sort();
}

export function engineFailures(stdout: string): EngineFailure[] | null {
  try {
    const listed: unknown = Reflect.get(
      Object(JSON.parse(stdout)),
      "provenance_errors",
    );
    if (!Array.isArray(listed)) return null;
    return listed.map((item) => ({
      field: String(Reflect.get(Object(item), "field")),
      message: String(Reflect.get(Object(item), "message")),
    }));
  } catch {
    return null;
  }
}

function dueState(
  due: string | null,
  asOf: string,
  horizon: string,
): SourceRow["due"] {
  if (due === null) return "undated";
  if (due < asOf) return "past";
  return due <= horizon ? "soon" : "later";
}

function sourceRow(source: Source, asOf: string, horizon: string): SourceRow {
  const due = source.refreshDue;
  return {
    id: source.id,
    title: source.title,
    refreshDue: due,
    due: dueState(due, asOf, horizon),
    notePaths: source.notePaths,
  };
}

function ledgerClaimRow(
  claim: LedgerClaim,
  asOf: string,
  runs: readonly EngineRun[],
): LedgerClaimRow {
  const prefix = `claims.${claim.id}.`;
  const where = { id: claim.id, path: claim.path, anchor: claim.anchor };
  for (const run of runs) {
    const failure = run.failures.find((item) => item.field.startsWith(prefix));
    if (failure !== undefined)
      return {
        ...where,
        state: run.date === asOf ? "failing" : "fails-soon",
        firstFailingDay: run.date,
        reason: failure.message,
      };
  }
  return { ...where, state: "holds", firstFailingDay: null, reason: null };
}

export function forecast(
  sources: readonly Source[],
  ledgerClaims: readonly LedgerClaim[],
  asOf: string,
  horizon: string,
  runs: readonly EngineRun[],
): {
  firstFailingDay: string | null;
  sources: SourceRow[];
  ledgerClaims: LedgerClaimRow[];
} {
  const rows = ledgerClaims
    .filter((claim) => claim.assessment === "accepted")
    .map((claim) => ledgerClaimRow(claim, asOf, runs));
  const days = rows
    .flatMap((row) =>
      row.firstFailingDay === null ? [] : [row.firstFailingDay],
    )
    .sort();
  return {
    firstFailingDay: days[0] ?? null,
    sources: sources.map((source) => sourceRow(source, asOf, horizon)),
    ledgerClaims: rows,
  };
}
