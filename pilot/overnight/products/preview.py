import argparse
from datetime import date
import hashlib
import json
from pathlib import Path
import re
import sys


def local_path(root, name):
    path = (root / name).resolve()
    path.relative_to(root)
    return path


def parsed(text):
    header = re.match(r"\A---\n([\s\S]*?)\n---\n", text)
    fields = {}
    if header:
        key = None
        for line in header[1].splitlines():
            match = re.match(r"^([a-z_]+):\s*(.*)$", line)
            if match:
                key = match[1]
                fields[key] = match[2].strip().strip('"\'')
            elif key is not None and line.strip():
                fields[key] += "\n" + line
    body = text[header.end():] if header else text
    sections = {}
    for title, content in re.findall(r"^## (.+)\n([\s\S]*?)(?=^## |\Z)", body, re.MULTILINE):
        key = title.lower().strip()
        if key in sections:
            raise ValueError(f"Repeated section {title}. Keep the note for manual comparison.")
        sections[key] = content.strip()
    return fields, sections


def family_hint(fields, sections):
    candidates = set()
    reasons = []
    declared = fields.get("type", fields.get("family", ""))
    if declared in {"product", "equipment", "project", "person"}:
        family = "product" if declared == "equipment" else declared
        candidates.add(family)
        reasons.append(f"The source declares type {declared}.")
    if "my setup" in sections or fields.get("purchased_from") or fields.get("source_url"):
        candidates.add("product")
        reasons.append("The source has equipment setup, a seller or a listing URL.")
    if "purpose" in sections and ("current work" in sections or "itinerary" in sections):
        candidates.add("project")
        reasons.append("The source has a purpose and scheduled or continuing project work.")
    return {"suggested": next(iter(candidates)) if len(candidates) == 1 else None,
            "candidates": sorted(candidates), "reasons": reasons}


def next_lookup(root, title):
    return {"action": "Look for an existing filed record, then review this source and confirm its family. Keep it in the inbox while unresolved.",
            "argv": ["bun", "src/cli.ts", "find", "record", "--wiki", str(root), "--query", title, "--filed-only"]}


def setup_date(fields, setup):
    explicit = re.search(r"\b(?:As of|On) (\d{4}-\d{2}-\d{2})\b", setup)
    value = explicit[1] if explicit else fields.get("updated")
    try:
        day = date.fromisoformat(value)
    except (ValueError, TypeError):
        return None
    return {"date": day.isoformat(), "basis": "setup-text" if explicit else "source-updated-context"}


def positive_setup(setup):
    lines = [line for line in setup.splitlines() if line.strip()]
    if not lines or any(re.search(r"\b(not|never|uninstalled|hypothetical|would|could|might)\b", line, re.I) for line in lines):
        return False
    return any(re.search(r"\b(mounted|installed)\b", line, re.I) for line in lines)


def preview(root, source, chosen=None, existing=None):
    source_path = local_path(root, source)
    text = source_path.read_text()
    fields, sections = parsed(text)
    heading = re.search(r"^# (.+)$", text, re.MULTILINE)
    title = fields.get("title") or (heading[1] if heading else source_path.stem)
    hint = family_hint(fields, sections)
    result = {
        "source": source, "sourceSha256": hashlib.sha256(text.encode()).hexdigest(),
        "hint": hint, "choice": chosen, "nextLocalStep": next_lookup(root, title), "writes": [],
    }
    if chosen is None:
        return {**result, "decision": "confirm-family", "reason": "A suggestion is not a filing decision. Confirm a family or keep this note for review."}, 3
    if len(hint["candidates"]) != 1 or hint["suggested"] != chosen:
        return {**result, "decision": "hold", "reason": "The source family is ambiguous or disagrees with the selected family. Review the subject before drafting."}, 3
    if chosen != "product":
        return {**result, "decision": "hold", "reason": "This prototype previews products only. Use the suggested family and existing-record lookup for a manual draft."}, 3
    setup = sections.get("my setup", "")
    dated = setup_date(fields, setup)
    owned = positive_setup(setup)
    if existing is not None and not owned:
        retained = local_path(root, existing).read_text()
        retained_title = re.search(r"^# (.+)$", retained, re.MULTILINE)
        if retained_title is None or retained_title[1].casefold() != title.casefold():
            return {**result, "decision": "hold", "reason": "The source title and existing record differ. Compare their identity before retaining or changing facts."}, 3
        previous_date = re.search(r"source updated (\d{4}-\d{2}-\d{2})", retained)
        if previous_date is None:
            return {**result, "decision": "hold", "reason": "The existing setup date needs a manual comparison; this mention supplies no new setup evidence."}, 3
        return {**result, "decision": "no-change", "reason": "A later mention supplies no new setup observation. Retain the existing record and its evidence date.",
                "record": retained, "ownership": "retained-from-existing-record", "setupEvidenceDate": previous_date[1], "recordPath": existing}, 0
    overview = sections.get("overview", "").strip()
    seller = fields.get("purchased_from")
    listing = fields.get("source_url")
    if not overview:
        return {**result, "decision": "hold", "reason": "No supported Overview section identifies the item. Review the source and write an evidence-backed item description before drafting."}, 3
    if owned and (not seller or dated is None):
        return {**result, "decision": "hold", "reason": "A product setup needs its seller and evidence date reviewed. Confirm the missing source fact; do not borrow this preview's run date."}, 3
    if not owned and not listing:
        return {**result, "decision": "hold", "reason": "Ownership is not established and no listing is supplied. Keep this note for review rather than inventing a purchase."}, 3
    link = f"[copied source](../inbox/{source_path.name})"
    record = f"# {title}\n\n## Item\n\n{overview} ({link})\n\n## Purchase\n\n"
    if owned:
        record += f"Seller named in the source: {seller}. ({link})\n\n## Current state\n\n"
        prefix = "As stated in setup dated" if dated["basis"] == "setup-text" else "As recorded in source updated"
        record += f"{prefix} {dated['date']}:\n\n{setup}\n\n({link})\n"
        decision = "review-draft"
    else:
        record += f"Saved listing: {listing}. A purchase or installation is not established. ({link})\n\n## Current state\n\nUnder consideration. No ownership or installed setup claim is proposed.\n"
        decision = "hold-filing-preference"
    record += f"\n## Evidence\n\n- {link}\n"
    consumed = {"overview", "my setup"}
    return {**result, "decision": decision, "record": record, "ownership": "supported-by-setup" if owned else "not-established",
            "setupEvidenceDate": None if not owned else dated["date"], "setupDateBasis": None if not owned else dated["basis"],
            "unmappedSections": {key: value for key, value in sections.items() if key not in consumed},
            "unmappedFields": {key: value for key, value in fields.items() if key not in {"title", "type", "family", "updated", "purchased_from", "source_url"}},
            "reason": "Review the proposed product facts and source date." if owned else "Decide whether a listing alone merits a product record before filing."}, 0 if owned else 3


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Preview supported legacy product facts locally without writing records.")
    parser.add_argument("wiki")
    parser.add_argument("source")
    parser.add_argument("--family", choices=["product", "project", "person"])
    parser.add_argument("--existing")
    options = parser.parse_args()
    outcome, exit_code = preview(Path(options.wiki).resolve(), options.source, options.family, options.existing)
    print(json.dumps(outcome, sort_keys=True))
    raise SystemExit(exit_code)
