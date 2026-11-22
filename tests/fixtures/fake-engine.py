"""Test-owned stand-in for the engine's lint. It fails each ledger claim from the day the wiki root's plan names."""
import json
import sys

args = sys.argv
wiki_root = args[args.index("--vault") + 1]
as_of = args[args.index("--as-of") + 1]
plan = json.load(open(wiki_root + "/fake-engine.json"))
if plan.get("garbage"):
    print("not json")
    sys.exit(0)
failures = [
    {"field": f"claims.{claim}.assessment", "message": "accepted claims require fresh active support"}
    for claim, day in plan["fails_from"].items()
    if as_of >= day
]
print(json.dumps({"provenance_errors": failures}))
