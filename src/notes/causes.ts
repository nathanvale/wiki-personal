import { commonCauses } from "agent-cli-kernel";
import type { CauseTable } from "agent-cli-kernel";

const domainRefusal = {
  outcome: "refused",
  transactionState: "unchanged",
  failureClass: "domain",
  exitCode: 3,
  retryable: false,
  guidance: "next",
} as const;

const notesCauses = {
  DOMAIN_NOTES_LINTER_MISSING: domainRefusal,
  DOMAIN_NOTES_LINTER_VERSION_MISMATCH: domainRefusal,
  DOMAIN_NOTES_LINTER_FAILED: domainRefusal,
  DOMAIN_NOTES_CHECK_BUDGET_EXCEEDED: domainRefusal,
  DOMAIN_NOTES_BROKEN_LINKS: domainRefusal,
  DOMAIN_NOTES_HEADING_STRUCTURE: domainRefusal,
  DOMAIN_NOTES_LIST_AND_TABLE_FORMAT: domainRefusal,
  DOMAIN_NOTES_CODE_AND_INLINE_SYNTAX: domainRefusal,
  DOMAIN_NOTES_WHITESPACE_AND_ENCODING: domainRefusal,
  DOMAIN_NOTES_UNMAPPED_RULE: domainRefusal,
} as const satisfies CauseTable;

export const wikiCauses = {
  ...commonCauses,
  ...notesCauses,
} as const satisfies CauseTable;

export type NotesFindingGroupCause =
  | "DOMAIN_NOTES_BROKEN_LINKS"
  | "DOMAIN_NOTES_HEADING_STRUCTURE"
  | "DOMAIN_NOTES_LIST_AND_TABLE_FORMAT"
  | "DOMAIN_NOTES_CODE_AND_INLINE_SYNTAX"
  | "DOMAIN_NOTES_WHITESPACE_AND_ENCODING"
  | "DOMAIN_NOTES_UNMAPPED_RULE";

export const findingGroupOrder: readonly NotesFindingGroupCause[] = [
  "DOMAIN_NOTES_BROKEN_LINKS",
  "DOMAIN_NOTES_HEADING_STRUCTURE",
  "DOMAIN_NOTES_LIST_AND_TABLE_FORMAT",
  "DOMAIN_NOTES_CODE_AND_INLINE_SYNTAX",
  "DOMAIN_NOTES_WHITESPACE_AND_ENCODING",
  "DOMAIN_NOTES_UNMAPPED_RULE",
];
