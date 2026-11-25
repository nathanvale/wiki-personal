import { join, resolve } from "node:path";
import { command } from "agent-cli-kernel";
import type { ProgramResult } from "agent-cli-kernel";
import { sectionHistory } from "./section-history.ts";
import type { RecordVersion } from "./section-history.ts";
import { isFile, isWikiRoot, sectionBodies } from "../shared/markdown-files.ts";
import { programPath } from "../shared/program-path.ts";
import { aliasRoute, canonicalRoute } from "../shared/route-alias.ts";
import type { RouteSpec } from "../shared/route-alias.ts";
import {
  noInput,
  noWikiRoot,
  preconditionUnmet,
  refused,
  report,
  stringOption,
  succeeded,
  wikiOption,
  wikiStations,
} from "../shared/wiki-command.ts";

const mostCommits = 500;

const recordOption = stringOption(
  "--record",
  "Path to one record, relative to the wiki root, such as wiki/me/nathan-vale.md.",
  true,
);

type Commit = {
  readonly sha: string;
  readonly date: string;
  readonly path: string;
};

function commitsOf(log: string): Commit[] {
  return log
    .split("\0")
    .map((block) => block.trim())
    .filter((block) => block !== "")
    .flatMap((block) => {
      const [head = "", ...paths] = block
        .split("\n")
        .filter((line) => line !== "");
      const [sha = "", date = ""] = head.split("\t");
      const path = paths.at(-1);
      return sha === "" || path === undefined ? [] : [{ sha, date, path }];
    });
}

const usable = (run: ProgramResult) =>
  run.exitCode === 0 && !run.outputTruncated;

const sectionHistorySummary =
  "List each section of one record with the date it was added, the date it last changed and how many times it changed, read from git history. It writes nothing.";

function makeSectionHistory<const Identity extends string>(
  spec: RouteSpec<Identity>,
) {
  return command({
    identity: spec.identity,
    route: spec.route,
    summary: spec.summary,
    input: { ...noInput, options: [wikiOption, recordOption] },
    capabilities: { programs: true },
    stations: wikiStations(spec.identity),
    run: async (input, context) => {
      await spec.beforeRun?.();
      const refuse = (message: string) =>
        context.result(preconditionUnmet(spec.identity), refused(message));
      const wikiRoot = resolve(input["--wiki"]);
      if (!isWikiRoot(wikiRoot))
        return context.result(preconditionUnmet(spec.identity), noWikiRoot);
      const record = input["--record"];
      if (!isFile(join(wikiRoot, record)))
        return refuse("No record at the --record path inside the wiki root.");
      const git = Bun.which("git");
      if (git === null) return refuse("git is not on the path.");
      const run = (args: string[]) =>
        context.programs.inspect({
          executable: programPath(git),
          args: ["-C", wikiRoot, ...args],
          timeoutMilliseconds: 30_000,
          outputLimitBytes: 8_000_000,
          shutdownMilliseconds: 2_000,
        });
      const log = await run([
        "log",
        "--follow",
        `--max-count=${mostCommits}`,
        "--format=%x00%H%x09%aI",
        "--name-only",
        "--",
        record,
      ]);
      if (!usable(log))
        return refuse(
          "git could not read this record's history. Is the wiki root inside a git repository?",
        );
      const versions: RecordVersion[] = [];
      for (const commit of commitsOf(log.stdout).reverse()) {
        const shown = await run(["show", `${commit.sha}:${commit.path}`]);
        if (!usable(shown))
          return refuse(`git could not show the record at ${commit.sha}.`);
        versions.push({
          date: commit.date.slice(0, 10),
          sections: sectionBodies(shown.stdout),
        });
      }
      const found = sectionHistory(versions);
      const message =
        found.commits === 0
          ? "This record has no committed history yet."
          : found.enoughHistory
            ? `${found.sections.length} sections over ${found.commits} commits. Never changed since added: ${found.untouched.length === 0 ? "none" : found.untouched.join(", ")}.`
            : `Too little history to judge which sections are untouched: ${found.commits} commits from ${found.firstCommit} to ${found.lastCommit}. It needs at least 3 commits over 30 days.`;
      return context.result(
        succeeded(spec.identity),
        report(message, { record, ...found }),
      );
    },
  });
}

export const sectionHistoryCommand = makeSectionHistory(
  canonicalRoute(
    "wiki-personal.section.history",
    ["section", "history"],
    sectionHistorySummary,
  ),
);

export const sectionsHistoryAlias = makeSectionHistory(
  aliasRoute(
    "wiki-personal.sections.history",
    ["sections", "history"],
    ["section", "history"],
    sectionHistorySummary,
  ),
);
