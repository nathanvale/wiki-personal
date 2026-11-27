import { collectContactHandles } from "./contact-handles.ts";
import type { Note } from "./markdown-files.ts";

export function contactSourcesOf(note: Note): readonly string[] {
  return collectContactHandles(note.headerFields).contactSources;
}
