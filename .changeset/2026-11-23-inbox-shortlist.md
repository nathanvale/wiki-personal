---
"wiki-personal": minor
---

Added the read-only `inbox shortlist` command. It grouped each unfiled note in the inbox folder into Ready for review or Hold by matching the titles, aliases and record IDs of filed people against the note's visible text and its `person_id` and `record_id` front matter. A one-word name matched only with its capitals as written. A note went to Hold when no filed person matched, when more than one matched, when a one-word name was followed by a capitalised word, or when its identity evidence conflicted. The command wrote nothing.
