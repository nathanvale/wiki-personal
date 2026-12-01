---
family: system
created: "2026-09-15"
tags: [vault-pilot]
summary: "Use this runbook to prove that one exact setup candidate can bootstrap a clean macOS guest, select the intended tools, and apply a second time without unwanted changes."
---

# Tart clean macOS qualification

Source: `dotfiles@51609b76:docs/agents/tart-vm-qualification.md`

Use this runbook to prove that one exact setup candidate can bootstrap a clean
macOS guest, select the intended tools, and apply a second time without
unwanted changes. Treat the VM as qualification evidence, not as a replacement
for attended permission and hardware checks on a physical Mac.

The supporting research and source rationale live in
[`../research/tart-clean-mac-vm-qualification.md`](../research/tart-clean-mac-vm-qualification.md).

## Completion contract

Qualify one immutable candidate commit on two sequential disposable clones of
the same source-clean prepared baseline. A run passes only when it records all
of these facts:

- The source image tag, OCI digest, macOS version, and build match the declared
  inputs.
- The guest starts without Homebrew, Mise, Node, Bun, or npm. Record any
  system Python and Git launchers separately.
- `./install.sh` completes from `$HOME/code/setup`. When a guest already has
  `~/.zprofile` or `~/.gitconfig`, `./install.sh` refuses with
  `DOMAIN_SETUP_INSTALL_CONFLICT`. The only stated repair for those conflicting
  regular files is rerunning `install --profile shell --backup` through `mise`.
- Nathan installs Homebrew in the guest with Homebrew's own installer before
  the desktop install. Setup does not install Homebrew, and
  `install --profile desktop` refuses with `DOMAIN_SETUP_INSTALL_TOOL_MISSING`
  until `brew` is on `PATH`.
- `install --profile desktop` completes through `mise` without a manual repair
  or retry.
- An interactive login shell selects the intended Git owner and finds Node,
  Bun, Python, Claude Code, and npm. The `$HOME/code/setup` repository does
  not yet select Mise-managed runtimes, so a run does not prove which owner
  provides each runtime. Until setup owns that route, record each runtime's
  version.
- `check --profile desktop --json` exits zero and reports `SUCCESS_UNCHANGED`
  with no drift. `status --json` exits zero with `SUCCESS_UNCHANGED` and an
  empty `result.data.unfinished` array (`status` returns `SUCCESS_UNCHANGED`
  even when unfinished operations remain).
- A second `install --profile desktop` exits zero and produces no unexpected
  replacement, backup, version, or ownership change.
- The retained receipts identify the candidate commit and tree, source archive
  digest, image digest, VM name, commands, exit codes, and final verdict.

Do not qualify an exploratory run, a resumed failed run, or a candidate that
was later rebased or merged. Rebuild the source archive and repeat both clones
after the candidate identity changes.

## Host preparation

Use an Apple Silicon Mac with enough free storage. Keep one source-clean
prepared baseline and at most one disposable qualification clone at a time.
The only allowed baseline mutation is the one-time disk expansion below. Never
install source or tools into the baseline. This keeps the run inside the guest
count described in the supporting research and makes cleanup obvious.

Install the VM host package through the repository-owned opt-in:

```bash
export HOMEBREW_DOTFILES_PROFILE=desktop
export HOMEBREW_DOTFILES_VM_HOST=1
brew bundle --file="$HOME/code/setup/config/brew/Brewfile"
tart --version
```

Pin the image by readable tag and immutable digest. Never qualify `latest`.

```bash
export SETUP_VM_IMAGE='ghcr.io/cirruslabs/macos-tahoe-vanilla:26.6.2'
export SETUP_VM_DIGEST='sha256:eeec54bfe1f076e27786c5d92b89187a05b1d109b5071eb2dcdf02d596e34640'
export SETUP_VM_BASELINE='dotfiles-macos-26.6.2-baseline'

tart clone "${SETUP_VM_IMAGE%@*}@${SETUP_VM_DIGEST}" "$SETUP_VM_BASELINE"
tart set "$SETUP_VM_BASELINE" --cpu 4 --memory 8192 --disk-size 100
```

If the tagged variable has no digest suffix, the expression above produces the
expected `name:tag@sha256:...` reference. Confirm the resolved identity in the
receipt before continuing.

## Expand the guest APFS container

The published image starts with a 50 GB guest partition map. `tart set
--disk-size 100` enlarges the virtual disk file but does not grow the APFS
container. Setup will otherwise run out of space during the desktop package
phase.

Boot the baseline into Recovery and use Screen Sharing for Recovery Terminal:

```bash
tart run --recovery --vnc-experimental --no-audio --no-clipboard \
  "$SETUP_VM_BASELINE"
```

In Recovery Terminal, inspect before changing anything:

```text
diskutil list physical
diskutil info disk0s2
diskutil info disk0s3
```

Continue only when `disk0s2` is the main APFS container, `disk0s3` is the
Recovery APFS container, and about 50 GB of free space follows it. Then run:

```text
diskutil eraseVolume free free disk0s3
diskutil apfs resizeContainer disk0s2 0
printf 'y\n' | diskutil repairDisk disk0
diskutil apfs resizeContainer disk0s2 0
diskutil list physical
diskutil apfs list
```

The first resize can absorb only the former Recovery partition. Repairing the
partition map makes the enlarged virtual disk boundary visible. The second
resize consumes the remaining free space. Require `disk0s2` to be about 99.5
GB before shutting down Recovery.

Recovery input can arrive late or one character at a time. Wake a black Screen
Sharing window with Space, reconnect if keys queue, and send each complete
command once. Prefer the piped confirmation above for `repairDisk`. Never place
the VNC credential in a repository file, receipt, or task message.

Boot normally and record a health check before cloning:

```bash
export SETUP_VM_BASELINE_EVIDENCE="$HOME/.local/state/dotfiles-vm-qualification/$SETUP_VM_BASELINE"
mkdir -p "$SETUP_VM_BASELINE_EVIDENCE"

tart run --no-graphics --no-audio --no-clipboard "$SETUP_VM_BASELINE" \
  >"$SETUP_VM_BASELINE_EVIDENCE/tart-run.log" 2>&1 &
baseline_pid=$!
printf '%s\n' "$baseline_pid" >"$SETUP_VM_BASELINE_EVIDENCE/tart-run.pid"

baseline_ip=''
for attempt in {1..60}; do
  if baseline_ip="$(tart ip "$SETUP_VM_BASELINE" 2>/dev/null)" && \
      [[ -n "$baseline_ip" ]]; then
    break
  fi
  if ! kill -0 "$baseline_pid" 2>/dev/null; then
    baseline_exit=0
    wait "$baseline_pid" || baseline_exit=$?
    printf 'baseline exited before readiness: %s\n' "$baseline_exit" >&2
    exit 1
  fi
  sleep 2
done
if [[ -z "$baseline_ip" ]]; then
  printf 'baseline IP was not ready within 120 seconds\n' >&2
  tart stop "$SETUP_VM_BASELINE"
  exit 1
fi
printf 'baseline_ip=%s\n' "$baseline_ip"
```

Set `SETUP_VM_BASELINE_SSH_TARGET` to the exact `user@address` that passed the
baseline's public-key SSH check. Record the host health and reject the baseline
before any clone when a forbidden development tool is present:

```bash
if ! ssh "$SETUP_VM_BASELINE_SSH_TARGET" /bin/bash <<'GUEST'
set -euo pipefail
sw_vers
diskutil list physical
df -h /

for tool in brew mise node bun npm; do
  tool_path="$(command -v "$tool" 2>/dev/null || true)"
  [[ -z "$tool_path" ]] || {
    printf 'contaminated baseline: %s resolves to %s\n' "$tool" "$tool_path" >&2
    exit 1
  }
  printf 'baseline_%s=absent\n' "$tool"
done

for tool in python git; do
  tool_path="$(command -v "$tool" 2>/dev/null || true)"
  printf 'baseline_%s=%s\n' "$tool" "${tool_path:-absent}"
done
GUEST
then
  tart stop "$SETUP_VM_BASELINE"
  exit 1
fi
tart stop "$SETUP_VM_BASELINE"
```

The forbidden-tool assertions keep a contaminated guest from becoming the
source for a qualification clone. Python and Git remain separate inventory
facts because the vanilla image may expose their system launchers. Do not
install source or tools into the baseline.

## Freeze the candidate source

Create one source artifact from the candidate commit in `$HOME/code/setup` on
the host. Because `setup` is private and a pristine vanilla guest has no
Command Line Tools, pass an exact prefixed Git archive through a read-only
Tart directory share instead of cloning inside the guest.

Write the archive and its SHA-256 checksum directly into
`$HOME/setup-proof-share`. Tart mounts that host folder read-only in the guest
at `/Volumes/My Shared Files/proof`. Before running `./install.sh`, use only
the archive checksum, `tar`, and `test`. Running the system `/usr/bin/git`
launcher starts the Command Line Tools installer and contaminates the clean
preflight.

```bash
export SETUP_CANDIDATE="$(git -C "$HOME/code/setup" rev-parse HEAD)"
export SETUP_TREE="$(git -C "$HOME/code/setup" rev-parse HEAD^{tree})"
export SETUP_EVIDENCE="$HOME/.local/state/dotfiles-vm-qualification/$SETUP_CANDIDATE"
export SETUP_PROOF_SHARE="$HOME/setup-proof-share"
mkdir -p "$SETUP_EVIDENCE" "$SETUP_PROOF_SHARE"

git -C "$HOME/code/setup" archive --format=tar.gz --prefix=setup/ \
  -o "$SETUP_PROOF_SHARE/setup-$SETUP_CANDIDATE.tar.gz" \
  "$SETUP_CANDIDATE"

(
  cd "$SETUP_PROOF_SHARE"
  shasum -a 256 "setup-$SETUP_CANDIDATE.tar.gz" \
    >"setup-$SETUP_CANDIDATE.tar.gz.sha256"
)
cp "$SETUP_PROOF_SHARE/setup-$SETUP_CANDIDATE.tar.gz.sha256" \
  "$SETUP_EVIDENCE/"
cat "$SETUP_PROOF_SHARE/setup-$SETUP_CANDIDATE.tar.gz.sha256"
```

## Run one disposable clone

Use a unique name for every attempt:

```bash
export SETUP_VM_RUN="dotfiles-qualification-$(date +%Y%m%d-%H%M%S)"
tart clone "$SETUP_VM_BASELINE" "$SETUP_VM_RUN"
```

Select the start path from the clone's SSH state. When the clone already accepts
the disposable public key, continue to the headless start. Otherwise put the
public key and its tiny installer in a dedicated handoff directory, then launch
the graphical bootstrap from a dedicated host terminal:

```bash
export SETUP_SSH_HANDOFF="$HOME/.local/state/dotfiles-vm-qualification/ssh-handoff"
test -f "$SETUP_SSH_HANDOFF/public-key"
test -x "$SETUP_SSH_HANDOFF/install-key"

tart run --no-audio --no-clipboard \
  --dir="qualification:$SETUP_SSH_HANDOFF:ro" \
  "$SETUP_VM_RUN"
```

Use the guest desktop to run the installer. From a second host terminal, wait
for `tart ip`, verify public-key SSH, then run:

```bash
tart stop "$SETUP_VM_RUN"
```

The next start is headless. Replace the SSH handoff share with the read-only
proof share (`--dir="proof:$SETUP_PROOF_SHARE:ro"`), and keep the receipt root
outside every share. Never share the receipt root, because it can contain the
private half of the key, VNC logs, or other private evidence.

Synthesized keyboard input into a Tart window can lose Shift-modified
characters, turn underscores into hyphens, or duplicate a long command. Keep
the desktop command short and lowercase, such as
`/volumes/*/qualification/install-key`, then verify SSH from the host. Observe
the terminal before retrying an uncertain input. Do not type a public key or a
long setup command through the virtual keyboard.

Start the clone headless with the read-only proof share mounted, retain the
Tart process evidence, and wait at most 120 seconds for an IP address:

```bash
export SETUP_VM_RUN_EVIDENCE="$SETUP_EVIDENCE/$SETUP_VM_RUN"
mkdir -p "$SETUP_VM_RUN_EVIDENCE"

tart run --no-graphics --no-audio --no-clipboard \
  --dir="proof:$SETUP_PROOF_SHARE:ro" \
  "$SETUP_VM_RUN" \
  >"$SETUP_VM_RUN_EVIDENCE/tart-run.log" 2>&1 &
run_pid=$!
printf '%s\n' "$run_pid" >"$SETUP_VM_RUN_EVIDENCE/tart-run.pid"

run_ip=''
for attempt in {1..60}; do
  if run_ip="$(tart ip "$SETUP_VM_RUN" 2>/dev/null)" && \
      [[ -n "$run_ip" ]]; then
    break
  fi
  if ! kill -0 "$run_pid" 2>/dev/null; then
    run_exit=0
    wait "$run_pid" || run_exit=$?
    printf 'clone exited before readiness: %s\n' "$run_exit" >&2
    exit 1
  fi
  sleep 2
done
if [[ -z "$run_ip" ]]; then
  printf 'clone IP was not ready within 120 seconds\n' >&2
  tart stop "$SETUP_VM_RUN"
  exit 1
fi
export SETUP_VM_IP="$run_ip"
printf 'run_ip=%s\n' "$SETUP_VM_IP"
```

Set `SETUP_VM_SSH_TARGET` to the exact `user@address` that passed the
public-key check. After every guest reboot, poll outbound GitHub connectivity
before invoking setup. A 120-second miss fails the clone:

```bash
ssh "$SETUP_VM_SSH_TARGET" /bin/bash <<'GUEST'
github_ready=false
for attempt in {1..30}; do
  if /usr/bin/curl --fail --silent --max-time 2 \
      https://github.com/robots.txt >/dev/null; then
    github_ready=true
    break
  fi
  sleep 2
done
[[ "$github_ready" == true ]] || {
  printf 'outbound GitHub connectivity was not ready within 120 seconds\n' >&2
  exit 1
}
GUEST
```

In the guest, verify the archive SHA-256 from the read-only proof share and
unpack it into `$HOME/code`:

```bash
A="/Volumes/My Shared Files/proof/setup-<sha>.tar.gz"
shasum -a 256 "$A" | grep -q "<expected-sha256>" && echo sha-ok
mkdir -p "$HOME/code"
test ! -e "$HOME/code/setup"
tar -xzf "$A" -C "$HOME/code"
ls "$HOME/code/setup" | head
```

Because the archive uses `--prefix=setup/`, extracting into `$HOME/code`
creates `$HOME/code/setup` cleanly. Do not mount the host home directory or a
live checkout into the guest.

Capture the baseline inventory before setup (`sw_vers`, `df -h /`,
`command -v brew mise bun node git`, and `xcode-select -p`). Then run
`./install.sh` in a login zsh shell from `$HOME/code/setup`:

```bash
zsh -lc 'cd "$HOME/code/setup" && ./install.sh'
```

`./install.sh` uses an existing `mise` on `PATH` when it matches the pin, and
otherwise installs the pinned `mise` into `$HOME/.local/bin`. It then installs
`bun` and repository dependencies, and runs `install --profile shell` with no
extra arguments. Because `setup` is not on `PATH` after bootstrap, put
`$HOME/.local/bin` first on `PATH`. Run later commands through
`mise exec -- bun run src/cli.ts`.

When a guest already has `~/.zprofile` or `~/.gitconfig`, `./install.sh`
refuses with exit 3 and `DOMAIN_SETUP_INSTALL_CONFLICT`. Back up those
conflicting regular files by rerunning the shell install through `mise` with
`--backup`, then continue:

```bash
zsh -lc 'export PATH="$HOME/.local/bin:$PATH" && cd "$HOME/code/setup" && mise exec -- bun run src/cli.ts install --profile shell --backup'
```

Nothing in setup installs Homebrew. Before the desktop install, Nathan installs
Homebrew in the guest with Homebrew's own installer because it prompts for the
guest admin password. Until `brew` is on `PATH`, `install --profile desktop`
refuses with `DOMAIN_SETUP_INSTALL_TOOL_MISSING`.

After Homebrew is installed, run the desktop install through `mise`:

```bash
zsh -lc 'export PATH="$HOME/.local/bin:$PATH" && cd "$HOME/code/setup" && mise exec -- bun run src/cli.ts install --profile desktop'
```

After `install --profile desktop` succeeds, run `check --profile desktop --json`,
`plan --profile desktop --json`, and `status --json`:

```bash
zsh -lc 'export PATH="$HOME/.local/bin:$PATH" && cd "$HOME/code/setup" && mise exec -- bun run src/cli.ts check --profile desktop --json'
zsh -lc 'export PATH="$HOME/.local/bin:$PATH" && cd "$HOME/code/setup" && mise exec -- bun run src/cli.ts plan --profile desktop --json'
zsh -lc 'export PATH="$HOME/.local/bin:$PATH" && cd "$HOME/code/setup" && mise exec -- bun run src/cli.ts status --json'
```

After the first setup, measure ownership inside the intended interactive login
shell from `$HOME/code/setup`:

```bash
/bin/zsh -lic '
  set -eo pipefail
  export PATH="$HOME/.local/bin:$PATH"
  cd "$HOME/code/setup"
  git_path="$(command -v git 2>/dev/null || true)"
  [[ "$git_path" == "/usr/bin/git" ]] || {
    printf "expected Git at /usr/bin/git, got %s\n" "${git_path:-unavailable}" >&2
    exit 1
  }
  claude_path="$(command -v claude 2>/dev/null || true)"
  if [[ -z "$claude_path" ]]; then
    claude_path="$HOME/.local/bin/claude"
  fi
  [[ -x "$claude_path" ]] || {
    printf "expected an executable Claude Code at PATH or %s\n" "$HOME/.local/bin/claude" >&2
    exit 1
  }
  command -v node bun python npm >/dev/null
  printf "git_path=%s\nclaude_path=%s\n" "$git_path" "$claude_path"
  git --version
  "$claude_path" --version
  node --version
  bun --version
  python --version
  npm --version
  mise exec -- bun run src/cli.ts check --profile desktop --json
  status_json="$(mise exec -- bun run src/cli.ts status --json)"
  printf "%s\n" "$status_json"
  printf "%s\n" "$status_json" | jq -e ".result.data.unfinished | length == 0" >/dev/null
'
```

`set -eo pipefail` stops the block on any missing tool or nonzero exit,
including exit 3 with `DOMAIN_SETUP_CHECK_DRIFT` from `check`. `status --json`
returns exit zero and `SUCCESS_UNCHANGED` even when unfinished operations
remain, so the block also requires `result.data.unfinished` to be empty. Any
nonzero exit, `DOMAIN_SETUP_CHECK_DRIFT`, or non-empty `result.data.unfinished`
fails the check.

A bare SSH command does not load the same startup files and can select Homebrew
fallback runtimes. Record that non-interactive state if useful, but do not use
it as the user-shell ownership verdict. Also avoid assigning to lowercase
`path` in zsh because it is tied to the `PATH` array and can erase command
lookup.

Before the second install, snapshot the managed symlink targets, tool versions,
and any backup directories. Run `install --profile desktop` a second time,
retain its log and exit code, and compare the snapshot:

```bash
zsh -lc 'export PATH="$HOME/.local/bin:$PATH" && cd "$HOME/code/setup" && mise exec -- bun run src/cli.ts install --profile desktop'
```

Expected package-manager refresh output is not configuration drift. Unexpected
link replacement, new backup data, owner changes, version changes, or a nonzero
exit fails the run.

Copy all receipts to the host before stopping the VM. Remove secrets, tokens,
passwords, and VNC URLs from retained output.

## Repeat and close

Stop and delete the named disposable clone after its receipts are safely on the
host:

```bash
tart stop "$SETUP_VM_RUN"
tart delete "$SETUP_VM_RUN"
```

Create a second clone from the same prepared baseline and repeat the complete
journey with the same candidate archive. Do not reuse the first clone or repair
a failed run in place. A failure creates diagnostic evidence. It does not count
as a passing qualification.

After both runs pass:

1. Record a per-run manifest and verdict plus one summary that binds both runs
   to the candidate commit, tree, and archive SHA-256.
2. Obtain an independent review of the commands, retained receipts, and
   verdict.
3. Run the repository's required Fallow, Biome, typecheck, and relevant setup
   tests against the final candidate.
4. Update the reproducible Mac project proof with receipt paths and remaining
   physical-Mac gaps.
5. Delete the disposable clone and remove `$SETUP_PROOF_SHARE`. Retain or
   remove the prepared baseline through an explicit storage decision.

Do not record the candidate as qualified until both clean clones pass against
the final commit. A same-machine retry, a resumed setup, or a clean run against
an earlier commit is diagnostic evidence only.
