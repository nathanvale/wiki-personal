import { expect, test } from "bun:test";
import { runScenarioHarness } from "./support/note-name-crash.ts";
import { crashScenarios } from "./support/note-name-crash-scenarios.ts";

const stepFloor: ReadonlyMap<string, number> = new Map([
  ["chain", 42],
  ["swap", 37],
  ["rewrite-heavy", 86],
]);

for (const scenario of crashScenarios) {
  test(`note-name apply stopped after each file change in the ${scenario.name} set keeps every original, names it, and runs again to the control result once restored`, async () => {
    const result = await runScenarioHarness(scenario);
    const floor = stepFloor.get(scenario.name);
    expect({
      control: result.control.applyCause,
      secondApply: [
        result.control.secondApplyCause,
        result.control.secondChangeCount,
      ],
    }).toEqual({
      control: "SUCCESS_COMPLETED",
      secondApply: ["SUCCESS_COMPLETED", 0],
    });
    expect(result.control.steps).toBeGreaterThanOrEqual(
      floor ?? Number.POSITIVE_INFINITY,
    );
    expect(result.rows.length).toBe(result.control.steps);
    expect(result.rows.filter((row) => row.problems.length > 0)).toEqual([]);
  }, 600_000);
}
