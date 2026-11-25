import { findMatches } from "./matches.ts";
import { readLedgers } from "../shared/ledgers.ts";
import { readRecords } from "../shared/markdown-files.ts";
import {
  noInput,
  stringOption,
  wikiOption,
  wikiReadCommand,
} from "../shared/wiki-command.ts";

const recordFindInput = {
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
} as const;

export const recordFind = wikiReadCommand(
  {
    identity: "wiki-personal.record.find",
    route: ["record", "find"],
    renamedFrom: [["find", "record"]],
    summary:
      "Find the existing record for a name, record ID or source before drafting a new one.",
  },
  recordFindInput,
  (wikiRoot, input) => {
    const found = findMatches(
      readRecords(wikiRoot),
      readLedgers(wikiRoot),
      input["--query"],
      input["--filed-only"] === true,
    );
    return {
      message: `Answer: ${found.answer}. ${found.matches.length} matching records.`,
      data: found,
    };
  },
);
