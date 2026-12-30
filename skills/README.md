# Embedded Skills

`repos/cli/skills/` is the repository-level discovery entrypoint for Hagi CLI skills.
Use this directory when you need the canonical agent-facing contract for the built-in `hagi` command.

## Built-in first usage

Treat the built-in `hagi` as the default execution path. The HagiCode server ships it in its package, built from this repository with the server's version; in an agent session `HAGI_CLI_PATH` is its full path and its directory is first on `PATH`:

```bash
hagi --help
hagi proposal list --json
```

From a source checkout, `repos/cli/dev-bin/hagi` runs the same commands from source. Nothing is published to npm.

Repository-local commands under `repos/cli` are maintainer workflows only.

## Available skill packages

- [`hagi/SKILL.md`](hagi/SKILL.md) - canonical Hagi CLI skill entrypoint
- [`hagi/agents/openai.yaml`](hagi/agents/openai.yaml) - agent display and invocation metadata
- [`hagi/references/cli-usage.md`](hagi/references/cli-usage.md) - built-in `hagi` usage and runtime flags
- [`hagi/references/session-data.md`](hagi/references/session-data.md) - inside a HagiCode session: read-only data commands and the actions that need an explicit request
- [`hagi/references/project-files.md`](hagi/references/project-files.md) - `hagi monospecs` and `hagi project-file`: editing `monospecs.yaml` and `project.yaml` directly, with validation
- [`hagi/references/skills-and-kits.md`](hagi/references/skills-and-kits.md) - creating your own skill or Skill Kit: where each kind lives, `hagi skills` commands, status, binding and pictures
- [`hagi/references/cadence.md`](hagi/references/cadence.md) - `hagi cadence` (节律): definitions, triggers, the firing log and the decider `fire` call
- [`hagi/references/proposal-flow.md`](hagi/references/proposal-flow.md) - explicit proposal lifecycle guidance
- [`hagi/references/openspec-workflow.md`](hagi/references/openspec-workflow.md) - the OpenSpec stage each proposal command starts and how to follow a run
- [`hagi/references/resource-lock.md`](hagi/references/resource-lock.md) - the shared resource lock: owner, exit codes, the watcher protocol and requisition rules
- [`hagi/references/super-commit.md`](hagi/references/super-commit.md) - Super Commit through the CLI: prompt-id start, options, result and explicit-request rule
- [`hagi/references/local-development.md`](hagi/references/local-development.md) - maintainer-only source-tree workflows
- [`hagi/references/validation.md`](hagi/references/validation.md) - post-change validation steps

## Canonical writable source

Update `repos/cli/skills/**` when the Hagi CLI skill contract changes.

## Built-in copy

The server also ships this folder as its built-in skill `hagi`. The copy lives in `repos/built-in-skills/content/hagi/` and is an exact byte copy of `repos/cli/skills/hagi/`. Edit this folder only; the built-in copy follows by itself.

Hooks in `.githooks/` run after a commit (`post-commit`, which also covers amend and cherry-pick), a merge or pull (`post-merge`) and a rebase (`post-rewrite`) that touches `skills/hagi/`. They call `python3 ../built-in-skills/scripts/built_in_skills.py sync-hagi` (through `uv run --no-project --with pyyaml python` when `python3` has no PyYAML and `uv` is installed), which copies the committed `skills/hagi/` into `content/hagi/`, sets the `hagi` lock entry's `ref` to the new commit and its `contentHash`, and runs `verify`. It changes the working tree of `repos/built-in-skills` but does not commit there. Enable it once per clone with `pnpm run hooks:install` (sets `core.hooksPath` to `.githooks`). Skip it with `HAGI_SKIP_BUILT_IN_SYNC=1`; point it at another checkout with `HAGI_BUILT_IN_SKILLS_DIR`. A sync may run twice during one rebase; it is idempotent. The hooks do not run on a fresh clone until `pnpm run hooks:install`; run `sync-hagi` by hand until then. A pull that fast-forwards onto a skill change made by someone else syncs your local `repos/built-in-skills` copy, but only the changes you commit there are shared.

## Skill installation and discovery

If an agent runtime or skill loader needs the Hagi skill source, point it at `repos/cli/skills/hagi/`.
Start discovery from this README, then open `repos/cli/skills/hagi/SKILL.md`.

## Maintainer note

When you are editing the CLI itself, use the maintainer-only workflows in `hagi/references/local-development.md`.
For normal usage and automation, use the built-in `hagi`.
