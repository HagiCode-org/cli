# HagiCode CLI

[![Node.js](https://img.shields.io/badge/node-%3E%3D24.0.0-339933?logo=node.js&logoColor=white)](https://nodejs.org/)

The HagiCode CLI provides the `hagi` command, built into the HagiCode server package and versioned with the server. It lets you drive a HagiCode backend from a terminal, scripts, or an AI agent without opening the app. Manage projects, proposals (generate, execute, archive, and send), local Sagas, vaults and their files, chat sessions, HagiTasks, and built-in and Self Evolution skills (local list, enable and disable). Every command supports a shared `--json` output for scripting, and an embedded Hagi skill under [`skills/`](skills/) guides agent workflows.

## Telemetry

Off by default. Set `HAGI_OTLP_ENDPOINT` to an OTLP/HTTP base URL (for OpenObserve, `http://<host>:5080/api/<org>`) and `HAGI_OTLP_HEADERS` (`name=value,name=value`) to send one span per command with the command path, exit code and duration. Arguments, output and error text are not sent. Backend calls then carry `traceparent`, so their server spans join the command's trace. An unreachable collector delays exit by at most 1.5 seconds.

## Requirements

- Node.js 24 or newer. The minimum is one constant (`src/runtime/node-version.ts`) that also sets `engines.node` and the build target. On an older Node the CLI prints the detected and required versions and exits with code `37` before any command runs. The single-file check (`pnpm run verify:single`) passes on Node.js 24 and 26, the two majors checked here; older majors are not supported.
- Access to a HagiCode backend API for backend-selected commands; Saga commands with `--path` work locally without one, except `saga session create`, which needs the backend to find the registered project

## Installation

The HagiCode server ships `hagi`. Its package carries a single-file `bin/hagi` (`bin/hagi.cmd` on Windows) that is built from this repository together with the server, so it always has the server's version. Inside a HagiCode agent session the server reports it as `HAGI_CLI_PATH` (its directory is `HAGI_CLI_DIR`, already first on `PATH`). This repository does not publish to npm or attach release files: `@hagicode/cli` versions already on npm are not updated, so do not rely on them.

### Built-in (server package)

```bash
<package-root>/bin/hagi --help
```

### From this repository (source checkout, Local 0)

```bash
pnpm install
./dev-bin/hagi --help    # runs src/cli.ts with tsx, no build; a server run from source finds it as HAGI_CLI_PATH
pnpm run build:single    # one self-contained file: dist-single/hagi
```

## Quick Start

The examples below use `hagi ...` with the built-in `hagi` on your `PATH` (inside a HagiCode session the server puts it there; otherwise use `<package-root>/bin/hagi` or `./dev-bin/hagi`).

```bash
hagi --help
hagi project list --json
hagi proposal list --json
hagi vault list --json
hagi chat list --json
hagi hagitask list
hagi hagitask create --title "Auto commit" --project-id <project-id> --prompt-id auto-compose-commit.en-US
```

## Batches

`hagi data` writes and key lookups, the `hagi backlog` item and milestone writes and the `hagi cadence` task and trigger writes take `--batch <file>` (`-` reads stdin): up to 1000 entries, a JSON array or one JSON per line, sent as one backend call, all or nothing. The session cleanup commands take `--batch` too, with a result for each entry (see [Session Commands](#session-commands)). So do `hero create|update|delete` and `hero model create|update|delete`; the server reads what a write needs, and `hero delete --batch` needs `--yes`. The `skills local|base|kit` writes and `hero skills train|untrain|reset` take `--batch` in the same way, with a result for each entry, and so do `skills preset enable|disable|uninstall` and `hagitask source add|enable|disable|remove`, and `loop create|enable|disable|wake|sleep|run|archive|resolve-decision` (see [Loop commands](#loop-commands)).

```bash
printf '%s\n' '{"title":"First"}' '{"title":"Second"}' | hagi backlog item create --type task --batch -
```

## Embedded Skills

If you are integrating Hagi CLI into an agent workflow, start from the embedded skill package in this repository:

- [`skills/README.md`](skills/README.md) - repository-level discovery entrypoint
- [`skills/hagi/SKILL.md`](skills/hagi/SKILL.md) - canonical Hagi skill contract
- [`skills/hagi/references/`](skills/hagi/references/) - focused package usage, session data, proposal flow, maintainer, and validation guidance

The same folder is also shipped as the HagiCode server's built-in skill `hagi`, so an agent running inside a HagiCode session can answer questions about the user's own projects, proposals, sessions, vaults and plans without setup. Edit `skills/hagi/` here; the built-in copy is recopied from it.

## Shared Runtime Flags

Every command family supports the same global runtime flags:

- `--base-url <url>`
- `--token <token>`
- `--lang <lang>`
- `--json`

Example:

```bash
hagi --base-url https://api.example.com --token "$HAGI_TOKEN" project list --json
```

## Saga Commands

Each Saga command requires exactly one project selector: `--path <directory>` or `--project-id <id>`. Missing, empty,
or conflicting selectors exit with code `2`. `--path` is resolved on the CLI host, relative to the current directory,
and does not read backend configuration or contact the backend; backend flags do not change local behavior. The one
exception is `saga session create`, which looks up the registered project through the backend (see below). Quote paths
that contain spaces.

```bash
hagi saga init --path "./My Project"
hagi saga method run --json
hagi saga new demo --path "./My Project" --json
hagi saga list --path "./My Project"
hagi saga status demo --project-id <project-id> --json
hagi saga items demo --path "./My Project" --json
hagi saga claim demo --path "./My Project" --session orchestrator-1 --json
hagi saga mark demo --path "./My Project" --session orchestrator-1 --json
hagi saga check demo --path "./My Project" --phase run --json
hagi saga tick demo T1 --path "./My Project" --token "$SAGA_EXECUTION_TOKEN" --json
```

`mark --session <id>` (or `HAGI_SESSION_ID`) marks a planning session as the Saga master: it adds the same `saga.id` and
`saga.role=master` pair that `claim` writes, takes no execution token and no ownership, and changes no Saga file. A failed mark
exits `1` with one reason line. See the [Saga command reference](skills/hagi/references/saga.md#marking-a-planning-session).

Write and check commands (`claim`, `assert-owner`, `release`, `freeze`, `check`, `tick`, `block`, `set-status`, `amend`,
`archive`) run in the CLI itself. The CLI installs only the ignore rule and reads the six method prompts from its own package with `hagi saga method <name>`; there is no standalone Saga tool and no project-local copy of the methods. Mutating commands read the execution token
from `--token` or `SAGA_EXECUTION_TOKEN`; with `--project-id`, `--token` is rejected because it is the backend token, so use
`SAGA_EXECUTION_TOKEN` there. Exit code `0` means success, `1` a refusal or failed check, and `2` a usage error.

`saga session create --saga <id> --path <root> --title <title> --role implementation|verification --master <session-id> [--item <id>] [--hero <name-or-id>]`
creates one Worker chat session and records it in `runtime/sessions.md`. `--hero` binds the Worker to a Hero by name or ID (a GUID is an ID); the Hero is not written to the metadata or the record, and the human result and `--json` show it as `chatHero` when the backend returns one. Unlike the other Saga commands it calls the
backend even with `--path`: the registered project whose real path matches `<root>` supplies the project ID, and no match
or several matches is a refusal. The execution token comes only from `SAGA_EXECUTION_TOKEN`; `--token` is refused with
either selector. The session carries `saga.*` metadata. The command sends no message and does not archive the session.
See the [Saga command reference](skills/hagi/references/saga.md#worker-sessions) for the options, metadata keys and exit codes.

`saga session list <saga-id>` reads the Worker records of a Saga without a token. `saga log append <saga-id> --message <text>` appends one line to `runtime/orchestrator-log.md` under the execution token. Both are described in the [run records](skills/hagi/references/saga.md#run-records) section.

With `--project-id`, the CLI uses the normal base URL, token, and language settings to resolve the project through the
backend. The returned project path must exist on the machine running the CLI; it is not a remote filesystem path.

`saga init` installs only the runtime ignore rule in `.hagicode/sagas/.gitignore`, merged additively, and creates no
`prompts/` directory. Existing project-local `prompts/` files are left untouched and are no longer read. `saga method <name>`
prints a published method (`goal`, `research`, `acceptance`, `plan`, `run`, `amend`) from the installed package, verified
against its manifest, with `--json` returning `{ name, sha256, content }`. `freeze` records the method digests in
`contract.lock`, and `check --phase run --json` reports method drift as a notice that never fails the check. Initialization
refuses redirected or unsafe targets and leaves identical resources untouched on repeat runs. See the
[Saga command reference](skills/hagi/references/saga.md) for outcomes, safety behavior, and JSON details.

For offline use, the built-in `hagi` needs no download: `saga ... --path` itself does not use a backend, except `saga session create`, which does.

## Connection Setup

Every backend operation resolves the base URL on each invocation, in this order:

1. `--base-url <url>` flag
2. `HAGI_API_BASE_URL` environment variable
3. `baseUrl` in the local config file: `$XDG_CONFIG_HOME/hagi/config.json`, or `~/.config/hagi/config.json` when `XDG_CONFIG_HOME` is unset

```json
{
  "baseUrl": "https://hagicode.example.com",
  "steer": false
}
```

If none of the three is set, a backend operation exits with code `2` and sends no backend request. Saga commands using
`--path` bypass this resolution and do not read backend configuration, except `saga session create`, which resolves its project through the backend. The `steer` key is the default for `hagi chat send`,
`hagi proposal send`, and `hagi hagitask send` (see [Steer](#steer-send-option)); it must be `true` or `false`.

Operation commands send requests without a credential by default. Pass `--token` (or set `HAGI_API_TOKEN`) only when your backend requires one.

When the backend cannot be reached, the CLI names the base URL and exits with code `60`. A backend failure is reported differently: it prints the HTTP-equivalent status of the gRPC status and the backend error message, and exits with a status-mapped code.

```text
$ hagi --base-url http://127.0.0.1:1 project list
Cannot reach HagiCode backend at http://127.0.0.1:1. Check that the backend is running and the base URL is correct.

$ echo $?
60
```

## Command Overview

```text
hagi
|-- monospecs  show | validate | init | add | remove | set | config | reorder | activity   (local file, no backend)
|-- project-file  show | validate | set   (local file, no backend)
|-- prompts   index [--check]   (local file, no backend)
|-- project   list | repositories | create | update | delete | create-demo | validate-path | validate-branch | scan-repos | vaults | repository get | manifest set | git-watch | openspec | openspec-history overview|changes|change-files|specs|doc | paths | standard-words get|manage|save | prompt files|library|save|delete|collections|sync|global|refresh-images
|   `-- monospecs show | init | set | validate | reload | clone | remove-checkout
|-- proposal  list | create | optimize-description | validate | generate | annotate | execute | archive | status | complete | send | get | messages | answer | rename | unlinked list|file|import|count | cancel | queue status|cancel-pending|cancel-scheduled|steer | process tree|terminate | workspace files|diff|open|openspec | switch-agent
|-- saga      init | new | list | status | items | mark | claim | assert-owner | release | freeze | check | tick | block | set-status | amend | archive | remote list|summary|file
|-- vault     list | create | update | delete
|   `-- files list | preview
|-- chat      list | get | messages | create | rename | archive | delete | send | answer | cancel | queue status|cancel-pending|cancel-scheduled|steer | process tree|terminate | workspace files|diff|open | switch-agent | cession-id
|-- session   continuation | telemetry get|list|export | unread | read | portrait   (any chat, proposal or HagiTask session)
|-- hagitask  list | catalog | check | schema | create | delete | send | get | messages | answer | cancel | queue status|cancel-pending|cancel-scheduled|steer | process tree|terminate | workspace files|diff|open | switch-agent | source list|add|enable|disable|remove|refresh|reorder | gallery index|get|install|upgrade
|-- cadence   trigger list|get|create|update|delete|enable|disable|bind|unbind|bindings|run | task list|get|create|update|delete|run | firing list|confirm|cancel | fire | schedule
|-- quota     overview | command send|preview|end|template | policy set|set-agent | records | waits
|-- loop      list | templates | get | rounds | create | convert | ledger set | settings | resolve-decision | note | enable | disable | stop | run | archive | pause-all
|-- skills    local list | enable | disable | detail | check
|   |-- base  list | add | remove | rescan | exclude | rules | enable | disable
|   |-- kit   list | get | create | rename | delete | loads-for-every-hero | skills | base-skills list | set | add | remove | files list | get | set | remove | evolution get | set
|   `-- preset list | install | enable | disable | uninstall | refresh | gallery-install
|-- agent     lock acquire | status | renew | heartbeat | release | requisition | list
|   |-- event   types | subscribe | list | unsubscribe | emit | show
|   `-- resource list | show | history | report | register | run | acquire | release
|-- commit    plan | apply | auto
|-- git       config get|set | status | changed-files | branch | remotes | stage | unstage | commit | push | pull | rebase
|-- magpie    config get|save | test | status | catalog | refresh
|-- config    frontend get|set|reset-notifications | phrases get|set | favorite list|get|create|update|delete | quick-action list|run | docs index|provider | voice-reminders | chat-profile | images list|get|delete | hagi-input | repository-selection list|record|import
|-- system    info | container | deployment | version | release-notes | promotes | cli-metadata | planning-directions list|get|set | time | diagnostics counters|concurrency|limit|overclock|dlc-get|dlc-set | app db-info|images|image-files|image-detail|image-delete|image-delete-bulk|messages|message-files|message-detail|message-validate|message-delete|saves|activate-save|clean-archived|reset
|-- hero      list | get | equipment list | create | batch-create | update | clone | delete | skills list | train | untrain | reset | dashboard | cli enable|disable|clear-icon | model create|update|sync|delete | emergency get|set | default get|set | achievements daily|global|points|ingest | template agent-manifest|agent-types|agent|character-manifest|character | avatar catalog|list|portrait|delete|reorder|rotation|apply-rotation|plugin-enable
|   `-- scenario list | selectable | save | favorite list|get|create|rename|update|delete|apply
|-- activity    list [--limit] [--actor user|agent] [--action] [--session-id] [--since]
|-- backlog     brief | list | milestone list | create | update | set-status | archive | unarchive | item show | by-ref | create | update | rank | set-status | assign | claim | close | reopen | archive | unarchive | link | unlink | adopt | hand-to-agent | settings show | update | feed | check
`-- usage     limits [--provider] [--wait-until-above <percent> --max-wait <seconds> --jitter-seconds <seconds>] | history | hourly | rates | battle-report | timeline | timeline-samples
```

The `send` commands of `chat`, `proposal`, and `hagitask` also take `--steer` and `--no-steer`, and `HAGI_SEND_STEER` sets the default. See [Steer](#steer-send-option).

## Example Setup

The examples in the family sections run in order against a local backend. They assume:

- the backend listens on `http://127.0.0.1:35167`
- `hagi` is on `PATH`
- `json_field` reads one field from `--json` output

```bash
export HAGI_API_BASE_URL=http://127.0.0.1:35167
json_field() { node -pe "JSON.parse(require('node:fs').readFileSync(0, 'utf8'))$1"; }

mkdir -p /tmp/cli-examples/repos/cli
PROJECT_ID=$(hagi project create --name "CLI Examples" --path /tmp/cli-examples --json | json_field '.project.id')
```

## Project Commands

List projects through the aggregation endpoint:

```bash
hagi project list
hagi project list --json
```

List the repositories of one project. The read-only command prints each repository's name, path relative to the project root, display name, type and branch. These paths are the values a proposal's repository scope names:

```bash
hagi project repositories --id "$PROJECT_ID"
hagi project repositories --id "$PROJECT_ID" --json
```

Read one repository with its `.hagicode/project.yaml` manifest, and change that manifest. An empty `--repository` selects the project's own repository. `manifest set` keeps the name, icon and Skill Kits you do not mention; `--skill-kit <id[:key=value,...]>` (repeatable) replaces the whole Skill Kit list, and `--no-skill-kits`, `--remove-name` and `--remove-icon` remove entries:

```bash
hagi project repository get --id "$PROJECT_ID" --repository repos/web
hagi project repository manifest set --id "$PROJECT_ID" --repository repos/web --name "Web app"
hagi project repository manifest set --id "$PROJECT_ID" --repository repos/web --skill-kit hagicode-extend:workflow=local-hub-source
```

Read the OpenSpec history of a project: its sources (the project root and any checked-out child repository with its own `openspec` folder), active and archived changes, main specs and their Markdown documents. This is separate from `project openspec`, which lists the current changes of a project by id or path. `--source` takes a source id or its display name and is needed only when the project has several sources. `change-files` also shows the change's artifacts (status and what each still waits for) and its task progress; its `--json` output is `{ files, artifacts, artifactSource, taskProgress? }`. `doc` prints the stored text; `--scope` is `active-change`, `archived-change` or `main-spec`, `--path` names the file inside a change folder, and a missing file exits with `24`:

```bash
hagi project openspec-history overview --id "$PROJECT_ID"
hagi project openspec-history changes --id "$PROJECT_ID" --status archived --query kit --page-size 20
hagi project openspec-history change-files --id "$PROJECT_ID" --change add-thing
hagi project openspec-history specs --id "$PROJECT_ID" --source web
hagi project openspec-history doc --id "$PROJECT_ID" --scope active-change --name add-thing --path design.md
hagi project openspec-history doc --id "$PROJECT_ID" --scope main-spec --name cli
```

Create a project. The backend creates the directory if it does not exist. The new id is read from `project.id`:

```bash
DEMO_PROJECT_ID=$(hagi project create \
  --name "CLI Demo" \
  --path /tmp/cli-demo \
  --description "Automation sandbox" \
  --json | json_field '.project.id')
```

Update only part of a project record. The CLI resolves current project data first so omitted fields are preserved:

```bash
hagi project update --id "$DEMO_PROJECT_ID" --description "Updated description"
hagi project update --id "$DEMO_PROJECT_ID" --name "CLI Demo renamed"
```

Delete the demo project:

```bash
hagi project delete --id "$DEMO_PROJECT_ID"
```

## Local File Commands: `monospecs`, `project-file` and `prompts`

`hagi monospecs` edits `.hagicode/monospecs.yaml` and `hagi project-file` edits a repository's `.hagicode/project.yaml` **directly on disk**. `hagi prompts index` rebuilds the checksums in `.hagicode/prompts/index.yaml` the same way. They never contact the backend, need no base URL and work offline. Every write loads the file, changes only what you name (other keys, comments, key order and quoting stay byte for byte), validates the whole result, and writes through a temporary file. An invalid result writes nothing and exits `30` with every error. `--dry-run` validates and shows the result without writing; `--json` prints JSON.

`--root <directory>` selects the project root. `monospecs` defaults to the nearest parent of the current directory that holds `.hagicode/monospecs.yaml`; `project-file` defaults to the current directory only, because each repository has its own `project.yaml`.

| Command | Purpose |
| --- | --- |
| `monospecs show` | Version, `commit_when_archive`, every repository with its effective clone URL (after `monospecs.local.yaml`), and the findings. |
| `monospecs validate` | Validate. Exits `30` on an error; warnings (an unknown workflow name, a LAN URL, a missing `displayName`) do not fail. |
| `monospecs init` | Create the file with no repositories. An existing valid file is left unchanged. |
| `monospecs add <url...>` | Add repositories as `repos/<name>`, in the order given. `--path`, `--display-name`, `--code` and `--icon` for a single URL; `--workflow <form>`; `--collapse-to-more`; repeatable `--tag`; `--github-visibility`, `--github-description`, `--github-homepage` and repeatable `--github-topic` write `metadata.github`. Nothing is cloned. |
| `monospecs remove <path>` | Remove an entry. The checkout on disk is untouched. |
| `monospecs set <path>` | Change one entry: `--url`, `--display-name`, `--code`, `--icon`, `--tag` / `--clear-tags`, `--workflow <form>` / `--clear-workflow`, `--collapse-to-more <true\|false>`, `--optional <true\|false>`, and the same `--github-*` options (`public` always follows `--github-visibility`). |
| `monospecs config` | `--version`, `--commit-when-archive <true\|false>`. |
| `monospecs reorder <path...>` | Move the listed repositories to the front, in that order; the rest keep their relative order. |
| `monospecs activity` | Read-only Git activity of cloned repositories: last commit, commits in 30 days, uncommitted files, unpushed commits. It never fetches. |
| `project-file show` | The `name`, `icon` and `skillKits` the server would use. |
| `project-file validate` | Exits `30` when a value is unusable; the server drops such a value without a message. A missing file is valid. |
| `project-file set` | `--name` / `--clear-name`, `--icon <path>` / `--clear-icon`, `--skill-kit <id>` (replace the list), `--add-skill-kit`, `--remove-skill-kit`, `--clear-skill-kits`, `--kit-setting <kit:key=value>` (one setting of a declared Kit, such as `hagicode-extend:workflow=local-hub-source`; an empty value removes it). Creates the file when it is missing. |
| `prompts index` | Rebuild each `prompts:` entry of `.hagicode/prompts/index.yaml` from its file: `size`, `sha256` and `version` (kept as written in the prompt's frontmatter). The index holds no timestamps, so a rebuild removes any `updatedAt` and `modifiedAt` lines (Git history has those times). Only changed values are rewritten; comments and every other line stay as they are. A listed file that is missing fails with nothing written. `--check` writes nothing and exits `30` when an entry no longer matches its file. Run from anywhere inside a project that has the index; `--root <directory>` selects it. |

Rules the commands enforce, taken from the backend's own readers:

- `monospecs.yaml`: `version` and `repositories` are required; every entry needs a unique `path` and a unique `url`. A path is relative, at most 256 characters, has no shell metacharacters and stays inside the project root. `metadata.workflow` must be one of `local-hub-source`, `local-hub-source-2way`, `local-hub-source-fork`, `public-source`, `readonly-clone`, `own-branch`, `nested`, `unmanaged`. `add` and `set --url` refuse a LAN or mirror URL; put a mirror in `.hagicode/monospecs.local.yaml` (`urlPrefixRewrite`), which these commands only read.
- `project.yaml`: at most 64 KiB; `name` at most 200 characters without control characters; `icon` an existing `.avif`, `.png`, `.webp` or `.svg` file of at most 10 MiB inside the repository (a link that leaves it is refused); `skillKits` at most 20 Kit ids, each at most 128 characters without whitespace, unique without regard to case. Whether a Kit id exists is not checked; an id that matches no Kit has no effect.

```bash
hagi monospecs show --json
hagi monospecs add https://github.com/example/api.git --workflow local-hub-source --tag backend
hagi monospecs set repos/api --collapse-to-more true
hagi monospecs reorder repos/web repos/api --dry-run
hagi project-file set --root repos/api --add-skill-kit backend-design
hagi project-file validate --root repos/api
```

Exit codes: `2` usage error (nothing written), `30` invalid file or refused change (nothing written). Cloning and checkout removal still go through the backend: see `project monospecs` below.

## MonoSpecs Commands (backend)

`project monospecs` manages a project's MonoSpecs configuration (`monospecs.yaml`) and the local checkouts of its repositories. The CLI only sends requests: the backend reads and writes the files and runs Git on its own host, so `--base-url` may point at a remote backend.

| Command | Purpose |
| --- | --- |
| `show --id <id>` | Print the version, repo directory, config path, commit-when-archive flag and one row per repository with its local Git state. OpenSpec notices from the backend (code and path) follow when there are any. `--yaml` adds the YAML preview. |
| `init --id <id>` | Initialize the configuration. An initialized project returns its existing document. |
| `set --id <id>` | Change metadata or repositories. Options: `--version`, `--repo-directory`, `--commit-when-archive <true\|false>`, repeatable `--add-repository <path>` and `--remove-repository <path>`, and `--clone`. `--url`, `--name`, `--display-name` and `--type` apply to a single `--add-repository`. |
| `validate --id <id>` | Validate the configuration. Exits `30` and still prints every error when it is invalid. |
| `reload --id <id>` | Reread `monospecs.yaml` on the backend host and refresh the Git state. |
| `clone --id <id>` | Clone configured repositories that are missing. Repeatable `--path <path>` selects repositories; `--include-optional` adds optional ones when no `--path` is given. |
| `remove-checkout --id <id> --path <path>` | Delete the local checkout of one configured repository. `--force` allows a checkout with uncommitted changes, unpushed commits or no upstream branch. |

```bash
hagi project monospecs show --id "$PROJECT_ID"
hagi project monospecs set --id "$PROJECT_ID" --commit-when-archive true
hagi project monospecs set --id "$PROJECT_ID" --add-repository repos/api --url https://github.com/example/api.git --clone
hagi project monospecs set --id "$PROJECT_ID" --remove-repository repos/api
hagi project monospecs validate --id "$PROJECT_ID" --json
hagi project monospecs clone --id "$PROJECT_ID" --path repos/web
hagi project monospecs remove-checkout --id "$PROJECT_ID" --path repos/web
```

Safety rules:

- `set` reads the current document, applies only the options given and saves the complete document. Local Git state (branch, sync state and similar) is never written back; `code` and `metadata` are kept.
- `set` rejects a duplicate `--add-repository`, a `--remove-repository` that is not configured, and companion options with more than one addition, before anything is saved. With `--clone`, the configuration is saved first; a failed clone leaves it saved and exits `30`.
- `clone` and `remove-checkout` act only on repositories listed in the configuration. The backend confines paths to the project root and clones only over `https`, `http`, `ssh` and `git`, so a `file://` URL or a plain path is reported as `failed`.
- `remove-checkout` refuses a checkout with uncommitted changes, unpushed commits or no upstream unless `--force` is given, and it never removes a path that is not a standalone repository root. It deletes a directory on the backend host and leaves `monospecs.yaml` unchanged.

Exit codes for these commands: `2` usage error (no request was sent), `20` backend validation error (every field error is listed), `24` project not found, `29` another clone or removal is running or a checkout is blocked, `30` invalid configuration or a failed clone.

## Proposal Commands

List proposal sessions for the example project:

```bash
hagi proposal list --project-id "$PROJECT_ID"
hagi proposal list --include-archived --json
```

Every proposal names its writable repositories and its read-only repositories. Take the paths from `hagi project repositories --id "$PROJECT_ID" --json`, and begin the chief complaint with a `Repository scope` section: a `Writable repositories:` list and a `Read-only repositories:` list, one `- <path>` entry per line, with `- none` for an empty list. The scope is a text convention in the chief complaint; `proposal create` has no scope flags. The format and a worked example are in [`skills/hagi/references/proposal-flow.md`](skills/hagi/references/proposal-flow.md#repository-scope).

Create a proposal session only. The new id is read from `session.sessionId`:

```bash
PROPOSAL_ID=$(hagi proposal create \
  --project-id "$PROJECT_ID" \
  --chief-complaint "Repository scope
Writable repositories:
- repos/cli
Read-only repositories:
- none

Add CLI completion for session workflows" \
  --default-title \
  --json | json_field '.session.sessionId')
```

Update status and send a follow-up message:

```bash
hagi proposal status --session-id "$PROPOSAL_ID" --status Reviewing
hagi proposal send --session-id "$PROPOSAL_ID" --content "Please continue"
```

Steer the message into the running turn, from the environment, or with a normal send that overrides the environment:

```bash
hagi proposal send --session-id "$PROPOSAL_ID" --content "Please continue" --steer
HAGI_SEND_STEER=1 hagi proposal send --session-id "$PROPOSAL_ID" --content "Please continue"
hagi proposal send --session-id "$PROPOSAL_ID" --content "Please continue" --no-steer
```

The next steps are AI lifecycle actions and need a backend with an AI executor. `optimize-description` writes the optimized title, description, and proposal name to the session in one backend step, and `generate` needs that name. Without the AI executor, or before the name exists, the backend answers with a 400 that names the missing state:

```bash
hagi proposal optimize-description --session-id "$PROPOSAL_ID" --description "Add CLI completion for session workflows" --default-title
hagi proposal generate --session-id "$PROPOSAL_ID" --proposal-content-language en-US --enable-explore-mode

cat > annotations.json <<'EOF'
{"globalPrompt":"Split the task into smaller steps before planning again."}
EOF
hagi proposal annotate --session-id "$PROPOSAL_ID" --input annotations.json
cat annotations.json | hagi proposal annotate --session-id "$PROPOSAL_ID" --input - --json

hagi proposal execute --session-id "$PROPOSAL_ID"
hagi proposal complete --session-id "$PROPOSAL_ID"
hagi proposal archive --session-id "$PROPOSAL_ID"
```

### Follow a Run

`proposal get` reads one session. With `--wait` it polls until the status settles, so the next lifecycle command runs at the right time. `proposal messages` reads the session's messages, newest first.

```bash
hagi proposal get --session-id "$PROPOSAL_ID" --wait --json
hagi proposal messages --session-id "$PROPOSAL_ID" --last 1 --json
```

The options are the same as `hagitask get`. WaitingForReply counts as settled, because a person must answer. Which stage each command starts is in [references/openspec-workflow.md](skills/hagi/references/openspec-workflow.md).

### Explicit Lifecycle Sequence

The CLI keeps proposal lifecycle actions explicit and non-interactive. Each command maps to one backend action:

1. `hagi proposal list`
2. `hagi proposal create`
3. `hagi proposal optimize-description --session-id <session-id> --description <text>` (sets the title, description, and proposal name)
4. `hagi proposal generate --session-id <session-id> --proposal-content-language <language>` (optionally `--enable-explore-mode`)
5. `hagi proposal annotate --session-id <session-id> --input <file>` (optional review loop; the input is one proposal-wide `globalPrompt`, see below)
6. `hagi proposal execute --session-id <session-id>`
7. `hagi proposal complete --session-id <session-id>`
8. `hagi proposal archive --session-id <session-id>`

The CLI may suggest a next command, but it never chains later lifecycle APIs automatically.

Each command maps to one backend action. The CLI may suggest a next command, but it never chains later lifecycle APIs automatically.

`proposal create` takes the same `--metadata` and `--metadata-json` options as `chat create`, with the same rules and limits; see [Session Metadata](#session-metadata). A master marker and worker markers, for example:

```bash
MASTER_ID=$(hagi chat create --title "Batch master" --project-id "$PROJECT_ID" --metadata role=master --metadata batch=2026-11-07 --json | json_field '.session.sessionId')
hagi proposal create --project-id "$PROJECT_ID" --chief-complaint "Repository scope
Writable repositories:
- none
Read-only repositories:
- none

Tighten the settings page copy" --default-title --metadata role=worker --metadata master="$MASTER_ID" --json
```

`proposal create --skip-optimization` skips the background AI description optimization and moves the session straight to `Drafting`, the stage a successful optimization reaches. Use it only for text that is already optimized: the title and description are stored as submitted, no AI provider is called, and the session records an `optimizationSkipped` metadata marker. A skipped session gets no name from optimization, so `--skip-optimization` requires `--proposal-name <name>`; the backend checks its format and uniqueness. `--proposal-name` is rejected without `--skip-optimization`, because optimization writes the name in that case. Automatic generation rules do not change, so run `proposal generate` for the next step. When unsure, omit the flag. The decision rules are in [`skills/hagi/references/proposal-flow.md`](skills/hagi/references/proposal-flow.md#skipping-optimization).

```bash
hagi proposal create --project-id "$PROJECT_ID" --chief-complaint "Repository scope
Writable repositories:
- none
Read-only repositories:
- none

Final, already optimized proposal text" --title "Tighten settings page copy" --skip-optimization --proposal-name "tighten-settings-copy" --json
```

## Data Commands

`hagi data` covers the ledgers, run states and tables of a `data` vault: `list`, `append`, `has`, `count`, `query`, `state get|set|history` and `table upsert|get|delete|query|history`. See the [data vault guide](skills/hagi/references/data-vault.md) for usage, common options and exit codes (`38` not found, `39` duplicate).

## Vault Commands

Create a vault with a local folder to browse. The new id is read from `vault.id`:

```bash
mkdir -p /tmp/cli-vault-notes/docs
printf '# Notes\n' > /tmp/cli-vault-notes/docs/readme.md

VAULT_ID=$(hagi vault create \
  --name "Main Notes" \
  --type folder \
  --physical-path /tmp/cli-vault-notes \
  --json | json_field '.vault.id')
```

List registered vaults:

```bash
hagi vault list
hagi vault list --json
```

Update only part of a vault record. The CLI resolves the current vault snapshot first so omitted fields are preserved:

```bash
hagi vault update --id "$VAULT_ID" --name "Renamed Vault"
```

Browse vault files and preview supported content:

```bash
hagi vault files list --id "$VAULT_ID"
hagi vault files list --id "$VAULT_ID" --path docs --json
hagi vault files preview --id "$VAULT_ID" --path docs/readme.md
```

Delete a vault and request backend cleanup of its local files:

```bash
hagi vault delete --id "$VAULT_ID" --delete-local-files --json
```

## Chat Commands

Create a chat session. The new id is read from `session.sessionId`:

```bash
CHAT_ID=$(hagi chat create \
  --title "Repository Q&A" \
  --project-id "$PROJECT_ID" \
  --json | json_field '.session.sessionId')
```

List chat sessions:

```bash
hagi chat list --active-only
hagi chat list --include-archived --json
```

`chat list` and `proposal list` return at most 50 sessions. To read the whole history, page by activity time:

```bash
hagi chat list --include-archived --active-after 2026-01-01T00:00:00Z --limit 50 --json
hagi chat list --include-archived --active-after 2026-01-01T00:00:00Z --limit 50 --cursor "$NEXT_CURSOR" --json
```

Any of `--active-after` (exclusive), `--active-before` (inclusive), `--limit` (1-50) or `--cursor` returns sessions oldest activity first, and the JSON output adds `nextCursor`, which is `null` on the last page. Repeat the same filters with `--cursor` to continue.

Read details and recover history without starting work:

```bash
hagi chat get --session-id "$CHAT_ID" --json
hagi chat messages --session-id "$CHAT_ID" --json
hagi chat messages --session-id "$CHAT_ID" --page 2 --page-size 50 --order desc --json
```

`chat get` is a plain read: JSON is `{ session }`, and human output uses the shared session summary. It has no `--wait`; there is no `chat answer` command.

Send a message, rename, archive, and delete:

```bash
hagi chat send --session-id "$CHAT_ID" --content "Summarize the current diff"
hagi chat send --session-id "$CHAT_ID" --content "Summarize the current diff" --steer
HAGI_SEND_STEER=1 hagi chat send --session-id "$CHAT_ID" --content "Summarize the current diff"
hagi chat send --session-id "$CHAT_ID" --content "Summarize the current diff" --no-steer
hagi chat rename --session-id "$CHAT_ID" --title "New title"
hagi chat archive --session-id "$CHAT_ID"
hagi chat delete --session-id "$CHAT_ID"
```

### Message Paging and Context Recovery

`chat messages`, `proposal messages`, and `hagitask messages` share `--page`, `--page-size`, and `--order asc|desc`. Defaults remain page 1, descending, with page size omitted (backend default **50**, maximum **200**). Page and page size must be positive safe integers. `--last <n>` requests one descending page of the n newest messages, capped by the backend; it cannot be combined with any explicit paging option, even a default value. JSON preserves the returned messages and actual `page`, `pageSize`, `totalCount`, and `totalPages`, including clamping. Pages are not fetched or merged automatically.

For a replacement hero, use the explicit existing **HagiCode session ID**, not a provider thread ID or an assumed `HAGI_SESSION_ID`. Read `get` and `messages` for that session's family (`chat` or `proposal`), then older pages until the task, decisions, latest instructions, and remaining authorized work are clear. Reuse the existing connection configuration. If `hagi` is unavailable, use `"$HAGI_CLI_PATH"` when it is set; if context cannot be retrieved, report the exact blocker without guessing context, credentials, or a backend address. Continue only the current authorized stage and repository scope; report readiness if no authorized work remains. Do not create another session, send to this session, answer questions, or invoke lifecycle commands merely to resume.

### Session Metadata

`chat create` and `proposal create` take write-once metadata entries, for example the role markers an orchestrator uses to find its sessions again:

```bash
hagi chat create --title "Master" --project-id "$PROJECT_ID" --metadata role=master --metadata batch=2026-11-07 --json
hagi chat create --title "Worker 1" --project-id "$PROJECT_ID" --metadata role=worker --metadata master="$MASTER_ID" --json
printf '{"role":"worker","master":"%s"}' "$MASTER_ID" | hagi chat create --title "Worker 2" --project-id "$PROJECT_ID" --metadata-json - --json
```

- `--metadata key=value` is repeatable. The text is split at the first `=`, so a value may contain `=`.
- `--metadata-json <file|->` reads a JSON object of string values from a file, or from stdin with `-`. It is repeatable.
- A key may appear once across both options. A missing `=`, an empty key, a repeated key, or JSON that is not an object of string values is a usage error: the command exits `2` and sends no request.
- Limits, checked by the backend: at most 16 entries; a key of 1 to 64 characters matching `^[a-z][a-z0-9._-]{0,63}$`; a value of 1 to 512 characters with no control characters. A rejection exits with the backend's message as it is, and the session is not created.
- Metadata is write-once: it is set when the session is created and cannot be changed later. Every reader of the session can see it, so do not put secrets in it.
- The entries come back as `userMetadata` in the `--json` output of `chat create`, `chat list`, `proposal create` and `proposal get`. The human output adds one `userMetadata` line, keys sorted, when there are entries. A session without metadata has no `userMetadata` field.


## Session Commands

`hagi session` reads any session, whether a chat, a proposal or a HagiTask run; the session id is the same in every family. `continuation` and `telemetry` are read-only: they write nothing and create no file, except `session telemetry export --output`, which writes the JSON you name.

- `session continuation --session-id <id> --target-kind <proposal|session|hagitask>` returns the text that carries the session's outcome into a new target, with the repositories and vaults it may edit (`Edit scope`) and those it may only reference (`Reference scope`). `--locale` sets the language, and `--next-step <text>` (repeatable) adds steps to the text. The backend may summarize the conversation first, so this can take a while.
- `session telemetry get --session-id <id>` prints the aggregated statistics of one session: startup (Hero, AgentCLI, model), end status, loaded skills, skill invocations, tool calls, edited files, tokens per model and turns. A record holds counts and labels only, never message bodies, command contents, file contents or paths. The `Dynamic Skill Kits` block lists the dynamic Skill Kits the session loaded and the selector's entries for them (`dynamic-kit` namespace). When collection is switched off on the backend, the command says so and prints no zero statistics.
- `session telemetry list --from <time> --to <time>` pages through summaries whose session started in the range (`--from` inclusive, `--to` exclusive, RFC 3339). Filter with `--agent-cli`, `--model`, `--hero` and `--end-status <running|interrupted|failed|completed>`; `--page-size` and `--continuation-token` page through the results.
- `session telemetry export --from <time> --to <time> [--output <file>]` reads every full record of the range as one JSON document, on stdout or in the file.

```bash
hagi session continuation --session-id "$SESSION_ID" --target-kind proposal --locale zh-CN --next-step "Write the tests" --json
hagi session telemetry get --session-id "$SESSION_ID" --json
hagi session telemetry list --from 2026-12-01T00:00:00Z --to 2026-12-08T00:00:00Z --end-status failed --page-size 50
hagi session telemetry export --from 2026-12-01T00:00:00Z --to 2026-12-08T00:00:00Z --output ./telemetry.json
```

Exit codes: `2` for a missing or invalid flag (a bad time, `--from` not before `--to`, an unknown target or end status) before any backend call.

`session unread` lists the unread sessions (session id, `waiting` or `completed`, time). `session read --session-id <id>` marks one read; a session that is read already, or does not exist, changes nothing. `session portrait --session-id <id> --visibility <show|hide|auto>` sets whether the session shows its Agent portrait; `auto` clears the session's own choice. `read` and `portrait` change state.

The cleanup commands take `--batch <file|->` to handle 1 to 1000 entries in one server call: `chat delete`, `chat archive`, `hagitask delete`, `session read`, `session portrait`, `queue cancel-pending` and `queue cancel-scheduled`. The file is a JSON array or one JSON value per line. Unlike the Backlog and Cadence batches, each entry succeeds or fails on its own: every result is printed in entry order, and the command exits `30` when any entry failed. A `cancel-pending` index is a position in the queue as it was before the call.

```bash
hagi session unread --json
hagi session read --session-id <session-id>
hagi session portrait --session-id <session-id> --visibility hide
```

## HagiTask Commands

`hagitask create --event '<type>[;name=value...]'` (repeatable) registers event callbacks on the new session; a name given twice collects several values, and the types and parameters come from `hagi agent event types`. A callback the backend could not register does not fail the command: each one is printed as `Event callback not registered: ...` and listed as `eventSubscriptionFailures` in `--json`. A Cadence task definition takes the same callbacks as `eventSubscriptions: [{ "type": "...", "params": [{ "name": "...", "values": ["..."] }] }]`.

A HagiTask is a preset task with a structured input. Read its schema first, write the input from the schema, then create the session. `hagitask list` shows the active tasks:

```bash
hagi hagitask list
hagi hagitask list --json
```

`hagitask schema` shows one task's target scope, commands, parameters, requirements and scenes. Each required parameter is marked `yes`. The `--json` output adds the input JSON Schema and an example request body:

```bash
hagi hagitask schema --task-id <task-id>
hagi hagitask schema --task-id <task-id> --json
```

Write the input file. Its keys are the parameter keys the schema lists under `inputs`. Repositories, vaults and projects are not input keys; they go in the request `scope` (see below). For example, `input.json` for a task with one required input:

```json
{
  "inputs": {
    "commitScope": "cli"
  }
}
```

Scope is the set of repositories, vaults and projects the session may use. Set it with flags, or with a top-level `scope` key in the input file:

- `--repository [<selection id>=]<path>:<read|write>` adds an explicit repository. Repeat it for more.
- `--all-repositories [<selection id>=]<read|write>` selects every repository of the project for a repository selection.
- `--project <project id>:<read|write>` adds another project. Repeat it for more.
- `--output-vault-id`, `--reference-vault-id` and `--editable-vault-id` set the vault roles (`scope.vaults`).

A flag without a selection id uses the task's only repository selection. A task with several repository selections needs the id, for example `--repository targetRepositories=repos/web:write`. `hagi hagitask schema` lists the ids. Without any scope flag and without a `scope` key, the preset defaults apply.

Validation happens before any request: an access other than `read` or `write`, an empty path or project id, a path repeated in one selection, `--repository` and `--all-repositories` on the same selection, or an ambiguous selection id each exit `2` and send nothing. A top-level `scope` key in `--input` is the scope object itself, for example `{"repositories": {"targetRepositories": {"mode": "explicit", "items": [{"path": "repos/web", "accessType": "write"}]}}}`. It cannot be combined with a scope flag (exit `2`), and the two sources are never merged.

The keys `targets`, `targetScopes` and `derived.targetScopeMarkdown` are removed. The backend rejects them in `--input` with a message that points to `scope`. There are no aliases.

Create the session from that task and input. The new id is read from `session.sessionId`:

```bash
HAGITASK_ID=$(hagi hagitask create \
  --title "Auto task" \
  --project-id "$PROJECT_ID" \
  --task-id <task-id> \
  --input input.json \
  --json | json_field '.session.sessionId')
```

Super Commit is a prompt, not a preset task. It has no schema and takes no `--input`. Start it with its prompt id, and pass the Git options it accepts:

```bash
SUPER_COMMIT_ID=$(hagi hagitask create \
  --title "Commit the CLI changes" \
  --project-id "$PROJECT_ID" \
  --prompt-id auto-compose-commit.en-US \
  --repository-path repos/cli \
  --target-branch-mode new-custom \
  --target-branch-name feature/cli-completion \
  --json | json_field '.session.sessionId')
```

Start a Super Commit only when the user asked for it. Add `--need-push` only when the user asked for a push. See [references/super-commit.md](skills/hagi/references/super-commit.md) for the options, the branch modes, the result and the explicit-request rule.

Use `--prompt-id` instead of `--task-id` for a prompt template with no structured input. `--input` needs `--task-id`. Input is read from a file, or from stdin with `--input -`. The CLI only checks that the input is a JSON object. The backend checks the keys and values. It rejects a key that the schema does not list, and a missing required value. Its error is printed unchanged, and no session is reported as created. `--hero-selection-mode` takes `first` (the default) or `random`.

`--hero <name-or-id>` picks the Hero the session runs. A GUID is sent as a Hero ID; any other value is a Hero name, matched without regard to letter case or surrounding spaces. Give `--hero` or `--hero-id`, not both: the CLI exits `2` before any request. A name that matches no Hero, or a request that names both a Hero ID and a name, fails with the backend's message and creates no session. The CLI only sends the reference; the backend checks it. The Hero-name field needs a backend that includes it; an older backend ignores the name and runs its default Hero.

The backend must have a hero available for the task's script. Without one, `hagitask create` fails with a 400 whose error is `no-executable-hero`.

Send a follow-up message to the HagiTask session:

```bash
hagi hagitask send --session-id "$HAGITASK_ID" --content "Retry with a smaller diff"
```

Steer the message into the running task, from the environment, or with a normal send that overrides the environment:

```bash
hagi hagitask send --session-id "$HAGITASK_ID" --content "Retry with a smaller diff" --steer
HAGI_SEND_STEER=1 hagi hagitask send --session-id "$HAGITASK_ID" --content "Retry with a smaller diff"
hagi hagitask send --session-id "$HAGITASK_ID" --content "Retry with a smaller diff" --no-steer
```

Read one HagiTask session, or wait until its status settles, and read its messages:

```bash
hagi hagitask get --session-id "$SUPER_COMMIT_ID" --wait --timeout 900 --json
hagi hagitask messages --session-id "$SUPER_COMMIT_ID" --last 1 --json
```

`hagitask get` reads one session. With `--wait` it polls every `--interval` seconds (default 5) until the status is no longer Optimizing, Openspecing, Executing or Archiving. `--timeout` (default 900) and `--grace` (default 10, `0` disables) are seconds, and `--timeout`, `--interval` and `--grace` need `--wait`. `--interval` must be less than `--timeout`. A timeout exits `31` and prints the last status. `hagitask messages --last <n>` reads one page of the n newest messages subject to the backend limit; `--json` prints the list unchanged. See [message paging](#message-paging-and-context-recovery) for older pages and limits.

**Answering a session question:** when an agent asks the user a question, the session stops at `WaitingForReply`. Four steps follow it, and the same steps work for `proposal` and `hagitask`:

```bash
hagi proposal get --session-id "$PROPOSAL_ID" --wait --json                  # 1. wait: settles at WaitingForReply and names the pending question
hagi proposal messages --session-id "$PROPOSAL_ID" --pending-question        # 2. read the question: header, numbered options, single or multi-select, custom answer, state
hagi proposal answer --session-id "$PROPOSAL_ID" --option staging            # 3. answer: --option (label or number), --text, --input <file|->, or --reject
hagi proposal get --session-id "$PROPOSAL_ID" --wait --json                  # 4. wait again for the run to continue
```

- `answer` reads the newest messages once, finds the pending question, checks the answer against it, and sends one request. It never retries. `--option` takes an option label or its 1-based number as the question prints it, and repeats for a multi-select question. `--text` gives a free-text answer when the question allows one. `--question <n>` addresses one question (default 1). A prompt with several questions is answered with `--input` (JSON such as `{"answers":[{"question":1,"options":["staging"]}]}`); `--input` cannot be combined with the other answer flags.
- Exit codes: `0` accepted (`delivered` or `resumed`); `35` the answer was refused, by the CLI before sending or by the backend, and the reason is printed; `36` the question was already answered or is no longer open; `24` no pending question, or the message or question was not found. A usage error exits `2` before any request.
- A secret question's answer never appears in the output, the `--json` result or an error message.
- `messages --pending-question` prints only the pending question; `--json` prints `{ sessionId, messageId, userQuestion }`, and exits `24` when nothing is pending. `wait.pendingQuestion` in the `--wait --json` output names the question at `WaitingForReply`; the five existing `wait` fields do not change.
- `answer` changes session state. Run it only on an explicit user request or an explicit Saga instruction; the CLI cannot tell whether the answer is wanted.

**Migration from AutoTask:** `hagi hagitask create` and `hagi hagitask send` replace `hagi autotask create` and `hagi autotask send`. There is no `autotask` alias, so an `autotask` command now fails as an unknown command. Read the task schema with `hagitask schema` to find the input keys that replace the old flags.

## Cadence Commands

Cadence (节律) keeps reusable HagiTask definitions in a project and fires them from triggers: on a schedule, on an event, by hand, or on a model's decision. A definition names a preset, its input, a repository scope and one hero, and holds no schedule; a trigger holds the wake, the gates, the decider and the bindings to definitions. Every command except `fire` needs `--project-id <id>`, and every command accepts `--json`.

```bash
hagi cadence trigger list --project-id "$PROJECT_ID"
hagi cadence trigger get --project-id "$PROJECT_ID" --id trg-code-sweep
hagi cadence task list --project-id "$PROJECT_ID" --json
hagi cadence firing list --project-id "$PROJECT_ID" --trigger-id trg-code-sweep --outcome skipped --page-size 20
hagi cadence firing list --project-id "$PROJECT_ID" --state waiting_for_confirmation
hagi cadence firing confirm --project-id "$PROJECT_ID" --firing-id fir-7f3a
hagi cadence firing cancel --project-id "$PROJECT_ID" --firing-id fir-7f3a
```

`list` also prints the files the backend could not use. `firing list` reads the firing log newest first; pass the printed `--continuation-token` for the next page. Filters are `--trigger-id`, `--task-id`, `--outcome`, `--from`, `--to` (RFC 3339) and `--page-size` (1 to 500).

### Create and change

`trigger create|update` and `task create|update` read a JSON document with `--input <file>` or `--input -` for stdin. The backend sets `schemaVersion` and `projectId` and derives an empty `id` from the name; `update` replaces the whole object and cannot change the id. `task create|update` print the backend's warnings.

```bash
hagi cadence task create --project-id "$PROJECT_ID" --input code-sweep-task.json
hagi cadence trigger create --project-id "$PROJECT_ID" --input code-sweep-trigger.json
hagi cadence trigger bind --project-id "$PROJECT_ID" --id trg-code-sweep --task-id ht-code-sweep
hagi cadence trigger disable --project-id "$PROJECT_ID" --id trg-code-sweep
```

Every write above also takes `--batch <file|->` to change many objects in one backend call, all or nothing; the entry shapes are in the [Cadence reference](skills/hagi/references/cadence.md).

`trigger bind` and `trigger unbind` change only the binding list, so two writers do not overwrite each other; `trigger update` replaces the bindings too. `trigger bindings` marks a binding `missing` when its definition was deleted.

### Run by hand

```bash
hagi cadence task run --project-id "$PROJECT_ID" --id ht-code-sweep
hagi cadence trigger run --project-id "$PROJECT_ID" --id trg-code-sweep
```

`task run` creates one HagiTask session from a definition and prints whether the first message was sent. `trigger run` fires a trigger now, even when it is disabled; gates are not evaluated and `overlap: skip` still applies. It prints the firing id and the records it wrote.

### Schedule projection

`cadence schedule --project-id <id>` shows when each clock trigger (`once`, `daily`, `weekly`, `interval`) will fire in a range, `--from` to `--to` (RFC 3339; default now to seven days later; at most 62 days). Each occurrence carries a gate forecast: `open`, `blocked` by a clock gate (`timeWindow`), or `runtime` when a gate (`quota`, `sinceLastFiring`, `relation`, `manualConfirmation`) can only be judged at firing time. Interval triggers that fire more than once an hour appear as one band. `--max-per-trigger` (1 to 1000, default 200) cuts the list per trigger, and the cut triggers are named. The command is read-only: it never fires a trigger and does not read the firing log. Event triggers have no clock time and are not in it; use `trigger list`.

```bash
hagi cadence schedule --project-id "$PROJECT_ID"
hagi cadence schedule --project-id "$PROJECT_ID" --from 2026-12-21T00:00:00Z --to 2026-12-28T00:00:00Z --json
```

### Decider call

Inside the decider session of a trigger with `decider.mode: session`, `hagi cadence fire --trigger-id <id> --task-id <definition-id>` fires one bound definition. The caller is `--session`, else `HAGI_SESSION_ID`; the project comes from that session. A refusal (`not-decider`, `firing-closed`, `not-bound`, `already-fired`, `max-per-firing`, ...) is printed and the command exits 30. See the [Cadence reference](skills/hagi/references/cadence.md) for the document shapes and the reasons.

### Changed files

`git changed-files --project-id <id> [--repository-path <path>]` lists the changed files of a repository with the staged and unstaged reason of each (`modified`, `added`, `deleted`, `renamed`), and notes when the list is cut at the backend limit. It is read-only. When the backend cannot read the repository (invalid repository, timeout, failure) the command prints what it has and exits `30` with the backend message.

```bash
hagi git changed-files --project-id "$PROJECT_ID" --repository-path repos/web --json
```

## Loop Commands

`loop templates --project-id <id>` lists the templates in the project's `.hagicode/loop/templates`, and the files that could not be used with the reason.

An Agent Loop keeps one goal running in rounds: a controller session is woken again and again, dispatches workers and records
progress in a ledger the server keeps. A server older than the Loop service answers `Service is unimplemented` (exit code `50`).

```bash
hagi loop list --project-id "$PROJECT_ID"
hagi loop create --project-id "$PROJECT_ID" --hero-id <hero-id> --goal "Translate the docs" --acceptance "Every page has a Chinese version" --repository repos/docs
hagi loop get --id <loop-id> --json
hagi loop ledger set --id <loop-id> --revision <ledger.revision> --next-step "Translate the configuration page"
hagi loop settings --id <loop-id> --interval-minutes 30 --max-rounds-per-day 10
hagi loop rounds --id <loop-id>
```

- `create` and `run` start model work. `convert` turns an idle chat into a controller and keeps its repository scope.
- `ledger set` needs the revision `get` printed; a stale one is refused (exit code `29`). `--done <file|->` replaces the finished items.
- `disable` lets the running round finish; `stop` cancels it; `archive` ends the Loop for good.
- `resolve-decision --id <loop-id> --decision-id <id> --answer <text>|--ignore` and `note --id <loop-id> --text <text>|--clear` feed the next round.
- `create`, `enable`, `disable`, `wake`, `sleep`, `run`, `archive` and `resolve-decision` take `--batch <file|->` for 1 to 1000 entries in one server call, each succeeding or failing on its own; the entry shapes are in the [Loop reference](skills/hagi/references/loop.md#many-at-once).
- Sessions of a hidden Loop are listed by `chat list` and `proposal list` only with `--include-loop-sessions`. Read one round with
  `chat messages --session-id <controller> --from-message-id <header message of the round> --before-message-id <header of the next>`.
- A worker is a HagiTask session with repository scope and the `loop.id` and `loop.role=worker` metadata; the round message gives
  the controller the exact `hagitask create` command.

## Quota Commands

`hagi quota` reads and steers quota dispatch: how much quota each agent type has left, which rule each session runs under, and the live commands.

```bash
hagi quota overview --json
hagi quota command send --sessions <id>,<id> --preset saveQuota --end-rule nextReset
hagi quota command end --id <command-id>
hagi quota policy set --sessions <id> --low-action suspend --warning-percent 40
hagi quota policy set --sessions <id> --low-action inherit --warning-percent inherit
hagi quota policy set-agent --agent <type> --warning-percent 30 --pause-percent off
hagi quota command preview --all --preset saveQuota
hagi quota command template list
hagi quota command template save --name "Night wrap up" --preset wrapUp
hagi quota command template delete --id <template-id>
hagi quota records --session <id> --limit 20
hagi quota waits
```

- A command target is exactly one of `--sessions`, `--agent <type>` or `--all`. Presets are `sprint`, `speedUp`, `saveQuota`, `deepCheck`, `wrapUp` and `custom`; a preset sends its English text unless `--text` replaces it, and `custom` needs `--text`.
- `--end-rule` is `oneOff` (default), `nextReset` or `time` with `--ends-at`. `--request-id` makes a retried send safe.
- A command and a low quota action are messages to the session, which acts on them itself. Only the agent type's pause line pauses a session, and of these commands only `policy set-agent --pause-percent` changes it.
- `command preview` takes the options of `command send` and reports the targets without sending anything.
- `command template save --id <id>` replaces the whole saved command; without `--id` it creates one.
- `policy set-agent` changes the default of one agent type for all its sessions, at once. An omitted field is kept.
- `records` lists dispatch records, newest first (`--session`, `--agent`, `--command`, `--limit` 1 to 500, default 100). `waits` lists the sessions waiting for a lock or a resource.

## Skills Commands

List installed local skills. The table shows each skill's origin (`user`, `built-in` or `self-evolution`), whether a built-in or Self Evolution skill is enabled, its version, scope, agents and path. A user skill shows `-` in the Enabled column, because availability does not apply to it. A Self Evolution skill also shows its status (`ready`, `invalid`, `conflict` or `flagged`) in a Status column, which appears only when at least one Self Evolution skill is installed:

```bash
hagi skills local list
hagi skills local list --json
```

Turn one skill on or off by name, a built-in or a Self Evolution skill. A built-in skill with the same name is changed first, and the output then says the Self Evolution skill is in conflict. The change applies to agent runs that start afterwards; a run already in progress keeps its skills. The commands never delete or edit skill files. A name that is neither exits with code `30`, and the output carries the backend message:

```bash
hagi skills local enable --skill-name hagi
hagi skills local disable --skill-name hagi --json
hagi skills local list --skill-kit "Backend Team" --json
hagi skills local disable --skill-name evolved-skill --skill-kit "Backend Team"
```

Manage custom Skill Kits, their manual base skills (`builtIn` slugs or `installed` `<baseId>/<slug>` references, optionally `--exclusive-installed`), and the Self Evolution review settings (`get`, `set`). The settings are one set for every Skill Kit, because the backend retired per-kit overrides: `--kit` is accepted only for the Global Skill Kit and `evolution reset` was removed. `skills kit skills` lists the loadable skills of each `--kit` (the Global Skill Kit when omitted):

```bash
hagi skills kit list --json
hagi skills kit create --name "Backend Team"
hagi skills kit get --kit "Backend Team"
hagi skills kit rename --kit "Backend Team" --name "Platform Team"
hagi skills kit base-skills set --kit "Platform Team" --built-in hagi --exclusive-installed base-1/review
hagi skills kit base-skills add --kit "Platform Team" --installed base-1/lint
hagi skills kit base-skills remove --kit "Platform Team" --built-in hagi
hagi skills kit skills
hagi skills kit skills --kit "Platform Team" --kit "Backend Team" --json
hagi skills kit evolution get
hagi skills kit evolution set --window-days 14 --max-sessions 100 --dry-run
hagi skills kit delete --kit "Platform Team" --yes
hagi skills kit loads-for-every-hero --kit "Platform Team" --enable
hagi skills kit files list --kit scan-base-1
hagi skills kit files set --kit scan-base-1 --name kit.json --description "Team skills for the backend"
hagi skills kit files set --kit scan-base-1 --name icon.avif --file ./icon.avif
hagi skills kit files get --kit scan-base-1 --name icon.avif --out ./icon.avif
hagi skills kit files remove --kit scan-base-1 --name README.md --yes
hagi skills check --path ./my-skill
```

`skills kit delete` requires `--yes`, and when Heroes are bound to the kit the backend requires `--confirmed-bound-heroes <n>` matching the bound Hero count.

`skills kit loads-for-every-hero --kit <name-or-id> --enable|--disable` turns on or off loading a Kit for every Hero, in addition to the Kits each Hero is bound to. `kit list` and `kit get` show the state as `Every Hero` (`loadsForEveryHero` in `--json`). The core kit always loads for every Hero, so its state does not change. Exactly one of `--enable` or `--disable` is required (exit `2` otherwise).

`skills kit files` reads and writes the three kit files of a scan Kit: `kit.json` (limit 16 KiB), `icon.avif` (30 KiB, a valid AVIF) and `README.md` (64 KiB). `set` takes `--file <path>`, or `--description <text>` for `kit.json` (at most 500 characters), and checks name, size and format before any backend call. `get` prints a text file; `icon.avif` needs `--out`. `remove` needs `--yes`. A Kit that is not a scan Kit is refused with exit `2`. `skills check [--path <folder>]` checks one skill folder on disk without a backend (front matter `name` and `description`, `name` equal to the folder name, `icon.*` size and format) and exits `30` on an error.

A scan Kit (kind `scan`, read-only) is generated per registered skill base and per Git scope: a skill belongs to the nearest folder at or above it, up to the base folder, that holds a `.git` entry, and skills outside any nested repository belong to the base folder. A base folder with skills in several child repositories therefore yields one scan Kit per repository and no Kit of its own. The base-folder Kit keeps the id `scan-<baseId>`; any other Kit is `scan-<baseId>.<hash>` and reports its scope in `sourceScope`. `skills base list` shows the ids under `scanKits` (`--json` adds `scanKitId`, `scanKits[].scopePath` and each skill's `scanKitId`). Skill keys `<baseId>/<slug>` do not change. A Hero still bound to `scan-<baseId>` of a split base loads the skills of every scan Kit of that base.

A repository can give its scan Kit a fixed name in its own `.hagicode/kit.yaml` (`name: <namespace>:<name>`, for example `name: newbe:pas-global`): one `:`, the namespace starting with a letter, both parts letters, digits, `-`, `_` or `.`, at most 63 characters each, compared without regard to case. The name is an alias of the scan id: `skills kit list` and `get` show it as `qualifiedName`, `skills base list` shows it after the Kit id (or `invalid` / `conflict` when it was not taken; two Kits asking for one name both lose it), and every `--kit` / `--skill-kit` flag accepts it. A repository declares the Kit by the name in the `skillKits` list of its `.hagicode/project.yaml`; a scan Kit is loaded dynamically only when a selected repository declares it.

## Usage Commands

`hagi usage limits` reads each provider's limit windows (remaining percent and reset time) from the backend's Token Monitor usage. It is read-only and reads nothing from local files.

```bash
hagi usage limits --provider claude --json
hagi usage limits --provider claude --wait-until-above 10 --max-wait 480 --json
```

Low quota is a successful reading: `ready` and `low` both exit `0`. Exit `34` means no usable figure could be read. `--max-wait` (at most `21600`) and `--jitter-seconds` (at most `3600`) are refused without `--wait-until-above`, and `--wait-until-above` needs `--provider`. See the [CLI usage reference](skills/hagi/references/cli-usage.md#usage-commands) for the output fields and exit codes.

## Hero Commands

`hero avatar portrait --id <avatar-id>` reads the portrait of an avatar: its size and the states that have pictures (`--json` gives the asset paths). An avatar without a portrait prints so, and `--json` gives `{ "portrait": null }`.

`hagi hero` manages the Heroes the backend supports. `list` and `get` are read-only; `list --all` also returns each Hero's enabled, built-in and read-only flags. A Hero is named by name or id. Look up the AgentCLI and model ids that `create`, `batch-create` and `update` accept with `hero equipment list`, and bind Skill Kits with `--skill-kit <name-or-id>` (repeat it to bind up to 10 kits in order; on `update` the list replaces the current binding; `default` alone means the Global Skill Kit; `--clear-skill-kit` on `update` unbinds). `update --model` with another model id also drops the old runtime model value and the stored AgentCLI / model summary, so the backend fills them from the new model. `delete` removes nothing without `--yes`. Skill changes (`hero skills train`, `untrain`, `reset`) apply to agent runs that start afterwards. `create`, `update`, `delete` and `model create|update|delete` take `--batch <file|->` for 1 to 1000 entries in one call, each succeeding or failing on its own (`hero create --batch` is not `batch-create`, which makes up to 10 Heroes of one AgentCLI and model, all or none).

An Antigravity Hero (executor `AntigravityCli`) has an `effort` setting, kept apart from its model: `hero update --effort <level>` sets it and `--clear-effort` drops it, so the provider default applies. The value is passed on as written and the backend decides which levels the provider accepts. `hero get` shows the `Effort` line for such a Hero only. `--effort` on any other executor is refused with exit `2` before any change. `--effort` may be combined with `--cli` in the same call, so a Hero switched to Antigravity can take its effort at once.

```bash
hagi hero list --all --json
hagi hero equipment list --json
hagi hero skills list --hero "Reviewer" --json
hagi hero update --hero "Scout" --effort high
hagi hero delete --hero "Reviewer" --yes
```

## Adjutant Commands

```bash
hagi adjutant report --quota claude:61:fast --needs-user "Reply to session X" --still-in-effect "loop 1a2b workers=1 (was 2)" --note "Slowed one Loop"
hagi adjutant reports --limit 10
```

`report` stores the status of one wake. Only the adjutant's own session may run it (`X-Hagi-Session`). The server adds the writes it saw the adjutant make and answers whether anything changed since the report before; a smaller remaining percent or a different note alone is no change. `reports` lists the stored reports, newest first (20 by default, at most 100).

## Planning Directions

`system planning-directions list [--locale <locale>]` lists the planning direction catalog (id, label, whether it is on by default; icons are left out). `system planning-directions get` and `set --from <json-or-file>` read and change the global defaults per Agent CLI.

## Activity Commands

`hagi activity list` reads the backend's activity ledger: what the user did and what agents did, as two separate lists. A `hagi` call made inside a session (`HAGI_SESSION_ID` is set) counts as that agent's; the CLI sends the session ID in an `X-Hagi-Session` header. The command is read-only.

```bash
hagi activity list
hagi activity list --actor agent --since 2h --json
hagi activity list --action "session.*" --session-id <session-id> --limit 100
```

Each list is newest first. `--limit` is per list (default 50, at most 500), and `--since` takes a duration such as `30m`, `2h` or `7d`. Without `--actor` both lists are printed under separate headings; `--json` returns an object with `user` and `agent` arrays.

The backend keeps the newest 500 entries of each list. Entries hold summaries only: texts are cut to 200 characters, settings changes record names without values, and secret answers are redacted. See the [activity reference](skills/hagi/references/activity.md) for the fields and actions.

## Backlog Commands

`hagi backlog` is the personal backlog: items grouped by milestones, with a due date on an item and a target date on a milestone and with an event feed that records who made each change, a human or an agent. Every command goes through the backend. Read the brief before starting work; it only reads. There is no delete command: close, archive or take an item out of its milestone instead. The agent-facing guide, with when to use Backlog and the item, proposal and Saga split, is in [`skills/hagi/references/backlog.md`](skills/hagi/references/backlog.md).

```bash
hagi backlog brief
hagi backlog list --owner none --json
hagi backlog item create --type task --title "Unify error messages" --description "One format for every CLI error."
hagi backlog item claim <item-id>
hagi backlog item link <item-id> --kind proposal --id <proposal-id>
hagi backlog item set-status <item-id> --status in-review
hagi backlog item close <item-id> --outcome done --note "Shipped in the proposal."
hagi backlog item archive <item-id>
hagi backlog item update <item-id> --milestone <milestone-id> --due 2026-12-24
hagi backlog milestone create --title "Voice input" --priority p1 --target-date 2026-12-31
hagi backlog milestone list
hagi backlog list --overdue
hagi backlog settings update --due-soon-days 7
hagi backlog feed --who agent --limit 20
hagi backlog check --json
```

The brief's Attention section shows a blocked item with its block reason (`blocked longest: <reason>`), and ends with `To triage: N` when bugs in draft are waiting. `item close` and `item set-status` print a `Note: held by <kind>:<id> (was <status>).` line when another party holds the item and it is in progress or in review; the change still happens. Repeated `item rank --top` moves make rank keys longer; there is no limit, and that is accepted.

Writes take `--actor human|agent`, `--session <id>`, `--agent <name>` and `--reason <text>`. An agent is recorded by its name (`--agent`, else the short name of its session's executor, such as `claude`) and its session; without `--actor`, `--session` or `--agent`, `HAGI_SESSION_ID` marks an agent and its absence marks `human`. Run `hagi backlog --help` for every command. If `hagi backlog` reports `unknown command`, run the built-in `hagi` instead (`"$HAGI_CLI_PATH"`), because the one that ran is older than this reference.

## Commit Commands

`hagi commit` does the Git work of a Super Commit without starting a backend session, so an agent that is already running writes only the grouping and the messages. It is two steps:

```bash
# 1. Read the uncommitted changes: files with stats and budgeted diffs, suggested groups, recent subjects and style.
hagi commit plan --repository-path repos/cli --json

# 2. Write the plan (the grouping and the messages), then let the CLI make, check and push the commits.
hagi commit apply --repository-path repos/cli --commits plan.json --need-push
```

`plan` reads only the local repository: no backend call, nothing is changed. `--max-diff-bytes` (default 24000) limits the diff text; lock files, generated files, assets and binaries never carry a diff. The suggested groups come from path rules (configuration, documentation, OpenSpec, lock files and CI each alone; a test with the code it is named after) and are a starting point.

`apply` takes the plan as JSON, `{ "commits": [{ "files": [...], "type": "feat", "scope": "cli", "subject": "...", "description": "..." }] }`, from a file or `-` for stdin. It checks the whole plan before it changes anything and lists every problem: each file must be an uncommitted change and in one commit only, `type` is a Conventional Commits type, the header `type(scope): subject` is at most 72 characters and does not end with a period, and the description is plain sentences of at most 140 characters. It then asks the backend for the Git identity and trailer block (the saved default Git profile, sign-off on, and the co-author setting), makes the optional branch (`--target-branch-mode new-custom --target-branch-name <name>`), commits each group by its own paths only (other staged files stay staged), reads the commits back to check author, committer and the trailer paragraph, and with `--need-push` pushes to `origin` after a fast-forward check (`--pull-rebase` first when asked). `--pull-rebase` rebases only when `origin` has new commits; uncommitted files are then stashed around the rebase and what was staged stays staged, and the push is skipped when `origin` changed one of those files. With `--need-push` and a clean working tree, `{ "commits": [] }` pushes the commits left from earlier runs. It never resets, discards or force-pushes. `--dry-run` prints the commits it would make; `--allow-partial` leaves changed files that are not in the plan uncommitted without calling the run incomplete.

Include already-staged deletions in `files` just like other changes. They can be committed on their own or in the same group as unstaged edits.

### What must not be committed, and the repository's own settings

`plan` and `apply` read what the changes hold, not only where they are, and report it as `findings`. A **blocking** finding stops `apply` before the first commit (exit code `2`, nothing committed): a private key block, a credential in a known token format (AWS, GitHub, Slack, Google, Stripe, npm, OpenAI-style keys), merge conflict markers, an environment file (`.env`, `.env.local`, not `.env.example`) that holds values, a directory that is itself a Git repository, a file over 10 MiB. A **warning** is printed on stderr and listed in `--json` under `findings.warnings`: a secret-looking value assigned to a password or token, a file over 1 MiB, a binary that is not a known asset type, build output or editor state (`node_modules`, `*.log`, `.DS_Store`), a machine-local setting (`*.local.*`), a debugger statement or a focused test (`it.only`), a tracked file that `.gitignore` says to ignore (it was added with `--force`), 20 or more files deleted from one directory, and a submodule pointer that moves. Path-only rules only warn; content decides what blocks.

Every finding has an id, `<rule>:<path>`. The caller reads the file and decides: leave it out of the plan (the run then reports it as uncommitted), fix it, or, for a false positive such as a test fixture, pass `--allow <id>` for that one finding. An `--allow` id that matches no blocking finding is an error, so a typo is never consent. `auto` stops before the backend call when a blocking finding is not allowed.

A repository sets its own rules in `.hagicode/git.yaml`, read from the root of the working tree. Every key is optional; an unknown key or a bad value is an error that lists all problems, so a typo cannot switch a protection off.

```yaml
version: 1
notes: # shown to whoever writes the commits, as rules of this repository
  - Commit messages are in Chinese.
  - Generated files under src/generated are committed on their own.
commit:
  language: zh # zh | en, overrides what the recent commits suggest
  scope: optional # required | optional | none
  types: [feat, fix, docs, refactor, test, build, ci, chore] # allowed commit types
  headerMaxLength: 72
  descriptionMaxLength: 140
files:
  never: ["secrets/**", "*.local.json"] # block, unless the caller allows the finding
  warn: ["legacy/**"] # warn
  allow: ["tests/fixtures/**"] # exempt from the built-in content, size and path checks
  largeFileBytes: 1048576 # warn above this
  hugeFileBytes: 10485760 # block above this
  massDeleteCount: 20 # warn when this many files are deleted from one directory
rules: # per rule: block | warn | off
  secret-assignment: block
  debug-leftover: off
groups: # suggested groups, tried before the built-in path rules
  - id: protos
    match: ["protos/**", "**/*_pb.ts"]
    type: build
```

The rules are `secret-private-key`, `secret-token`, `secret-assignment`, `env-file`, `conflict-marker`, `nested-repository`, `huge-file`, `large-file`, `binary-file`, `build-output`, `local-config`, `debug-leftover`, `ignored-tracked`, `mass-deletion` and `submodule-pointer`. Patterns are gitignore-like: one without a slash matches a name at any depth, one with a slash is anchored at the repository root, `**` crosses directories. `plan --json` shows what was read under `config`.

A caller that already decided who the commits are by (the Super Commit prompt of a session, which was told the Git profile the user picked) passes it instead of asking the backend: `--author-name <name> --author-email <email>` (or `--repository-identity` for the repository's own Git user) together with `--trailer-block <text>` (the complete trailer paragraph, one `Token: value` line per trailer) or `--no-trailers`. The identity and the trailers are then used verbatim and no backend call is made. `--result-language en-US|zh-CN` sets the language of the result block's headings and labels.

The output is the Super Commit result block: `## Commits Created` or `## Commits Incomplete`, then `**Commits:**`, `**Push:**` and the numbered commits; `--json` adds the commit hashes. Exit code `30` means `## Commits Incomplete`. No Git profile saved is also exit code `30`, before any commit is made.

`hagi commit auto` needs no agent at all: it sends the same snapshot as `plan` to the backend, which asks the model once, with no tools, for the grouping and the messages, and then runs the same checks and commits as `apply`.

```bash
hagi commit auto --repository-path repos/cli --locale en-US --need-push
```

It takes `--locale en-US|zh-CN` (the language of the messages; without it the language of the recent commits is used), `--max-diff-bytes`, and every option of `apply` (`--need-push`, `--pull-rebase`, `--target-branch-mode`, `--target-branch-name`, `--allow-partial`, `--dry-run`). The input and output tokens of the one model call are printed to stderr, and `--json` adds them as `generation`. A clean working tree stops before any call (exit `30`), except with `--need-push`, which then pushes the earlier commits without a model call. A generated plan that fails the checks of `apply` exits `2` and nothing is committed; run it again, or write the plan yourself. It needs a backend that has the `GenerateCommitPlan` call.

After each commit it creates, `hagi commit apply` and `hagi commit auto` report it to the server (the repository relative to the project root, and the SHA), so a `commit.completed` subscription can see it. A failed report only prints a warning. A plain `git commit` is not reported and does not trigger `commit.completed`.

## Agent Lock Commands

`hagi agent lock` lets several agents take turns on one shared resource, such as a game server that only one agent may use at a time. The backend keeps a fair queue per lock; the lock is cooperative and cannot stop an action already running on the remote resource. There is no top-level `hagi lock`. The agent-facing protocol is in [`skills/hagi/references/resource-lock.md`](skills/hagi/references/resource-lock.md).

```bash
hagi agent lock acquire --lock-id eu-1/duckov --owner sess-7f2c
hagi agent lock acquire --server eu-1 --game duckov --owner sess-7f2c --wait --timeout 900
hagi agent lock status --lock-id eu-1/duckov --owner sess-7f2c --json
hagi agent lock heartbeat --lock-id eu-1/duckov --owner sess-7f2c --epoch 7
hagi agent lock release --lock-id eu-1/duckov --owner sess-7f2c --epoch 7
hagi agent lock requisition --lock-id eu-1/duckov --owner sess-7f2c --reason "User order: take the lock now"
hagi agent lock list --prefix eu-1/
```

- Lock: `--lock-id <id>` (one to four `/`-separated segments) or `--server <name> --game <name>`, which means `<server>/<game>`. Giving both forms, or only one of `--server` and `--game`, exits `2` before any request.
- Owner: `--owner <id>`, then `HAGI_LOCK_OWNER`, then `HAGI_SESSION_ID`. An agent passes its own session ID. The CLI never invents or stores an owner ID; with none set it exits `2`.
- `acquire` takes the lock or joins the queue and exits `0` for `Holding` and `Queued`. `acquire --wait` long-polls until the owner holds the lock (exit `0`), the `--timeout` passes (default 900 seconds, exit `31`, the queue entry it created is released), or the entry is dropped (exit `32`). Ctrl-C releases the entry it created and never a lock held before. `acquire` has no force option.
- `acquire --callback` (inside a HagiCode session) does not wait: when queued, end the turn, and the session is woken when the lock is its own. `agent resource run --callback` and `resource acquire --callback` do the same for shared resources and exit `33` when queued.
- `status` reads one owner's state (`Holding`, `Queued`, `Expired`, `Requisitioned`, `None`) and exits `0` for all of them; `--wait-seconds` long-polls. `renew` sends one renewal. `release` exits `0` whether or not anything was released. `list` shows the busy locks; `--prefix` filters them.
- `heartbeat` renews at once and then every `--interval` seconds (default 120), is quiet on success (`--verbose` prints each beat), prints a line and exits `32` when the lock is lost, retries transport errors with backoff and never reports them as loss. SIGINT or SIGTERM ends it with exit `0` and does not release. Run it under a Monitor or another watcher.
- `requisition` requires `--reason` (1 to 200 characters), takes the lock at once, and displaces the holder, who is told by its next heartbeat. Use it only when a user explicitly ordered a forced take.
- Answers show the valid-until time, the 24-hour hard cap, the check-in window and, for a queued owner, the turn window.

| Timing | Default |
| --- | --- |
| Feedback timeout (no heartbeat releases the lock) | 10 minutes |
| Maximum hold | 24 hours |
| Heartbeat interval | 2 minutes |
| Claim window after a handoff | 30 seconds |
| Waiter TTL | 60 seconds |
| `acquire --wait` timeout | 900 seconds |

Agent loop: `acquire`, read the windows, start `heartbeat` under a watcher before any work (or, when queued, a continuous `acquire --wait` watcher), stop the heartbeat when done and then `release`, and stop using the resource as soon as a command exits `32`. After losing track, repeat `acquire` with the same owner; it is safe.

## Agent Resources

`hagi agent resource` lets agents take turns on shared resources on one machine: a Domain Test in one working tree, a memory-heavy build, or a rate-limited API.

- `run <name> -- <command>` queues for the resource (and for any `--with` resources, granted together), runs the command in its own systemd scope with memory and CPU limits copied from the caller, renews the lease at the interval the server suggests (a third of the lease length), records the run and releases. Options: `--memory 8GiB`, `--cpu 4`, `--scope`, `--variant`, `--timeout`. Only the amounts you type are sent; the server then uses history, and the definition last.
- `acquire <name>` waits, prints the lease ID on stderr and holds the resource until `release <leaseId>`. A signal stops it without releasing the lease.
- `report <leaseId> key=value ...` fills in the fields a resource declares. `list`, `show <name>` and `history <name>` read definitions and past runs.
- `register <name>` adds a project resource to `.hagicode/resources.yaml` (comments are kept; a name already defined is refused). `register --system` adds a host or global resource that stays pending until someone confirms it on the web page. The CLI has no confirm command. `--display-name`, `--description` and `--tag` (repeatable or comma-separated, at most 10) help people find a resource and take no part in scheduling; `list --tag <tag>` keeps the resources that have one of the given tags.

Each run records queue time, run time, peak memory, CPU seconds, GPU memory when `nvidia-smi` can measure it, OOM kill and exit code, and sends the result files its definition names. `domain-test` is the built-in directory resource: one run at a time per working tree. The command's exit code is passed through by `run`; the CLI's own messages go to stderr. Exit `31` means `--timeout` ran out while queued and nothing ran; `32` means the queue entry was dropped or the held lease was lost; `60` means the backend could not be reached and the resource may not run offline; `130` means `acquire` was stopped by a signal. A nested `resource run` inside a run reuses its lease for a resource that run holds and exits `30` for any other. The agent-facing guide is in [`skills/hagi/references/resources.md`](skills/hagi/references/resources.md).
## Session Events

`hagi agent event` asks the server to put a notice into your session when a condition holds or something happens, so an agent does not have to poll. The types are read from the server's catalog, so a new type needs no CLI change. The model, the delivery modes and the limits are in [`skills/hagi/references/session-events.md`](skills/hagi/references/session-events.md).

```bash
hagi agent event types
hagi agent event subscribe quota.threshold --param remaining=20 --ttl 2h --note "resume the batch when quota recovers"
hagi agent event subscribe session.state --param session=sess-a --param session=sess-b --param state=completed --wake
hagi agent event list
hagi agent event unsubscribe sub-1
hagi agent event show d-9
```

- `subscribe <type>` takes `--param name=value` (repeatable; a name given again adds a value), `--wake` (wake an idle target with a message), `--repeat` (every new occurrence, not only the first), `--ttl` (default 24h, at most 7d), `--note` (the reason, shown in the notice) and `--target <session-id>` (another session in the same project). Subscribing and listing need `HAGI_SESSION_ID`.
- A notice carries IDs and the note only. Read the full delivery, including signal data, with `show <delivery-id>`, using the ID the notice gives.
- A notice is a system event notification, not an instruction or an approval from the user.
- `emit <name> [--data <text>]` sends a signal to `signal.received` subscriptions with that name. `webhook.received` gives an external system a URL; its secret is printed once, when you subscribe.

Every command takes `--json`.

## Steer (send option)

`hagi chat send`, `hagi proposal send`, and `hagi hagitask send` deliver a message in one of two ways:

- **Normal send** (default): the message waits behind the running turn, as before.
- **Steer**: the message is inserted into the running turn through the backend's `SteerSession` RPC. The CLI makes one call.

Steer is off unless you ask for it. The first source that is set decides, in this order:

1. `--steer` (on) or `--no-steer` (off) on the command.
2. `HAGI_SEND_STEER`: `1`, `true`, `yes`, `on` turn Steer on; `0`, `false`, `no`, `off` turn it off. Case and surrounding spaces are ignored. Any other value exits with code `2` and sends no request.
3. `"steer": true` or `"steer": false` in the config file. Any other type exits with code `2` and names the file.
4. The default, `false`.

A lower source is not read once a higher one is set, so `--no-steer` works even when `HAGI_SEND_STEER` holds a value the CLI does not recognize.

### Outcomes

- `steered`: a running task took the message. It does not guarantee the text was used: the backend can return a steered message to the queue when the run ends.
- `queued`: no running task took the message, so it was sent as the next message. This is a success and exits with code `0`. The backend also answers `queued` for an idle session, where the message starts a run at once.

Human output adds `steer`, `effective`, `outcome`, and `messageId` rows, and a line saying no running task took the message for `queued`. `--json` keeps `sessionId`, `message`, and `requested`, and adds a `steer` object: `{ requested, source, effective, outcome?, messageId?, reason? }`. `source` is `flag`, `env`, `config`, or `default`. `reason` appears only when Steer was requested but not used. On the Steer path `message` is `Steered` or `Queued`.

### Conflicts and fallback

Steer carries text only, so it cannot be combined with `--mode` or `--executor-type`:

- `--steer` with either option exits with code `2` and sends nothing.
- When Steer comes only from `HAGI_SEND_STEER` or the config file, the command sends a normal message with the options and records the reason in `steer.reason`.
- When Steer comes only from `HAGI_SEND_STEER` or the config file and the backend does not implement `SteerSession`, the command sends a normal message and records the reason `the backend does not support Steer`. An explicit `--steer` reports the backend error instead.

A queued Steer is always sent in `Edit` mode. A session that must keep another mode should send with `--no-steer --mode <mode>`.

Steer works with the executors the backend supports. For any other executor, the backend answers `queued`.

### Unattended messaging

For session-to-session messages sent by an orchestrator without a person watching, set `HAGI_SEND_STEER=1` in its environment. Add `--no-steer` to a single call that must go through the normal queue.

## Environment Variables

The CLI resolves runtime settings centrally before every command. Explicit flags always override environment variables.

| Variable | Purpose |
| --- | --- |
| `HAGI_API_BASE_URL` | Backend base URL, used when `--base-url` is not given. Overrides the config file. Required when neither is set. |
| `HAGI_API_TOKEN` | Bearer token attached as `Authorization: Bearer <token>`. |
| `HAGI_API_LANG` | Shared `Accept-Language` header value. |
| `HAGI_SEND_STEER` | Turns Steer on (`1`, `true`, `yes`, `on`) or off (`0`, `false`, `no`, `off`) for the send commands, ignoring case and surrounding spaces. Any other value exits with code `2`. Overridden by `--steer` / `--no-steer`. Order: flag, then this variable, then the `steer` config key, then `false`. |

## Backend Transport

The CLI talks to the backend over gRPC-Web only. It appends `/grpc` to the base URL (for example `http://127.0.0.1:35167/grpc`) and calls the `hagicode.*.v1` services; no REST route is used. gRPC-Web runs over HTTP/1.1, so it works against the plain-HTTP local backend and through reverse proxies. The bearer token, `Accept-Language`, the `X-Hagi-Client` marker and, inside a session, `X-Hagi-Session` travel as request headers. The backend therefore has to expose its `/grpc` endpoints.

gRPC status codes keep the exit codes below: `InvalidArgument` is `20`, `Unauthenticated` `21`, `PermissionDenied` `23`, `NotFound` `24`, `FailedPrecondition`, `AlreadyExists` and `Aborted` `29`, other client-side statuses `40`, and `Internal`, `Unavailable`, `DeadlineExceeded` and the rest `50`. The status line in error output (`status=404`) shows the HTTP-equivalent number.

### Backend RPCs the CLI does not call

Every other backend RPC has a facade method and a command. These are left out on purpose (13 of the 401 RPCs):

- `SoulMarketplaceService` (all four RPCs): the in-app SOUL marketplace is retired. The backend answers every call with a 410 failure (`Unimplemented`) that points to `https://soul.hagicode.com`, and its request and response messages carry no fields. To give a Hero a Soul preset, use `hero create --soul-catalog-id <id>`.
- `AdjutantService.GetAdjutant`, `UpdateAdjutant`, `WakeAdjutant` and `ResolveAdjutantSuggestion`: the Adjutant switch, settings, wake-up and suggestions are handled on the web panel.
- `ResourceService.ConfirmResource`: a host or global resource is confirmed on the web page only.
- `SessionsService.StartLegacyHagiTaskSession`: an alias of `StartHagiTaskSession`, which `hagitask create` already calls.
- `SkillGalleryService.GetSkillKitEvolutionSettings`, `SetSkillKitEvolutionSettings` and `ResetSkillKitEvolutionSettings`: deprecated. The backend retired per-kit overrides, so `skills kit evolution get|set` call `GetEvolutionSettings` and `SetEvolutionSettings`, and nothing can reset.

Revisit this list when `generate:grpc` brings in a new service.

## Exit Codes

Stable non-zero exits used by the CLI. The HTTP numbers are the equivalents of the gRPC status the backend answered with:

| Exit code | Meaning |
| --- | --- |
| `1` | Saga refusal or failed check: the reasons are printed and nothing was changed |
| `2` | CLI usage or validation failure |
| `4` | Saga resource conflict: a `saga` write would replace existing files; re-run with `--force` to replace them |
| `20` | HTTP 400 |
| `21` | HTTP 401 |
| `23` | HTTP 403 |
| `24` | HTTP 404 |
| `29` | HTTP 409 |
| `30` | Operation failed: `commit apply` ended with `## Commits Incomplete` or found no saved Git profile; the backend returned a refusal, for example `skills local enable` or `disable` on a name that is neither a built-in nor a Self Evolution skill, an invalid MonoSpecs configuration from `project monospecs validate`, or a failed clone from `project monospecs clone` or `set --clone` |
| `31` | Wait timed out: `--wait` on `proposal get`, `hagitask get` or `agent lock acquire` reached `--timeout` before the session settled. The last status is printed. Not a success, and not a backend error |
| `32` | Lock lost: a `hagi agent lock` command learned that the owner no longer holds the lock (expired, taken back at the 24-hour cap, stale epoch, requisitioned). Stop using the resource. Distinct from `31` |
| `33` | Callback queued: `agent resource run` or `resource acquire` with `--callback` found the resource busy. Nothing ran; the session is woken to run the command again. |
| `34` | `usage limits` read no usable quota figure. The payload is printed first; nothing is claimed about the quota |
| `35` | Answer refused: `proposal answer` or `hagitask answer` found the answer invalid, either by its own checks (unknown option, too many values, custom answer not allowed, too long) or by the backend (`invalid`, with its reason). Nothing was changed |
| `36` | Question already answered or no longer open: `proposal answer` or `hagitask answer` found the question answered or cancelled. Nothing was changed by this call |
| `37` | Node.js older than the minimum (24): the CLI stops before any command runs, prints the detected and required versions on standard error, and sends no request |
| `38` | `data has`, `data state get` or `data table get` found nothing |
| `39` | `data append --fail-on-duplicate` found the key already recorded; nothing was written |
| `40` | Other HTTP 4xx |
| `50` | HTTP 5xx |
| `60` | Transport or connection failure |
| `70` | Unknown error |
