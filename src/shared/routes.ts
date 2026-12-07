export const canonicalRoutes = {
  contactCheck: ["contact", "check"],
  inboxShortlist: ["inbox", "shortlist"],
  noteNameApply: ["note-name", "apply"],
  noteNamePlan: ["note-name", "plan"],
  recordFind: ["record", "find"],
} as const;

export function routeName(key: keyof typeof canonicalRoutes): string {
  return canonicalRoutes[key].join(" ");
}
