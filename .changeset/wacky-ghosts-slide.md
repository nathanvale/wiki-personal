---
"wiki-personal": minor
---

Added the absolute-link finding to families check: a filed record that cites with a file: URL, an absolute path, a home path or a Windows drive or network path now gets a finding with a repair that asks for a path relative to the record's folder. The check reads link and image targets, including raw HTML anchors and images, the way the Markdown renderer does, so text inside code and HTML comments is not reported.
