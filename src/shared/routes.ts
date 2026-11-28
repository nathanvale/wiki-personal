export const canonicalRoutes = {
  status: ["status"],
  contactCheck: ["contact", "check"],
  duplicateCheck: ["duplicate", "check"],
  evidenceCheck: ["evidence", "check"],
  familyCheck: ["family", "check"],
  familyDrift: ["family", "drift"],
  familyList: ["family", "list"],
  familyRender: ["family", "render"],
  filingPlan: ["filing", "plan"],
  freshnessReport: ["freshness", "report"],
  inboxShortlist: ["inbox", "shortlist"],
  noteNameApply: ["note-name", "apply"],
  noteNamePlan: ["note-name", "plan"],
  recordFind: ["record", "find"],
  renamePlan: ["rename", "plan"],
  sectionHistory: ["section", "history"],
} as const;

export function routeName(key: keyof typeof canonicalRoutes): string {
  return canonicalRoutes[key].join(" ");
}
