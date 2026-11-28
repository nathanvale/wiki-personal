import { collectContactHandles } from "./contact-handles.ts";
import type { Note } from "agent-wiki-core/notes";

export function contactSourcesOf(note: Note): readonly string[] {
  return collectContactHandles(note.headerFields).contactSources;
}
