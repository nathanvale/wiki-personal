import difflib
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from fiction import ROOT

SCRIPTS = ROOT / ".agents/skills/imessage-people/scripts"
VERIFY = ROOT / "node_modules/agent-cli-kernel/skills/verify-cli/verify.ts"


def save(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")


def snapshot(wiki):
    return {str(p.relative_to(wiki)): p.read_bytes()
            for p in sorted((wiki / "wiki").rglob("*")) if p.is_file()}


def inventory(files):
    return {p: hashlib.sha256(b).hexdigest() for p, b in files.items()}


def observed_diff(before, after):
    result = []
    for path in sorted(before.keys() | after.keys()):
        old, new = before.get(path, b""), after.get(path, b"")
        result.extend(difflib.unified_diff(old.decode().splitlines(keepends=True), new.decode().splitlines(keepends=True),
                                          fromfile=f"a/{path}" if path in before else "/dev/null",
                                          tofile=f"b/{path}" if path in after else "/dev/null"))
    return "".join(result)


class Proof:
    def __init__(self, run, env):
        self.run = run
        self.scratch = run / "scratch"
        self.wiki = self.scratch / "home"
        self.evidence = run / "evidence" / "people-review"
        self.evidence.mkdir(parents=True)
        self.env = env
        self.steps = 0

    def call(self, argv, payload=None, parse=True, env=None):
        cmd = [str(a) for a in argv]
        self.steps += 1
        receipt = self.evidence / f"{self.steps:03d}-command.json"
        result = subprocess.run(cmd, cwd=ROOT, env=env if env is not None else self.env, capture_output=True,
                                input=json.dumps(payload) if payload is not None else None, text=True, timeout=120)
        save(receipt, dict(argv=cmd, stdin=payload, stdout=result.stdout, stderr=result.stderr, exit=result.returncode))
        if result.returncode:
            raise RuntimeError(f"{receipt}: {result.stderr or result.stdout}")
        if parse:
            return json.loads(result.stdout)
        return result.stdout

    def source(self, *args):
        return self.call([sys.executable, SCRIPTS / "source.py", "--state", self.scratch / "review-state", *args],
                         env={**self.env, "PATH": str(self.scratch / "bin")})

    def filing(self, *args, payload=None):
        return self.call([sys.executable, SCRIPTS / "proposals.py", "--wiki", self.wiki,
                          "--state", self.scratch / "review-state", *args], payload)

    def cli(self, feature, steps):
        scenario = {"schema": "verify-scenario/1", "feature": feature, "steps": []}
        for name, argv, expected in steps:
            scenario["steps"].append(dict(name=name, argv=[*argv, "--wiki", str(self.wiki), "--json"],
                                          expect=dict(exitCode=0, stderr="", result=expected)))
        path = self.evidence / f"{feature}.json"
        save(path, scenario)
        self.call(["bun", VERIFY, "drive", self.run, path], parse=False)

    def stage(self, name, before, proposed="", dest=None):
        after = snapshot(self.wiki)
        actual = observed_diff(before, after)
        folder = self.evidence / name
        folder.mkdir()
        save(folder / "before.json", inventory(before))
        save(folder / "after.json", inventory(after))
        (folder / "proposed.diff").write_text(proposed)
        (folder / "actual.diff").write_text(actual)
        changed = [p for p in before.keys() | after.keys() if before.get(p) != after.get(p)]
        assert changed == ([dest] if dest else []), (name, changed, dest)
        if dest:
            with tempfile.TemporaryDirectory(dir=self.scratch) as checkout:
                probe = Path(checkout) / dest
                probe.parent.mkdir(parents=True)
                if dest in before:
                    probe.write_bytes(before[dest])
                result = subprocess.run(["git", "apply", "-"], input=proposed, text=True, env=self.env,
                                        cwd=checkout, capture_output=True)
                assert result.returncode == 0, (name, result.stderr, proposed)
                assert probe.read_bytes() == after[dest], f"{name}: actual bytes differ from approved patch"
        return after
