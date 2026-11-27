import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { stopProcess } from "../../scripts/test-run.ts";
import { parseJson, readRecord, readString } from "./json.ts";
import {
  pausePointEnvVar,
  preloadPath,
  readyMarker,
} from "./note-name-interrupt-preload.ts";
import type { InterruptPausePoint } from "./note-name-interrupt-preload.ts";
import { readResultFields, root, wikiFixture } from "./wiki.ts";

export type InterruptNote = {
  readonly from: string;
  readonly to: string;
  readonly content: string;
  readonly bytes: Buffer;
};

export function runNoteNameWithState(stateHome: string, ...args: string[]) {
  const run = Bun.spawnSync(["bun", "src/cli.ts", ...args, "--json"], {
    cwd: root,
    env: { ...process.env, XDG_STATE_HOME: stateHome },
    stdout: "pipe",
    stderr: "pipe",
  });
  const parsed = readRecord(
    parseJson(run.stdout.toString(), "envelope"),
    "envelope",
  );
  const fields = readResultFields(
    readRecord(parsed["result"], "envelope.result"),
    "envelope.result",
  );
  return {
    exitCode: run.exitCode,
    message: readString(parsed["message"], "envelope.message"),
    ...fields,
  };
}

export function parseLocationsFromMessage(
  message: string,
): ReadonlyMap<string, string> {
  const locations = new Map<string, string>();
  const marker = "Original note bytes are at: ";
  const start = message.indexOf(marker);
  if (start === -1) return locations;
  const tail = message.slice(start + marker.length).replace(/\.$/, "");
  for (const part of tail.split("; ")) {
    const arrow = part.indexOf(" -> ");
    if (arrow === -1) continue;
    locations.set(part.slice(0, arrow), part.slice(arrow + 4));
  }
  return locations;
}

export function runNoteName(...args: string[]) {
  return runNoteNameWithState(wikiFixture({}), ...args);
}

export function buildInterruptNotes(count: number): readonly InterruptNote[] {
  const padding = `${"Interrupt safety body line with deterministic filler text.\n".repeat(4000)}`;
  const notes: InterruptNote[] = [];
  for (let index = 1; index <= count; index += 1) {
    const label = String(index).padStart(2, "0");
    const from = `wiki/reference/old-${label}.md`;
    const to = `wiki/research/moved-note-${label}.md`;
    const content = [
      "---",
      "family: research",
      'created: "2026-09-09"',
      "tags: [vault-pilot]",
      `summary: "Interrupt test note ${label}."`,
      "---",
      "",
      `# Moved note ${label}`,
      "",
      `Unique marker for note ${label}. See [peer](./peer-note.md).`,
      "",
      padding,
    ].join("\n");
    notes.push({ from, to, content, bytes: Buffer.from(content, "utf8") });
  }
  return notes;
}

export function wikiSnapshot(folder: string): readonly string[] {
  const walk = (dir: string): string[] => {
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .sort()
      .flatMap((name) => {
        const child = join(dir, name);
        if (statSync(child).isDirectory()) return walk(child);
        const rel = relative(folder, child).replaceAll("\\", "/");
        const hash = createHash("sha256")
          .update(readFileSync(child))
          .digest("hex");
        return [`${rel}:${hash}`];
      });
  };
  const entries = walk(join(folder, "wiki"));
  const startupPath = join(folder, "startup.md");
  if (existsSync(startupPath)) {
    const hash = createHash("sha256")
      .update(readFileSync(startupPath))
      .digest("hex");
    entries.push(`startup.md:${hash}`);
  }
  return entries.sort();
}

const readyTimeoutMilliseconds = 10_000;

type ReadyWaitResult =
  | { readonly status: "reached" }
  | { readonly status: "ended"; readonly stderr: string }
  | { readonly status: "timed-out"; readonly stderr: string };

async function waitForReadyMarker(
  stream: ReadableStream<Uint8Array>,
): Promise<ReadyWaitResult> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  const readLoop = async (): Promise<ReadyWaitResult> => {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) {
        buffered += decoder.decode();
        return { status: "ended", stderr: buffered };
      }
      buffered += decoder.decode(chunk.value, { stream: true });
      if (buffered.includes(readyMarker)) {
        return { status: "reached" };
      }
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<ReadyWaitResult>((resolve) => {
    timer = setTimeout(() => {
      buffered += decoder.decode();
      resolve({ status: "timed-out", stderr: buffered });
    }, readyTimeoutMilliseconds);
  });
  try {
    return await Promise.race([readLoop(), timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    void reader.cancel().catch(() => undefined);
  }
}

export async function killApplyAtPausePoint(
  fixture: string,
  stateHome: string,
  pausePoint: InterruptPausePoint,
): Promise<{ readonly exitCode: number | null }> {
  const child = Bun.spawn(
    [
      "bun",
      "--preload",
      preloadPath,
      "src/cli.ts",
      "note-name",
      "apply",
      "--wiki",
      fixture,
      "--json",
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        XDG_STATE_HOME: stateHome,
        [pausePointEnvVar]: pausePoint,
      },
      stdout: "pipe",
      stderr: "pipe",
      detached: true,
    },
  );
  try {
    const waitResult = await waitForReadyMarker(child.stderr);
    if (waitResult.status === "reached") {
      stopProcess(child.pid, true, "SIGKILL");
      const exitCode = await child.exited;
      return { exitCode };
    }
    if (waitResult.status === "timed-out") {
      stopProcess(child.pid, true, "SIGKILL");
    }
    const exitCode = await child.exited;
    const stderrText = waitResult.stderr.trim();
    const stderrDetail = stderrText === "" ? "(empty)" : stderrText;
    if (waitResult.status === "timed-out") {
      throw new Error(
        `note-name apply did not reach interrupt pause point "${pausePoint}" within ${readyTimeoutMilliseconds} ms (exitCode=${String(exitCode)}): stderr=${stderrDetail}`,
      );
    }
    throw new Error(
      `note-name apply exited before reaching interrupt pause point "${pausePoint}" (exitCode=${String(exitCode)}): stderr=${stderrDetail}`,
    );
  } finally {
    stopProcess(child.pid, true, "SIGKILL");
    await child.exited;
  }
}
