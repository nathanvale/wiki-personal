import type { commonCauses } from "agent-cli-kernel";
import { command, station } from "agent-cli-kernel";
import { wikiCauses } from "../shared/causes.ts";
import { readFamilyTable } from "agent-wiki-core/family";
import { canonicalWikiRoot, isWikiRoot } from "agent-wiki-core/notes";
import { programPath } from "agent-wiki-core/commands";
import { canonicalRoutes, routeName } from "../shared/routes.ts";
import {
  noWikiRoot,
  report,
  refused,
  stringOption,
  wikiInput,
} from "agent-wiki-core/commands";
import { gogFor, resolveGog } from "./gog.ts";
import type { GogRefusal } from "./gog.ts";
import { contactCheck, personNotes } from "./lookups.ts";
import type { ContactCheck } from "./lookups.ts";

const clientNamePattern = "[A-Za-z0-9][A-Za-z0-9._-]*";

const stationWords = {
  retryDelayPolicy: { kind: "none" },
  reachability: "required",
  unreachableRationale: null,
} as const;

const networkRetry = {
  kind: "bounded",
  minimumMilliseconds: 5_000,
  maximumMilliseconds: 300_000,
} as const;

const retryDelayMilliseconds = 30_000;

const refusalCauses = {
  "gog-missing": "DOMAIN_CONTACTS_GOG_MISSING",
  "credentials-missing": "DOMAIN_CONTACTS_CREDENTIALS_MISSING",
  "network-failed": "TRANSIENT_NOT_STARTED" satisfies keyof typeof commonCauses,
  "lookup-failed": "DOMAIN_CONTACTS_LOOKUP_FAILED",
} as const;

const contactCheckRoute = routeName("contactCheck");

function refusalMessage(refusal: GogRefusal, client: string): string {
  const repairs = {
    "gog-missing": `Repair: Install gog so it is on PATH, or set WIKI_GOG_PATH to the gog program, then run ${contactCheckRoute} again.`,
    "credentials-missing": `Repair: Pass --client with a gog OAuth client that has a stored login (gog auth list shows them), or set up client ${client} with gog auth credentials and gog auth add, then run ${contactCheckRoute} again.`,
    "network-failed": `Repair: Check the network connection to Google, then run ${contactCheckRoute} again.`,
    "lookup-failed": `Repair: Run the gog command in the message by hand to see the full answer, fix what it names, then run ${contactCheckRoute} again.`,
  } as const;
  const lead = {
    "gog-missing": "The gog program is missing.",
    "credentials-missing": `gog has no OAuth client credentials or stored login for client ${client}.`,
    "network-failed": "gog could not reach Google.",
    "lookup-failed": "gog could not look up a contact.",
  } as const;
  return `${lead[refusal.kind]} ${refusal.detail} ${repairs[refusal.kind]}`;
}

function summary(check: ContactCheck): string {
  const { counts } = check;
  return `Contact source check of ${String(check.notesChecked)} person notes with gog client ${check.client}. With a Google contact source: agree ${String(counts.agree)}, partly ${String(counts.partly)}, stale ${String(counts.stale)}, differs ${String(counts.differs)}. Without one: attach ${String(counts.attach)}, ask ${String(counts.ask)}, none ${String(counts.none)}. It wrote nothing.`;
}

const contactCheckIdentity = "wiki-personal.contact.check";

const contactCheckStations = [
  station(wikiCauses, {
    ...stationWords,
    commandIdentity: contactCheckIdentity,
    causeCode: "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses,
    trigger: "Every person note was looked up in Google contacts.",
    repairAction: null,
    guidance: { next: { kind: "done" } },
    independentObservable: `${contactCheckIdentity}:grouped`,
  }),
  station(wikiCauses, {
    ...stationWords,
    commandIdentity: contactCheckIdentity,
    causeCode: "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
    trigger: "The --wiki path is not a wiki root.",
    repairAction: `Pass --wiki a folder that has a wiki/ folder inside it, then run ${contactCheckRoute} again.`,
    guidance: {
      next: {
        kind: "instruction",
        text: `Correct the --wiki path, then run ${contactCheckRoute} again.`,
      },
    },
    independentObservable: `${contactCheckIdentity}:precondition`,
  }),
  station(wikiCauses, {
    ...stationWords,
    commandIdentity: contactCheckIdentity,
    causeCode: "DOMAIN_CONTACTS_GOG_MISSING",
    trigger:
      "No gog program is on PATH, or WIKI_GOG_PATH names a file that is not an executable program.",
    repairAction: `Install gog so it is on PATH, or set WIKI_GOG_PATH to the gog program, then run ${contactCheckRoute} again.`,
    guidance: {
      next: {
        kind: "instruction",
        text: `Install gog or point WIKI_GOG_PATH at it, then run ${contactCheckRoute} again.`,
      },
    },
    independentObservable: `${contactCheckIdentity}:gog-missing`,
  }),
  station(wikiCauses, {
    ...stationWords,
    commandIdentity: contactCheckIdentity,
    causeCode: "DOMAIN_CONTACTS_CREDENTIALS_MISSING",
    trigger:
      "gog has no OAuth client credentials, or no stored login, for the client that --client names.",
    repairAction: `Pass --client with a gog OAuth client that has a stored login (gog auth list shows them), or set that client up with gog auth credentials and gog auth add, then run ${contactCheckRoute} again.`,
    guidance: {
      next: {
        kind: "instruction",
        text: `Choose a gog client with a stored login and pass it with --client, then run ${contactCheckRoute} again.`,
      },
    },
    independentObservable: `${contactCheckIdentity}:credentials-missing`,
  }),
  station(wikiCauses, {
    retryDelayPolicy: networkRetry,
    reachability: "required",
    unreachableRationale: null,
    commandIdentity: contactCheckIdentity,
    causeCode: "TRANSIENT_NOT_STARTED" satisfies keyof typeof commonCauses,
    trigger:
      "gog could not reach Google: the network failed, gog timed out, or Google asked it to slow down.",
    repairAction: `Check the network connection to Google, then run ${contactCheckRoute} again.`,
    guidance: { next: { kind: "retry" } },
    independentObservable: `${contactCheckIdentity}:network-failed`,
  }),
  station(wikiCauses, {
    ...stationWords,
    commandIdentity: contactCheckIdentity,
    causeCode: "DOMAIN_CONTACTS_LOOKUP_FAILED",
    trigger:
      "gog refused a lookup for another reason, or answered with output that is not its documented JSON.",
    repairAction: `Run the gog command named in the message by hand to see its full answer, fix what it names, then run ${contactCheckRoute} again.`,
    guidance: {
      next: {
        kind: "instruction",
        text: `Read gog's answer in the message, fix what it names, then run ${contactCheckRoute} again.`,
      },
    },
    independentObservable: `${contactCheckIdentity}:lookup-failed`,
  }),
] as const;

export const contactCheckCommand = command({
  identity: contactCheckIdentity,
  route: canonicalRoutes.contactCheck,
  summary:
    "Check each person note's Contact source against Google contacts through gog, read-only: agree, partly, stale or differs for a note with a Google contact source, and attach, ask or none from a name search for a note without one. It writes nothing.",
  input: {
    ...wikiInput,
    options: [
      ...wikiInput.options,
      stringOption(
        "--client",
        "The gog OAuth client name, as gog's own --client takes it: letters, digits, dots, underscores and hyphens, starting with a letter or digit. Defaults to personal.",
        false,
        128,
        clientNamePattern,
      ),
    ],
  },
  capabilities: { programs: true },
  stations: contactCheckStations,
  run: async (input, context) => {
    const client = input["--client"] ?? "personal";
    const wikiRoot = canonicalWikiRoot(input["--wiki"]);
    if (!isWikiRoot(wikiRoot))
      return context.result(
        {
          commandIdentity: contactCheckIdentity,
          causeCode:
            "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
        },
        noWikiRoot,
      );
    const loaded = readFamilyTable(wikiRoot);
    if (!loaded.ok)
      return context.result(
        {
          commandIdentity: contactCheckIdentity,
          causeCode:
            "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
        },
        refused(`${loaded.path}: ${loaded.detail}`),
      );
    const loadedNotes = personNotes(wikiRoot, loaded.table);
    if (!loadedNotes.ok)
      return context.result(
        {
          commandIdentity: contactCheckIdentity,
          causeCode:
            "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
        },
        refused(loadedNotes.message),
      );
    const notes = loadedNotes.notes;
    const executable = resolveGog();
    const checked = !executable.ok
      ? executable
      : await contactCheck(
          gogFor({
            programs: context.programs,
            executable: programPath(executable.value),
            client,
          }),
          client,
          notes,
        );
    if (checked.ok)
      return context.result(
        {
          commandIdentity: contactCheckIdentity,
          causeCode: "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses,
        },
        report(summary(checked.check), checked.check),
      );
    const message = refusalMessage(checked.refusal, client);
    if (checked.refusal.kind === "network-failed")
      return context.result(
        {
          commandIdentity: contactCheckIdentity,
          causeCode: refusalCauses["network-failed"],
        },
        { ...refused(message), retryDelayMilliseconds },
      );
    return context.result(
      {
        commandIdentity: contactCheckIdentity,
        causeCode: refusalCauses[checked.refusal.kind],
      },
      refused(message),
    );
  },
});
