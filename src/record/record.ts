import {
  noInput,
  stringOption,
  wikiOption,
  wikiReadCommand,
} from "agent-wiki-core/commands";
import { readFamilyTable } from "agent-wiki-core/family";
import { readRecords } from "agent-wiki-core/notes";
import { canonicalRoutes } from "../shared/routes.ts";
import { findMatches } from "./matches.ts";

const recordFindInput = {
  ...noInput,
  options: [
    wikiOption,
    stringOption(
      "--query",
      "A name, alias, record ID or contact source. A name matches whole, ignoring case. If no name matches whole, part of a name matches.",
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
    route: canonicalRoutes.recordFind,
    summary:
      "Find the existing record for a name, alias, record ID or contact source before drafting a new one.",
  },
  recordFindInput,
  (wikiRoot, input) => {
    const loaded = readFamilyTable(wikiRoot);
    if (!loaded.ok)
      return { kind: "refused", message: `${loaded.path}: ${loaded.detail}` };
    const matched = findMatches(
      readRecords(wikiRoot),
      input["--query"],
      loaded.table,
      input["--filed-only"] === true,
    );
    if (!matched.ok) return { kind: "refused", message: matched.message };
    const { found } = matched;
    return {
      message: `Answer: ${found.answer}. ${found.matches.length} matching records.`,
      data: found,
    };
  },
);
