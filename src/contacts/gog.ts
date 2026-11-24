import { resolve } from "node:path";
import type {
  ParsedPath,
  ProgramResult,
  ProgramsCapability,
} from "agent-cli-kernel";
import { programDetails } from "agent-cli-kernel/addons/programs";
import { isExecutableFile } from "../shared/markdown-files.ts";
import { fieldsOf, nonBlank } from "../shared/values.ts";
import type { ContactName } from "./rules.ts";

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
  readonly search: (query: string) => Promise<GogAnswer<ContactName[]>>;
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

type GogError = { readonly code: number | null; readonly message: string };

function gogError(result: ProgramResult): GogError {
  const text = nonBlank(result.stderr) ?? nonBlank(result.stdout) ?? "";
  const fallback = text.trim().slice(0, 1000);
  const error = fieldsOf(parsedOutput(result)?.["error"]);
  const code = error?.["code"];
  return {
    code: typeof code === "number" ? code : result.exitCode,
    message: nonBlank(error?.["message"]) ?? fallback,
  };
}

const notFoundCode = 5;
const credentialCodes: ReadonlySet<number> = new Set([4, 10]);
const transientCodes: ReadonlySet<number> = new Set([7, 8]);

function refusalFor(result: ProgramResult, error: GogError): GogRefusal {
  const detail = `gog exited with ${String(result.exitCode)}: ${error.message}`;
  if (programDetails(result)?.timedOut === true)
    return { kind: "network-failed", detail: "gog did not answer in time." };
  const coded = (codes: ReadonlySet<number>) =>
    error.code !== null && codes.has(error.code);
  if (coded(credentialCodes) || error.message.includes("missing --account"))
    return { kind: "credentials-missing", detail };
  if (coded(transientCodes) || networkFault.test(error.message))
    return { kind: "network-failed", detail };
  return { kind: "lookup-failed", detail };
}

const unreadable = (what: string): GogRefusal => ({
  kind: "lookup-failed",
  detail: `gog answered ${what} with output that is not the JSON it documents.`,
});

function primaryName(contact: Record<string, unknown>): string {
  const names = contact["names"];
  if (!Array.isArray(names)) return "";
  const fields = names.map((name: unknown) => fieldsOf(name) ?? {});
  const primary =
    fields.find((name) => fieldsOf(name["metadata"])?.["primary"] === true) ??
    fields[0];
  return nonBlank(primary?.["displayName"]) ?? "";
}

const contactResource = /^people\/c[0-9]+$/;

function searchedContact(item: unknown): ContactName | null {
  const contact = fieldsOf(item);
  const id = contact?.["resource"];
  if (typeof id !== "string" || !contactResource.test(id)) return null;
  return { id, name: nonBlank(contact?.["name"]) ?? "" };
}

function searchContacts(output: Record<string, unknown>): ContactName[] | null {
  const contacts = output["contacts"];
  if (!Array.isArray(contacts)) return null;
  const found = contacts.map(searchedContact);
  return found.every((contact) => contact !== null) ? found : null;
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
        return error.code === notFoundCode
          ? { ok: true, value: null }
          : { ok: false, refusal: refusalFor(result, error) };
      }
      const contact = fieldsOf(parsedOutput(result)?.["contact"]);
      return contact === null
        ? { ok: false, refusal: unreadable(`contacts get ${resource}`) }
        : { ok: true, value: primaryName(contact) };
    },
    search: async (query) => {
      const started = await run("search", query);
      if (!started.ok) return started;
      const result = started.value;
      if (result.exitCode !== 0)
        return { ok: false, refusal: refusalFor(result, gogError(result)) };
      const output = parsedOutput(result);
      const contacts = output === null ? null : searchContacts(output);
      return contacts === null
        ? { ok: false, refusal: unreadable("contacts search") }
        : { ok: true, value: contacts };
    },
  };
}
