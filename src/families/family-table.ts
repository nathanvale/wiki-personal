export type Heading = {
  readonly name: string;
  readonly hint: string;
  readonly optional: boolean;
};

export type Family = {
  readonly family: string;
  readonly folder: string;
  readonly extraProperties: readonly string[];
  readonly headings: readonly Heading[];
};

const omit = " Omit this section if empty.";

export const families: readonly Family[] = [
  {
    family: "project",
    folder: "wiki/projects/",
    extraProperties: [],
    headings: [
      {
        name: "Purpose",
        hint: "State why this trip or stop matters.",
        optional: false,
      },
      {
        name: "Plan",
        hint: "Keep planned and confirmed details clear.",
        optional: false,
      },
      {
        name: "Evidence",
        hint: "Link to the source for retained booking or research details.",
        optional: false,
      },
    ],
  },
  {
    family: "product",
    folder: "wiki/products/",
    extraProperties: [],
    headings: [
      {
        name: "Item",
        hint: "Identify the owned item in one sentence.",
        optional: false,
      },
      {
        name: "Purchase",
        hint: `Include purchase or warranty facts with evidence when useful.${omit}`,
        optional: true,
      },
      {
        name: "Current state",
        hint: `State the last supported condition or setup.${omit}`,
        optional: true,
      },
      {
        name: "Evidence",
        hint: "Link the original evidence for the retained facts.",
        optional: false,
      },
    ],
  },
  {
    family: "person",
    folder: "wiki/people/",
    extraProperties: ["aliases: []"],
    headings: [
      {
        name: "Context",
        hint: "Say who this person is to Nathan and why the record exists, in one or two sentences.",
        optional: false,
      },
      {
        name: "Facts",
        hint: `One supported fact per line, each linked to its evidence.${omit}`,
        optional: true,
      },
      {
        name: "Current relationship context",
        hint: `At most three claims that matter for a decision. Give each an "As of" date, one provenance label (Confirmed fact, Nathan's report or Approved interpretation) and a link.${omit}`,
        optional: true,
      },
      {
        name: "Open questions",
        hint: `Details that are unverified, in conflict or of unclear origin. Say what is not recorded.${omit}`,
        optional: true,
      },
      {
        name: "Evidence",
        hint: "Link the original evidence for the retained facts.",
        optional: false,
      },
    ],
  },
];

export const reservedFamilies: Readonly<Record<string, string>> = {
  "wiki/me/": "me",
  "wiki/systems/": "system",
  "wiki/reference/": "reference",
  "wiki/organizations/": "organization",
  "wiki/areas/": "area",
  "wiki/source-artifacts/": "source-artifact",
};

export const baseTag = "vault-pilot";
export const discoveryTags: readonly string[] = ["home", "travel"];
export const discoveryTagLimit = 2;

export type Rename = {
  readonly kind: "family" | "folder" | "heading";
  readonly from: string;
  readonly to: string;
};

export const renames: readonly Rename[] = [
  { kind: "family", from: "trip", to: "project" },
  { kind: "family", from: "purchase", to: "product" },
  { kind: "folder", from: "wiki/entities/", to: "wiki/people/" },
  { kind: "heading", from: "Operating status", to: "Current state" },
];

export const provenanceLabels: readonly string[] = [
  "Confirmed fact",
  "Nathan's report",
  "Approved interpretation",
];
export const relationshipClaimLimit = 3;
export const assessmentWords: readonly string[] = [
  "big five",
  "openness",
  "conscientiousness",
  "extraversion",
  "extroversion",
  "agreeableness",
  "neuroticism",
  "percentile",
  "myers-briggs",
  "mbti",
  "enneagram",
  "attachment style",
];
