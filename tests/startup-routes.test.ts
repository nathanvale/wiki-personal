import { expect, test } from "bun:test";
import { checkStartupRoutes } from "../src/shared/startup-routes.ts";
import { root, wikiFixture } from "./support/wiki.ts";

test("AC-09: startup.md routes pass on the real repository and fail on missing files or anchors", () => {
  expect(checkStartupRoutes(root)).toEqual([]);

  const valid = wikiFixture({
    "wiki/systems/browser-access.md": [
      "---",
      "family: system",
      "---",
      "",
      "# Browser Access",
      "",
      "## Private previews",
      "",
      "Details.",
      "",
    ].join("\n"),
    "startup.md": [
      "# Startup",
      "",
      "- Read `$HOME/code/wiki-personal/wiki/systems/browser-access.md`.",
      "- Read `$HOME/code/wiki-personal/wiki/systems/browser-access.md#private-previews`.",
      "",
    ].join("\n"),
  });
  expect(checkStartupRoutes(valid)).toEqual([]);

  const missingFile = wikiFixture({
    "wiki/systems/.gitkeep": "",
    "startup.md": [
      "# Startup",
      "",
      "- Read `$HOME/code/wiki-personal/wiki/systems/does-not-exist.md`.",
      "",
    ].join("\n"),
  });
  expect(checkStartupRoutes(missingFile)).toEqual([
    {
      route: "$HOME/code/wiki-personal/wiki/systems/does-not-exist.md",
      reason: "file wiki/systems/does-not-exist.md does not exist",
    },
  ]);

  const missingAnchor = wikiFixture({
    "wiki/systems/browser-access.md": [
      "---",
      "family: system",
      "---",
      "",
      "# Browser Access",
      "",
      "## Real section",
      "",
    ].join("\n"),
    "startup.md": [
      "# Startup",
      "",
      "- Read `$HOME/code/wiki-personal/wiki/systems/browser-access.md#missing-section`.",
      "",
    ].join("\n"),
  });
  expect(checkStartupRoutes(missingAnchor)).toEqual([
    {
      route:
        "$HOME/code/wiki-personal/wiki/systems/browser-access.md#missing-section",
      reason:
        "anchor #missing-section does not exist in wiki/systems/browser-access.md",
    },
  ]);
});
