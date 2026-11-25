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

const handoffRefusal = {
  outcome: "refused",
  transactionState: "unchanged",
  failureClass: "domain",
  exitCode: 3,
  retryable: false,
  guidance: "handoff",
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

const contactsCauses = {
  DOMAIN_CONTACTS_GOG_MISSING: domainRefusal,
  DOMAIN_CONTACTS_CREDENTIALS_MISSING: domainRefusal,
  DOMAIN_CONTACTS_LOOKUP_FAILED: domainRefusal,
} as const satisfies CauseTable;

const noteNameCauses = {
  DOMAIN_NOTE_NAME_COLLISION: domainRefusal,
  DOMAIN_NOTE_NAME_TITLE_EMPTY: domainRefusal,
  DOMAIN_NOTE_NAME_LINK_UNREWRITABLE: domainRefusal,
  DOMAIN_NOTE_NAME_APPLY_HELD: handoffRefusal,
  DOMAIN_NOTE_NAME_APPLY_UNRESOLVED: handoffRefusal,
  DOMAIN_NOTE_NAME_APPLY_UNAVAILABLE: handoffRefusal,
  DOMAIN_NOTE_NAME_APPLY_PARTIAL: {
    ...handoffRefusal,
    outcome: "failed",
    transactionState: "partially-completed",
  },
  DOMAIN_NOTE_NAME_APPLY_UNCONFIRMED: {
    ...handoffRefusal,
    outcome: "failed",
    transactionState: "unknown",
  },
} as const satisfies CauseTable;

export const wikiCauses = {
  ...commonCauses,
  ...notesCauses,
  ...contactsCauses,
  ...noteNameCauses,
} as const satisfies CauseTable;
