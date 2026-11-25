---
"wiki-personal": patch
---

Renamed the ten plural or verb-first CLI routes to singular noun-first routes (`family check`, `family drift`, `family list`, `family render`, `rename plan`, `note check`, `record find`, `contact check`, `duplicate check`, `section history`) with matching `wiki-personal.<noun>.<action>` identities. Kept each previous route as an alias command sharing the same input, stations and handler, with identical stdout (apart from identity and run ID) and one stderr notice naming the new route. Updated `package.json`, help text, docs, `GLOSSARY.md` and tests to use the new routes.
