import { plugin } from "bun";
import { readFileSync } from "node:fs";

export type InterruptPausePoint = "stage" | "destination";

export const pausePointEnvVar = "NOTE_NAME_INTERRUPT_PAUSE_AT";
export const readyMarker = "NOTE_NAME_INTERRUPT_READY\n";
export const preloadPath = import.meta.path;

const markdownFilesFilter = /agent-wiki-core\/src\/shared\/markdown-files\.ts$/;
const renameImportPattern = /\brenameSync,/;
const nodeFsImportEnd = 'from "node:fs";';

function pauseConditionSource(pausePoint: InterruptPausePoint): string {
  if (pausePoint === "stage") {
    return 'String(newPath).includes(".note-name-stage-")';
  }
  return 'String(oldPath).includes(".note-name-stage-") && !String(newPath).includes(".note-name-stage-")';
}

function instrumentMarkdownFiles(
  source: string,
  pausePoint: InterruptPausePoint,
): string {
  if (!renameImportPattern.test(source) || !source.includes(nodeFsImportEnd)) {
    throw new Error(
      "Interrupt preload could not find renameSync import in markdown-files.ts.",
    );
  }
  const wrapper = [
    nodeFsImportEnd,
    "function renameSync(oldPath: Parameters<typeof __realRenameSync>[0], newPath: Parameters<typeof __realRenameSync>[1]): void {",
    "  __realRenameSync(oldPath, newPath);",
    `  if (${pauseConditionSource(pausePoint)}) {`,
    `    __interruptWriteSync(2, ${JSON.stringify(readyMarker)});`,
    "    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);",
    "  }",
    "}",
  ].join("\n");
  return source
    .replace(
      renameImportPattern,
      "renameSync as __realRenameSync, writeSync as __interruptWriteSync,",
    )
    .replace(nodeFsImportEnd, wrapper);
}

const configuredPausePoint = process.env[pausePointEnvVar];
if (
  configuredPausePoint === "stage" ||
  configuredPausePoint === "destination"
) {
  plugin({
    name: "note-name-interrupt-preload",
    setup(build) {
      build.onLoad({ filter: markdownFilesFilter }, (args) => ({
        contents: instrumentMarkdownFiles(
          readFileSync(args.path, "utf8"),
          configuredPausePoint,
        ),
        loader: "ts",
      }));
    },
  });
}
