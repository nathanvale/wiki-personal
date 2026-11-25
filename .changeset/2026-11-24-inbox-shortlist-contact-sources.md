---
"wiki-personal": patch
---

`inbox shortlist` read an unfiled note's `contact_sources` front matter as identity evidence. A contact source that a filed person has named that person as a candidate, and a note whose contact sources, record ID and names did not all point at one filed person went to Hold with every candidate listed, where before a note whose contact source belonged to someone other than its record ID was Ready for review. The new `--person-cards` option matched only notes with `type: person` in their front matter and held every other note for a family review. The new `record find --filed-only` option left out notes in the inbox folder, so a filed record was found without its unfiled copy.
