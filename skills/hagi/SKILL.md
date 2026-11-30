---
name: hagi
description: Use when the user wants to run, verify, or update the HagiCode CLI against the Hagi API, use local Saga initialization, creation, checks, writes, or read-only queries, or asks about their own projects, proposals, chat sessions, vaults, scheduled plans, or installed skills, including user skills versus built-in skills and enabling or disabling a built-in skill. Also covers the OpenSpec workflow behind proposal commands and Super Commit, which commits a code repository through a HagiTask session. Also covers the personal Scrum: the Backlog of items, Sprints, and the `hagi scrum` brief, claim, status, close and archive commands. Keep package-first command guidance primary, then follow the Saga, proposal, local development, and validation references as needed. Inside a HagiCode session, read the session-data reference first for questions about the user's own data.
---

# Hagi

Use this skill when the user asks to:

- answer questions about their own projects, proposals, chat sessions, vaults, scheduled plans, or installed skills
- list which installed skills are user, built-in or Self Evolution skills, or which built-in and Self Evolution skills are enabled
- enable or disable a built-in skill, or one Self Evolution skill by name
- run or verify the `hagi` CLI
- run, explain, or verify local `saga init`, `saga new`, `saga list`, `saga status`, or `saga items` operations
- read a published Saga method (`goal`, `research`, `acceptance`, `plan`, `run`, `amend`) with `saga method <name>`
- run, explain, or verify local Saga ownership, checks, and writes: `claim`, `assert-owner`, `release`, `freeze`, `check`, `tick`, `block`, `set-status`, `amend`, `archive`, and `session create` (Saga Worker chat sessions)
- explain or execute `project`, `proposal`, `chat`, `hagitask`, `vault`, `plan`, `skills`, or `saga` commands
- explain the OpenSpec workflow behind `proposal` commands, which stage each command starts, or how to follow a run until it settles
- take turns on a shared resource (a game server, a test environment) with other agents through `hagi agent lock`
- read the personal Scrum (the Backlog, items, Sprints and the brief), or claim, update, close or archive a Scrum item through `hagi scrum`
- run, explain or check a Super Commit, which commits the uncommitted changes of a code repository through a HagiTask session
- inspect CLI flags, environment variables, exit codes, or JSON automation behavior
- validate proposal-session flows against a backend API
- modify or debug the CLI implementation in `repos/cli`

## Core rules

- Prefer `npx @hagicode/cli ...` for normal usage and package-level verification.
- Use `hagi ...` only when `@hagicode/cli` is already installed and on `PATH`.
- Run repository-local install, build, and test commands with the working directory set to `repos/cli`.
- Never run `pnpm install`, `pnpm run`, or other build commands at the monorepo root.
- Prioritize API invocation guidance over codebase tours unless the user explicitly wants implementation work.
- Built-in and Self Evolution skills can be enabled or disabled per skill with `hagi skills local enable --skill-name <name>` and `hagi skills local disable --skill-name <name>`. A built-in skill with the same name is changed first. They cannot be uninstalled, updated, edited or deleted through the CLI. A change applies to agent runs that start afterwards; a run already in progress keeps the skills it started with.
- Every proposal names its writable repositories and its read-only repositories, in a `Repository scope` section at the start of `--chief-complaint`. Both lists are always present, and an empty list is written as `none`. Take the paths from `hagi project repositories --id <project-id> --json`. When neither the user's request nor the session gives the scope, ask the user and offer those repositories as the choices; never guess a scope or widen the writable list. Details: [`references/proposal-flow.md`](references/proposal-flow.md#repository-scope).

## Choose the workflow

1. Published package usage -> read [`references/cli-usage.md`](references/cli-usage.md)
2. Explicit proposal lifecycle work -> read [`references/proposal-flow.md`](references/proposal-flow.md)
3. Which OpenSpec stage a proposal command starts, or following a run to its end -> read [`references/openspec-workflow.md`](references/openspec-workflow.md)
4. Super Commit, committing a code repository through a HagiTask session -> read [`references/super-commit.md`](references/super-commit.md)
5. Source-tree development in `repos/cli` -> read [`references/local-development.md`](references/local-development.md)
6. Post-change validation -> read [`references/validation.md`](references/validation.md)
7. The user's own data, inside a HagiCode session -> read [`references/session-data.md`](references/session-data.md)
8. Local Saga initialization, creation, list, status, item queries, marking a planning session (`mark`), ownership, checks, freeze, ticks, status writes, amendments, archive, or creating and recording Saga Worker sessions (`session create`) -> read [`references/saga.md`](references/saga.md)
9. A shared resource that other agents also use, or any `hagi agent lock` command -> read [`references/resource-lock.md`](references/resource-lock.md)
10. Editing a project's `.hagicode/monospecs.yaml` directly (initialize it, add repositories from URLs, reorder them with `ui.collapseToMore`) -> use the built-in `monospecs` skill. Use `hagi project monospecs ...` instead when the backend should read, write or clone for the project (see [`references/cli-usage.md`](references/cli-usage.md#monospecs-commands))
11. The personal Scrum: the brief before starting work, the Backlog, items, initiatives, Sprints, the event feed, or any `hagi scrum` command -> read [`references/scrum.md`](references/scrum.md) before the first write

When `hagi` is loaded as a built-in skill inside a HagiCode session, read item 7 first for any question about the user's own data or skills, before the other references.

## Runtime configuration

Shared runtime flags:

- `--base-url <url>`
- `--token <token>`
- `--lang <lang>`
- `--json`

Equivalent environment variables:

- `HAGI_API_BASE_URL`
- `HAGI_API_TOKEN`
- `HAGI_API_LANG`

A base URL can also come from `"baseUrl"` in `$XDG_CONFIG_HOME/hagi/config.json`, or `~/.config/hagi/config.json` when `XDG_CONFIG_HOME` is unset.

Precedence: flag, then `HAGI_API_BASE_URL`, then the config file. The base URL has no default. When none of the three is set, the CLI exits with code `2`.

Inside a HagiCode session, the server can add four runtime variables to an agent run. They are present only while the built-in `hagi` skill is installed and enabled, and only on Claude Code, Pi, OpenCode, GitHub Copilot and omp:

| Variable | Carries |
| --- | --- |
| `HAGI_API_BASE_URL` | Address of the backend that started the session |
| `HAGI_VERSION` | Version of the HagiCode server |
| `HAGI_DEPLOYMENT_TYPE` | Deployment type of the server |
| `HAGI_API_LANG` | Effective AI language: `zh-CN` or `en-US`, sent as `Accept-Language` |

A variable the server cannot determine is left out, and the run still starts. Report an absent variable as absent; do not guess a value. Conditions and the rest of the session rules are in [`references/session-data.md`](references/session-data.md).

## Command surface

The current top-level command families are:

- `project`
- `proposal`
- `vault`
- `chat`
- `hagitask`
- `plan`
- `skills`
- `agent`
- `saga`
- `scrum`

`hagi saga` provides `init`, `new`, `list`, `status`, and `items`, plus `mark`, which marks a planning session as the Saga master (`saga.id` and `saga.role=master`) without taking ownership, and the write and check commands `claim`, `assert-owner`, `release`, `freeze`, `check`, `tick`, `block`, `set-status`, `amend`, and `archive`, `session create`, which creates a Saga Worker chat session and records it; `session list`, which reads the Worker records without a token; and `log append`, which appends one line to the orchestrator log under the execution token. Mutating commands take `--token` or `SAGA_EXECUTION_TOKEN`; `session create` takes only `SAGA_EXECUTION_TOKEN`. With `--path`, these operate on host-local files without reading backend configuration or calling the API, except `session create`, which calls the backend to find the registered project; `--project-id` resolves a project through the backend. Creating a Worker changes state, so run `session create` only when the user or a Saga run explicitly asks for it. See [`references/saga.md`](references/saga.md) for initialization, creation, offline behavior, and read-only query guarantees.

`hagi scrum` runs the personal Scrum: `brief`, `backlog`, `initiative`, `item`, `sprint`, `settings`, `feed` and `check`. Read the brief (`hagi scrum brief`) before starting work; the reads never change anything, and every write goes through the backend and is recorded in the feed with the actor. Scrum has no delete command. See [`references/scrum.md`](references/scrum.md) for when to use it, the item, proposal and Saga split, and the command reference.

`project repositories --id <project-id>` is read-only. It lists one project's repositories with each path relative to the project root (for example `repos/cli`). Those paths are the values a proposal's `Repository scope` names; see [`references/proposal-flow.md`](references/proposal-flow.md#repository-scope).

Scheduled plans (`hagi plan`) save a proposal or HagiTask input with a schedule. `list`, `get`, `create`, `update`, `enable`, `disable`, `delete` and `run` manage them; `run --background` returns the accepted plan id before the session exists. A manual run never changes a plan's state or next run time. A plan may carry a `preflight` check (runtime, script file, optional timeout): `get` shows it, `update`, `enable` and `disable` keep it, and `update --input` with `"preflight": null` clears it. A quota-reset plan (`mode` `quotaReset`) can wait for manual confirmation: `list` marks it `scheduled (trigger pending)` and `get` shows the pending trigger. Resolve it with `plan confirm --id <id>` (starts the run; exit `29` when no trigger is waiting) or `plan cancel-trigger --id <id>` (drops it; succeeds with no effect when nothing is pending). Only run `confirm` or `cancel-trigger` when the user asks for it. See [`references/cli-usage.md`](references/cli-usage.md#plan-commands) for the action list and a plan document example.

HagiTask sessions (`hagi hagitask`) run a preset task with a structured input. `list` shows the active tasks, `schema --task-id <id>` shows one task's scope, commands, parameters and required marks, and `create --task-id <id> --input <file>` creates the session. Read the schema first, write the input from it, then create. `send` posts a follow-up message; `--steer` (or `HAGI_SEND_STEER=1`) inserts it into a running turn instead, and `queued` means no running task took it. The backend rejects any input key the schema does not list. Repositories, vaults and projects are not input keys: `create` takes them as scope flags (`--repository`, `--all-repositories`, `--project`, `--reference-vault-id`, and so on) or as a top-level `scope` key in `--input`, and rejects the removed `targets` and `targetScopes` keys. See [`references/cli-usage.md`](references/cli-usage.md#hagitask-commands) for the flow and an input example, and [`references/cli-usage.md`](references/cli-usage.md#steer-for-send-commands) for the Steer options.

`chat get`, `proposal get`, and `hagitask get` read one session by ID as `{ session }` in JSON or the shared human summary. Only proposal/HagiTask get support `--wait`; chat get is a plain read, and there is no `chat answer`. All three families share `messages`: defaults are page 1, descending, backend page size 50 (maximum 200). `--page` and `--page-size` must be positive safe integers; `--order` is `asc` or `desc`. `--last <n>` requests one descending page subject to that cap and cannot mix with any explicit paging option. JSON keeps messages and actual pagination metadata unchanged. See [`references/cli-usage.md`](references/cli-usage.md#chat-reads-and-message-paging).

For context recovery, use the explicit existing HagiCode session ID, not a provider thread ID or an assumed environment value. Read `hagi chat get --session-id <id> --json` and `hagi chat messages --session-id <id> --json` (use `proposal` for proposals); read older pages with `--page 2 --page-size 50 --order desc --json` as needed. Reuse the configured connection and choose `hagi` on PATH or `npx @hagicode/cli` with Node.js 24+. If required context is unavailable, report the exact blocker; never guess context, credentials, or a backend address. Do not create another session, self-send, answer, or trigger a lifecycle action to resume. Continue only already-authorized work in the current stage and repository scope; otherwise report readiness. See [`references/session-data.md`](references/session-data.md#recovering-context-in-a-fresh-provider-thread).

The stage behind each proposal command is in [`references/openspec-workflow.md`](references/openspec-workflow.md). Super Commit is started with `hagitask create --prompt-id auto-compose-commit.<locale>`; see [`references/super-commit.md`](references/super-commit.md).

## Resource lock

`hagi agent lock` is a fair queue lock for a resource that several agents share. Read [`references/resource-lock.md`](references/resource-lock.md) before the first lock command. The protocol is watcher-based:

- Pass your own session ID as the owner: `hagi agent lock acquire --lock-id eu-1/duckov --owner sess-7f2c`. Every example is `hagi agent lock ...`; there is no `hagi lock`.
- After `acquire`, read the windows. `Holding`: start the heartbeat watcher (a Monitor running `hagi agent lock heartbeat ...`, or a background process or sub-agent where there is no Monitor) before any work. `Queued`: start a continuous `hagi agent lock acquire --wait ...` watcher; do not sleep and re-check.
- When all tasks are done, stop the heartbeat watcher and then run `hagi agent lock release`. Stopping alone releases the lock after 10 minutes without a heartbeat; the lock is also taken back after 24 hours. The heartbeat interval is 2 minutes.
- When a watcher reports loss (exit code `32`), stop using the resource at once. After losing track (for example after compaction), repeat `acquire` with the same owner; it is safe.
- Never run `hagi agent lock requisition` unless the user explicitly ordered a forced take; nothing else is a requisition, and otherwise you always queue. When ordered, quote the request in `--reason`, start the heartbeat watcher and tell the user which owner was displaced. When you are displaced, stop at once, tell the user, queue again only if the task still needs the resource, and never requisition back. A displaced agent can use the resource until its next heartbeat (up to 2 minutes), and the lock cannot stop work already running on the resource.

## Source of truth

- Canonical writable skill source: `repos/cli/skills/hagi/`
- The server ships a byte-for-byte copy of this folder as its built-in skill `hagi`; edit here, never in the copy

## References

- [`references/cli-usage.md`](references/cli-usage.md) - package-first installation, quick start, runtime flags, and exit codes
- [`references/session-data.md`](references/session-data.md) - inside a HagiCode session: read-only data commands, state-changing actions that need an explicit request, and failure handling
- [`references/proposal-flow.md`](references/proposal-flow.md) - explicit proposal lifecycle sequence and command examples
- [`references/openspec-workflow.md`](references/openspec-workflow.md) - the OpenSpec stage each proposal command starts, stage boundaries, who drives each step, and the monitoring rule
- [`references/super-commit.md`](references/super-commit.md) - Super Commit: starting it by prompt id, its options, result reading and the explicit-request rule
- [`references/resource-lock.md`](references/resource-lock.md) - the shared resource lock: numbers, owner, exit codes, the watcher protocol, the seven agent rules and requisition
- [`references/scrum.md`](references/scrum.md) - the personal Scrum: when to use it, the agent's standard moves (brief, claim, status, close, archive), the item, proposal and Saga split, and every `hagi scrum` command
- [`references/saga.md`](references/saga.md) - local initialization, creation, ownership, checks, Saga writes, Saga Worker sessions (`session create`), and read-only queries
- [`references/local-development.md`](references/local-development.md) - maintainer-only development, build, and repository internals
- [`references/validation.md`](references/validation.md) - targeted verification after documentation or code changes
