import { createHash } from "node:crypto";

export type MoveSnapshot = {
  readonly from: string;
  readonly to: string;
  readonly bytes: Buffer;
};

export type MoveApplyOptions = {
  readonly moveHashes?: ReadonlyMap<string, string>;
  readonly targetHashes?: ReadonlyMap<string, string>;
};

export function sha256Bytes(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function matchesRecordedHash(
  path: string,
  hash: string,
  moveHashes?: ReadonlyMap<string, string>,
  targetHashes?: ReadonlyMap<string, string>,
): boolean {
  return moveHashes?.get(path) === hash || targetHashes?.get(path) === hash;
}
