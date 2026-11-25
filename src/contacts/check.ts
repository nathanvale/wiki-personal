import type { commonCauses } from "agent-cli-kernel";
import { command, station } from "agent-cli-kernel";
import { wikiCauses } from "../shared/causes.ts";
import { canonicalWikiRoot, isWikiRoot } from "../shared/markdown-files.ts";
import { programPath } from "../shared/program-path.ts";
import { aliasRoute, canonicalRoute } from "../shared/route-alias.ts";
import type { RouteSpec } from "../shared/route-alias.ts";
import type { RenamedCommandNames } from "../shared/rules.ts";
import {
  noWikiRoot,
  report,
  refused,
  stringOption,
  wikiInput,
} from "../shared/wiki-command.ts";
import { gogFor, resolveGog } from "./gog.ts";
import type { GogRefusal } from "./gog.ts";
import { contactsCheck, personNotes } from "./lookups.ts";
import type { ContactsCheck } from "./lookups.ts";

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

function refusalMessage(
  refusal: GogRefusal,
  client: string,
  names: RenamedCommandNames,
): string {
  const repairs = {
    "gog-missing": `Repair: Install gog so it is on PATH, or set WIKI_GOG_PATH to the gog program, then run ${names.contactCheck} again.`,
    "credentials-missing": `Repair: Pass --client with a gog OAuth client that has a stored login (gog auth list shows them), or set up client ${client} with gog auth credentials and gog auth add, then run ${names.contactCheck} again.`,
    "network-failed": `Repair: Check the network connection to Google, then run ${names.contactCheck} again.`,
    "lookup-failed": `Repair: Run the gog command in the message by hand to see the full answer, fix what it names, then run ${names.contactCheck} again.`,
  } as const;
  const lead = {
    "gog-missing": "The gog program is missing.",
    "credentials-missing": `gog has no OAuth client credentials or stored login for client ${client}.`,
    "network-failed": "gog could not reach Google.",
    "lookup-failed": "gog could not look up a contact.",
  } as const;
  return `${lead[refusal.kind]} ${refusal.detail} ${repairs[refusal.kind]}`;
}

function summary(check: ContactsCheck): string {
  const { counts } = check;
  return `Contact source check of ${String(check.notesChecked)} person notes with gog client ${check.client}. With a Google contact source: agree ${String(counts.agree)}, partly ${String(counts.partly)}, stale ${String(counts.stale)}, differs ${String(counts.differs)}. Without one: attach ${String(counts.attach)}, ask ${String(counts.ask)}, none ${String(counts.none)}. It wrote nothing.`;
}

function contactCheckStations<const Identity extends string>(
  identity: Identity,
  names: RenamedCommandNames,
) {
  return [
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses,
      trigger: "Every person note was looked up in Google contacts.",
      repairAction: null,
      guidance: { next: { kind: "done" } },
      independentObservable: `${identity}:grouped`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode:
        "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
      trigger: "The --wiki path is not a wiki root.",
      repairAction: `Pass --wiki a folder that has a wiki/ folder inside it, then run ${names.contactCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Correct the --wiki path, then run ${names.contactCheck} again.`,
        },
      },
      independentObservable: `${identity}:precondition`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_CONTACTS_GOG_MISSING",
      trigger:
        "No gog program is on PATH, or WIKI_GOG_PATH names a file that is not an executable program.",
      repairAction: `Install gog so it is on PATH, or set WIKI_GOG_PATH to the gog program, then run ${names.contactCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Install gog or point WIKI_GOG_PATH at it, then run ${names.contactCheck} again.`,
        },
      },
      independentObservable: `${identity}:gog-missing`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_CONTACTS_CREDENTIALS_MISSING",
      trigger:
        "gog has no OAuth client credentials, or no stored login, for the client that --client names.",
      repairAction: `Pass --client with a gog OAuth client that has a stored login (gog auth list shows them), or set that client up with gog auth credentials and gog auth add, then run ${names.contactCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Choose a gog client with a stored login and pass it with --client, then run ${names.contactCheck} again.`,
        },
      },
      independentObservable: `${identity}:credentials-missing`,
    }),
    station(wikiCauses, {
      retryDelayPolicy: networkRetry,
      reachability: "required",
      unreachableRationale: null,
      commandIdentity: identity,
      causeCode: "TRANSIENT_NOT_STARTED" satisfies keyof typeof commonCauses,
      trigger:
        "gog could not reach Google: the network failed, gog timed out, or Google asked it to slow down.",
      repairAction: `Check the network connection to Google, then run ${names.contactCheck} again.`,
      guidance: { next: { kind: "retry" } },
      independentObservable: `${identity}:network-failed`,
    }),
    station(wikiCauses, {
      ...stationWords,
      commandIdentity: identity,
      causeCode: "DOMAIN_CONTACTS_LOOKUP_FAILED",
      trigger:
        "gog refused a lookup for another reason, or answered with output that is not its documented JSON.",
      repairAction: `Run the gog command named in the message by hand to see its full answer, fix what it names, then run ${names.contactCheck} again.`,
      guidance: {
        next: {
          kind: "instruction",
          text: `Read gog's answer in the message, fix what it names, then run ${names.contactCheck} again.`,
        },
      },
      independentObservable: `${identity}:lookup-failed`,
    }),
  ] as const;
}

const contactCheckSummary =
  "Check each person note's Contact source against Google contacts through gog, read-only: agree, partly, stale or differs for a note with a Google contact source, and attach, ask or none from a name search for a note without one. It writes nothing.";

function makeContactCheck<const Identity extends string>(
  spec: RouteSpec<Identity>,
) {
  return command({
    identity: spec.identity,
    route: spec.route,
    summary: spec.summary,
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
    stations: contactCheckStations(spec.identity, spec.names),
    run: async (input, context) => {
      await spec.beforeRun?.();
      const client = input["--client"] ?? "personal";
      const wikiRoot = canonicalWikiRoot(input["--wiki"]);
      if (!isWikiRoot(wikiRoot))
        return context.result(
          {
            commandIdentity: spec.identity,
            causeCode:
              "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
          },
          noWikiRoot,
        );
      const notes = personNotes(wikiRoot);
      const executable = resolveGog();
      const checked = !executable.ok
        ? executable
        : await contactsCheck(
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
            commandIdentity: spec.identity,
            causeCode: "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses,
          },
          report(summary(checked.check), checked.check),
        );
      const message = refusalMessage(checked.refusal, client, spec.names);
      if (checked.refusal.kind === "network-failed")
        return context.result(
          {
            commandIdentity: spec.identity,
            causeCode: refusalCauses["network-failed"],
          },
          { ...refused(message), retryDelayMilliseconds },
        );
      return context.result(
        {
          commandIdentity: spec.identity,
          causeCode: refusalCauses[checked.refusal.kind],
        },
        refused(message),
      );
    },
  });
}

export const contactCheckCommand = makeContactCheck(
  canonicalRoute(
    "wiki-personal.contact.check",
    ["contact", "check"],
    contactCheckSummary,
  ),
);

export const contactsCheckAlias = makeContactCheck(
  aliasRoute(
    "wiki-personal.contacts.check",
    ["contacts", "check"],
    ["contact", "check"],
    contactCheckSummary,
  ),
);
