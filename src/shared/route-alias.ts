import { resolve } from "node:path";
import { command } from "agent-cli-kernel";
import type { InputSchema, ParsedInput } from "agent-cli-kernel";
import { isWikiRoot } from "./markdown-files.ts";
import { renamedCommandTable } from "./rules.ts";
import type { RenamedCommandNames } from "./rules.ts";
import {
  noInput,
  noWikiRoot,
  preconditionUnmet,
  report,
  succeeded,
  wikiStations,
} from "./wiki-command.ts";

const stderrDescriptor = 2;

let writeAliasNotice = true;

function isJsonOutput(argv: readonly string[]): boolean {
  for (const token of argv) {
    if (token === "--") return false;
    if (token === "--json") return true;
  }
  return false;
}

export function useAliasNoticeForArgv(argv: readonly string[]): void {
  writeAliasNotice = !isJsonOutput(argv);
}

export type RouteSpec<Identity extends string> = {
  readonly identity: Identity;
  readonly route: readonly string[];
  readonly summary: string;
  readonly names: RenamedCommandNames;
  readonly beforeRun?: () => Promise<void>;
};

export function canonicalRoute<const Identity extends string>(
  identity: Identity,
  route: readonly string[],
  summary: string,
): RouteSpec<Identity> {
  return {
    identity,
    route,
    summary,
    names: renamedCommandTable.canonical,
  };
}

export function aliasRoute<const Identity extends string>(
  identity: Identity,
  oldRoute: readonly string[],
  newRoute: readonly string[],
  summary: string,
): RouteSpec<Identity> {
  return {
    identity,
    route: oldRoute,
    summary: `Alias of "${newRoute.join(" ")}". ${summary}`,
    names: renamedCommandTable.alias,
    beforeRun: async () => {
      if (!writeAliasNotice) return;
      await Bun.write(
        Bun.file(stderrDescriptor),
        `Note: "${oldRoute.join(" ")}" is now "${newRoute.join(" ")}"; the old name still works for now.\n`,
      );
    },
  };
}

export function noInputCommand<const Identity extends string>(
  spec: RouteSpec<Identity>,
  answer: () => { readonly message: string; readonly data: unknown },
) {
  return command({
    identity: spec.identity,
    route: spec.route,
    summary: spec.summary,
    input: noInput,
    capabilities: {},
    run: async (_input, context) => {
      await spec.beforeRun?.();
      const { message, data } = answer();
      return context.result(succeeded(spec.identity), report(message, data));
    },
  });
}

export function wikiReadCommand<
  const Identity extends string,
  const I extends InputSchema,
>(
  spec: RouteSpec<Identity>,
  input: I,
  answer: (
    wikiRoot: string,
    parsed: ParsedInput<I>,
  ) => { readonly message: string; readonly data: unknown },
) {
  return command({
    identity: spec.identity,
    route: spec.route,
    summary: spec.summary,
    input,
    capabilities: {},
    stations: wikiStations(spec.identity),
    run: async (parsed, context) => {
      await spec.beforeRun?.();
      const rawWiki: unknown = Object.hasOwn(parsed, "--wiki")
        ? Reflect.get(parsed, "--wiki")
        : undefined;
      if (typeof rawWiki !== "string")
        return context.result(preconditionUnmet(spec.identity), noWikiRoot);
      const wikiRoot = resolve(rawWiki);
      if (!isWikiRoot(wikiRoot))
        return context.result(preconditionUnmet(spec.identity), noWikiRoot);
      const { message, data } = answer(wikiRoot, parsed);
      return context.result(succeeded(spec.identity), report(message, data));
    },
  });
}
