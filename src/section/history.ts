import { join } from "node:path";
import { command } from "agent-cli-kernel";
import type { ProgramResult } from "agent-cli-kernel";
import { sectionHistory } from "./section-history.ts";
import type { RecordVersion } from "./section-history.ts";
import { canonicalRoutes } from "../shared/routes.ts";
import { isFile, sectionBodies } from "agent-wiki-core/notes";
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

const sectionHistoryIdentity = "wiki-personal.section.history";

export const sectionHistoryCommand = command({
  identity: sectionHistoryIdentity,
  route: canonicalRoutes.sectionHistory,
  summary:
    "List each section of one record with the date it was added, the date it last changed and how many times it changed, read from git history. It writes nothing.",
  input: { ...noInput, options: [wikiOption, recordOption] },
  capabilities: { programs: true },
  stations: wikiStations(sectionHistoryIdentity),
  run: async (input, context) => {
    const refuse = (message: string) =>
      context.result(
        preconditionUnmet(sectionHistoryIdentity),
        refused(message),
      );
    const checked = withWikiRoot(input["--wiki"], (wikiRoot) => {
      const record = input["--record"];
      if (!isFile(join(wikiRoot, record)))
        return {
          ok: false as const,
          message: "No record at the --record path inside the wiki root.",
        };
      return { ok: true as const, wikiRoot, record };
    });
    if (!checked.ok)
      return context.result(
        preconditionUnmet(sectionHistoryIdentity),
        checked.refusal,
      );
    if (!checked.value.ok) return refuse(checked.value.message);
    const { wikiRoot, record } = checked.value;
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
      succeeded(sectionHistoryIdentity),
      report(message, { record, ...found }),
    );
  },
});
