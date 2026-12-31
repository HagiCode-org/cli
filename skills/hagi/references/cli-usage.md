# CLI Usage

Use the built-in `hagi` first: it has the server's version. The repository builds and maintains it, but normal command execution should start from the built-in command rather than the source tree.

The CLI needs Node.js 24 or newer. On an older Node it exits with code `37` and a message that names the detected and required versions.

## Installation paths

The server package carries `bin/hagi`, built from this repository with the server's version. In a HagiCode session `HAGI_CLI_PATH` is its full path and `HAGI_CLI_DIR` its directory, already first on `PATH`. Nothing is published to npm or attached to a release.

### Built-in

```bash
hagi --help
"$HAGI_CLI_PATH" project list --json
```

### Source checkout

```bash
cd repos/cli && pnpm install
./dev-bin/hagi --help      # runs src/cli.ts with tsx; a server run from source reports it as HAGI_CLI_PATH
pnpm run build:single      # dist-single/hagi, one self-contained file
```

## Quick start

These examples use `hagi ...`, the built-in command (`HAGI_CLI_PATH`, directory first on `PATH` in a HagiCode session).

```bash
hagi --help
hagi project list --json
hagi proposal list --json
hagi saga list --path .
hagi chat list --json
hagi hagitask list --json
hagi hagitask create --title "Auto commit" --project-id <project-id> --prompt-id auto-compose-commit.en-US
```

## Shared runtime flags

Every command family supports the same runtime flags:

- `--base-url <url>`
- `--token <token>`
- `--lang <lang>`
- `--json`

Example:

```bash
hagi --base-url https://api.example.com --token "$HAGI_TOKEN" project list --json
```

Saga commands using `--path` accept these flags but do not read backend configuration or contact the backend, except `saga session create`, which calls the backend to find the registered project.

## Environment variables

Backend operations resolve runtime settings centrally before accessing the API.
Explicit flags always override environment variables.

| Variable | Purpose |
| --- | --- |
| `HAGI_API_BASE_URL` | Backend base URL, used when `--base-url` is not given. Overrides the config file. |
| `HAGI_API_TOKEN` | Bearer token attached as `Authorization: Bearer <token>`. |
| `HAGI_API_LANG` | Shared `Accept-Language` header value. |
| `HAGI_SESSION_ID` | Your own HagiCode session ID. Fallback for `--session` (`saga claim`, `saga mark`, the lock commands) and for `--master` (`saga session create`) when the flag is absent or blank. An explicit flag wins. |
| `HAGI_PROJECT_ID`, `HAGI_PROJECT_NAME`, `HAGI_PROJECT_PATH`, `HAGI_WORKING_DIRECTORY` | Set by HagiCode for an agent run, not read by the CLI. `HAGI_PROJECT_PATH` and `HAGI_WORKING_DIRECTORY` are file system paths. See [Session data](session-data.md#runtime-variables). |
| `HAGI_SEND_STEER` | Turns Steer on (`1`, `true`, `yes`, `on`) or off (`0`, `false`, `no`, `off`) for `chat`, `proposal` and `hagitask send`. Any other value exits with code `2`. See [Steer for send commands](#steer-for-send-commands). |

The server's instance paths (data, save, config and log directories, listen URLs) are not environment variables for an agent run. Read them with `hagi system paths [--json]`; it is read-only and returns no connection string or secret.

## Config file

The base URL can also be stored in a local config file:

```json
{ "baseUrl": "https://api.example.com", "steer": false }
```

The file is `$XDG_CONFIG_HOME/hagi/config.json`, or `~/.config/hagi/config.json` when `XDG_CONFIG_HOME` is unset. The `steer` key must be `true` or `false`; any other value exits with code `2` and names the file.

Base URL precedence, highest first: `--base-url`, then `HAGI_API_BASE_URL`, then `baseUrl` in the config file.
There is no default. When none of the three is set, a backend operation exits with code `2` and names all three sources.
The local Saga selector `--path` is the exception: it does not read this file, so malformed, unreachable, or absent backend
settings do not affect that local operation. The one exception is `saga session create`, which calls the backend even with `--path`.

## Command overview

```text
hagi
|-- project   list | repositories | create | update | delete | create-demo | validate-path | validate-branch | scan-repos | vaults | repository get | manifest set | git-watch | openspec | openspec-history overview|changes|change-files|specs|doc | paths | standard-words get|manage|save | prompt files|library|save|delete|collections|sync|global|refresh-images
|   `-- monospecs show | init | set | validate | reload | clone | remove-checkout
|-- proposal  list | create | optimize-description | validate | generate | annotate | execute | archive | status | complete | send | get | messages | answer | rename | unlinked list|file|import|count | cancel | queue status|cancel-pending|cancel-scheduled|steer | process tree|terminate | workspace files|diff|open|openspec | switch-agent
|-- saga      init | new | list | status | items | mark | claim | assert-owner | release | freeze | check | tick | block | set-status | amend | archive | session create | session list | log append | remote list|summary|file
|-- vault     list | create | update | delete
|   `-- files list | preview
|-- session   continuation | telemetry get|list|export | unread | read | portrait   (any chat, proposal or HagiTask session)
|-- chat      list | get | messages | create | rename | archive | delete | send | answer | cancel | pause | queue status|cancel-pending|cancel-scheduled|steer | process tree|terminate | workspace files|diff|open | switch-agent | cession-id
|-- hagitask  list | catalog | check | schema | create | delete | send | get | messages | answer | cancel | queue status|cancel-pending|cancel-scheduled|steer | process tree|terminate | workspace files|diff|open | switch-agent | source | gallery
|-- cadence   trigger list|get|create|update|delete|enable|disable|bind|unbind|bindings|run | task list|get|create|update|delete|run | firing list|confirm|cancel | fire | schedule
|-- loop      list | templates | get | rounds | create | convert | ledger set | settings | resolve-decision | note | enable | disable | stop | run | wake | sleep | archive | pause-all
|-- skills    local list | enable | disable | detail | check
|   |-- base  list | add | remove | rescan | exclude | rules | enable | disable
|   |-- kit   list | get | create | rename | delete | skills | base-skills list | set | add | remove | files list | get | set | remove | evolution get | set
|   `-- preset list | install | enable | disable | uninstall | refresh | gallery-install
|-- hero      list [--all] | get | equipment list | create | batch-create | update | clone | delete | skills list | train | untrain | reset | dashboard | cli enable|disable|clear-icon | model create|update|sync|delete | emergency get|set | default get|set | scenario | achievements | template | avatar (catalog|list|portrait|...)
|-- usage     limits [--provider] [--wait-until-above <percent> --max-wait <seconds> --jitter-seconds <seconds>] | history | hourly | rates | battle-report | timeline | timeline-samples
|-- git       config get|set | status | changed-files | branch | remotes | stage | unstage | commit | push | pull | rebase
|-- magpie    config get|save | test | status | catalog | refresh
|-- config    frontend | phrases | favorite | quick-action | docs | voice-reminders | chat-profile | images | hagi-input | repository-selection list|record|import
|-- system    info | paths [--json] | container | deployment | version | release-notes | promotes | cli-metadata | planning-directions list|get|set | time | diagnostics | announce-restart --in <duration> [--note <text>] | app
|-- agent     lock acquire | status | renew | heartbeat | release | requisition | list
|   |-- event   types | subscribe | list | unsubscribe | emit | show
|   `-- resource list | show | history | report | register | run | acquire | release
```

## Saga commands

Each command requires exactly one nonempty project selector:

- `--path <directory>` resolves a local directory on the CLI host. Relative paths use the current working directory. This
  selector does not read backend configuration or make API calls, except in `saga session create`, which looks up the
  registered project through the backend. Shared backend flags do not change its behavior otherwise.
- `--project-id <id>` reads the project list through the configured backend. Its project path must be a directory available
  on the machine running the CLI; the CLI does not execute filesystem operations remotely.

Missing, empty, or conflicting selectors exit `2` before backend access or file writes. Paths with spaces should be quoted.
Shared `--base-url`, `--token`, `--lang`, and `--json` options are accepted.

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
hagi saga session create --saga demo --path "./My Project" --title "T1 implementation" --role implementation --master orchestrator-1 --item T1 --json
```

`saga session create` takes its execution token from `SAGA_EXECUTION_TOKEN` only; `--token` is refused. It creates a Worker
chat session and records it in `runtime/sessions.md`. See [`saga.md`](saga.md#worker-sessions) for its metadata, record and exit codes.

For offline use, the built-in `hagi` needs no download; the local `--path` operation itself does not need backend access.

## Batches

Where a command has `--batch <file|->` (the `hagi data` ones below and the Backlog writes in [`backlog.md`](backlog.md), and the Cadence writes in [`cadence.md`](cadence.md)), send several writes or lookups in one call: it is one backend call, and all or nothing. The session cleanup commands, the Hero writes the skill writes, the community preset and HagiTask source writes and the [Loop writes](loop.md#many-at-once) are the exceptions to all or nothing (below). A command without `--batch` takes one object per call.

```bash
hagi chat delete|archive --batch <file|->                  # "<session-id>" or {"sessionId"}
hagi hagitask delete --batch <file|-> [--delete-files]     # "<session-id>" or {"sessionId","deleteFiles"?}
hagi session read --batch <file|->                         # "<session-id>" or {"sessionId"}
hagi session portrait --batch <file|-> [--visibility <c>]  # "<session-id>" or {"sessionId","visibility"?}
hagi chat|proposal|hagitask queue cancel-pending --batch <file|-> [--session-id <id>]    # {"sessionId"?,"index"}
hagi chat|proposal|hagitask queue cancel-scheduled --batch <file|-> [--session-id <id>]  # "<message-id>" or {"sessionId"?,"messageId"}
```

Each entry of these succeeds or fails on its own; 1 to 1000 entries, one call, no read before it. Output keeps the entry order, one result per entry (`--json`: `{ results: [{ sessionId, success, message, errorStatus?, errorCode?, ... }], count, succeeded, failed }`). Exit `30` when any entry failed: report which ones, and do not rerun the ones that succeeded. Every `index` of `cancel-pending` is a position in the queue as `queue status` showed it before the call, so do not adjust the later ones for the earlier ones.

The Hero and Hero model writes take `--batch` the same way:

```bash
hagi hero create --batch <file|-> [--cli <id>] [--model <id>]  # "<name>" or {"name","cli","model","description"?,"disabled"?,"sortOrder"?,"soulCatalogId"?,"skillKit"?:[]}
hagi hero update --batch <file|->                              # "<name-or-id>" or {"hero","name"?,"description"?,"enable"?,"disable"?,"sortOrder"?,"cli"?,"model"?,"skillKit"?:[],"clearSkillKit"?,"effort"?,"clearEffort"?}
hagi hero delete --batch <file|-> --yes                        # "<name-or-id>" or {"hero"}
hagi hero model create --batch <file|->                        # the same object as --from
hagi hero model update --batch <file|->                        # {"id", plus the same fields as --from}
hagi hero model delete --batch <file|-> [--agent-cli-id <id>]  # "<model-id>" or {"id","agentCliId"?}
```

1 to 1000 entries, one call, and the CLI reads nothing first: the server reads each Hero, the equipment and the Skill Kits, and `update` changes only what the entry names. Other options of the command are defaults for the entries. Each entry succeeds or fails on its own; results keep the entry order (`--json`: `{ results: [{ success, message, errorStatus?, errorCode?, heroId?, name?, modelId?, agentCliId?, syncImpact? }], count, succeeded, failed }`). Exit `30` when any entry failed: report which ones, and do not rerun the ones that succeeded. A model update result carries `syncImpact` (affected Heroes and the `hero model sync` token). `hero create --batch` is not `hero batch-create`, which makes up to 10 Heroes of one AgentCLI and model, all or none.

The skill writes take `--batch` too (skill and Skill Kit commands, and the Hero skill states):

```bash
hagi hero skills train|untrain --batch <file|-> [--skill <slug>...]    # "<hero>" or {"hero","skill"?:[]}
hagi hero skills reset --batch <file|-> [--all --yes]                  # "<hero>" or {"hero","skill"?:[],"all"?}
hagi skills local enable|disable --batch <file|->                      # "<skill-name>" or {"skillName","skillKit"?}
hagi skills base enable|disable --batch <file|-> [--base-id <id>]      # "<slug>" or {"baseId","skillSlug"}
hagi skills base add --batch <file|->                                  # "<directory>" or {"path","label"?}
hagi skills base remove|rescan --batch <file|->                        # "<base-id>" or {"baseId"}
hagi skills base exclude --batch <file|->                              # "<base-id>" or {"baseId","folder"?:[]}
hagi skills base rules --batch <file|->                                # {"baseId","rules":[{"folder"?,"kitIds":[],"exclusive"?}]}
hagi skills kit create --batch <file|->                                # "<name>" or {"name"}
hagi skills kit rename --batch <file|->                                # {"kit","name"}
hagi skills kit delete --batch <file|-> --yes                          # "<kit>" or {"kit","confirmedBoundHeroes"?}
hagi skills kit base-skills set --batch <file|->                       # {"kit", and one of "builtIn"/"installed"/"exclusiveInstalled", "baseSkills" or "clear"}
hagi skills kit base-skills add|remove --batch <file|->                # {"kit","builtIn"?:[],"installed"?:[],"exclusiveInstalled"?:[] (add only)}
hagi skills kit loads-for-every-hero --batch <file|-> [--enable|--disable]  # "<kit>" or {"kit","enable"?,"disable"?}
hagi skills kit files set --batch <file|->                             # {"kit","name","file" or "description"}
hagi skills kit files remove --batch <file|-> --yes                    # {"kit","name"}
```

A `kit` is a Skill Kit name or id and a `hero` a Hero name or id; the server resolves them and reads the stored base skills and Hero skill states, so the CLI reads nothing first. Entries run in order, so a later entry sees what an earlier one changed. Results are `{ results: [{ success, message, errorStatus?, errorCode?, id?, name?, heroId? }], count, succeeded, failed }`, in entry order, and the command exits `30` when any entry failed. A malformed entry (unknown member, missing value, unreadable `file`) refuses the whole batch with exit `2` before anything is sent. `skills kit files set --batch` sends the files in one request, so keep it to small files. There is no batch for skill installs or the Self Evolution settings.

The community preset and HagiTask source writes take `--batch` the same way:

```bash
hagi skills preset enable|disable|uninstall --batch <file|->           # "<preset-id>" or {"id"}
hagi hagitask source add --batch <file|->                              # {"path","name"?}
hagi hagitask source enable|disable|remove --batch <file|->            # "<source-id>" or {"id"}
```

1 to 1000 entries, one call, nothing read first. Each entry succeeds or fails on its own; results are `{ results: [{ success, message, errorStatus?, errorCode?, id?, name? }], count, succeeded, failed }`, in entry order, and the command exits `30` when any entry failed. `--id`, `--path` and `--name` cannot be used with `--batch`. A source `path` is an absolute directory as the server sees it, and removing a source leaves its files on disk. There is no batch for preset installs or refresh, or for `hagitask source reorder`, which already takes the whole order in one call.

## Data vault commands

`hagi data` reads and writes the ledgers, run states and tables of a `data` vault (the built-in one unless `--vault <id>` is given). The project is `--shared` or `--project <id|name>`, else `HAGI_PROJECT_ID`. Every command takes `--json`; writes take `--writer <name>`.

```bash
hagi data list
hagi data append <ledger> --task <task> --key <key> [--field a=b] [--data <json>] [--ts <time>] [--correct] [--fail-on-duplicate]
hagi data has <ledger> --key <key>
hagi data count <ledger> [--since 24h] [--until <time>] [--where a=b]
hagi data query <ledger> [--since] [--until] [--where] [--limit] [--offset] [--all-revisions]
hagi data state get|set|history <task> [--data <json>] [--expect-revision <n>]
hagi data table upsert|get|delete|history <table> --key <key> [--task <task>] [--data <json>] [--merge] [--expect-revision <n>]
hagi data table query <table> [--where a=b] [--limit] [--offset]
hagi data append|has <ledger> --batch <file|->
hagi data table upsert|get|delete <table> --batch <file|->
```

`append` reports `appended` or `duplicate` and exits `0` for both; `--fail-on-duplicate` exits `39` on a duplicate. `has`, `state get` and `table get` exit `38` when nothing is found. A revision mismatch exits `29`. When to use which form, and how to design keys, is in [`data-vault.md`](data-vault.md).

## Project repositories

`project repositories --id <project-id>` is read-only. It reads the same aggregation snapshot as `project list` and prints one project's repositories: name, path relative to the project root (for example `repos/cli`), display name, type and branch, with the project's MonoSpecs flag. The `path` values are the ones a proposal's `Repository scope` names.

```bash
hagi project repositories --id <project-id> --json
```

`project repository get --id <project-id> [--repository <name-or-path>]` reads one repository and its `.hagicode/project.yaml` manifest (name, icon, Skill Kits with their settings); no `--repository` means the project's own repository. `project repository manifest set` changes the manifest: `--name`, `--icon`, `--remove-name`, `--remove-icon`, `--skill-kit <id[:key=value,...]>` (repeatable, replaces the whole list) or `--no-skill-kits`. Values you do not mention stay as they are. Run it only when the user asks to change a manifest.

`project openspec-history` is read-only and separate from `project openspec` (the current changes by id or path): `overview` lists the sources, then `changes` (`--status all|active|archived`, `--query`, `--page-size`, `--page-token`), `change-files --change <name>`, `specs` and `doc --scope active-change|archived-change|main-spec --name <name> --path <file>` read one source. `change-files` returns the files, the artifacts (status and missing dependencies) and the task progress of the change; `--json` is `{ files, artifacts, artifactSource, taskProgress? }`. `--source <id-or-name>` is needed only when the project has more than one source. A missing document exits `24`.

```bash
hagi project repository get --id <project-id> --repository repos/web --json
hagi project openspec-history overview --id <project-id> --json
hagi project openspec-history doc --id <project-id> --scope main-spec --name cli
```

`git changed-files --project-id <id> [--repository-path <path>]` lists the changed files with the staged and unstaged reason of each. It exits `30` with the backend message when the repository cannot be read.

An unknown project id exits with code `24` and prints no list.

## MonoSpecs commands

`project monospecs` manages a project's MonoSpecs configuration (`monospecs.yaml`) and the local checkouts of its repositories. The CLI only sends requests; the backend reads and writes files and runs Git on its own host. To edit `.hagicode/monospecs.yaml` or a repository's `.hagicode/project.yaml` directly on disk (initialize, add repositories from URLs, set the workflow label, reorder, Skill Kits), use `hagi monospecs ...` and `hagi project-file ...` instead; they need no backend. See [`project-files.md`](project-files.md).

- `show --id <id>` prints the document: version, repo directory, config path, commit-when-archive, and one row per repository with its local Git state. A repository that is not a valid Git checkout is marked `missing or not a Git repository`. OpenSpec notices (`openSpecNotices`, a stable `code` and a project-relative `path`) are listed when the backend reports any. `--yaml` adds the YAML preview; `--json` emits the same fields plus `code` and `metadata`.
- `init --id <id>` initializes the configuration; an already initialized project returns its document.
- `set --id <id>` changes the document. Options: `--version`, `--repo-directory`, `--commit-when-archive <true|false>`, repeatable `--add-repository <path>` and `--remove-repository <path>`, `--clone`. `--url`, `--name`, `--display-name` and `--type` require exactly one `--add-repository`. `--clone` needs at least one addition. The CLI reads the document, applies the change and saves the complete document; it strips local Git state fields before saving. Duplicate additions and unknown removals fail before any save.
- `validate --id <id>` validates the configuration. It exits `30` when the backend reports it invalid, after printing every error.
- `reload --id <id>` rereads `monospecs.yaml` on the backend host and refreshes Git state.
- `clone --id <id>` clones missing repositories. Repeat `--path <path>` to select some; `--include-optional` adds optional repositories when no `--path` is given. Every result row is printed; any `failed` row exits `30`.
- `remove-checkout --id <id> --path <path>` deletes one configured repository's local checkout. Dirty, unpushed or no-upstream checkouts are refused (exit `29`); the hint suggests `--force` when the refusal can be overridden. The configuration file is not changed.

Only configured repositories can be cloned or removed, and the backend confines paths to the project root. Exit codes: `2` usage (no request sent), `20` backend validation with field errors, `24` project not found, `29` conflict, `30` invalid configuration or failed clone.

```bash
hagi project monospecs show --id <project-id> --json
hagi project monospecs set --id <project-id> --add-repository repos/api --url <git-url> --clone
hagi project monospecs remove-checkout --id <project-id> --path repos/api --force
```

## Proposal commands

`proposal get` reads one proposal session. With `--wait` it polls until the status settles, so a stage can be followed without guessing. `proposal messages` reads its messages, newest first.

```bash
hagi proposal get --session-id <session-id> --wait --timeout 900 --json
hagi proposal messages --session-id <session-id> --last 1 --json
```

- `--wait` settles on any status other than Optimizing, Openspecing, Executing or Archiving. WaitingForReply counts as settled, because a person must answer.
- `--timeout`, `--interval` and `--grace` are seconds and need `--wait`. `--interval` must be less than `--timeout`. A timeout exits `31`.
- `proposal messages --pending-question` prints only the pending question of the session, from the same read; it exits `24` when none is pending. `proposal answer` answers that question. See [Answering a pending question](#answering-a-pending-question).
- Which stage each command starts, and how to follow a run, is in [openspec-workflow.md](openspec-workflow.md).

### Create with optimization skipped

`proposal create --skip-optimization` moves the new session straight to `Drafting` without the AI description optimization. Use only for text that is already optimized; otherwise omit the flag. With the flag, `--proposal-name <name>` is required, because optimization would otherwise have written the name. The decision rules and examples are in [proposal-flow.md](proposal-flow.md#skipping-optimization).

```bash
hagi proposal create --project-id <project-id> --chief-complaint "Repository scope
Writable repositories:
- repos/web
Read-only repositories:
- none

<final, already optimized text>" --title "<title>" --skip-optimization --proposal-name "<proposal-name>" --json
hagi proposal generate --session-id <session-id> --proposal-content-language <language>
```

- Sends `skipOptimization` and `proposalName` only when the flag is given. `--skip-optimization` without `--proposal-name <name>` and `--proposal-name` without the flag both fail with a usage error before any request. No AI provider is called, and the title and description are stored as submitted.
- The session records the `optimizationSkipped` metadata marker. Generation is not started automatically from the CLI; run `proposal generate` next.
- Human output says `Proposal created (optimization skipped)`. The `--json` output keeps the same keys.

## Chat reads and message paging

`chat get` is a plain read using the shared session summary: JSON is `{ session }`. It does not start or wait for work. There is no chat `--wait` or `chat answer` command; proposal/HagiTask wait and answer behavior is unchanged.

```bash
hagi chat get --session-id <session-id> --json
hagi chat messages --session-id <session-id> --json
hagi chat messages --session-id <session-id> --page 2 --page-size 50 --order desc --json
hagi proposal get --session-id <session-id> --json
hagi proposal messages --session-id <session-id> --page 2 --page-size 50 --order desc --json
```

`chat rename --session-id <id> --title <title>` changes only the title: it reads the session and writes description, status and metadata back unchanged. `--json` prints `{ session }`. `proposal rename` changes the proposal name, not the title, and there is no proposal title command: a proposal title is tied to its proposal name, so use `proposal optimize-description` to change both.

- `chat messages`, `proposal messages`, and `hagitask messages` share paging. Without flags: page 1, descending, page size omitted (backend default **50**, maximum **200**).
- `--page` and `--page-size` accept positive safe integers. `--order` accepts only `asc` or `desc`; ascending pages are not locally reversed. Partial paging options keep the other defaults.
- `--last <n>` requests one descending page of n newest messages, subject to the backend's 200-message cap. It cannot mix with any explicit `--page`, `--page-size`, or `--order`, even their default values. Invalid/conflicting options fail before a backend call.
- JSON retains every returned message and actual `page`, `pageSize`, `totalCount`, and `totalPages`, including clamping. No automatic page merging or complete-history guarantee. `--pending-question` still searches only the requested page with the same read.

For fresh-thread recovery, pass the explicit existing HagiCode session ID, not a provider thread ID or an assumed `HAGI_SESSION_ID`. Use the session's `chat` or `proposal` get/messages commands and older pages to recover the task, decisions, latest instructions, and remaining authorized work. Reuse the existing connection; use `hagi` on PATH or `"$HAGI_CLI_PATH"`. Report exact retrieval blockers without guessing context, credentials, or a backend address. Do not create another session, self-send, answer, or trigger a lifecycle action just to continue. Stay within the current stage and repository authorization; report readiness when no authorized work remains. See [session-data.md](session-data.md#recovering-context-in-a-fresh-provider-thread).

## Session metadata

`chat create`, `proposal create` and `hagitask create` take write-once metadata entries. An orchestrator marks the sessions it starts with them, for example a master marker and worker markers, and finds them again through `userMetadata`.

```bash
hagi chat create --title "Master" --project-id <project-id> --metadata role=master --metadata batch=2026-11-07 --json
hagi chat create --title "Worker 1" --project-id <project-id> --metadata role=worker --metadata master=<master-session-id> --json
printf '{"role":"worker","master":"<master-session-id>"}' | hagi chat create --title "Worker 2" --project-id <project-id> --metadata-json - --json
hagi proposal create --project-id <project-id> --chief-complaint "<text>" --default-title --metadata role=worker --metadata master=<master-session-id> --json
hagi hagitask create --title "Worker 3" --project-id <project-id> --prompt-id <prompt-id> --metadata role=worker --metadata master=<master-session-id> --json
```

`hagitask create` has no metadata field in its request, so it writes the entries with one more call after the session is created. If that call fails, the session exists without its metadata and the error names the session id.

- `--metadata key=value` is repeatable. The text is split at the first `=`, so a value may contain `=`.
- `--metadata-json <file|->` reads a JSON object of string values from a file, or from stdin with `-`. It is repeatable.
- A key may appear once across both options. A missing `=`, an empty key, a repeated key, or JSON that is not an object of string values exits `2` before any request is sent.
- Backend limits: at most 16 entries; a key of 1 to 64 characters matching `^[a-z][a-z0-9._-]{0,63}$`; a value of 1 to 512 characters with no control characters. The backend's message is printed as it is, and the session is not created.
- Write-once: the entries are set at creation and cannot be changed later. Do not put secrets in them: every reader of the session can see them.
- Output: `--json` of `chat create`, `chat list`, `proposal create` and `proposal get` carries `userMetadata` (an object of string values) when the session has entries. The human output adds one `userMetadata` line, keys sorted. A session without entries has no `userMetadata` field.

## Session commands

`hagi session` works on any session (chat, proposal or HagiTask). Read-only; the only file it writes is the `--output` of `telemetry export`.

- `session continuation --session-id <id> --target-kind <proposal|session|hagitask> [--locale <locale>] [--next-step <text>]...` prints the continuation text, `Edit scope` and `Reference scope`. `--target-kind` is required and checked before any call. `--json` prints the response. The backend may summarize first.
- `session telemetry get --session-id <id>` prints one record: startup, end status, loaded skills, invocations, tool calls, edited files, tokens and turns, and a `Dynamic Skill Kits` block with the `dynamic-kit` selection entries. Collection off is reported as such, not as zero statistics.
- `session telemetry list --from <time> --to <time>` pages summaries (`--from` inclusive, `--to` exclusive, RFC 3339). Filters: `--agent-cli`, `--model`, `--hero`, `--end-status running|interrupted|failed|completed`; paging: `--page-size`, `--continuation-token`.
- `session telemetry export --from <time> --to <time> [--output <file>]` prints or writes every full record of the range as JSON.

Exit `2` covers a missing or invalid flag (bad time, `--from` not before `--to`, unknown target or end status) before any backend call.

## HagiTask commands

A HagiTask is a preset task with a structured input. Use the schema-first flow: list the tasks, read one task's schema, write the input file from the schema, then create the session.

```bash
hagi hagitask list --json
hagi hagitask schema --task-id <task-id>
hagi hagitask schema --task-id <task-id> --json
hagi hagitask create --title "<title>" --project-id <project-id> --task-id <task-id> --input input.json --json
hagi hagitask get --session-id <session-id> --wait --json
hagi hagitask messages --session-id <session-id> --last 1 --json
hagi hagitask send --session-id <session-id> --content "Retry with a smaller diff"
```

`hagi hagitask get` and `hagi hagitask messages` take the same options as the proposal commands above.

Scope flags of `hagitask create` build the request `scope` (repositories, vaults, projects). They replace the removed `targets`, `targetScopes` and `derived.targetScopeMarkdown` input keys and the removed request fields `outputVaultId`, `referenceVaultIds`, `editableVaultIds` and `targetProjects`; the backend rejects those keys by name.

- `--repository [<selection id>=]<path>:<read|write>`: explicit repository, repeatable. Without a selection id the task must have exactly one repository selection (read from the schema, one call); with several, pass the id, for example `--repository targetRepositories=repos/web:write`. The usage error lists the ids.
- `--all-repositories [<selection id>=]<read|write>`: every repository of the project for a selection. It cannot be combined with `--repository` on the same selection.
- `--project <project id>:<read|write>`: another project, repeatable.
- `--output-vault-id <id>`, `--reference-vault-id <ids...>`, `--editable-vault-id <ids...>`: vault roles in `scope.vaults`.
- A top-level `scope` key in the `--input` file is the request scope. It cannot be combined with any scope flag (exit `2`, no request). The CLI sends the rest of the input unchanged.
- Usage errors (exit `2`) name the flag and the value and send no request: an access other than `read` or `write`, an empty path or project id, a repeated path in one selection, a conflicting selection, or a missing or ambiguous selection id.
- `create --json` also prints the built `scope` at the top level (`null` when none was built).

Example: `hagi hagitask create --title "Refactor auth" --project-id <id> --task-id <task-id> --repository repos/web:write --repository repos/cli:read --reference-vault-id vault-docs --project <other-project-id>:read --json`. `hagi hagitask answer` answers the pending question of a HagiTask session, as described in [Answering a pending question](#answering-a-pending-question).

## Answering a pending question

When an agent asks the user a question, the session stops at `WaitingForReply`. Four steps follow, for `proposal` and `hagitask` alike:

```bash
hagi proposal get --session-id <session-id> --wait --json                 # 1. wait: settles at WaitingForReply; the output names the pending question
hagi proposal messages --session-id <session-id> --pending-question       # 2. read the question: header, numbered options, single or multi-select, custom answer, state
hagi proposal answer --session-id <session-id> --option staging           # 3. answer: --option (label or 1-based number), --text, --input <file|->, or --reject
hagi proposal get --session-id <session-id> --wait --json                 # 4. wait again for the run to continue
```

- `answer` reads the newest messages once, finds the pending question, checks the answer against it, and sends one request. It never retries. `--option` repeats for a multi-select question; a label that is a number goes through `--input`. `--question <n>` addresses one question (default 1). A prompt with several questions is answered with `--input`, a JSON document such as `{"answers":[{"question":1,"options":["staging"]},{"question":2,"text":["a note"]}]}`; `--input` cannot be combined with `--option`, `--text`, `--question` or `--reject`.
- Exit codes: `0` accepted (`delivered` or `resumed`); `35` the answer was refused, by the CLI before sending or by the backend, with the reason printed; `36` the question was already answered or is no longer open; `24` no pending question, or the message or question was not found. A usage error exits `2` before any request.
- A secret question's answer never appears in the output, the `--json` result or an error message.
- `messages --pending-question --json` prints `{ sessionId, messageId, userQuestion }`. `wait.pendingQuestion` in the `--wait --json` output names the question at `WaitingForReply`; the five existing `wait` fields do not change.
- **`answer` changes session state.** Run it only on an explicit user request or an explicit Saga instruction. Never answer on your own judgment: when a question is pending and nobody has asked you to answer it, tell the user and wait.

Super Commit is a prompt, not a preset task, so it has no schema and takes no `--input`. Start it with a prompt id:

```bash
hagi hagitask create --title "Commit the CLI changes" --project-id <project-id> --prompt-id auto-compose-commit.en-US --json
```

Start one only when the user asked for it. See [super-commit.md](super-commit.md) for its options, its result and when to start it.

- `schema` (human view) lists the target scope, commands and parameters, with each required parameter marked `yes`, then the requirements, scenes, endpoint and an example command. `--json` adds the input JSON Schema and the example request body.
- `create` needs `--title`, `--project-id`, and either `--task-id` or `--prompt-id`. `--input <file|->` needs `--task-id`. The input must be a JSON object. The CLI does not check its keys; the backend does, and it rejects a key that the schema does not list and a missing required value. A rejection is printed unchanged and no session is reported.
- `create --json` prints `{ session, presetTaskId, promptId, scope, requested }`, where `scope` is the built scope (or `null`). Read the session id from `session.sessionId`. `requested` carries `heroId` or `heroName` when a Hero was given, and `session.chatHero` names the Hero the backend bound when it returns one.
- `create --hero <name-or-id>` picks the Hero. A GUID is sent as `heroId`; any other value is sent as `heroName` (trimmed, matched without regard to case). Give `--hero` or `--hero-id`, not both: that is a usage error (exit `2`) and sends nothing. A blank value is also exit `2`. An unknown name, or both fields in one request, fails with the backend's message and creates no session. Needs a backend that includes the `hero_name` field; an older backend ignores the name and runs its default Hero.

Example `input.json` for a task with one required input:

```json
{
  "inputs": {
    "commitScope": "cli"
  }
}
```

Migration: `hagi hagitask create` and `hagi hagitask send` replace the former `autotask` commands. There is no alias, so `hagi autotask` fails as an unknown command.

## Steer for send commands

`hagi chat send`, `hagi proposal send` and `hagi hagitask send` have two delivery modes. A normal send waits behind the running turn, as before. A Steer inserts the text into the running turn through one `SteerSession` call. Steer is off by default.

Options: `--steer` requests Steer for one call; `--no-steer` forces a normal send for one call. Without either flag, the first set source decides: `HAGI_SEND_STEER` (values above), then the `steer` config key, then `false`. `--no-steer` overrides `HAGI_SEND_STEER=1`.

Outcomes:

- `steered`: a running task took the message. It is not proof the text was used; the backend can requeue it when the run ends.
- `queued`: no running task took it, so it was sent as the next message. Exit code `0`. An idle session also answers `queued`, and the message then starts a run at once, so do not read `queued` as "waiting".

```bash
hagi chat send --session-id <session-id> --content "Check the diff" --steer --json
```

The `--json` output keeps `sessionId`, `message` and `requested`, and adds a `steer` object: `{ requested, source, effective, outcome?, messageId?, reason? }`. `source` is `flag`, `env`, `config` or `default`. On the Steer path `message` is `Steered` or `Queued`. `reason` appears only when Steer was requested but not used.

Conflicts and fallback:

- `--steer` with `--mode` or `--executor-type` exits with code `2` and sends nothing.
- Steer from `HAGI_SEND_STEER` or the config file, combined with `--mode` or `--executor-type`, sends a normal message with those options and sets `reason`.
- Steer from `HAGI_SEND_STEER` or the config file, against a backend without `SteerSession`, sends a normal message with the reason `the backend does not support Steer`. An explicit `--steer` returns the backend error instead.

A queued Steer is always sent in `Edit` mode. To keep another mode, use `--no-steer --mode <mode>`.

For unattended session-to-session messages, set `HAGI_SEND_STEER=1` in the orchestrator's environment. Use `--no-steer` on a single call that must take the normal queue.

## Cadence commands

`hagi cadence` (节律) manages saved, time-free HagiTask definitions and the triggers that fire them. All commands except `fire` take `--project-id <id>`; `create` and `update` take `--input <file|->`, and the write commands take `--batch <file|->` for many objects in one call. The command reference, the document shapes and the decider call are in [`cadence.md`](cadence.md).

```bash
hagi cadence trigger list --project-id "$PROJECT_ID"
hagi cadence trigger run --project-id "$PROJECT_ID" --id trg-code-sweep
hagi cadence firing list --project-id "$PROJECT_ID" --outcome skipped --page-size 20
```

## Loop commands

Agent Loops (`hagi loop`) are described in [`loop.md`](loop.md).

## Skills commands

`skills local list` shows each installed skill with its origin (`user`, `built-in` or `self-evolution`), its enabled state for built-in and Self Evolution skills (`yes` or `no`, shown as `-` for user skills), its version, scope, agents and path. A Self Evolution skill also shows its status (`ready`, `invalid`, `conflict` or `flagged`) in a Status column, which appears only when at least one Self Evolution skill is installed. `--json` returns the same data with the `origin`, `builtIn` and `selfEvolution` (`enabled`, `status`, `version`) fields. The listing never prints a skill's content.

```bash
hagi skills local list
hagi skills local list --skill-kit "Backend Team" --json
hagi skills local enable --skill-name hagi
hagi skills local disable --skill-name hagi --json
hagi skills local disable --skill-name evolved-skill --skill-kit "Backend Team"
```

- `enable` and `disable` take `--skill-name` and change one built-in or Self Evolution skill. Without `--skill-kit`, a built-in skill with the same name is changed first, and the output then says the Self Evolution skill is in conflict. With `--skill-kit <name-or-id>`, `list`, `enable` and `disable` target that custom Skill Kit's Self Evolution skills. A name that is neither exits with `30`. They apply to agent runs that start afterwards, and they never delete or edit the skill's files.

`skills kit` manages Skill Kits (`default` is the Global Skill Kit, followed by custom kits), their manual base skills, the skills each kit loads (`skills kit skills`), and the single set of Self Evolution review settings (`evolution get|set`; per-kit overrides and `evolution reset` no longer exist):

```bash
hagi skills kit list --json
hagi skills kit get --kit "Backend Team"
hagi skills kit create --name "Backend Team"
hagi skills kit rename --kit "Backend Team" --name "Platform Team"
hagi skills kit base-skills list --kit "Platform Team"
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

- `skills kit loads-for-every-hero --kit <name-or-id> --enable|--disable` turns the load for every Hero on or off, in addition to the Kits each Hero is bound to. `kit list` and `kit get` show it as `Every Hero` (`loadsForEveryHero` in JSON). The core kit always loads for every Hero. Exactly one flag is required (exit `2` otherwise).
- `skills kit delete` requires `--yes`; if Heroes are bound to the kit, pass `--confirmed-bound-heroes <n>` matching the current bound Hero count (otherwise the backend refuses with exit `29`).
- A scan Kit (kind `scan`, read-only) is generated per registered skill base and per Git scope: a skill belongs to the nearest folder at or above it, up to the base folder, that holds a `.git` entry, and skills outside any nested repository belong to the base folder. A base folder with skills in several child repositories therefore yields one scan Kit per repository and no Kit of its own. The base-folder Kit keeps the id `scan-<baseId>`; any other Kit is `scan-<baseId>.<hash>` and reports its scope in `sourceScope`. `skills base list` shows the ids under `scanKits` (`--json` adds `scanKitId`, `scanKits[].scopePath` and each skill's `scanKitId`). Skill keys `<baseId>/<slug>` do not change. A Hero still bound to `scan-<baseId>` of a split base loads the skills of every scan Kit of that base.
- `skills kit base-skills set` also accepts `--input <path-or->` (a JSON array or `{ baseSkills: [...] }`) or `--clear`. `add` and `remove` preserve existing manual base skills without re-sending rule-only members.
- `skills kit files` reads and writes the three kit files of a scan Kit: `kit.json` (limit 16 KiB), `icon.avif` (30 KiB, a valid AVIF, draw it 256x256) and `README.md` (64 KiB). `set` takes `--file <path>`, or `--description <text>` for `kit.json` (writes `{ "schemaVersion": 1, "description": ... }`, description at most 500 characters), and checks name, size and format before any backend call. `get` prints a text file; `icon.avif` needs `--out`. `remove` needs `--yes`. A Kit that is not a scan Kit is refused with exit `2`.
- `skills check [--path <folder>]` checks one skill folder on disk and needs no backend: front matter `name` and `description`, `name` is kebab-case and equals the folder name, and an `icon.*` of at most 128 KiB whose bytes match its extension. It exits `30` on an error; run it before `skills base rescan`.
- `skills kit evolution get` and `set` read and change the one set of settings every kit shares (`--window-days` 1-90, `--max-sessions` 1-1000, `--dry-run` / `--no-dry-run`). `--kit` is accepted only for `default`; any other kit exits with `2` because per-kit overrides were retired.
- `skills kit skills [--kit <name-or-id>]...` lists the loadable skills of each kit in request order (slug, name, source, global enabled state, member key); no `--kit` means the Global Skill Kit. `--json` returns `{ kits: [{ kitId, rows }] }`.

## Agent lock commands

`hagi agent lock` takes turns on a shared resource with other agents. The full protocol, the numbers and the seven agent rules are in [`resource-lock.md`](resource-lock.md); read it before using these commands. There is no top-level `hagi lock`.

```bash
hagi agent lock acquire --lock-id eu-1/duckov --owner sess-7f2c
hagi agent lock acquire --server eu-1 --game duckov --owner sess-7f2c --wait --timeout 900
hagi agent lock status --lock-id eu-1/duckov --owner sess-7f2c --json
hagi agent lock heartbeat --lock-id eu-1/duckov --owner sess-7f2c --epoch 7
hagi agent lock renew --lock-id eu-1/duckov --owner sess-7f2c --epoch 7
hagi agent lock release --lock-id eu-1/duckov --owner sess-7f2c --epoch 7
hagi agent lock requisition --lock-id eu-1/duckov --owner sess-7f2c --reason "User order: take the lock now"
hagi agent lock list --prefix eu-1/
```

- Name the lock with `--lock-id <id>` or with `--server <name> --game <name>` (not both forms). The owner is your own session ID, passed as `--owner`; without it the CLI reads `HAGI_LOCK_OWNER`, then `HAGI_SESSION_ID`, and otherwise exits `2`.
- `acquire` takes `--wait`, `--timeout <seconds>` (default 900, needs `--wait`), `--callback` (wake the session on its turn instead of waiting; not with `--wait` or `--timeout`), `--lease-seconds <n>` and `--label <text>`. Without `--wait` it exits `0` for `Holding` and `Queued`. With `--wait` it exits `0` only when the owner holds the lock, `31` on timeout and `32` when the queue entry was dropped.
- `status` takes `--wait-seconds <n>`. `renew` and `heartbeat` take `--epoch <n>` and `--lease-seconds <n>`; `heartbeat` also takes `--interval <seconds>` (default 120) and `--verbose`. `release` takes `--epoch <n>`. `requisition` requires `--reason <text>` and takes `--label <text>`. `list` takes `--prefix <text>`.
- `heartbeat` is long-running and quiet on success. Run it under a watcher; it exits `32` when the lock is lost and `0` when stopped, without releasing.
- Timing: 10-minute feedback timeout, 24-hour maximum hold, 2-minute heartbeat interval, 30-second claim window, 60-second waiter TTL.
- Never run `requisition` unless the user explicitly ordered a forced take.

## Agent resource commands

`hagi agent resource` takes turns on shared resources. `run <name> [--with <name>] [--memory <amount>] [--cpu <count>] [--scope <scope>] [--variant <name>] [--timeout <seconds>] -- <command>` queues, runs the command in its own scope with a heartbeat, records the run and releases. `acquire <name>` holds a resource until `release <leaseId>`; `report <leaseId> key=value ...` fills in the report fields; `list`, `show <name>` and `history <name>` read definitions and past runs; `register <name>` adds a project resource to `.hagicode/resources.yaml` or, with `--system`, a host or global resource that stays pending until it is confirmed on the web page. `--json` works on the read and register commands. The command's exit code is passed through by `run`; the CLI's messages go to stderr. The protocol, the exit codes and the rules for agents are in [`resources.md`](resources.md).
## Agent event commands

`hagi agent event` subscribes your session to events, so that a notice arrives instead of polling. The model, the delivery modes, the limits and the event types are in [`session-events.md`](session-events.md); read it before the first subscription.

```bash
hagi agent event types [--json]
hagi agent event subscribe <type> [--param name=value ...] [--wake] [--repeat] [--ttl <duration>] [--note <text>] [--target <session-id>] [--json]
hagi agent event list [--json]
hagi agent event unsubscribe <id> [--json]
hagi system announce-restart [--in <duration>] [--note <text>] [--json]
hagi agent event emit <name> [--data <text>] [--json]
hagi agent event show <delivery-id> [--json]
```

- `types` prints the catalog the server serves: each type's category, whether it repeats, its description and its parameters. The CLI shows what the server returns; a type it does not know is shown as returned.
- `subscribe` and `list` need `HAGI_SESSION_ID` (the subscriber); without it they exit `2` before any request. `subscribe` takes `--param name=value` repeatedly (a name given again adds a value), `--wake`, `--repeat`, `--ttl` (seconds, or a number with `s`, `m`, `h` or `d`; default 24h, the server caps it at 7d), `--note` and `--target` (default: your session, in the same project). It prints the subscription ID, the delivery mode, whether the first delivery was made now, and for a webhook the path and the secret, which is shown once.
- `unsubscribe` cancels by ID. `emit` sends a named signal (`[a-z0-9._-]`, 1 to 64 characters) with up to 4 KB of data that only the delivery keeps. `show` reads one delivery in full; the notice gives you its ID and the command to run.

## Hero commands

Every `hero` command takes its Hero as `--hero <name-or-id>`. A GUID (any letter case) is read as a Hero id; any other nonblank value is a name, matched without regard to case against every Hero, built-in ones included. A blank value is exit `2`, sent nothing. A name that matches no Hero is exit `24`. A name that matches two or more Heroes is exit `2`, changes nothing, and prints the id of each match: rerun with one of those ids.

Every command supports `--json`. In `--json` mode stdout is one JSON document and nothing else.

### Reading

- `hero list` lists the Heroes a chat can run with: enabled, and neither built in nor read only. These are the Heroes `--hero` accepts for a chat. `--json` prints `{ heroes: [{ heroId, name, executorType }] }`. An empty list means no Hero can run a chat right now; do not pick a Hero for the user in that case.
- `hero list --all` lists every Hero the backend returns. `--json` prints `{ heroes: [{ heroId, name, executorType, isEnabled, isBuiltIn, isReadOnly }] }`.
- `hero get --hero <ref>` prints one Hero: its id, executor type, enabled, built-in and read-only flags, sort order, AgentCLI and model equipment, style, soul, bound Skill Kits (`skillKitIds` in order; `skillKitId` is the first), description, and its own skill states. `--json` prints `{ hero: {...} }`.
- `hero equipment list` prints the AgentCLIs and, under each, the models the Hero system settings offer. The `--cli` and `--model` values that `create` takes are the ids printed here. `--json` prints `{ agentClis: [{ id, name, family, providerType, isEnabled, isCliAvailable, models: [...] }] }`.

### Writing

- `hero create --name <name> --cli <equipment-id> --model <equipment-id> [--description <text>] [--disabled] [--sort-order <n>] [--soul-catalog-id <id>] [--skill-kit <name-or-id>]...` creates one Hero. Repeat `--skill-kit` to bind up to 10 Skill Kits in order; `default` alone is the Global Skill Kit and cannot be mixed with other kits. The three required options are checked before any backend call; the command never invents equipment ids. The executor type comes from the chosen AgentCLI in the settings, so an `--cli` id the settings do not list is exit `2` with the ids to use. A Hero is enabled unless `--disabled` is given. `--json` prints `{ created: { heroId, name } }`.
- `hero batch-create --count <n> --cli <equipment-id> --model <equipment-id> [--name <name>]...` creates `n` Heroes, from `1` to `10`, one line per Hero. Repeat `--name` to pass names; without it the backend picks them. `--json` prints `{ created: [{ heroId, name }] }`.
- `hero update --hero <ref> [--name <name>] [--description <text>] [--enable | --disable] [--sort-order <n>] [--cli <equipment-id>] [--model <equipment-id>] [--skill-kit <name-or-id>]... [--clear-skill-kit]` changes only the fields you pass (repeated `--skill-kit` replaces the whole ordered kit list; `--skill-kit` and `--clear-skill-kit` are exclusive). The CLI reads the Hero first and sends every other field back unchanged, so its skill states, traits, soul, Skill Kit binding (unless changed) and avatar stay as they are. With no change option it is exit `2` and nothing is read or sent. `--cli` also sets the executor type. A `--model` that names another model drops the old runtime model value (`model`, `configuration.model.parameters.model`, the `provider.model` override) and the stored AgentCLI / model summary, so the backend fills them from the new model; the other model parameters stay. Passing the current model id again changes nothing. `--effort <level>` and `--clear-effort` set or drop the `effort` of an Antigravity Hero (executor `AntigravityCli`) and are refused with exit `2` on any other executor; they can be combined with `--cli` in the same call. `--json` prints `{ hero: {...} }`.
- `hero clone --hero <ref>` asks the backend to clone the Hero. `--json` prints `{ cloned: { heroId, name } }`.
- `hero delete --hero <ref> --yes` deletes the Hero. The Hero's persona files and scenario membership go with it, so `--yes` is required: without it the command exits `2`, prints the Hero's name and id, and deletes nothing. A built-in or read-only Hero is refused by the backend (exit `29`). `--json` prints `{ deleted: { heroId, name } }`.

### Skill states

A skill has one state on each Hero: `enabled`, `disabled`, or `inherit`. `inherit` means the Hero follows the skill's global state and holds no entry for it. The effective state is the Hero's own state when it is `enabled` or `disabled`, and the global state otherwise. Changing a skill applies to agent runs that start afterwards; a run in progress keeps the skills it started with.

- `hero skills list --hero <ref>` prints every skill the Hero can choose for, with columns SKILL, SOURCE, GLOBAL, HERO and EFFECTIVE. A skill marked `(not in catalog)` is one the Hero still holds a state for, but the current catalog no longer ships. `--json` prints `{ hero, skills: [{ slug, name, source, globalState, heroState, effectiveState, inCatalog }] }`.
- `hero skills train --hero <ref> --skill <slug> [--skill <slug>]...` sets each named skill to `enabled` on this Hero.
- `hero skills untrain --hero <ref> --skill <slug> [--skill <slug>]...` sets each named skill to `disabled` on this Hero.
- `hero skills reset --hero <ref> --skill <slug> [--skill <slug>]...` returns each named skill to `inherit`, which removes the Hero's entry.
- `hero skills reset --hero <ref> --all --yes` returns every skill the Hero has a state for to `inherit`. `--all` without `--yes` is exit `2` and changes nothing.

`train`, `untrain` and `reset` send one patch per call, so several `--skill` options change together. An unknown slug is exit `24`, suggests the closest known slugs, and changes nothing; a call with one unknown slug among valid ones changes nothing either. Each call prints the Hero's own state before and after each slug. `--json` prints `{ hero, changes: [{ slug, from, to }], skills: [...] }`.

A backend that predates skill training answers the skill commands with a message that it is too old for skill training, and exits `30`. The other `hero` commands keep working against it.

## Usage commands

`hagi usage limits` reads the backend's Token Monitor usage: each provider's limit windows, with the remaining percent and the reset time of each. It is read-only and reads quota only from the backend, never from local files.

```bash
hagi usage limits --json
hagi usage limits --provider claude --json
hagi usage limits --provider claude --wait-until-above 10 --max-wait 480 --json
```

- `--provider <id>` keeps one provider, for example `claude` or `codex`.
- `--wait-until-above <percent>` waits until every short window (six hours or less) of `--provider` is above that remaining percent. It requires `--provider`. Weekly windows are reported but never hold the wait. The wait sleeps toward the blocking window's reset, re-reads at least every 5 minutes, and stops after `--max-wait` seconds (default `1800`, at most `21600`; `0` checks once). A read that fails is retried three times, 30 seconds apart, within the same limit.
- `--jitter-seconds <seconds>` (default `120`, at most `3600`; `0` disables) sets a random delay after a wait that ended `ready`, so runs that waited on the same reset do not start together. It applies only with `--wait-until-above`.
- `--max-wait` and `--jitter-seconds` without `--wait-until-above` are refused with exit `2` before any backend call.
- The JSON output has `state` (`ready`, `low`, or `unknown`; `null` for a plain read that has figures), `reason`, `windows` (each with `provider`, `kind`, `remainingPercent`, `resetsAtUtc`, `minutesToReset`, `windowMinutes`, `watched`) and `guard`, which is `null` for a plain read and otherwise holds `state`, `thresholdPercent`, `waitedSeconds`, `jitterSeconds`, `checkedAtUtc` and `blockers`.
- Low quota is a successful reading: `ready` and `low` both exit `0`, so a shell chain does not stop on low quota. Read `state` (or `guard.state`) from `--json`, or the first word of the text (`READY`, `LOW`), to tell them apart. Only an unusable reading exits `34`.
- The text output begins `READY`, `LOW`, `UNAVAILABLE` for a wait, and `READ` or `UNAVAILABLE` for a plain read. It names the blocking windows and their reset times, or the reason.

The saga orchestrator runs this wait before every Worker it dispatches; see [`saga.md`](saga.md).

## Quota dispatch commands

`hagi quota` reads and steers quota dispatch. `overview`, `records`, `waits`, `command preview` and `command template list` are read-only; the others change how sessions behave or what is saved, so run them only when the user asked for it.

```bash
hagi quota overview --json
hagi quota command send --sessions <id>,<id> --preset saveQuota --end-rule nextReset --json
hagi quota command end --id <command-id> --json
hagi quota policy set --sessions <id> --low-action suspend --warning-percent 40 --json
hagi quota policy set-agent --agent <type> --warning-percent 30 --pause-percent off --json
hagi quota command preview --all --preset saveQuota --json
hagi quota command template list --json
hagi quota command template save --name "Night wrap up" --preset wrapUp --json
hagi quota command template delete --id <template-id> --json
hagi quota records --session <id> --limit 20 --json
hagi quota waits --json
```

- `overview` returns `agents` (each agent type's `policy` and `source`: `remainingPercent`, `resetsAt`, `level`, `stale`), `sessions` (status, `pauseReason`, `override`, `effective` rule) and `commands` (live ones, with `id`). `--sessions <ids>` limits the session list. With `source.stale` true there is no usable reading.
- `source.windows` lists each account window (`kind`, `remainingPercent`, `resetsAt`, `windowMinutes` when the window has a length). A window may carry `rate`, set by the backend: `actualPercentPerHour` (points of the window used per hour over the sampling span), `availablePercentPerHour` (points per hour that use the window up exactly at its reset), `verdict` and `reason`, and `exhaustsAt` (RFC 3339 time at which the window is empty at the actual rate). A field the backend did not set is absent, not `null`; `0` is a real reading. `verdict` is `fast` (actual rate at least 1.2 times the available rate, with at least 3 points lost in the span), `spare` (at least half the window gone, actual rate at most half the available rate, and enough left at the reset), `onPace` (otherwise), or `unknown`; `reason` is set only with `unknown` and is `staleReading`, `noResetTime`, `notEnoughSamples`, `empty` or `historyUnavailable`. `unknown` has no actual rate. A server that does not send `rate` leaves it out of every window. Use the backend's `verdict` as the conclusion; do not compute your own from the percentages. The text output adds a `Windows` table only when some window carries a `rate`.
- `command send` takes exactly one target (`--sessions`, `--agent <type>` or `--all`), a `--preset` (`sprint`, `speedUp`, `saveQuota`, `deepCheck`, `wrapUp`, `custom`) or `--text`, and `--end-rule` (`oneOff` default, `nextReset`, or `time` with `--ends-at`). It prints the command ids; keep them to end the commands later. A retry with the same `--request-id` sends nothing again.
- `command end --id <id>` ends live commands by id. An id that is not live is not an error.
- `policy set` overrides `--warning-percent`, `--low-action` (`decide`, `slow`, `suspend`, `notify`), `--surplus-action` or `--reset-action` of sessions; an omitted field is kept and `inherit` removes the override. Read the old values from `overview` first: overrides do not expire.
- Commands and low quota actions are advice a session acts on itself. Only the agent type's pause line pauses a session, and only `policy set-agent --pause-percent` changes it.
- `policy set-agent` changes the default policy of one agent type and affects all its sessions at once. An omitted field is kept. Read the old values from `overview` first.
- `command preview` takes the options of `command send` and sends nothing. `command template save --id <id>` replaces the whole saved command; without `--id` it creates one.
- `records` lists dispatch records, newest first (`--session`, `--agent`, `--command`, `--limit` 1 to 500). `waits` lists the sessions waiting for a lock or a resource.

## Exit codes

Stable non-zero exits used by the CLI. The CLI talks gRPC-Web only; the HTTP numbers are the equivalents of the gRPC status the backend answered with:

| Exit code | Meaning |
| --- | --- |
| `2` | CLI usage or validation failure |
| `20` | HTTP 400 |
| `21` | HTTP 401 |
| `23` | HTTP 403 |
| `24` | HTTP 404 |
| `29` | HTTP 409 |
| `30` | Operation failed: the backend returned a refusal, for example `skills local enable` or `disable` on a name that is neither a built-in nor a Self Evolution skill, an invalid MonoSpecs configuration, or a failed MonoSpecs clone |
| `31` | Wait timed out: `--wait` on `proposal get`, `hagitask get` or `agent lock acquire` reached `--timeout` before the session settled. The last status is printed. Not a success, and not a backend error |
| `32` | Lock lost: a `hagi agent lock` command learned that the owner no longer holds the lock (expired, taken back at the 24-hour cap, stale epoch, requisitioned). Stop using the resource. Distinct from `31` |
| `33` | Callback queued: `hagi agent resource run` or `resource acquire` with `--callback` found the resource busy. Nothing ran; end the turn, and run the same command again when the session is woken. |
| `34` | Quota unavailable: `hagi usage limits` could not read a usable figure, either on a plain read or after a wait's retries. Nothing is known about the quota, so none is claimed. Low quota is not this code: it exits `0` |
| `35` | Answer refused: `proposal answer` or `hagitask answer` found the answer invalid, by its own checks or by the backend (`invalid`, with its reason). Nothing was changed |
| `36` | Question already answered or no longer open: `proposal answer` or `hagitask answer` found it answered or cancelled. Nothing was changed by this call |
| `37` | Node.js older than the minimum (24): the CLI stops before any command runs, prints the detected and required versions on standard error, and sends no request |
| `38` | Not found: `data has`, `data state get` or `data table get` found nothing |
| `39` | Duplicate: `data append --fail-on-duplicate` found the key already recorded. Nothing was written |
| `40` | Other HTTP 4xx |
| `50` | HTTP 5xx |
| `60` | Transport or connection failure |
| `70` | Unknown error |

## Project prompt batches

`hagi project prompt save --project-id <id> --batch <file|->` and `hagi project prompt delete --project-id <id> --batch <file|->` take 1 to 1000 entries (a JSON array or one JSON per line) and send one call.

- save: `{file, frontMatter?, body? | bodyFile?, expectedHash?}`. Without `expectedHash` the entry only creates; with it, it updates that version.
- delete: `{file, expectedHash}`. `hagi project prompt library` returns every hash in one call.
- Each entry succeeds or fails on its own, results follow the entry order, and the exit code is 30 when one failed.
- `project prompt collections` replaces the whole collection list in one call, so it has no `--batch`.

## Favorite batches

`hagi config favorite create|update|delete --batch <file|->` takes 1 to 1000 entries and sends one call; entries succeed or fail on their own and the exit code is 30 when one failed.

- create: `{catalogId, sessionId?, name, payload}`.
- update: `{id, catalogId, sessionId?, name?, payload?}`.
- delete: `{id, catalogId, sessionId?}` or an id string.
- `--catalog-id` and `--session-id` are defaults for update and delete entries.

## Vault batches

`hagi vault create|update|delete --batch <file|->` takes 1 to 1000 entries and sends one call; entries succeed or fail on their own and the exit code is 30 when one failed.

- create: `{name, type, physicalPath, gitUrl?}`.
- update: `{id, name?, type?, physicalPath?, gitUrl?}`; the server keeps what you leave out, so nothing needs to be read first.
- delete: `{id, deleteLocalFiles?}` or an id string.

## Project batches

`hagi project create|update|delete --batch <file|->` takes 1 to 1000 entries and sends one call; entries succeed or fail on their own and the exit code is 30 when one failed.

- create: `{name, path, description?}`.
- update: `{id, name?, path?, description?, clearDescription?}`; the server keeps what you leave out, so nothing needs to be read first.
- delete: a project id string or `{id}`.
