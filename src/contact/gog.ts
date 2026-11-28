import { accessSync, constants, statSync } from "node:fs";
import { resolve } from "node:path";
import type {
  ParsedPath,
  ProgramResult,
  ProgramsCapability,
} from "agent-cli-kernel";
import { programDetails } from "agent-cli-kernel/addons/programs";
import { fieldsOf, nonBlank } from "../shared/values.ts";
import type { ContactName } from "./rules.ts";

function isExecutableFile(path: string): boolean {
  let info;
  try {
    info = statSync(path, { throwIfNoEntry: false });
  } catch {
    return false;
  }
  if (info === undefined || !info.isFile()) return false;
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

type ContactsEnvironment = Readonly<Record<string, string | undefined>>;

let gogOverride: string | undefined;

export function useContactsEnvironment(environment: ContactsEnvironment): void {
  gogOverride = environment["WIKI_GOG_PATH"];
}

const allowedCommands = "contacts.get,contacts.search";

const searchLimit = "30";

export type GogRefusal =
  | { readonly kind: "gog-missing"; readonly detail: string }
  | { readonly kind: "credentials-missing"; readonly detail: string }
  | { readonly kind: "network-failed"; readonly detail: string }
  | { readonly kind: "lookup-failed"; readonly detail: string };

export type GogAnswer<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly refusal: GogRefusal };

export type Gog = {
  readonly get: (resource: string) => Promise<GogAnswer<string | null>>;
  readonly search: (
    query: string,
  ) => Promise<GogAnswer<readonly ContactName[]>>;
};

export function resolveGog(): GogAnswer<string> {
  if (gogOverride !== undefined) {
    const path = resolve(gogOverride);
    return isExecutableFile(path)
      ? { ok: true, value: path }
      : {
          ok: false,
          refusal: {
            kind: "gog-missing",
            detail: `WIKI_GOG_PATH names ${JSON.stringify(gogOverride)}, which is not an executable file.`,
          },
        };
  }
  const found = Bun.which("gog");
  return found === null
    ? {
        ok: false,
        refusal: {
          kind: "gog-missing",
          detail: "No gog program was found on PATH.",
        },
      }
    : { ok: true, value: found };
}

const networkFault =
  /dial tcp|no such host|connection refused|connection reset|network is unreachable|i\/o timeout|tls handshake|deadline exceeded|timeout awaiting/i;

function parsedOutput(result: ProgramResult): Record<string, unknown> | null {
  if (result.outputTruncated) return null;
  try {
    return fieldsOf(JSON.parse(result.stdout));
  } catch {
    return null;
  }
}

type GogError = {
  readonly codes: readonly number[];
  readonly message: string;
  readonly text: string;
};

function gogError(result: ProgramResult): GogError {
  const text = [result.stderr, result.stdout]
    .map((stream) => stream.trim())
    .filter((stream) => stream !== "")
    .join("\n");
  const error = fieldsOf(parsedOutput(result)?.["error"]);
  const code = error?.["code"];
  return {
    codes: [result.exitCode, code].flatMap((value) =>
      typeof value === "number" ? [value] : [],
    ),
    message: nonBlank(error?.["message"]) ?? text.slice(0, 1000),
    text,
  };
}

const notFoundCodes: ReadonlySet<number> = new Set([5, 404]);
const credentialCodes: ReadonlySet<number> = new Set([4, 10, 401]);
const transientCodes: ReadonlySet<number> = new Set([7, 8]);

const coded = (error: GogError, codes: ReadonlySet<number>) =>
  error.codes.some((code) => codes.has(code));

function refusalFor(result: ProgramResult, error: GogError): GogRefusal {
  const detail = `gog exited with ${String(result.exitCode)}: ${error.message}`;
  if (programDetails(result)?.timedOut === true)
    return { kind: "network-failed", detail: "gog did not answer in time." };
  if (coded(error, credentialCodes) || error.text.includes("missing --account"))
    return { kind: "credentials-missing", detail };
  if (coded(error, transientCodes) || networkFault.test(error.text))
    return { kind: "network-failed", detail };
  return { kind: "lookup-failed", detail };
}

const unreadable = (what: string): GogRefusal => ({
  kind: "lookup-failed",
  detail: `gog answered ${what} with output that is not the JSON it documents.`,
});

const wrongShape = Symbol("wrong shape");

type Shaped<Value> = Value | typeof wrongShape;

function allShaped<Value>(
  items: readonly Shaped<Value>[],
): Shaped<readonly Value[]> {
  const shaped = items.flatMap((item) => (item === wrongShape ? [] : [item]));
  return shaped.length === items.length ? shaped : wrongShape;
}

function optionalText(
  fields: Record<string, unknown>,
  key: string,
): Shaped<string> {
  const value = fields[key];
  if (value === undefined) return "";
  return typeof value === "string" ? (nonBlank(value) ?? "") : wrongShape;
}

function optionalBoolean(
  fields: Record<string, unknown>,
  key: string,
): Shaped<boolean> {
  const value = fields[key];
  if (value === undefined) return false;
  return typeof value === "boolean" ? value : wrongShape;
}

type NameEntry = { readonly displayName: string; readonly primary: boolean };

function nameEntry(item: unknown): Shaped<NameEntry> {
  const fields = fieldsOf(item);
  if (fields === null) return wrongShape;
  const displayName = optionalText(fields, "displayName");
  const rawMetadata = fields["metadata"];
  const metadata = rawMetadata === undefined ? {} : fieldsOf(rawMetadata);
  if (displayName === wrongShape || metadata === null) return wrongShape;
  const primary = optionalBoolean(metadata, "primary");
  return primary === wrongShape ? wrongShape : { displayName, primary };
}

function gotName(
  output: Record<string, unknown> | null,
  resource: string,
): Shaped<string> {
  const contact = fieldsOf(output?.["contact"]);
  if (contact?.["resourceName"] !== resource) return wrongShape;
  const names = contact["names"];
  if (names === undefined) return "";
  if (!Array.isArray(names)) return wrongShape;
  const entries = allShaped(names.map(nameEntry));
  if (entries === wrongShape) return wrongShape;
  const primary = entries.find((entry) => entry.primary) ?? entries[0];
  return primary?.displayName ?? "";
}

const contactResource = /^people\/c[0-9]+$/;

function searchedContact(item: unknown): Shaped<ContactName> {
  const contact = fieldsOf(item);
  if (contact === null) return wrongShape;
  const id = contact["resource"];
  const name = optionalText(contact, "name");
  if (typeof id !== "string" || !contactResource.test(id)) return wrongShape;
  return name === wrongShape ? wrongShape : { id, name };
}

function foundContacts(
  output: Record<string, unknown> | null,
): Shaped<readonly ContactName[]> {
  const contacts = output?.["contacts"];
  if (!Array.isArray(contacts)) return wrongShape;
  return allShaped(contacts.map(searchedContact));
}

function gogArguments(
  client: string,
  command: "get" | "search",
  value: string,
): string[] {
  const limit = command === "search" ? ["--max", searchLimit] : [];
  return [
    "--readonly",
    "--enable-commands-exact",
    allowedCommands,
    "--client",
    client,
    "--account",
    "auto",
    "--json",
    "contacts",
    command,
    ...limit,
    "--",
    value,
  ];
}

export function gogFor(options: {
  readonly programs: ProgramsCapability;
  readonly executable: ParsedPath;
  readonly client: string;
}): Gog {
  const run = async (
    command: "get" | "search",
    value: string,
  ): Promise<GogAnswer<ProgramResult>> => {
    try {
      const result = await options.programs.inspect({
        executable: options.executable,
        args: gogArguments(options.client, command, value),
        timeoutMilliseconds: 30_000,
        outputLimitBytes: 2_000_000,
        shutdownMilliseconds: 2_000,
      });
      return { ok: true, value: result };
    } catch (error) {
      return {
        ok: false,
        refusal: {
          kind: "gog-missing",
          detail: `gog could not be started: ${error instanceof Error ? error.message : String(error)}`,
        },
      };
    }
  };
  return {
    get: async (resource) => {
      const started = await run("get", resource);
      if (!started.ok) return started;
      const result = started.value;
      if (result.exitCode !== 0) {
        const error = gogError(result);
        const refusal = refusalFor(result, error);
        return refusal.kind === "lookup-failed" && coded(error, notFoundCodes)
          ? { ok: true, value: null }
          : { ok: false, refusal };
      }
      const name = gotName(parsedOutput(result), resource);
      return name === wrongShape
        ? { ok: false, refusal: unreadable(`contacts get ${resource}`) }
        : { ok: true, value: name };
    },
    search: async (query) => {
      const started = await run("search", query);
      if (!started.ok) return started;
      const result = started.value;
      if (result.exitCode !== 0)
        return { ok: false, refusal: refusalFor(result, gogError(result)) };
      const contacts = foundContacts(parsedOutput(result));
      return contacts === wrongShape
        ? { ok: false, refusal: unreadable("contacts search") }
        : { ok: true, value: contacts };
    },
  };
}
