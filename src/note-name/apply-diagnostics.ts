import type { DiagnosticsCapability, commonCauses } from "agent-cli-kernel";

type ApplyRefusalReason =
  | "wiki-root"
  | "plan"
  | "keep-originals"
  | "held-lock"
  | "unresolved-case"
  | "unavailable"
  | "stopped-before-write";

type AllowedErrorKind =
  | "Error"
  | "TypeError"
  | "RangeError"
  | "SyntaxError"
  | "ReferenceError"
  | "URIError"
  | "EvalError"
  | "AggregateError";

type SafeErrorKind = AllowedErrorKind | "custom-error" | "non-error";

const allowedErrorKinds: ReadonlyMap<string, AllowedErrorKind> = new Map([
  ["Error", "Error"],
  ["TypeError", "TypeError"],
  ["RangeError", "RangeError"],
  ["SyntaxError", "SyntaxError"],
  ["ReferenceError", "ReferenceError"],
  ["URIError", "URIError"],
  ["EvalError", "EvalError"],
  ["AggregateError", "AggregateError"],
]);

function safeErrorKind(error: unknown): SafeErrorKind {
  if (!(error instanceof Error)) return "non-error";
  return allowedErrorKinds.get(error.name) ?? "custom-error";
}

export function noteNameApplyDiagnosticsFor(
  diagnostics: DiagnosticsCapability,
  route: string,
) {
  return {
    completed: (moves: number, rewrites: number): void => {
      diagnostics.record(
        "note-name.apply.completed",
        {
          command: route,
          outcome: "completed",
          causeCode: "SUCCESS_COMPLETED" satisfies keyof typeof commonCauses,
          moves,
          rewrites,
          changeCount: moves + rewrites,
        },
        "info",
      );
    },
    refused: (causeCode: string, reason: ApplyRefusalReason): void => {
      const level =
        reason === "wiki-root" || reason === "plan" ? "info" : "warning";
      diagnostics.record(
        "note-name.apply.refused",
        {
          command: route,
          outcome: "refused",
          causeCode,
          reason,
        },
        level,
      );
    },
    unconfirmed: (
      causeCode: string,
      transactionState: string,
      putBack: boolean,
      moves: number,
      rewrites: number,
    ): void => {
      diagnostics.record(
        "note-name.apply.unconfirmed",
        {
          command: route,
          outcome: "unconfirmed",
          causeCode,
          transactionState,
          putBack,
          moves,
          rewrites,
        },
        "error",
      );
    },
    failed: (error: unknown): void => {
      diagnostics.record(
        "note-name.apply.failed",
        {
          command: route,
          outcome: "failed",
          causeCode:
            "INTERNAL_RESULT_UNKNOWN" satisfies keyof typeof commonCauses,
          errorKind: safeErrorKind(error),
        },
        "error",
      );
    },
  };
}
