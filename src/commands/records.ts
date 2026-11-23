import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import { findDuplicates } from "../shared/duplicate-groups.ts";
import { findRecord } from "../records/find.ts";
import { readLedgers } from "../shared/ledgers.ts";
import { readRecords, isWikiRoot } from "../shared/markdown-files.ts";
import {
  noInput,
  noWikiRoot,
  preconditionUnmet,
  report,
  stringOption,
  succeeded,
  wikiInput,
  wikiOption,
  wikiStations,
} from "../shared/wiki-command.ts";

const duplicatesIdentity = "wiki-personal.duplicates.check";
const findIdentity = "wiki-personal.find.record";

const duplicates = command({
  identity: duplicatesIdentity,
  route: ["duplicates", "check"],
  summary:
    "Report notes that share a record ID, or a title or alias within one family.",
  input: wikiInput,
  capabilities: {},
  stations: wikiStations(duplicatesIdentity),
  run: (input, context) => {
    const wikiRoot = resolve(input["--wiki"]);
    if (!isWikiRoot(wikiRoot))
      return context.result(preconditionUnmet(duplicatesIdentity), noWikiRoot);
    const found = findDuplicates(readRecords(wikiRoot));
    return context.result(
      succeeded(duplicatesIdentity),
      report(
        `${found.duplicates.length} duplicate groups in ${found.notes} notes.`,
        found,
      ),
    );
  },
});

const find = command({
  identity: findIdentity,
  route: ["find", "record"],
  summary:
    "Find the existing record for a name, record ID or source before drafting a new one.",
  input: {
    ...noInput,
    options: [
      wikiOption,
      stringOption(
        "--query",
        "A name, alias, record ID, source locator or source fingerprint. A name matches whole, ignoring case. If no name matches whole, part of a name matches.",
        true,
        512,
      ),
      {
        name: "--filed-only",
        aliases: [],
        summary:
          "Exclude wiki/inbox/ and its descendants before selecting exact or partial matches. Other record folders, including archive, remain eligible.",
        required: false,
        repeatable: false,
        value: null,
      },
    ],
  },
  capabilities: {},
  stations: wikiStations(findIdentity),
  run: (input, context) => {
    const wikiRoot = resolve(input["--wiki"]);
    if (!isWikiRoot(wikiRoot))
      return context.result(preconditionUnmet(findIdentity), noWikiRoot);
    const found = findRecord(
      readRecords(wikiRoot),
      readLedgers(wikiRoot),
      input["--query"],
      input["--filed-only"] === true,
    );
    return context.result(
      succeeded(findIdentity),
      report(
        `Answer: ${found.answer}. ${found.matches.length} matching records.`,
        found,
      ),
    );
  },
});

export const recordCommands = [duplicates, find] as const;
