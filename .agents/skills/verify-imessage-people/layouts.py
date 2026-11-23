from pathlib import Path


def compare(folder: Path, update, hold, observation):
    name = update["name"]
    ref = update["items"][0]["evidence"][0]
    decision = f"Approve, edit, skip or decline version `{update['version']}`."
    question = f"{hold['reason']} [Reopen the ambiguous exchange]({hold['evidence'][0]})."
    patch = f"\n\n```diff\n{update['diff']}```\n"
    evidence = f"{observation} [Reopen the exchange]({ref})."
    people = (f"# By person\n\n## Update {name}\n\n{decision}\n\n{evidence}\n\n"
              f"Destination `{update['path']}`."+patch+
              f"\n## Hold {hold['name']}\n\n{question}\n")
    chronology = (f"# By date\n\n## 2020-02-01\n\n{hold['name']} used a shared alias.\n\n"
                  f"## 2020-02-03\n\n{name} offered to return the sketchbook.\n\n## 2020-02-05\n\n"
                  f"{evidence}\n\n## Proposed edits\n\nUpdate `{update['path']}`."+patch+
                  f"\n## Decisions\n\n- {name}. {decision}\n- {hold['name']}. {question}\n")
    for filename, body in [("by-person.md", people), ("by-date.md", chronology)]:
        (folder / filename).write_text(body)
        assert all(item in body for item in [update["diff"], ref, question, decision])
    (folder / "layout-comparison.md").write_text(
        "# Comparing the same correction and unresolved alias\n\n"
        "The person queue keeps River’s decision, cited exchange and exact patch under River’s name. "
        "Robin’s question stays in its own card. The date view makes the original offer and correction "
        "easy to follow, but finding the approval version requires moving from the February 5 exchange "
        "past the patch to Decisions. Use the person queue by default and chronological context when "
        "inspecting a correction. Both views contain the same patch, evidence reference and decisions.\n")
