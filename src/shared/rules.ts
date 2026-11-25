type RouteStyle = "canonical" | "alias";

export type RenamedCommandNames = {
  readonly familyCheck: string;
  readonly familyDrift: string;
  readonly familyList: string;
  readonly familyRender: string;
  readonly renamePlan: string;
  readonly noteCheck: string;
  readonly recordFind: string;
  readonly contactCheck: string;
  readonly duplicateCheck: string;
  readonly sectionHistory: string;
};

export const renamedCommandTable = {
  canonical: {
    familyCheck: "family check",
    familyDrift: "family drift",
    familyList: "family list",
    familyRender: "family render",
    renamePlan: "rename plan",
    noteCheck: "note check",
    recordFind: "record find",
    contactCheck: "contact check",
    duplicateCheck: "duplicate check",
    sectionHistory: "section history",
  },
  alias: {
    familyCheck: "families check",
    familyDrift: "families drift",
    familyList: "families list",
    familyRender: "families render",
    renamePlan: "renames plan",
    noteCheck: "notes check",
    recordFind: "find record",
    contactCheck: "contacts check",
    duplicateCheck: "duplicates check",
    sectionHistory: "sections history",
  },
} as const satisfies Record<RouteStyle, RenamedCommandNames>;

export const canonicalRouteNames: RenamedCommandNames =
  renamedCommandTable.canonical;
