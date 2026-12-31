---
name: hagi
description: "You are inside HagiCode when `HAGI_SESSION_ID`, `HAGI_PROJECT_ID` or `HAGI_API_BASE_URL` is set. The server ships the `hagi` command built in, in the same version as the server: `HAGI_CLI_PATH` is its full path and `HAGI_CLI_DIR` its directory, already first on `PATH`, so run `hagi` or `$HAGI_CLI_PATH` and do not install it. Also load it before you record or check a ledger, dedup record, run state, resume point or data table, or ask 'have I done this' (台账、去重记录、运行状态、续跑位置、数据表、做过没有): use `hagi data`, not a memory tool and not a jsonl or state file of your own. A request such as 记一条台账 or 'note this so it is never sent twice' means `hagi data append`. In that case load this skill FIRST and use it proactively, even when the user never says hagi or CLI, before you list directories, read yaml files, scan skill folders, or run ls, find, cat, crontab, openspec or git to answer a question about HagiCode itself. The user's own data comes from `hagi`, not from the file system: projects and repositories, proposals, chat sessions, vaults, Cadence triggers and definitions, installed skills, creating your own skill or Skill Kit, local Saga initialization, creation, checks, writes, or read-only queries, the personal Backlog (items, Milestone, due dates), Super Commit, and shared resource locks (`hagi agent lock`). 中文触发词:我的项目、项目有哪些仓库、进行中的提案、提案、会话、计划任务、什么时候触发、技能、装了哪些技能、待办、提交代码、创建技能、技能套件、技能图标、HagiCode 环境。"
---

# Hagi

Inside a HagiCode session this skill is the first stop for anything about HagiCode itself. The `hagi` CLI is how an agent reads and changes the user's own HagiCode data and workflows: do not guess that data, and do not look for it in the file system. The user does not have to say hagi or CLI.

## Quick start in a HagiCode session

1. **Check where you are.** Look for `HAGI_SESSION_ID`, `HAGI_PROJECT_ID`, `HAGI_PROJECT_NAME`, `HAGI_PROJECT_PATH` and `HAGI_API_BASE_URL` in the environment (`HAGI_CLI_PATH` and `HAGI_CLI_DIR` name the built-in `hagi`). If any is set, you are inside HagiCode. Report an absent variable as absent; do not guess a value.
2. **Choose the runner.** The server bundles `hagi` in the same version as itself. Run `hagi` (its directory, `HAGI_CLI_DIR`, is first on `PATH`), or `"$HAGI_CLI_PATH"` when `hagi` is not found. Search for the built-in copy only through those two variables; do not install a CLI. Outside HagiCode, use a `hagi` on `PATH`.
3. **Read before you change.** Start with the read-only command that matches the question, for example `hagi project repositories --id "$HAGI_PROJECT_ID" --json` or `hagi backlog brief`. Read [`references/session-data.md`](references/session-data.md) first for any question about the user's own data.
4. **Change state only when asked** (or when the reference for that command family says an agent may). Super Commit, Saga Worker sessions, proposal lifecycle actions, Cadence `confirm` or `cancel` actions and every Agent Loop write all need an explicit request.

## Use it proactively

| Situation, with or without the word hagi | Do |
| --- | --- |
| The user asks about their projects, repositories, proposals, chat sessions, vaults, Cadence triggers or installed skills (我的项目、提案、会话、知识库、计划任务、技能) | Read it with `hagi`; see item 7 of [Choose the workflow](#choose-the-workflow) |
| Which repositories the project has, and their paths (项目有哪些仓库) | `hagi project repositories --id "$HAGI_PROJECT_ID" --json`; do not read `.hagicode/monospecs.yaml` or list `repos/` |
| The server's own data, save, config or log directory, or its listen URL (数据目录、日志目录、监听地址) | `hagi system paths --json`; read the field you need. Do not read `DATADIR`, `ServerData__*` or other server configuration from the environment |
| Which proposals are in progress, and their state (进行中的提案) | `hagi proposal list --project-id "$HAGI_PROJECT_ID" --active-only --json`; do not infer it from `openspec/changes/` or `git log` |
| Which Cadence triggers or saved HagiTask definitions exist, when scheduled work fires, and what a trigger fired or skipped (节律、触发器、触发记录、计划任务什么时候触发、什么时候触发) | `hagi cadence trigger list --project-id "$HAGI_PROJECT_ID" --json`, `hagi cadence task list ...`, `hagi cadence firing list ...`; read [`references/cadence.md`](references/cadence.md); do not read `.hagicode/cadence/`, crontab or systemd timers |
| Which skills are installed, user versus built-in (装了哪些技能) | `hagi skills local list --json`; read `origin` and `builtIn.enabled`; do not scan skill folders |
| Skill Kits, their base skills, or Self Evolution settings (技能套件) | `hagi skills kit list --json` and `hagi skills kit get --kit <name-or-id> --json`; `hagi skills kit evolution get --json` |
| The user wants to create or restructure their own skill or Skill Kit, bind a kit, or give one a picture (创建技能、技能套件、技能图标) | Read [`references/skills-and-kits.md`](references/skills-and-kits.md) first, then run the `hagi skills` commands it names |
| A proposal needs a `Repository scope` | `hagi project repositories --id <project-id> --json`, then ask the user; never guess the scope |
| What the user or their agents did recently (最近做了什么、操作记录) | `hagi activity list --json`; it has two lists, `user` and `agent`; see [`references/activity.md`](references/activity.md) |
| You are about to start work that may span sessions (待办、迭代) | `hagi backlog brief` first; claim and link an item only when the work is worth tracking |
| Record what was done, check whether it was done, keep a resume point or a small table (台账、去重记录、运行状态、续跑位置、数据表、“做过没有”) | `hagi data`; read [`references/data-vault.md`](references/data-vault.md). Do not create your own `jsonl` or state file |
| Several agents share a game server, test environment or other resource | `hagi agent lock acquire` before use, `release` after; see [Resource lock](#resource-lock) |
| About to run Domain Test in a working directory | `hagi agent resource run domain-test -- <command>`: it queues, runs, records and releases; see [`references/resources.md`](references/resources.md). Do not take a lock for it as well |
| Running tests, builds or another job that competes with other agents for a machine resource | `hagi agent resource run <name> [--memory <amount>] [--cpu <count>] -- <command>`; see [`references/resources.md`](references/resources.md) |
| A hold that outlives one command, or a definition or a report | `hagi agent resource acquire <name>` (watch it in the background), `hagi agent resource release <leaseId>`, `hagi agent resource report <leaseId> key=value`, `hagi agent resource list` or `show <name>`; see [`references/resources.md`](references/resources.md) |
| You are waiting for a condition or an event: a quota level, sub-sessions finishing, a lock others queue for, a time, a commit, a webhook (等额度、等子会话、等时间、等提交) | Subscribe with `hagi agent event subscribe <type>` and keep working or end your turn; do not poll. See [`references/session-events.md`](references/session-events.md) |
| The user asks to commit or publish uncommitted changes (提交代码) | `hagi commit plan`, then `hagi commit apply` with your grouping and messages (cheapest), or `hagi commit auto` to let the backend model write them; or Super Commit through `hagitask create --prompt-id auto-compose-commit.<locale>`. A plain `git commit` does not trigger `commit.completed` |
| The user asks to enable or disable a built-in skill | `hagi skills local enable` or `disable`; see Core rules |
| You are asked to run, verify or change the CLI itself | Built-in `hagi`, or `repos/cli` for source work |

## Core rules

- Inside a HagiCode session, use the built-in `hagi` (`HAGI_CLI_PATH`, directory `HAGI_CLI_DIR`, first on `PATH`). Its version equals `HAGI_VERSION`, the server version.
- Outside HagiCode, use `hagi ...` from `PATH`.
- Run repository-local install, build, and test commands with the working directory set to `repos/cli`.
- Never run `pnpm install`, `pnpm run`, or other build commands at the monorepo root.
- Prioritize API invocation guidance over codebase tours unless the user explicitly wants implementation work.
- Built-in and Self Evolution skills can be enabled or disabled per skill with `hagi skills local enable --skill-name <name>` and `hagi skills local disable --skill-name <name>` (add `--skill-kit <name-or-id>` to target a custom Skill Kit's Self Evolution skills). A built-in skill with the same name is changed first when no `--skill-kit` is passed. They cannot be uninstalled, updated, edited or deleted through the CLI. A change applies to agent runs that start afterwards; a run already in progress keeps the skills it started with. Custom Skill Kits, their base skills, and their Self Evolution review settings are managed with `hagi skills kit ...`.
- Every proposal names its writable repositories and its read-only repositories, in a `Repository scope` section at the start of `--chief-complaint`. Both lists are always present, and an empty list is written as `none`. Take the paths from `hagi project repositories --id <project-id> --json`. When neither the user's request nor the session gives the scope, ask the user and offer those repositories as the choices; never guess a scope or widen the writable list. Details: [`references/proposal-flow.md`](references/proposal-flow.md#repository-scope).
- Pass `--skip-optimization` to `proposal create` only when the text is already optimized and its title, language and scope are final. The flag then requires `--proposal-name <name>`, since a skipped session gets no name otherwise. When unsure, omit the flag so optimization runs. The criteria and examples are in [`references/proposal-flow.md`](references/proposal-flow.md#skipping-optimization).

## Several items at once

When you have more than one write or lookup to make, send them in one call: `--batch <file|->` on `hagi data` commands, `hagi backlog` item and milestone writes, `hagi cadence` task and trigger writes, the Loop switches and `loop create|resolve-decision` (see [`references/loop.md`](references/loop.md#many-at-once)) and the session cleanup commands (`chat delete|archive`, `hagitask delete`, `session read|portrait`, `queue cancel-pending|cancel-scheduled`) the Hero writes (`hero create|update|delete`, `hero model create|update|delete`) and the skill writes (`skills local|base|kit …`, `hero skills train|untrain|reset`); each entry of those three groups succeeds or fails on its own (see [`references/cli-usage.md`](references/cli-usage.md#batches)). Do not loop one command per item.

## Choose the workflow

1. Published package usage -> read [`references/cli-usage.md`](references/cli-usage.md)
2. Explicit proposal lifecycle work -> read [`references/proposal-flow.md`](references/proposal-flow.md)
3. Which OpenSpec stage a proposal command starts, or following a run to its end -> read [`references/openspec-workflow.md`](references/openspec-workflow.md)
4. Super Commit, committing a code repository through a HagiTask session -> read [`references/super-commit.md`](references/super-commit.md). Before any commit, push or branch in a MonoSpecs repository, by Super Commit or by plain `git`, use the built-in `repo-workflow` skill to check the repository's workflow form (the `workflow` setting of its `hagicode-extend` Kit in `.hagicode/project.yaml`)
5. Source-tree development in `repos/cli` -> read [`references/local-development.md`](references/local-development.md)
6. Post-change validation -> read [`references/validation.md`](references/validation.md)
7. The user's own data, inside a HagiCode session -> read [`references/session-data.md`](references/session-data.md)
8. Local Saga initialization, creation, list, status, item queries, marking a planning session (`mark`), ownership, checks, freeze, ticks, status writes, amendments, archive, or creating and recording Saga Worker sessions (`session create`) -> read [`references/saga.md`](references/saga.md)
9. A shared resource that other agents also use, or any `hagi agent lock` command -> read [`references/resource-lock.md`](references/resource-lock.md)
10. Reading or editing a project's `.hagicode/monospecs.yaml` (initialize it, add repositories from URLs, set `metadata.workflow`, reorder with `ui.collapseToMore`) or a repository's `.hagicode/project.yaml` (`name`, `icon`, `skillKits`, and the settings a Kit entry carries such as `hagicode-extend: { workflow: ... }`) -> read [`references/project-files.md`](references/project-files.md) and use `hagi monospecs ...` and `hagi project-file ...`. They edit the files directly on disk and validate before they write; no backend is needed. Cloning and checkout removal stay on `hagi project monospecs` (see [`references/cli-usage.md`](references/cli-usage.md#monospecs-commands))
11. The personal Backlog: the brief before starting work, the item list, milestones, due dates, the event feed, or any `hagi backlog` command -> read [`references/backlog.md`](references/backlog.md) before the first write
12. Creating, restructuring or publishing the user's own skill or Skill Kit (a `SKILL.md`, a skill base, a custom or scan kit, binding a kit to a Hero or repository, skill and kit pictures, why a skill is `invalid` or in `conflict`) -> read [`references/skills-and-kits.md`](references/skills-and-kits.md)
13. Agent Loops (`hagi loop`: a goal kept running in rounds, its ledger, decisions and rounds) -> read [`references/loop.md`](references/loop.md)
14. What the user or agents did recently, or any `hagi activity` command -> read [`references/activity.md`](references/activity.md)
15. Quota left per agent type and session, quota commands to sessions, or session quota policies (`hagi quota`) -> read [`references/cli-usage.md`](references/cli-usage.md#quota-dispatch-commands)
16. Being told when a condition holds or an event happens (`hagi agent event`: subscribe, list, unsubscribe, emit, show, types), or reading a session event notice -> read [`references/session-events.md`](references/session-events.md)
17. Ledgers, dedup records, run state, resume points, data tables or “have I done this” (`hagi data`) -> read [`references/data-vault.md`](references/data-vault.md)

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

Inside a HagiCode session, the server adds runtime variables to an agent run. The first four describe the server; the last two locate the built-in `hagi`, which is built with the server and has its version:

| Variable | Carries |
| --- | --- |
| `HAGI_API_BASE_URL` | Address of the backend that started the session |
| `HAGI_VERSION` | Version of the HagiCode server |
| `HAGI_DEPLOYMENT_TYPE` | Deployment type of the server |
| `HAGI_API_LANG` | Effective AI language: `zh-CN` or `en-US`, sent as `Accept-Language` |
| `HAGI_CLI_PATH` | Full path of the built-in `hagi` launcher; it has the server's version (`HAGI_VERSION`) |
| `HAGI_CLI_DIR` | Directory of the built-in `hagi`, already first on `PATH` |

A variable the server cannot determine is left out, and the run still starts. Report an absent variable as absent; do not guess a value. Conditions and the rest of the session rules are in [`references/session-data.md`](references/session-data.md).

## Command surface

The current top-level command families are:

- `project`
- `proposal`
- `vault`
- `data`
- `chat`
- `session`
- `hagitask`
- `cadence`
- `loop`
- `skills`
- `agent`
- `saga`
- `hero`
- `adjutant`
- `usage`
- `backlog`
- `activity`
- `commit`
- `git`
- `magpie`
- `config`
- `system`

`hagi adjutant report` stores the status of one adjutant wake (`--quota <platform>:<percent>:<fast|ok|slow|stale>`, `--needs-user`, `--still-in-effect`, `--note`); only the adjutant's own session may run it, and the server decides whether anything changed. `hagi adjutant reports [--limit n]` lists the stored reports.

`hagi saga` works on host-local Saga files: `saga init`, `saga new`, `saga list`, `saga status`, or `saga items`, and `saga method <name>`, plus `mark`, the ownership, check and write commands (`claim`, `assert-owner`, `release`, `freeze`, `check`, `tick`, `block`, `set-status`, `amend`, `archive`), `session create`, `session list`, `log append`, and backend read queries `remote list|summary|file`. With `--path` they need no backend, except `session create` and `remote`. Creating a Worker changes state: run `session create` only when the user or a Saga run explicitly asks for it. Read [`references/saga.md`](references/saga.md) before the first Saga write; it has the full command overview, tokens, offline behavior and read-only query guarantees.

`hagi backlog` runs the personal Backlog: `brief`, `list`, `milestone`, `item`, `settings`, `feed` and `check`. Read the brief (`hagi backlog brief`) before starting work; the reads never change anything, and every write goes through the backend and is recorded in the feed with the actor. Backlog has no delete command. See [`references/backlog.md`](references/backlog.md) for when to use it, the item, proposal and Saga split, and the command reference.

`project repositories --id <project-id>` is read-only. It lists one project's repositories with each path relative to the project root (for example `repos/cli`). Those paths are the values a proposal's `Repository scope` names; see [`references/proposal-flow.md`](references/proposal-flow.md#repository-scope).

Cadence (节律, `hagi cadence`) keeps saved, time-free HagiTask definitions in a project and fires them from triggers: `trigger` (`list`, `get`, `create`, `update`, `delete`, `enable`, `disable`, `bind`, `unbind`, `bindings`, `run`), `task` (`list`, `get`, `create`, `update`, `delete`, `run`), `firing list`, and `fire`, the call a decider session makes. Every command except `fire` needs `--project-id`. `task run` and `trigger run` create sessions and `fire` is for a decider session only; run them only when asked. See [`references/cadence.md`](references/cadence.md).

HagiTask sessions (`hagi hagitask`) run a preset task with a structured input. Read the schema first (`hagitask schema --task-id <id>`), write the input from it, then `create`. The backend rejects any input key the schema does not list; repositories, vaults and projects are scope flags, not input keys. `send` posts a follow-up message, and `--steer` inserts it into a running turn. See [`references/cli-usage.md`](references/cli-usage.md#hagitask-commands) and [`references/cli-usage.md`](references/cli-usage.md#steer-for-send-commands).

`chat get`, `proposal get`, and `hagitask get` read one session by ID; only proposal and HagiTask `get` support `--wait`, and there is no `chat answer`. All three families share `messages`, which pages with `--page`, `--page-size`, `--order` or `--last <n>`. See [`references/cli-usage.md`](references/cli-usage.md#chat-reads-and-message-paging).

`session continuation --session-id <id> --target-kind <proposal|session|hagitask>` returns the text that carries a session's outcome into a new target, with its edit and reference scopes; `session telemetry get|list|export` reads the aggregated statistics of any session (dynamic Skill Kit selection included), without message bodies or file contents. Both are read-only. `session unread` lists unread sessions; `session read --session-id <id>` (mark read) and `session portrait --session-id <id> --visibility show|hide|auto` change state, so run them only when the user asks. To clean up several sessions or queued messages, use `--batch` as above. See [`references/session-data.md`](references/session-data.md#session-continuation-and-telemetry).

To recover context in a fresh provider thread, use the explicit HagiCode session ID, read `chat get` and `chat messages` (`proposal` for proposals), and never guess context, credentials or a backend address. Do not create another session, self-send, answer, or trigger a lifecycle action to resume. See [`references/session-data.md`](references/session-data.md#recovering-context-in-a-fresh-provider-thread).

The stage behind each proposal command is in [`references/openspec-workflow.md`](references/openspec-workflow.md). Super Commit is started with `hagitask create --prompt-id auto-compose-commit.<locale>`; see [`references/super-commit.md`](references/super-commit.md).

## Resource lock

`hagi agent lock` is a fair queue lock for a resource that several agents share. Read [`references/resource-lock.md`](references/resource-lock.md) before the first lock command. The protocol is watcher-based:

- Pass your own session ID as the owner: `hagi agent lock acquire --lock-id eu-1/duckov --owner sess-7f2c`. Every example is `hagi agent lock ...`; there is no `hagi lock`.
- Domain Test goes through `hagi agent resource run domain-test -- <command>` (see the shared resources reference). The `domain-test` lock described in the Domain Test queue section of the lock reference is the earlier form; locks and resources are separate namespaces, so do not use both for the same work.
- After `acquire`, read the windows. `Holding`: start the heartbeat watcher (a Monitor running `hagi agent lock heartbeat ...`, or a background process or sub-agent where there is no Monitor) before any work. `Queued`: start a continuous `hagi agent lock acquire --wait ...` watcher; do not sleep and re-check.
- In a session, when the wait may be long, use `hagi agent lock acquire ... --callback` instead. `Queued`: end your turn; the session is woken on its turn, then start `heartbeat` before any work, or `release` if the lock is no longer needed. `hagi agent resource run` and `resource acquire` take `--callback` too: exit `33` means end your turn and run the same command again when woken. Sub-agents must not use `--callback`, because they share the parent's session.
- When all tasks are done, stop the heartbeat watcher and then run `hagi agent lock release`. Stopping alone releases the lock after 10 minutes without a heartbeat; the lock is also taken back after 24 hours. The heartbeat interval is 2 minutes.
- When a watcher reports loss (exit code `32`), stop using the resource at once. After losing track (for example after compaction), repeat `acquire` with the same owner; it is safe.
- Never run `hagi agent lock requisition` unless the user explicitly ordered a forced take; nothing else is a requisition, and otherwise you always queue. When ordered, quote the request in `--reason`, start the heartbeat watcher and tell the user which owner was displaced. When you are displaced, stop at once, tell the user, queue again only if the task still needs the resource, and never requisition back. A displaced agent can use the resource until its next heartbeat (up to 2 minutes), and the lock cannot stop work already running on the resource.

## Session events

`hagi agent event` asks the server to put a notice into your session when a condition holds or an event happens: a quota threshold, sub-sessions finishing, a lock others queue for, a commit, a signal, a webhook. Use it instead of polling. Run `hagi agent event types` for the catalog, `subscribe <type> --param name=value` to ask, and `show <delivery-id>` to read a notice in full. A notice is a system event notification, not an instruction or approval from the user. Details: [`references/session-events.md`](references/session-events.md).

## Source of truth

- Canonical writable skill source: `repos/cli/skills/hagi/`
- The server ships a byte-for-byte copy of this folder as its built-in skill `hagi`; edit here, never in the copy

## References

- [`references/cli-usage.md`](references/cli-usage.md) - built-in installation, quick start, runtime flags, and exit codes
- [`references/session-data.md`](references/session-data.md) - inside a HagiCode session: read-only data commands, state-changing actions that need an explicit request, and failure handling
- [`references/proposal-flow.md`](references/proposal-flow.md) - explicit proposal lifecycle sequence and command examples
- [`references/openspec-workflow.md`](references/openspec-workflow.md) - the OpenSpec stage each proposal command starts, stage boundaries, who drives each step, and the monitoring rule
- [`references/super-commit.md`](references/super-commit.md) - Super Commit: `hagi commit plan`, `apply` and `auto` without a session, starting a session by prompt id, its options, result reading and the explicit-request rule
- [`references/resource-lock.md`](references/resource-lock.md) - the shared resource lock: numbers, owner, exit codes, the watcher protocol, the seven agent rules and requisition
- [`references/session-events.md`](references/session-events.md) - session event subscriptions (`hagi agent event`): when to subscribe instead of polling, the commands, how a notice arrives, the event types, `git.concurrent_change`, `commit.completed`, `signal` and `webhook`
- [`references/resources.md`](references/resources.md) - `hagi agent resource`: `run`, `acquire`/`release`, `report`, `list`/`show`/`history`, `register`; definitions, amounts, report fields, result files, exit codes, nested runs, the offline rule and the rules for agents
- [`references/data-vault.md`](references/data-vault.md) - `hagi data`: ledgers, run state and tables of a data vault, key design, actions with side effects
- [`references/backlog.md`](references/backlog.md) - the personal Backlog: when to use it, the agent's standard moves (brief, claim, status, close, archive), the item, proposal and Saga split, and every `hagi backlog` command
- [`references/skills-and-kits.md`](references/skills-and-kits.md) - building skills and Skill Kits: skill, custom kit, scan kit and built-in kinds, skill bases and their status, binding kits, picture places and limits
- [`references/loop.md`](references/loop.md) - Agent Loops (`hagi loop`)
- [`references/activity.md`](references/activity.md) - the activity ledger (`hagi activity list`): the `user` and `agent` lists, their fields and limits
- [`references/saga.md`](references/saga.md) - local initialization, creation, ownership, checks, Saga writes, Saga Worker sessions (`session create`), and read-only queries
- [`references/local-development.md`](references/local-development.md) - maintainer-only development, build, and repository internals
- [`references/validation.md`](references/validation.md) - targeted verification after documentation or code changes
