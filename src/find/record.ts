import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import { findMatches } from "./matches.ts";
import { readLedgers } from "../shared/ledgers.ts";
import { isWikiRoot, readRecords } from "../shared/markdown-files.ts";
import {
  noInput,
  noWikiRoot,
  preconditionUnmet,
  report,
  stringOption,
  succeeded,
  wikiOption,
  wikiStations,
} from "../shared/wiki-command.ts";

const findIdentity = "wiki-personal.find.record";

export const findRecord = command({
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
    const found = findMatches(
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
