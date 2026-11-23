import collections
import datetime
import difflib
import hashlib
import json
import os
import re
import stat
import subprocess
import tempfile
import uuid
from contextlib import ExitStack, contextmanager
from pathlib import Path
from zoneinfo import ZoneInfo

REPO = Path(__file__).resolve().parents[4]
REFERENCE = re.compile(r"imsg://chat/[0-9a-f]{24}/\d{4}-\d\d-\d\d/[0-9a-f]{24}")
SECTIONS = ("Facts", "Current relationship context", "Open questions")


class Hold(ValueError):
    pass


def digest(content):
    return hashlib.sha256(content).hexdigest() if content is not None else None


def wiki_command(root, *args):
    run = subprocess.run(["bun", "run", "start", *args, "--wiki", str(root), "--json"],
                         cwd=REPO, capture_output=True)
    if run.returncode:
        raise ValueError(f"Wiki {' '.join(args[:2])} failed. Check the local CLI and retry.")
    return json.loads(run.stdout)["result"]["data"]


def path_name(path):
    if not re.fullmatch(r"wiki/people/[^/\\\x00-\x1f]+\.md", path) or Path(path).name.startswith("."):
        raise Hold("Choose one Markdown file directly under wiki/people/.")
    return Path(path).name


@contextmanager
def people_directory(root):
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_DIRECTORY
    with ExitStack() as stack:
        directory = os.open(root, flags)
        stack.callback(os.close, directory)
        for folder in ("wiki", "people"):
            try:
                directory = os.open(folder, flags, dir_fd=directory)
            except OSError as error:
                raise Hold("Restore real wiki/people directories before filing.") from error
            stack.callback(os.close, directory)
        yield directory


def read_at(directory, name):
    try:
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
    except FileNotFoundError:
        return None
    except OSError as error:
        raise Hold("The destination cannot be opened as an ordinary person note.") from error
    with os.fdopen(fd, "rb") as handle:
        if not stat.S_ISREG(os.fstat(handle.fileno()).st_mode):
            raise Hold("Choose a regular person note. The destination is occupied.")
        return handle.read()


def read_note(root, path):
    with people_directory(root) as directory:
        return read_at(directory, path_name(path))


def write_note(root, path, before, after):
    name = path_name(path)
    with people_directory(root) as directory:
        tmp = ".review-" + uuid.uuid4().hex
        fd = os.open(tmp, os.O_WRONLY | os.O_EXCL | os.O_CREAT, 0o600, dir_fd=directory)
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(after)
                handle.flush()
                if before is not None:
                    info = os.stat(name, dir_fd=directory, follow_symlinks=False)
                    os.fchmod(handle.fileno(), stat.S_IMODE(info.st_mode))
                os.fsync(handle.fileno())
            if read_at(directory, name) != before:
                raise Hold("The destination changed during filing. Resume to refresh the diff.")
            if before is None:
                os.link(tmp, name, src_dir_fd=directory, dst_dir_fd=directory, follow_symlinks=False)
            else:
                os.replace(tmp, name, src_dir_fd=directory, dst_dir_fd=directory)
            os.fsync(directory)
        finally:
            try:
                os.unlink(tmp, dir_fd=directory)
            except FileNotFoundError:
                pass


def single_line(value, label):
    if not isinstance(value, str) or not value.strip() or any(ord(c) < 32 for c in value):
        raise ValueError(f"Supply a single nonempty line for {label}.")
    return value


def evidence_refs(values):
    if not isinstance(values, list) or not values or not all(isinstance(ref, str) and REFERENCE.fullmatch(ref) for ref in values):
        raise ValueError("Supply local iMessage evidence references from source.py.")
    return list(dict.fromkeys(values))


def validate(spec):
    if not isinstance(spec, dict):
        raise ValueError("Supply one JSON proposal object.")
    for field in ("name", "record_id"):
        single_line(spec.get(field), field)
    if not isinstance(spec.get("source_ids"), list) or not isinstance(spec.get("items"), list):
        raise ValueError("Supply source_ids and items as lists.")
    if spec.get("hold"):
        single_line(spec["hold"], "hold")
        spec["evidence"] = evidence_refs(spec.get("evidence"))
        return
    single_line(spec.get("path"), "path")
    for source in spec["source_ids"]:
        single_line(source, "verified contact-source pointer")
        if source.partition(":")[0].lower() in {"tel", "sms", "imessage", "mailto"} or not re.fullmatch(r"[\w.-]+:[\w./-]+", source):
            raise ValueError("Supply a verified source pointer without raw contact details.")
    for field in ("context", "summary"):
        if field in spec:
            single_line(spec[field], field)
    seen = set()
    for item in spec["items"]:
        for field in ("key", "text"):
            single_line(item.get(field), field)
        if item["key"] in seen or item.get("section") not in SECTIONS:
            raise ValueError("Choose one unique claim key per item and a person-template section.")
        seen.add(item["key"])
        if not re.match(r"^[-*+]\s+\S", item["text"]):
            raise ValueError("Start each proposed claim with a Markdown bullet.")
        date = re.search(r"\bAs of (\d{4}-\d\d-\d\d)\b", item["text"], re.I)
        if not date:
            raise ValueError("Give each proposed item an As of YYYY-MM-DD date.")
        datetime.date.fromisoformat(date[1])
        item["evidence"] = evidence_refs(item.get("evidence"))
        revisions = item.get("revisions", {})
        if not isinstance(revisions, dict) or any(
            ref not in item["evidence"] or not isinstance(value, str) or not re.fullmatch("[0-9a-f]{24}", value)
            for ref, value in revisions.items()
        ):
            raise ValueError("Use the 24-character source revision for each versioned evidence reference.")
        if "replace" in item:
            single_line(item["replace"], "exact claim line to replace")
            single_line(item.get("reason"), "reason for the revision")


def resolve_person(root, spec):
    if spec.get("hold"):
        raise Hold(spec["hold"])
    path_name(spec["path"])
    if not spec["source_ids"]:
        raise Hold("Which verified contact-source pointer connects this thread to the person?")
    queries = [(spec["record_id"], "record-id"), (spec["name"], "name")]
    queries.extend((value, "contact-source") for value in dict.fromkeys(spec["source_ids"]))
    answers = []
    all_paths = set()
    for query, expected in queries:
        found = wiki_command(root, "find", "record", "--query", query)
        if found["missingNotes"] or found["sourceLedger"] == "invalid":
            raise Hold("Repair the missing record or invalid source ledger and review this identity.")
        matches = found["matches"]
        all_paths.update(match["path"] for match in matches)
        allowed = {"name": {"title", "alias"}, "record-id": {"record-id"},
                   "contact-source": {"contact-source", "source"}}[expected]
        answers.append({m["path"] for m in matches if allowed.intersection(m["matchedOn"])})
    if not all_paths:
        if read_note(root, spec["path"]) is not None:
            raise Hold("The proposed destination is occupied. Identify its owner or choose another path.")
        return spec["path"], None
    ids, names, *sources = answers
    candidates = ", ".join(sorted(all_paths))
    if len(ids) != 1 or any(paths != ids for paths in sources):
        raise Hold("Which verified contact-source pointer and record ID identify the same person? Check " + candidates)
    path = next(iter(ids))
    if path not in names or (len(all_paths) > 1 and spec.get("confirmed_path") != path):
        raise Hold("Confirm the matching name or alias and its record before updating " + candidates)
    if path != spec["path"] and read_note(root, spec["path"]) is not None:
        raise Hold("The proposed path and matched record have different owners. Choose the person.")
    before = read_note(root, path)
    if before is None:
        raise Hold("The matched record moved. Refresh the identity lookup.")
    invalid = {"family-not-defined", "family-mismatch", "family-missing"}
    findings = wiki_command(root, "families", "check")["findings"]
    if any(row["path"] == path and row["kind"] in invalid for row in findings):
        raise Hold("Confirm the record's person family before filing to " + path + ".")
    return path, before


def markdown_view(text):
    fence = None
    comment = False
    out = []
    safe_end = 0
    for line in re.finditer(r"[^\r\n]+|\r\n|[\r\n]", text):
        raw = line[0]
        if raw in ("\r", "\n", "\r\n"):
            out.append(raw)
            if not fence and not comment:
                safe_end = line.end()
            continue
        marker = re.match(r"^ {0,3}(`{3,}|~{3,})(.*)$", raw)
        if fence:
            if marker and marker[1].startswith(fence) and not marker[2].strip():
                fence = None
            out.append(" " * len(raw))
        elif marker and not comment and not (marker[1][0] == "`" and "`" in marker[2]):
            fence = marker[1]
            out.append(" " * len(raw))
        else:
            pos = 0
            while pos < len(raw):
                if comment:
                    close = raw.find("-->", pos)
                    end = len(raw) if close < 0 else close + 3
                    out.append(" " * (end - pos))
                    comment = close < 0
                else:
                    opening = raw.find("<!--", pos)
                    end = len(raw) if opening < 0 else opening
                    out.append(raw[pos:end])
                    comment = opening >= 0
                pos = end
        if not fence and not comment:
            safe_end = line.end()
    return "".join(out), safe_end


def section_headings(visible):
    return list(re.finditer(r"(?m)^## [^\r\n]+", visible))


def section_span(visible, name):
    headings = section_headings(visible)
    matches = [(index, row) for index, row in enumerate(headings) if row[0][3:].strip() == name]
    if len(matches) > 1:
        raise Hold(f"Choose which of the duplicate {name} sections to update.")
    if not matches:
        return None
    index, row = matches[0]
    end = headings[index + 1].start() if index + 1 < len(headings) else len(visible)
    return row.end(), end


def section_lines(text, name):
    visible, _ = markdown_view(text)
    span = section_span(visible, name)
    if span is None:
        return []
    return list(re.compile(r"(?m)^[^\r\n]*[^ \t\r\n]").finditer(visible, *span))


def replace_visible(text, span, line):
    if text[span.start():span.end()] != span[0]:
        raise Hold("This claim contains inline hidden Markdown. Choose a separate visible line to revise.")
    return text[:span.start()] + line + text[span.end():]


def append_line(text, name, line, newline):
    visible, safe_end = markdown_view(text)
    span = section_span(visible, name)
    if span is None:
        later = ("Facts", "Current relationship context", "Open questions", "Evidence")
        next_headings = [match.start() for match in section_headings(visible)
                         if match[0][3:].strip() in later[later.index(name) + 1:]]
        offset = min(next_headings, default=safe_end)
        spacer = "" if text[:offset].endswith(newline * 2) else newline
        if offset and not text[:offset].endswith(newline):
            spacer += newline
        return text[:offset] + spacer + "## " + name + newline * 2 + line + newline * 2 + text[offset:]
    start, end = span
    insert = start + len(text[start:min(end, safe_end)].rstrip("\r\n"))
    spacer = newline * 2 if insert == start else newline
    return text[:insert] + spacer + line + text[insert:]


def blank_note(root, spec):
    for key in ("summary", "context"):
        if not spec.get(key):
            raise Hold(f"Supply approved wording for the new person's {key}.")
    today = datetime.datetime.now(ZoneInfo("Australia/Melbourne")).date().isoformat()
    templates = root / "templates"
    template_file = templates / "person.md"
    if templates.is_symlink() or template_file.is_symlink() or not template_file.is_file():
        raise Hold("Restore the current person template as a real templates/person.md file.")
    template = template_file.read_text()
    if not all(template.count(token) == 1 for token in ('record_id: ""', "contact_sources: []", '# {{title}}', '"{{title}}"', '## Context', '## Evidence')):
        raise Hold("The person template changed. Adapt its identity fields and headings before filing.")
    header, body = template.split("\n---\n", 1)
    header = header.replace('"{{title}}"', json.dumps(spec["name"], ensure_ascii=False)).replace("{{date}}", today)
    header = header.replace('record_id: ""', "record_id: " + json.dumps(spec["record_id"]))
    header = header.replace("contact_sources: []", "contact_sources: " + json.dumps(spec["source_ids"]))
    header += "\nsummary: " + json.dumps(spec["summary"], ensure_ascii=False)
    body = body.replace("{{title}}", spec["name"])
    parts = re.split(r"(?m)^## ", body)
    rendered = [parts[0].rstrip()]
    for part in parts[1:]:
        heading, _, hint = part.partition("\n")
        if heading == "Context":
            rendered.append("## Context\n\n" + spec["context"])
        elif "Omit this section if empty." not in hint:
            rendered.append("## " + heading)
    return header + "\n---\n" + "\n\n".join(rendered) + "\n"


def render(root, before, spec, items):
    text = before.decode() if before is not None else blank_note(root, spec)
    newline = "\r\n" if "\r\n" in text else "\n"
    for item in items:
        if "Approved interpretation" in item["text"] and item.get("interpretation_confirmed") is not True:
            raise Hold("Does Nathan confirm this interpretation? Record his decision before filing it.")
        section = item["section"]
        refs = item["evidence"]
        links = ["[iMessage](" + ref + ")" for ref in refs]
        line = item["text"] + " " + " ".join(links)
        old = item.get("replace")
        existing = section_lines(text, section)
        if not any(row[0] == line for row in existing):
            if old:
                matches = [row for row in existing if row[0] == old]
                if len(matches) != 1:
                    raise Hold("The claim to revise changed. Select its current exact visible line and refresh the proposal.")
                text = replace_visible(text, matches[0], line)
            else:
                matches = [row for row in existing if row[0] == item["text"] or
                           row[0].startswith(item["text"] + " [iMessage](")]
                if len(matches) > 1:
                    raise Hold("More than one existing line matches the observation. Select the line to revise.")
                if matches:
                    previous = matches[0]
                    additions = [link for link in links if link not in previous[0]]
                    if additions:
                        text = replace_visible(text, previous, previous[0] + " " + " ".join(additions))
                else:
                    text = append_line(text, section, line, newline)
        historical = re.findall(r"\[[^\]\n]*\]\([^)\n]+\)", old or "")
        for link in dict.fromkeys(historical + links):
            target = link[link.index("]("):]
            if not any(target in row[0] for row in section_lines(text, "Evidence")):
                text = append_line(text, "Evidence", "- " + link, newline)
        shared = [ref for ref in item.get("revisions", {}) if old and "](" + ref + ")" in old]
        if shared:
            earlier = re.sub(r"\[[^\]]*\]\([^)]+\)", "", old).lstrip("-+* ").strip()
            history = "  Earlier wiki observation (the link opens the current message): " + earlier
            evidence = section_lines(text, "Evidence")
            if not any(row[0] == history for row in evidence):
                cited = next(row for row in evidence if "](" + shared[0] + ")" in row[0])
                text = replace_visible(text, cited, cited[0] + newline + history)
    claims = section_lines(text, "Current relationship context")
    if sum(bool(re.match(r"^ {0,3}[-*+]\s+\S", row[0])) for row in claims) > 3:
        raise Hold("Which of the three current claims should this detail revise or retire, and why?")
    return text.encode()


def validate_candidate(path, before, after):
    with tempfile.TemporaryDirectory(prefix="people-note-check-") as tmp:
        candidate = Path(tmp) / path
        candidate.parent.mkdir(parents=True)
        def findings(content):
            candidate.write_bytes(content)
            found = [item for group in ("families", "evidence")
                     for item in wiki_command(tmp, group, "check")["findings"]]
            return collections.Counter((row["kind"], row["detail"]) for row in found)
        previous = findings(before) if before is not None else collections.Counter()
        errors = findings(after) - previous
        if errors:
            raise Hold("Revise the candidate to meet the person-note rules: " +
                       ", ".join(sorted({kind for kind, _ in errors})))


def diff(path, before, after):
    left = before.decode().splitlines(True) if before is not None else []
    right = after.decode().splitlines(True)
    lines = difflib.unified_diff(left, right, "a/" + path if before is not None else "/dev/null", "b/" + path)
    return "".join(line if line.endswith("\n") else line + "\n\\ No newline at end of file\n" for line in lines)
