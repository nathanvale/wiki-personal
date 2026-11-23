# Approval and recovery

## Sub-features

Compare exact proposed and applied patches, recover the write before checkpoint, and refresh after a concurrent edit.

## How to get to it (user POV)

Preview one person, approve the displayed version, and resume the review after an interruption.

## Driving it with the verification harness

Check the inventory immediately after writing, again after resume, and after replay. For the handwriting test, compare the actual patch with the refreshed preview.

## Gotchas

The fixture git checkout and state directories belong to this run. A changed path or changed content requires another preview.

Inspect the fenced-example trial before and after approval. The exact handwritten Markdown example stays inside its fence. A distinct, cited Facts bullet appears outside it. Check the Markdown bytes independently of the patch and examine the parsed wiki findings.
