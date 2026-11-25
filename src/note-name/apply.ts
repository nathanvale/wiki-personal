import { resolve } from "node:path";
import { changing, commonCauses, station } from "agent-cli-kernel";
import type { stateAddon } from "agent-cli-kernel/addons/state";
import { wikiCauses } from "../shared/causes.ts";
import {
  applyMovesOnDisk,
  applyTextUpdatesOnDisk,
  canonicalWikiRoot,
  isWikiRoot,
  verifyMovesOnDisk,
  verifyTextUpdatesOnDisk,
} from "../shared/markdown-files.ts";
import {
  noWikiRoot,
  preconditionUnmet,
  refused,
  wikiInput,
} from "../shared/wiki-command.ts";
import { planNoteNames } from "./planner.ts";
import {
  encodeRecordedPlanRevisions,
  findUnfinishedPlan,
  planFromRecordedMoves,
  recordPlanFromFresh,
} from "./resume.ts";

type StateAddon = ReturnType<typeof stateAddon>;

const applyIdentity = "wiki-personal.note-name.apply";

const stationWords = {
  retryDelayPolicy: { kind: "none" },
  reachability: "required",
  unreachableRationale: null,
} as const;

const statusStep = {
  kind: "command",
  command: "wiki-personal.status",
  args: [],
} as const;

const unresolvedRepair =
  "Run status to inspect unfinished operations, verify the wiki files by hand, and do not re-apply until resolved.";

export function noteNameApplyFor(state: StateAddon) {
  return changing({
    identity: applyIdentity,
    route: ["note-name", "apply"],
    summary:
      "Apply planned note name changes and rewrite relative links, startup.md routes and replaced_by values.",
    input: wikiInput,
    capabilities: {},
    effectClass: "repository-local",
    effects: ["note.move", "note.rewrite"],
    ifNoResult: state.descriptor.ifNoResult,
    heldLockCause: "DOMAIN_NOTE_NAME_APPLY_HELD",
    unresolvedCaseCause: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED",
    stations: [
      station(wikiCauses, {
        ...stationWords,
        commandIdentity: applyIdentity,
        causeCode: "SUCCESS_COMPLETED" satisfies keyof typeof commonCauses,
        trigger: "All planned note moves and rewrites completed and verified.",
        repairAction: null,
        guidance: { next: { kind: "done" } },
        independentObservable: `${applyIdentity}:completed`,
      }),
      station(wikiCauses, {
        ...stationWords,
        commandIdentity: applyIdentity,
        causeCode:
          "DOMAIN_PRECONDITION_UNMET" satisfies keyof typeof commonCauses,
        trigger: "The --wiki path is not a wiki root.",
        repairAction:
          "Pass a folder that contains a wiki/ folder to --wiki and run the command again.",
        guidance: {
          next: {
            kind: "instruction",
            text: "Correct the --wiki path and run note-name apply again.",
          },
        },
        independentObservable: `${applyIdentity}:precondition`,
      }),
      station(wikiCauses, {
        ...stationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_COLLISION",
        trigger: "Two notes share an expected name or a target path exists.",
        repairAction: "Retitle one note so every filed note has a unique name.",
        guidance: {
          next: {
            kind: "instruction",
            text: "Retitle one colliding note, then run note-name apply again.",
          },
        },
        independentObservable: `${applyIdentity}:collision`,
      }),
      station(wikiCauses, {
        ...stationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_TITLE_EMPTY",
        trigger: "A filed note's title produces an empty slug.",
        repairAction:
          "Retitle the note with ASCII letters or digits, then run note-name apply again.",
        guidance: {
          next: {
            kind: "instruction",
            text: "Retitle the note with ASCII letters or digits, then run note-name apply again.",
          },
        },
        independentObservable: `${applyIdentity}:title-empty`,
      }),
      station(wikiCauses, {
        ...stationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_LINK_UNREWRITABLE",
        trigger: "A relative link needing rewrite uses an unrewritable form.",
        repairAction:
          "Write each listed link as an inline Markdown link, then run note-name apply again.",
        guidance: {
          next: {
            kind: "instruction",
            text: "Rewrite each listed link as an inline Markdown link, then run note-name apply again.",
          },
        },
        independentObservable: `${applyIdentity}:link-unrewritable`,
      }),
      station(wikiCauses, {
        ...stationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_APPLY_HELD",
        trigger: "Another note-name apply holds the lock for this wiki.",
        repairAction:
          "Wait for the running note-name apply to finish, then run status.",
        guidance: {
          handoff: {
            owner: "operator",
            reason: "Another change to this wiki is in progress.",
            inspect: [statusStep],
          },
        },
        independentObservable: `${applyIdentity}:held`,
      }),
      station(wikiCauses, {
        ...stationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED",
        trigger: "An earlier note-name apply for this wiki never finished.",
        repairAction: unresolvedRepair,
        guidance: {
          handoff: {
            owner: "human",
            reason: "An earlier change to this wiki is unresolved.",
            inspect: [statusStep],
          },
        },
        independentObservable: `${applyIdentity}:unresolved`,
      }),
      station(wikiCauses, {
        ...stationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE",
        trigger: "The state store could not open a transaction for this wiki.",
        repairAction:
          "Check filesystem permissions on the state folder and run status.",
        guidance: {
          handoff: {
            owner: "operator",
            reason: "State coordination is unavailable for this wiki.",
            inspect: [statusStep],
          },
        },
        independentObservable: `${applyIdentity}:unavailable`,
      }),
      station(wikiCauses, {
        ...stationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_APPLY_PARTIAL",
        trigger: "Moves completed but rewrites did not start.",
        repairAction: unresolvedRepair,
        guidance: {
          handoff: {
            owner: "human",
            reason: "Only part of the note-name apply completed.",
            inspect: [statusStep],
          },
        },
        independentObservable: `${applyIdentity}:partial`,
      }),
      station(wikiCauses, {
        ...stationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_APPLY_UNCONFIRMED",
        trigger: "A move or rewrite could not be confirmed on read-back.",
        repairAction: unresolvedRepair,
        guidance: {
          handoff: {
            owner: "human",
            reason: "A note-name apply effect could not be confirmed.",
            inspect: [statusStep],
          },
        },
        independentObservable: `${applyIdentity}:unconfirmed`,
      }),
    ],
    run: async (input, context) => {
      const wikiRoot = resolve(input["--wiki"]);
      if (!isWikiRoot(wikiRoot))
        return context.result(preconditionUnmet(applyIdentity), noWikiRoot);
      const canonical = canonicalWikiRoot(wikiRoot);
      const unfinished = await findUnfinishedPlan(
        state,
        applyIdentity,
        canonical,
      );
      const planned =
        unfinished !== null
          ? planFromRecordedMoves(wikiRoot, unfinished)
          : planNoteNames(wikiRoot);
      if (planned.kind === "refused") {
        return context.result(
          { commandIdentity: applyIdentity, causeCode: planned.causeCode },
          refused(planned.message),
        );
      }
      const recorded = unfinished ?? recordPlanFromFresh(wikiRoot, planned);
      const changeCount = planned.moves.length + planned.rewrites.length;
      const outcome = await state.transaction(
        context.state,
        {
          command: applyIdentity,
          scope: { resources: [{ resource: "wiki", key: canonical }] },
          revisions: encodeRecordedPlanRevisions(recorded),
          supersedeUnresolved: true,
          facts: {
            wikiRoot: canonical,
            moves: planned.moves.length,
            rewrites: planned.rewrites.length,
          },
        },
        async (transaction) => {
          let movesConfirmed = false;
          await transaction.record(
            "note.move",
            () =>
              Promise.resolve(
                applyMovesOnDisk(wikiRoot, planned.moves, {
                  moveHashes: recorded.moveHashes,
                  targetHashes: recorded.targetHashes,
                  stagePaths: recorded.stagePaths,
                }),
              ),
            (snapshots) => {
              movesConfirmed = verifyMovesOnDisk(
                wikiRoot,
                snapshots,
                recorded.stagePaths,
              );
              return Promise.resolve(movesConfirmed);
            },
          );
          if (!movesConfirmed) return;
          await transaction.record(
            "note.rewrite",
            () =>
              Promise.resolve(
                applyTextUpdatesOnDisk(
                  wikiRoot,
                  planned.fileUpdates,
                  planned.alreadyRewrittenPaths,
                ),
              ),
            () =>
              Promise.resolve(
                verifyTextUpdatesOnDisk(wikiRoot, planned.fileUpdates),
              ),
          );
        },
      );
      if (outcome.kind !== "ran") {
        const causeCode =
          outcome.kind === "held-lock"
            ? "DOMAIN_NOTE_NAME_APPLY_HELD"
            : outcome.kind === "unresolved-case"
              ? "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED"
              : "DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE";
        return context.result(
          { commandIdentity: applyIdentity, causeCode },
          refused(`Could not start note-name apply: ${outcome.kind}.`),
        );
      }
      const stateKind = outcome.proof.transactionState;
      if (stateKind === "completed") {
        return context.result(
          {
            commandIdentity: applyIdentity,
            causeCode: "SUCCESS_COMPLETED" satisfies keyof typeof commonCauses,
          },
          {
            message:
              changeCount === 0
                ? "0 changes."
                : `Applied ${planned.moves.length} moves and ${planned.rewrites.length} rewrites.`,
            data: {
              moves: planned.moves,
              rewrites: planned.rewrites,
              changeCount,
            },
            transaction: outcome.proof,
          },
        );
      }
      if (stateKind === "unchanged") {
        return context.result(
          {
            commandIdentity: applyIdentity,
            causeCode: "DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE",
          },
          refused("No note-name apply effect started."),
        );
      }
      const failedCause =
        stateKind === "partially-completed"
          ? "DOMAIN_NOTE_NAME_APPLY_PARTIAL"
          : "DOMAIN_NOTE_NAME_APPLY_UNCONFIRMED";
      return context.result(
        { commandIdentity: applyIdentity, causeCode: failedCause },
        {
          message: `Note-name apply ended in state ${stateKind}.`,
          data: null,
          transaction: outcome.proof,
        },
      );
    },
  });
}
