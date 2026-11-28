import type { Family, Variant } from "agent-wiki-core/family";
import type { MarkdownSection } from "agent-wiki-core/notes";

export type PlannedHeading = {
  readonly name: string;
  readonly hint?: string;
  readonly optional: boolean;
};

type VariantSelection =
  | { readonly ok: true; readonly variant: Variant | null }
  | { readonly ok: false; readonly message: string };

export function headingKey(name: string): string {
  return name.trim().toLowerCase();
}

export function resolveExplicitVariant(
  family: Family,
  requested: string | undefined,
): VariantSelection {
  if (requested === undefined) return { ok: true, variant: null };
  if (family.variants === undefined) {
    return {
      ok: false,
      message: `Family "${family.family}" declares no variants in family-table.json, so --variant "${requested}" cannot be used.`,
    };
  }
  const matched = family.variants.find((entry) => entry.name === requested);
  if (matched === undefined) {
    const declared = family.variants.map((entry) => entry.name).join(", ");
    return {
      ok: false,
      message: `Unknown variant "${requested}" for family "${family.family}". Choose one of: ${declared}.`,
    };
  }
  return { ok: true, variant: matched };
}

function sharedHeadingCount(
  variant: Variant,
  sourceHeadingKeys: ReadonlySet<string>,
): number {
  const matched = new Set<string>();
  for (const heading of variant.headings) {
    const key = headingKey(heading.name);
    if (sourceHeadingKeys.has(key)) matched.add(key);
  }
  return matched.size;
}

function proposeVariant(
  variants: readonly Variant[],
  sourceSections: readonly MarkdownSection[],
): Variant | null {
  const sourceHeadingKeys = new Set(
    sourceSections.map((section) => headingKey(section.name)),
  );
  let best: Variant | null = null;
  let bestScore = 0;
  for (const variant of variants) {
    const score = sharedHeadingCount(variant, sourceHeadingKeys);
    if (score > bestScore) {
      best = variant;
      bestScore = score;
    }
  }
  return best;
}

function headingsMirroringUnexportedCoreRenderOrder(
  family: Family,
  variant: Variant | null,
): readonly PlannedHeading[] {
  const before = family.headings.filter(
    (heading) => heading.afterVariants !== true,
  );
  const variantHeadings: PlannedHeading[] =
    variant === null
      ? []
      : variant.headings.map((heading) => ({
          name: heading.name,
          ...(heading.hint === undefined ? {} : { hint: heading.hint }),
          optional: true,
        }));
  const after = family.headings.filter(
    (heading) => heading.afterVariants === true,
  );
  return [...before, ...variantHeadings, ...after];
}

export function selectPlannedVariant(
  family: Family,
  explicitVariant: Variant | null,
  sourceSections: readonly MarkdownSection[],
): {
  readonly hasVariants: boolean;
  readonly proposedName: string | null;
  readonly activeName: string | null;
  readonly headings: readonly PlannedHeading[];
  readonly variantHeadingKeys: ReadonlySet<string>;
} {
  const declared = family.variants;
  if (declared === undefined) {
    return {
      hasVariants: false,
      proposedName: null,
      activeName: null,
      headings: headingsMirroringUnexportedCoreRenderOrder(family, null),
      variantHeadingKeys: new Set<string>(),
    };
  }
  const proposed =
    explicitVariant === null ? proposeVariant(declared, sourceSections) : null;
  const active = explicitVariant ?? proposed;
  return {
    hasVariants: true,
    proposedName: proposed === null ? null : proposed.name,
    activeName: active === null ? null : active.name,
    headings: headingsMirroringUnexportedCoreRenderOrder(family, active),
    variantHeadingKeys: new Set(
      active === null
        ? []
        : active.headings.map((heading) => headingKey(heading.name)),
    ),
  };
}

export function variantMessageSuffix(
  family: Family,
  explicitVariant: Variant | null,
  proposedVariant: string | null,
): string {
  if (family.variants === undefined) return "";
  if (explicitVariant !== null) return ` Variant: ${explicitVariant.name}.`;
  if (proposedVariant !== null) {
    const others = family.variants
      .map((entry) => entry.name)
      .filter((name) => name !== proposedVariant);
    return others.length === 0
      ? ` Proposed variant: ${proposedVariant}.`
      : ` Proposed variant: ${proposedVariant} (other variants: ${others.join(", ")}).`;
  }
  const available = family.variants.map((entry) => entry.name).join(", ");
  return ` No variant proposed (available variants: ${available}).`;
}
