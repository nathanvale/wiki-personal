import { expect, test } from "bun:test";
import { canonicalRoutes, routeName } from "../src/shared/routes.ts";
import {
  readObject,
  readObjectArray,
  readStringArray,
} from "./support/json.ts";
import { envelopeData, wiki } from "./support/wiki.ts";

const coreMountedRoutes = new Set(["note check"]);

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

test("canonicalRoutes matches every route this repository mounts on the CLI and excludes core-mounted note check", () => {
  const keys = Object.keys(canonicalRoutes);
  const listed = Object.values(canonicalRoutes)
    .map((route) => route.join(" "))
    .sort();
  expect(listed.length).toBeGreaterThan(0);
  expect(new Set(listed).size).toBe(keys.length);
  expect(listed).not.toContain("note check");
  expect(listed).toEqual(discoveredLocalRoutes());
  expect(routeName("contactCheck")).toBe("contact check");
  expect(routeName("status")).toBe("status");
});
