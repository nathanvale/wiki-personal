import { expect, test } from "bun:test";
import { stateAddon } from "agent-cli-kernel/addons/state";
import { stateReportIdentity, wikiCoreFor } from "agent-wiki-core/commands";
import { canonicalRoutes, routeName } from "../src/shared/routes.ts";
import {
  readObject,
  readObjectArray,
  readStringArray,
} from "./support/json.ts";
import { testFolder } from "./support/test-folder.ts";
import { envelopeData, root, wiki } from "./support/wiki.ts";

const coreMountedRoutes = new Set(
  wikiCoreFor("wiki-personal", {
    repoRoot: root,
    environment: process.env,
    state: stateAddon({
      root: testFolder("routes-state-"),
      report: stateReportIdentity("wiki-personal"),
    }),
  }).map((command) => command.route.join(" ")),
);

const expectedLocalRoutes = [
  "contact check",
  "duplicate check",
  "evidence check",
  "filing plan",
  "freshness report",
  "inbox shortlist",
  "note-name apply",
  "note-name plan",
  "record find",
  "rename plan",
  "section history",
  "status",
] as const;

function discoveredLocalRoutes(): string[] {
  const ran = wiki("--discover-all");
  expect(ran.exitCode).toBe(0);
  const data = envelopeData(ran.envelope);
  const commands = readObjectArray(
    data["commands"],
    "discover.commands",
    (entry, entryPath) => ({
      command: readObject(
        entry["command"],
        `${entryPath}.command`,
        (record, path) => ({
          route: readStringArray(record["route"], `${path}.route`),
        }),
      ),
    }),
  );
  return commands
    .map((entry) => entry.command.route)
    .filter((route) => route.length > 0 && !(route[0] ?? "").startsWith("--"))
    .map((route) => route.join(" "))
    .filter((route) => !coreMountedRoutes.has(route))
    .sort();
}

test("canonicalRoutes matches every route this repository mounts on the CLI and excludes core-mounted routes", () => {
  const keys = Object.keys(canonicalRoutes);
  const listed = Object.values(canonicalRoutes)
    .map((route) => route.join(" "))
    .sort();
  expect(new Set(listed).size).toBe(keys.length);
  expect(coreMountedRoutes.size).toBe(9);
  for (const expected of ["note create", "note file", "state report"])
    expect(coreMountedRoutes).toContain(expected);
  for (const route of coreMountedRoutes) expect(listed).not.toContain(route);
  expect(listed).toEqual([...expectedLocalRoutes]);
  expect(discoveredLocalRoutes()).toEqual(listed);
  expect(routeName("contactCheck")).toBe("contact check");
  expect(routeName("status")).toBe("status");
});
