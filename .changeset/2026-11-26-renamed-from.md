---
"wiki-personal": minor
---

Folded the ten old CLI route names into each renamed command's `renamedFrom` declaration and removed the separate alias commands. Calling an old name now runs the new command directly and gives its output, and running `--help` on an old name shows the kernel's renamed notice.
