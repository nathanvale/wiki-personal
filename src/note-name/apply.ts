import { changing, commonCauses, station } from "agent-cli-kernel";
import type { stateAddon } from "agent-cli-kernel/addons/state";
import { wikiCauses } from "../shared/causes.ts";
import { canonicalRoutes, routeName } from "../shared/routes.ts";
import {
  applyMovesOnDisk,
  applyTextUpdatesOnDisk,
  canonicalWikiRoot,
  sha256Bytes,
  verifyMovesOnDisk,
  verifyTextUpdatesOnDisk,
} from "agent-wiki-core/notes";
import {
  preconditionUnmet,
  refused,
  wikiInput,
  wikiStations,
  withWikiRoot,
} from "agent-wiki-core/commands";
import { noteNameApplyDiagnosticsFor } from "./apply-diagnostics.ts";
import {
  encodeApplyRecord,
  keepOriginals,
  keptRecordHolds,
  removeKeptOriginals,
  restoreOriginals,
} from "./kept-originals.ts";
import type { ApplyRecord } from "./kept-originals.ts";
import { planNoteNames } from "./planner.ts";
import type { NoteNamePlanOk } from "./planner.ts";
import {
  findUnfinishedNoteName,
  formatUnresolvedMessage,
  noteNameApplyIdentity,
  noteNameStationWords,
  stateReportInspectStep,
  stateReportRoute,
} from "./unfinished.ts";

type StateAddon = ReturnType<typeof stateAddon>;

const applyIdentity = noteNameApplyIdentity;
const applyRoute = routeName("noteNameApply");

const unresolvedRepair = `Run ${stateReportRoute} to see each unfinished operation. Copy each kept original back to its path (or restore the wiki from git when git holds those exact bytes) and remove each leftover file; ${applyRoute} then runs again. Until then apply and plan refuse.`;

const failedRepair = `Run ${applyRoute} again: it runs when every touched file matches its kept original. If it refuses, run ${stateReportRoute}, copy each kept original back to its path (or restore the wiki from git when git holds those exact bytes) and remove each leftover file.`;

type EffectTransaction = {
  readonly record: <T>(
    effect: "note.move" | "note.rewrite",
    operation: () => Promise<T>,
    readBack: (result: T) => Promise<boolean>,
  ) => Promise<T>;
};

type EffectsResult =
  | { readonly kind: "confirmed" }
  | { readonly kind: "not-started" }
  | { readonly kind: "failed"; readonly reason: string };

function failureReason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function recordApplyEffects(
  transaction: EffectTransaction,
  wikiRoot: string,
  planned: NoteNamePlanOk,
  record: ApplyRecord,
): Promise<EffectsResult> {
  if (!keptRecordHolds(wikiRoot, record)) return { kind: "not-started" };
  try {
    let movesConfirmed = false;
    await transaction.record(
      "note.move",
      () => Promise.resolve(applyMovesOnDisk(wikiRoot, planned.moves)),
      (snapshots) => {
        movesConfirmed = verifyMovesOnDisk(wikiRoot, snapshots);
        return Promise.resolve(movesConfirmed);
      },
    );
    if (!movesConfirmed)
      return { kind: "failed", reason: "a move was not confirmed" };
    let rewritesConfirmed = false;
    await transaction.record(
      "note.rewrite",
      () =>
        Promise.resolve(applyTextUpdatesOnDisk(wikiRoot, planned.fileUpdates)),
      () => {
        rewritesConfirmed = verifyTextUpdatesOnDisk(
          wikiRoot,
          planned.fileUpdates,
        );
        return Promise.resolve(rewritesConfirmed);
      },
    );
    return rewritesConfirmed
      ? { kind: "confirmed" }
      : { kind: "failed", reason: "a rewrite was not confirmed" };
  } catch (error) {
    return { kind: "failed", reason: failureReason(error) };
  }
}

type ApplyWork = { effects: EffectsResult; putBack: boolean };

async function runApplyWork(
  transaction: EffectTransaction,
  wikiRoot: string,
  planned: NoteNamePlanOk,
  record: ApplyRecord,
  work: ApplyWork,
): Promise<void> {
  work.effects = await recordApplyEffects(
    transaction,
    wikiRoot,
    planned,
    record,
  );
  if (work.effects.kind === "failed")
    work.putBack = restoreOriginals(wikiRoot, record, plannedHashes(planned));
}

function completedMessage(planned: NoteNamePlanOk): string {
  return planned.moves.length + planned.rewrites.length === 0
    ? "0 changes."
    : `Applied ${planned.moves.length} moves and ${planned.rewrites.length} rewrites.`;
}

function failedCauseFor(
  stateKind: string,
): "DOMAIN_NOTE_NAME_APPLY_PARTIAL" | "DOMAIN_NOTE_NAME_APPLY_UNCONFIRMED" {
  return stateKind === "partially-completed"
    ? "DOMAIN_NOTE_NAME_APPLY_PARTIAL"
    : "DOMAIN_NOTE_NAME_APPLY_UNCONFIRMED";
}

function failedMessage(stateKind: string, work: ApplyWork): string {
  const reason =
    work.effects.kind === "failed" ? ` (${work.effects.reason})` : "";
  const next = work.putBack
    ? `Every touched file was put back from its kept original; run ${applyRoute} again.`
    : `Run ${stateReportRoute} to see the unfinished operation.`;
  return `Note-name apply ended in state ${stateKind}${reason}. ${next}`;
}

function plannedHashes(planned: NoteNamePlanOk): ReadonlySet<string> {
  return new Set(
    [...planned.fileUpdates.values()].map((text) =>
      sha256Bytes(Buffer.from(text, "utf8")),
    ),
  );
}

async function refusalForBlockedOutcome(
  state: StateAddon,
  canonical: string,
  outcomeKind: string,
): Promise<{
  readonly causeCode:
    | "DOMAIN_NOTE_NAME_APPLY_HELD"
    | "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED"
    | "DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE";
  readonly message: string;
}> {
  if (outcomeKind === "unresolved-case") {
    const unfinished = await findUnfinishedNoteName(state, canonical);
    return {
      causeCode: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED",
      message:
        unfinished !== null
          ? formatUnresolvedMessage(unfinished)
          : `Could not start ${applyRoute}: ${outcomeKind}.`,
    };
  }
  const causeCode =
    outcomeKind === "held-lock"
      ? "DOMAIN_NOTE_NAME_APPLY_HELD"
      : "DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE";
  return {
    causeCode,
    message: `Could not start ${applyRoute}: ${outcomeKind}.`,
  };
}

export function noteNameApplyFor(state: StateAddon) {
  return changing({
    identity: applyIdentity,
    route: canonicalRoutes.noteNameApply,
    summary:
      "Apply planned note name changes and rewrite relative links, startup.md routes and replaced_by values.",
    input: wikiInput,
    capabilities: { diagnostics: true },
    effectClass: "repository-local",
    effects: ["note.move", "note.rewrite"],
    ifNoResult: state.descriptor.ifNoResult,
    heldLockCause: "DOMAIN_NOTE_NAME_APPLY_HELD",
    unresolvedCaseCause: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED",
    stations: [
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: applyIdentity,
        causeCode: "SUCCESS_COMPLETED" satisfies keyof typeof commonCauses,
        trigger: "All planned note moves and rewrites completed and verified.",
        repairAction: null,
        guidance: { next: { kind: "done" } },
        independentObservable: `${applyIdentity}:completed`,
      }),
      wikiStations(applyIdentity)[1],
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_COLLISION",
        trigger: "Two notes share an expected name or a target path exists.",
        repairAction: "Retitle one note so every filed note has a unique name.",
        guidance: {
          next: {
            kind: "instruction",
            text: `Retitle one colliding note, then run ${applyRoute} again.`,
          },
        },
        independentObservable: `${applyIdentity}:collision`,
      }),
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_TITLE_EMPTY",
        trigger: "A filed note's title produces an empty slug.",
        repairAction: `Retitle the note with ASCII letters or digits, then run ${applyRoute} again.`,
        guidance: {
          next: {
            kind: "instruction",
            text: `Retitle the note with ASCII letters or digits, then run ${applyRoute} again.`,
          },
        },
        independentObservable: `${applyIdentity}:title-empty`,
      }),
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_LINK_UNREWRITABLE",
        trigger: "A relative link needing rewrite uses an unrewritable form.",
        repairAction: `Write each listed link as an inline Markdown link, then run ${applyRoute} again.`,
        guidance: {
          next: {
            kind: "instruction",
            text: `Rewrite each listed link as an inline Markdown link, then run ${applyRoute} again.`,
          },
        },
        independentObservable: `${applyIdentity}:link-unrewritable`,
      }),
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_APPLY_HELD",
        trigger: `Another ${applyRoute} holds the lock for this wiki.`,
        repairAction: `Wait for the running ${applyRoute} to finish, then run ${stateReportRoute}.`,
        guidance: {
          handoff: {
            owner: "operator",
            reason: "Another change to this wiki is in progress.",
            inspect: [stateReportInspectStep],
          },
        },
        independentObservable: `${applyIdentity}:held`,
      }),
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED",
        trigger: `An earlier ${applyRoute} for this wiki never finished.`,
        repairAction: unresolvedRepair,
        guidance: {
          handoff: {
            owner: "human",
            reason: "An earlier change to this wiki is unresolved.",
            inspect: [stateReportInspectStep],
          },
        },
        independentObservable: `${applyIdentity}:unresolved`,
      }),
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE",
        trigger:
          "The state store could not open a transaction for this wiki, or a verified copy of a file to change could not be kept.",
        repairAction: `Check filesystem permissions on the state folder and run ${stateReportRoute}.`,
        guidance: {
          handoff: {
            owner: "operator",
            reason: "State coordination is unavailable for this wiki.",
            inspect: [stateReportInspectStep],
          },
        },
        independentObservable: `${applyIdentity}:unavailable`,
      }),
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_APPLY_PARTIAL",
        trigger: "Moves completed but rewrites did not start.",
        repairAction: failedRepair,
        guidance: {
          handoff: {
            owner: "human",
            reason: `Only part of the ${applyRoute} completed.`,
            inspect: [stateReportInspectStep],
          },
        },
        independentObservable: `${applyIdentity}:partial`,
      }),
      station(wikiCauses, {
        ...noteNameStationWords,
        commandIdentity: applyIdentity,
        causeCode: "DOMAIN_NOTE_NAME_APPLY_UNCONFIRMED",
        trigger: "A move or rewrite could not be confirmed on read-back.",
        repairAction: failedRepair,
        guidance: {
          handoff: {
            owner: "human",
            reason: `A ${applyRoute} effect could not be confirmed.`,
            inspect: [stateReportInspectStep],
          },
        },
        independentObservable: `${applyIdentity}:unconfirmed`,
      }),
    ],
    run: async (input, context) => {
      const diag = noteNameApplyDiagnosticsFor(context.diagnostics, applyRoute);
      try {
        const prepared = await withWikiRoot(
          input["--wiki"],
          async (wikiRoot) => {
            const canonical = canonicalWikiRoot(wikiRoot);
            const unfinished = await findUnfinishedNoteName(state, canonical);
            if (unfinished !== null && !unfinished.restored) {
              return {
                kind: "refused" as const,
                causeCode: "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED" as const,
                message: formatUnresolvedMessage(unfinished),
              };
            }
            const planned = planNoteNames(wikiRoot);
            if (planned.kind === "refused") return planned;
            return {
              kind: "ready" as const,
              wikiRoot,
              canonical,
              unfinished,
              planned,
            };
          },
        );
        if (!prepared.ok) {
          const station = preconditionUnmet(applyIdentity);
          diag.refused(station.causeCode, "wiki-root");
          return context.result(station, prepared.refusal);
        }
        if (prepared.value.kind === "refused") {
          diag.refused(
            prepared.value.causeCode,
            prepared.value.causeCode === "DOMAIN_NOTE_NAME_APPLY_UNRESOLVED"
              ? "unresolved-case"
              : "plan",
          );
          return context.result(
            {
              commandIdentity: applyIdentity,
              causeCode: prepared.value.causeCode,
            },
            refused(prepared.value.message),
          );
        }
        const { wikiRoot, canonical, unfinished, planned } = prepared.value;
        const kept = keepOriginals(
          wikiRoot,
          planned.moves,
          planned.fileUpdates,
        );
        if (kept.kind === "failed") {
          diag.refused("DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE", "keep-originals");
          return context.result(
            {
              commandIdentity: applyIdentity,
              causeCode: "DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE",
            },
            refused(kept.message),
          );
        }
        const record = kept.record;
        const changeCount = planned.moves.length + planned.rewrites.length;
        const work: ApplyWork = {
          effects: { kind: "not-started" },
          putBack: false,
        };
        const outcome = await state.transaction(
          context.state,
          {
            command: applyIdentity,
            scope: { resources: [{ resource: "wiki", key: canonical }] },
            revisions: encodeApplyRecord(record),
            facts: {
              wikiRoot: canonical,
              moves: planned.moves.length,
              rewrites: planned.rewrites.length,
            },
            ...(unfinished === null ? {} : { supersedeUnresolved: true }),
          },
          (transaction) =>
            runApplyWork(transaction, wikiRoot, planned, record, work),
        );
        if (outcome.kind !== "ran") {
          const blocked = await refusalForBlockedOutcome(
            state,
            canonical,
            outcome.kind,
          );
          diag.refused(
            blocked.causeCode,
            outcome.kind === "held-lock"
              ? "held-lock"
              : outcome.kind === "unresolved-case"
                ? "unresolved-case"
                : "unavailable",
          );
          return context.result(
            { commandIdentity: applyIdentity, causeCode: blocked.causeCode },
            refused(blocked.message),
          );
        }
        const stateKind = outcome.proof.transactionState;
        if (stateKind === "completed") {
          removeKeptOriginals(wikiRoot);
          diag.completed(planned.moves.length, planned.rewrites.length);
          return context.result(
            {
              commandIdentity: applyIdentity,
              causeCode:
                "SUCCESS_COMPLETED" satisfies keyof typeof commonCauses,
            },
            {
              message: completedMessage(planned),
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
          diag.refused(
            "DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE",
            "stopped-before-write",
          );
          return context.result(
            {
              commandIdentity: applyIdentity,
              causeCode: "DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE",
            },
            refused(
              `No ${applyRoute} effect started: a file changed after its original was kept. Run ${applyRoute} again.`,
            ),
          );
        }
        const causeCode = failedCauseFor(stateKind);
        diag.unconfirmed(
          causeCode,
          stateKind,
          work.putBack,
          planned.moves.length,
          planned.rewrites.length,
        );
        return context.result(
          {
            commandIdentity: applyIdentity,
            causeCode,
          },
          {
            message: failedMessage(stateKind, work),
            data: null,
            transaction: outcome.proof,
          },
        );
      } catch (error) {
        diag.failed(error);
        throw error;
      }
    },
  });
}
