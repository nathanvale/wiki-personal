import { mock } from "bun:test";
import * as fs from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const fsStepPreload = import.meta.path;

const real = { ...fs };
const tracked = new Map<number, string>();
let step = 0;

function absolute(path: unknown): string | null {
  if (typeof path === "string") return resolve(path);
  if (path instanceof URL && path.protocol === "file:")
    return fileURLToPath(path);
  return null;
}

function exists(path: unknown): boolean {
  return typeof path === "string" || path instanceof URL
    ? real.existsSync(path)
    : false;
}

function stopForever(): never {
  process.kill(process.pid, "SIGKILL");
  for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
}

function installFsStep(prefix: string, log: string): void {
  const watchedPrefix = resolve(prefix);
  const killAfter = Number(process.env["FS_STEP_KILL_AFTER"] ?? "0");
  const killOnPath = process.env["FS_STEP_KILL_ON_PATH"] ?? "";
  const watched = (path: string | null): boolean =>
    path !== null &&
    (path === watchedPrefix || path.startsWith(`${watchedPrefix}/`));
  const count = (operation: string, first: unknown, second?: unknown) => {
    const a = absolute(first);
    const b = second === undefined ? null : absolute(second);
    if (!watched(a) && !watched(b)) return;
    step += 1;
    real.appendFileSync(log, `${step}\t${operation}\t${a ?? ""}\t${b ?? ""}\n`);
    const onPath =
      killOnPath !== "" && `${a ?? ""}\t${b ?? ""}`.includes(killOnPath);
    if ((killAfter > 0 && step >= killAfter) || onPath) {
      real.appendFileSync(log, "KILL\n");
      stopForever();
    }
  };
  const writeMode = (flags: unknown): boolean =>
    typeof flags === "string"
      ? /[wa+]/.test(flags)
      : typeof flags === "number" &&
        ((flags & (real.constants.O_WRONLY | real.constants.O_RDWR)) !== 0 ||
          (flags & real.constants.O_APPEND) !== 0);
  const truncates = (flags: unknown): boolean =>
    typeof flags === "string"
      ? flags.startsWith("w")
      : typeof flags === "number" && (flags & real.constants.O_TRUNC) !== 0;
  const countFd = (operation: string, fd: unknown) => {
    const path = typeof fd === "number" ? tracked.get(fd) : undefined;
    if (path !== undefined) count(operation, path);
  };
  const call = (name: string, args: readonly unknown[]): unknown => {
    const original: unknown = Reflect.get(real, name);
    if (typeof original !== "function")
      throw new Error(`node:fs has no function ${name}`);
    const result: unknown = Reflect.apply(original, fs, args);
    return result;
  };
  const wrappers = {
    openSync: (...args: unknown[]) => {
      const [path, flags] = args;
      const existed = exists(path);
      const fd = call("openSync", args);
      const full = absolute(path);
      if (
        typeof fd === "number" &&
        full !== null &&
        watched(full) &&
        writeMode(flags ?? "r")
      ) {
        tracked.set(fd, full);
        if (!existed) count("create", full);
        else if (truncates(flags)) count("truncate", full);
      }
      return fd;
    },
    closeSync: (...args: unknown[]) => {
      const [fd] = args;
      if (typeof fd === "number") tracked.delete(fd);
      return call("closeSync", args);
    },
    writeSync: (...args: unknown[]) => {
      const written = call("writeSync", args);
      if (typeof written === "number" && written > 0) countFd("write", args[0]);
      return written;
    },
    ftruncateSync: (...args: unknown[]) => {
      const result = call("ftruncateSync", args);
      countFd("truncate", args[0]);
      return result;
    },
    writeFileSync: (...args: unknown[]) => {
      const [path] = args;
      if (typeof path === "number") {
        const result = call("writeFileSync", args);
        countFd("write", path);
        return result;
      }
      if (!watched(absolute(path))) return call("writeFileSync", args);
      const existed = exists(path);
      call("writeFileSync", [path, new Uint8Array(0)]);
      count(existed ? "truncate" : "create", path);
      const result = call("writeFileSync", args);
      count("write", path);
      return result;
    },
    appendFileSync: (...args: unknown[]) => {
      const existed = exists(args[0]);
      const result = call("appendFileSync", args);
      if (!existed) count("create", args[0]);
      count("write", args[0]);
      return result;
    },
    renameSync: (...args: unknown[]) => {
      const result = call("renameSync", args);
      count("rename", args[0], args[1]);
      return result;
    },
    linkSync: (...args: unknown[]) => {
      const result = call("linkSync", args);
      count("link", args[0], args[1]);
      return result;
    },
    symlinkSync: (...args: unknown[]) => {
      const result = call("symlinkSync", args);
      count("symlink", args[1]);
      return result;
    },
    copyFileSync: (...args: unknown[]) => {
      const result = call("copyFileSync", args);
      count("copy", args[0], args[1]);
      return result;
    },
    cpSync: (...args: unknown[]) => {
      const result = call("cpSync", args);
      count("copy", args[0], args[1]);
      return result;
    },
    truncateSync: (...args: unknown[]) => {
      const result = call("truncateSync", args);
      count("truncate", args[0]);
      return result;
    },
    mkdirSync: (...args: unknown[]) => {
      const existed = exists(args[0]);
      const result = call("mkdirSync", args);
      if (!existed) count("mkdir", args[0]);
      return result;
    },
    mkdtempSync: (...args: unknown[]) => {
      const result = call("mkdtempSync", args);
      count("mkdir", result);
      return result;
    },
    unlinkSync: (...args: unknown[]) => {
      const result = call("unlinkSync", args);
      count("unlink", args[0]);
      return result;
    },
    rmdirSync: (...args: unknown[]) => {
      const result = call("rmdirSync", args);
      count("rmdir", args[0]);
      return result;
    },
    rmSync: (...args: unknown[]) => {
      const existed = exists(args[0]);
      const result = call("rmSync", args);
      if (existed) count("remove", args[0]);
      return result;
    },
  };
  const patched = { ...real, ...wrappers };
  void mock.module("node:fs", () => ({ ...patched, default: patched }));
  void mock.module("fs", () => ({ ...patched, default: patched }));
}

const prefix = process.env["FS_STEP_PREFIX"];
const log = process.env["FS_STEP_LOG"];
if (prefix !== undefined && log !== undefined) installFsStep(prefix, log);
