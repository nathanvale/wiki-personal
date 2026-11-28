import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import { callerProgramDisclosure } from "agent-cli-kernel/addons/programs";
import {
  addDays,
  datesToAsk,
  engineFailures,
  forecast,
} from "./first-failing-day.ts";
import type { EngineRun } from "./first-failing-day.ts";
import { isoDate, readLedgers } from "../shared/ledgers.ts";
import { isFile } from "agent-wiki-core/notes";
import {
  noInput,
  preconditionUnmet,
  programPath,
  refused,
  report,
  stringOption,
  succeeded,
  wikiOption,
  wikiStations,
  withWikiRoot,
} from "agent-wiki-core/commands";
import { utcDay } from "../shared/values.ts";
import { canonicalRoutes } from "../shared/routes.ts";

const reportIdentity = "wiki-personal.freshness.report";
const mostDates = 60;

const engineOption = stringOption(
  "--engine",
  "Path to the Claude Obsidian engine script, claude-obsidian.py.",
  true,
);

const asOfOption = {
  name: "--as-of",
  aliases: [],
  summary:
    "The date to judge freshness on, as YYYY-MM-DD. Defaults to today in UTC, as the engine does.",
  required: false,
  repeatable: false,
  value: {
    kind: "string",
    minLength: 10,
    maxLength: 10,
    choices: null,
    pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$",
  },
} as const;

const withinOption = {
  name: "--within",
  aliases: [],
  summary: "How many days ahead to look. Defaults to 30.",
  required: false,
  repeatable: false,
  value: { kind: "integer", minimum: 0, maximum: 3650 },
} as const;

export const freshnessReport = command({
  identity: reportIdentity,
  route: canonicalRoutes.freshnessReport,
  summary: `Ask the engine which accepted ledger claims fail on each coming date, and report the first failing day. It writes nothing. ${callerProgramDisclosure}`,
  input: {
    ...noInput,
    options: [wikiOption, engineOption, asOfOption, withinOption],
  },
  capabilities: { programs: true },
  stations: wikiStations(reportIdentity),
  run: async (input, context) => {
    const refuse = (message: string) =>
      context.result(preconditionUnmet(reportIdentity), refused(message));
    const engine = resolve(input["--engine"]);
    const rawAsOf = isoDate(input["--as-of"] ?? utcDay(new Date()));
    const prepared = withWikiRoot(input["--wiki"], (wikiRoot) => {
      if (!isFile(engine))
        return {
          ok: false as const,
          message: "No engine script at the --engine path.",
        };
      if (rawAsOf === null)
        return {
          ok: false as const,
          message: "--as-of is not a calendar date.",
        };
      const python = Bun.which("python3");
      if (python === null)
        return {
          ok: false as const,
          message: "python3 is not on the path, and the engine needs it.",
        };
      const ledgers = readLedgers(wikiRoot);
      if (ledgers.status !== "read")
        return {
          ok: false as const,
          message: `The ledgers cannot be read: ${ledgers.detail}.`,
        };
      return { ok: true as const, wikiRoot, asOf: rawAsOf, python, ledgers };
    });
    if (!prepared.ok)
      return context.result(
        preconditionUnmet(reportIdentity),
        prepared.refusal,
      );
    if (!prepared.value.ok) return refuse(prepared.value.message);
    const { wikiRoot, asOf, python, ledgers } = prepared.value;
    const within = input["--within"] ?? 30;
    const horizon = addDays(asOf, within);
    const dates = datesToAsk(
      ledgers.sources,
      ledgers.ledgerClaims,
      asOf,
      horizon,
    );
    if (dates.length > mostDates)
      return refuse(
        `${dates.length} dates would need checking. Use a smaller --within.`,
      );
    const runs: EngineRun[] = [];
    for (const date of dates) {
      const run = await context.programs.supplied({
        executable: programPath(python),
        args: [
          "-B",
          engine,
          "lint",
          "--vault",
          wikiRoot,
          "--format",
          "json",
          "--as-of",
          date,
        ],
        timeoutMilliseconds: 60_000,
        outputLimitBytes: 8_000_000,
        shutdownMilliseconds: 2_000,
      });
      const failures = run.outputTruncated ? null : engineFailures(run.stdout);
      if (failures === null)
        return refuse(`The engine gave no usable answer for ${date}.`);
      runs.push({ date, failures });
    }
    const forecasted = forecast(
      ledgers.sources,
      ledgers.ledgerClaims,
      asOf,
      horizon,
      runs,
    );
    const failing = forecasted.ledgerClaims.filter(
      (claim) => claim.state !== "holds",
    ).length;
    const first =
      forecasted.firstFailingDay === null
        ? "No first failing day in that time."
        : `First failing day: ${forecasted.firstFailingDay}.`;
    return context.result(
      succeeded(reportIdentity),
      report(
        `The engine fails ${failing} of ${forecasted.ledgerClaims.length} accepted ledger claims on or within ${within} days of ${asOf}. ${first}`,
        {
          asOf,
          withinDays: within,
          datesAsked: dates,
          ...forecasted,
        },
      ),
    );
  },
});
