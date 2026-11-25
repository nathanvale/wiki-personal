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

const facts: Heading = {
  name: "Facts",
  hint: `One supported fact per line, each linked to its evidence.${omit}`,
  optional: true,
};

const openQuestions: Heading = {
  name: "Open questions",
  hint: `Details that are unverified, in conflict or of unclear origin. Say what is not recorded.${omit}`,
  optional: true,
};

const evidence: Heading = {
  name: "Evidence",
  hint: "Link the original evidence for the retained facts.",
  optional: false,
};

const contactBaseProperties: readonly string[] = [
  "aliases: []",
  "contact_sources: []",
];

const personHeadings: readonly Heading[] = [
  {
    name: "Context",
    hint: "Say who this person is to Nathan and why the record exists, in one or two sentences.",
    optional: false,
  },
  facts,
  {
    name: "Current relationship context",
    hint: `At most three claims that matter for a decision. Give each an "As of" date, one provenance label (Confirmed fact, Nathan's report or Approved interpretation) and a link.${omit}`,
    optional: true,
  },
  openQuestions,
  evidence,
];

const meSection = (name: string, hint: string): Heading => ({
  name,
  hint: `${hint}${omit}`,
  optional: true,
});

const meSections: readonly Heading[] = [
  meSection(
    "Identity and roles",
    "Who Nathan is and the roles he holds, in his own words.",
  ),
  meSection(
    "Personality and humour",
    "How Nathan describes his personality and sense of humour, in his own words, with no assessment scores.",
  ),
  meSection(
    "Family and relationships",
    "Nathan as a partner, a father and a family member.",
  ),
  meSection(
    "Inner life",
    "Emotions, grief and growth, each line linked to its evidence.",
  ),
  meSection("Work and creative life", "Career, craft and creative work."),
  meSection("What lights me up", "What gives Nathan energy and joy."),
  meSection(
    "How I show up for others",
    "How Nathan supports the people around him.",
  ),
  meSection("Health", "Link to the health note; keep health details there."),
  meSection(
    "Working preferences",
    "Link to the agent instructions that own how to work with Nathan; keep the details there.",
  ),
  meSection(
    "Signals",
    "New observations as they arrive, each with a date and a link to its source.",
  ),
];

function contactFamily(
  family: string,
  folder: string,
  headings: readonly Heading[],
): Family {
  return { family, folder, extraProperties: contactBaseProperties, headings };
}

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
  contactFamily("person", "wiki/people/", personHeadings),
  contactFamily("me", "wiki/me/", [
    ...personHeadings.slice(0, -1),
    ...meSections,
    evidence,
  ]),
  contactFamily("organization", "wiki/organizations/", [
    {
      name: "Context",
      hint: "Say what this organization is to Nathan and why the record exists, in one or two sentences.",
      optional: false,
    },
    facts,
    openQuestions,
    evidence,
  ]),
  {
    family: "pet",
    folder: "wiki/pets/",
    extraProperties: ["aliases: []"],
    headings: [
      {
        name: "Context",
        hint: "Say whose pet this is and why the record exists, in one or two sentences.",
        optional: false,
      },
      {
        name: "Care",
        hint: `Feeding, routines, carers and sitters, each linked to its evidence.${omit}`,
        optional: true,
      },
      {
        name: "Health",
        hint: `Vet, insurance and health facts, each linked to its evidence.${omit}`,
        optional: true,
      },
      openQuestions,
      evidence,
    ],
  },
  {
    family: "place",
    folder: "wiki/places/",
    extraProperties: ["aliases: []"],
    headings: [
      {
        name: "Context",
        hint: "Say what this place is and why the record exists, in one or two sentences.",
        optional: false,
      },
      {
        name: "Visits",
        hint: `Past and planned visits, each linked to its project.${omit}`,
        optional: true,
      },
      openQuestions,
      evidence,
    ],
  },
  {
    family: "system",
    folder: "wiki/systems/",
    extraProperties: [],
    headings: [],
  },
  {
    family: "reference",
    folder: "wiki/reference/",
    extraProperties: [],
    headings: [],
  },
  {
    family: "research",
    folder: "wiki/research/",
    extraProperties: [],
    headings: [],
  },
];

export const reservedFamilies: Readonly<Record<string, string>> = {
  "wiki/areas/": "area",
  "wiki/source-artifacts/": "source-artifact",
};

const unfiledFolder = "wiki/inbox/";

export const familyFreeFolders: readonly string[] = [
  "wiki/inbox/",
  "wiki/archive/",
];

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

const provenanceLabels: readonly string[] = [
  "Confirmed fact",
  "Nathan's report",
  "Approved interpretation",
];
const relationshipClaimLimit = 3;
const assessmentWords: readonly string[] = [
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

const summaryMaxLength = 200;
const contactFamilies: readonly string[] = ["person", "me", "organization"];

export type FamilyTable = {
  readonly families: readonly Family[];
  readonly reservedFamilies: Readonly<Record<string, string>>;
  readonly unfiledFolder: string;
  readonly familyFreeFolders: readonly string[];
  readonly baseTag: string;
  readonly discoveryTags: readonly string[];
  readonly discoveryTagLimit: number;
  readonly renames: readonly Rename[];
  readonly provenanceLabels: readonly string[];
  readonly relationshipClaimLimit: number;
  readonly assessmentWords: readonly string[];
  readonly summaryMaxLength: number;
  readonly contactFamilies: readonly string[];
};

export const familyTable: FamilyTable = {
  families,
  reservedFamilies,
  unfiledFolder,
  familyFreeFolders,
  baseTag,
  discoveryTags,
  discoveryTagLimit,
  renames,
  provenanceLabels,
  relationshipClaimLimit,
  assessmentWords,
  summaryMaxLength,
  contactFamilies,
};
