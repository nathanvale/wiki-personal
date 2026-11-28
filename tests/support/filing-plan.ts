import { parseJsonRecord, readRecord, readString } from "./json.ts";
import { root } from "./wiki.ts";

export function runCliJson(...args: string[]) {
  const run = Bun.spawnSync(["bun", "src/cli.ts", ...args, "--json"], {
    cwd: root,
    env: process.env,
    timeout: 10_000,
    killSignal: "SIGKILL",
  });
  const envelope = parseJsonRecord(run.stdout.toString(), "envelope");
  const result = readRecord(envelope["result"], "envelope.result");
  return {
    exitCode: run.exitCode,
    message: readString(envelope["message"], "envelope.message"),
    outcome: readString(result["outcome"], "envelope.result.outcome"),
    causeCode: readString(result["causeCode"], "envelope.result.causeCode"),
    data:
      result["data"] === null
        ? null
        : readRecord(result["data"], "envelope.result.data"),
  };
}

export function runFilingPlan(...args: string[]) {
  return runCliJson("filing", "plan", ...args);
}

export function levelTwoHeadings(markdown: string): string[] {
  return markdown
    .split("\n")
    .filter((line) => line.startsWith("## "))
    .map((line) => line.slice(3).trim());
}

export function frontMatterKeys(markdown: string): string[] {
  const match = /^---\n([\s\S]*?)\n---/.exec(markdown);
  if (match === null) throw new Error("Expected YAML front matter");
  return (match[1] ?? "")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => line.split(":")[0]?.trim() ?? "");
}

export function playgroundNote(
  title: string,
  sections: readonly string[],
): string {
  return [
    "---",
    `title: ${JSON.stringify(title)}`,
    "status: active",
    `summary: ${JSON.stringify(`Summary for ${title}.`)}`,
    "sources:",
    "  - qmd://vault/context/events/source.md",
    "---",
    "",
    `# ${title}`,
    "",
    ...sections,
    "",
  ].join("\n");
}
