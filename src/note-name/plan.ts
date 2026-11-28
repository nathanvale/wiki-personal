import { command, commonCauses, station } from "agent-cli-kernel";
import type { stateAddon } from "agent-cli-kernel/addons/state";
import { wikiCauses } from "../shared/causes.ts";
import { canonicalRoutes, routeName } from "../shared/routes.ts";
import { canonicalWikiRoot } from "agent-wiki-core/notes";
import {
  preconditionUnmet,
  refused,
  report,
  succeeded,
  wikiInput,
  wikiStations,
  withWikiRoot,
} from "agent-wiki-core/commands";
import { planNoteNames } from "./planner.ts";
import {
  findUnfinishedNoteName,
  formatUnresolvedMessage,
  noteNameStationWords,
  statusInspectStep,
} from "./unfinished.ts";

type StateAddon = ReturnType<typeof stateAddon>;

const planIdentity = "wiki-personal.note-name.plan";
const planRoute = routeName("noteNamePlan");
const applyRoute = routeName("noteNameApply");
const statusRoute = routeName("status");

export function noteNamePlanFor(state?: StateAddon) {
  return command({
    identity: planIdentity,
    route: canonicalRoutes.noteNamePlan,
    summary:
      "Plan note name changes and link, route and replaced_by rewrites without changing files.",
    input: wikiInput,
    capabilities: {},
    stations: [
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: planIdentity,
        causeCode: "SUCCESS_UNCHANGED" satisfies keyof typeof commonCauses,
        trigger: "The note name plan succeeded with no collisions or errors.",
        repairAction: null,
        guidance: { next: { kind: "done" } },
        independentObservable: `${planIdentity}:planned`,
      }),
      wikiStations(planIdentity)[1],
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: planIdentity,
        causeCode: "DOMAIN_NOTE_NAME_COLLISION",
        trigger: "Two notes share an expected name or a target path exists.",
        repairAction: "Retitle one note so every filed note has a unique name.",
        guidance: {
          next: {
            kind: "instruction",
            text: `Retitle one colliding note, then run ${planRoute} again.`,
          },
        },
        independentObservable: `${planIdentity}:collision`,
      }),
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: planIdentity,
        causeCode: "DOMAIN_NOTE_NAME_TITLE_EMPTY",
        trigger: "A filed note's title produces an empty slug.",
        repairAction: `Retitle the note with ASCII letters or digits, then run ${planRoute} again.`,
        guidance: {
          next: {
            kind: "instruction",
            text: `Retitle the note with ASCII letters or digits, then run ${planRoute} again.`,
          },
        },
        independentObservable: `${planIdentity}:title-empty`,
      }),
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: planIdentity,
        causeCode: "DOMAIN_NOTE_NAME_LINK_UNREWRITABLE",
        trigger: "A relative link needing rewrite uses an unrewritable form.",
        repairAction: `Write each listed link as an inline Markdown link, then run ${planRoute} again.`,
        guidance: {
          next: {
            kind: "instruction",
            text: `Rewrite each listed link as an inline Markdown link, then run ${planRoute} again.`,
          },
        },
        independentObservable: `${planIdentity}:link-unrewritable`,
      }),
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: planIdentity,
        causeCode: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED",
        trigger: `An earlier ${applyRoute} for this wiki never finished.`,
        repairAction: `Run ${statusRoute} to see each touched file, its kept original and each path that differs from the record. Copy each kept original back to its path (or restore the wiki from git when git holds those exact bytes) and remove each leftover file; ${planRoute} and apply then run again.`,
        guidance: {
          handoff: {
            owner: "human",
            reason: "An earlier change to this wiki is unresolved.",
            inspect: [statusInspectStep],
          },
        },
        independentObservable: `${planIdentity}:unresolved`,
      }),
    ],
    run: async (input, context) => {
      const outcome = await withWikiRoot(input["--wiki"], async (wikiRoot) => {
        if (state !== undefined) {
          const unfinished = await findUnfinishedNoteName(
            state,
            canonicalWikiRoot(wikiRoot),
          );
          if (unfinished !== null && !unfinished.restored) {
            return {
              kind: "refused" as const,
              causeCode: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED" as const,
              message: formatUnresolvedMessage(unfinished),
            };
          }
        }
        return planNoteNames(wikiRoot);
      });
      if (!outcome.ok)
        return context.result(preconditionUnmet(planIdentity), outcome.refusal);
      const planned = outcome.value;
      if (planned.kind === "refused") {
        return context.result(
          { commandIdentity: planIdentity, causeCode: planned.causeCode },
          refused(planned.message),
        );
      }
      const changeCount = planned.moves.length + planned.rewrites.length;
      return context.result(
        succeeded(planIdentity),
        report(
          `${planned.moves.length} moves and ${planned.rewrites.length} rewrites planned.`,
          {
            moves: planned.moves,
            rewrites: planned.rewrites,
            unrewritable: planned.unrewritable,
            changeCount,
          },
        ),
      );
    },
  });
}
