---
"wiki-personal": patch
---

Replaced the filesystem-watch and timer polling in the `note-name apply` interrupt tests with a test-only preload readiness hook so the child process pauses at the chosen move point and waits until killed.
