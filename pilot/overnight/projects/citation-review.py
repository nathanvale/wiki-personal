import hashlib
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def prepare(root, output):
    output.mkdir(parents=True, exist_ok=False)
    main = Path.home() / "code/wiki-personal"
    rows = []
    for name, checkout in [("normal", main), ("nested", root)]:
        record = checkout / "wiki/people/melanie-strang.md"
        original = record.read_text()
        evidence = next(line for line in original.splitlines() if line.startswith("- Filed on "))
        match = re.search(r"\[playground note\]\(([^)]+)\)", evidence)
        if not match:
            raise ValueError("Expected the inherited playground citation")
        markdown = match.group(0)
        parsed = urlparse(match.group(1))
        destination = Path(unquote(parsed.path)) if parsed.scheme == "file" else (record.parent / match.group(1)).resolve()
        relative = os.path.relpath(destination, output)
        native = output / f"{name}-native.md"
        native.write_text(
            f"# {name} citation review copy\n\n"
            f"Review copy of the Evidence paragraph in `{record}`. Only this citation's path is rebased to this review document's directory. Original record remains unchanged.\n\n"
            + evidence.replace(markdown, f"[playground note]({relative})") + "\n"
        )
        rows.append({
            "layout": name, "record": str(record), "recordSha256": digest(record),
            "base": record.as_uri(), "markdown": markdown, "href": match.group(1),
            "recordUnchanged": original == record.read_text(),
            "nativeReview": str(native), "nativeRelativeHref": relative,
            "resolvedNativeTarget": str((native.parent / relative).resolve()),
        })
    receipt = {"purpose": "Native editor review copies, not filed records", "rows": rows, "editorClickStatus": "not-yet-observed"}
    (output / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")
    print(json.dumps({"output": str(output), "reviews": [row["nativeReview"] for row in rows]}))


if __name__ == "__main__":
    prepare(Path.cwd().resolve(), Path(sys.argv[1]).expanduser().resolve())
