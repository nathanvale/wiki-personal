---

---

Moved each command from `src/commands/` into a folder named for the first word of its route, such as `src/find/record.ts`, beside the logic only it uses. Code that two or more of these folders use moved from `src/wiki/` and `src/records/` to `src/shared/`, the family table became `src/families/rules.ts`, and the Fallow boundary gate now checks each folder's imports. No route, command identity, cause code or output changed.
