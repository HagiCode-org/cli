# Scrum

`hagi scrum` is the personal Scrum: a backlog of items grouped by initiatives and planned into sprints, with an event feed that records who made each change, a human or an agent. Every command goes through the backend over gRPC, and every write is recorded. Agents and people have the same rights: an agent may create an initiative, create or change an item, change its status, start and close a sprint, close and archive. Nothing is hidden from either side.

Every command is `hagi scrum <family> <verb>`. Use the built-in `hagi` (`HAGI_CLI_PATH`; its directory is first on `PATH` in a HagiCode session).

## When to use Scrum

Use it when:

- the user asks what to work on next, what is in progress, what is blocked, or what a sprint contains
- the work will take more than one session and someone needs a record of its status between the proposal and its end
- the user asks to plan, track, prioritise or hand over work (`item assign`, `sprint start`)
- a bug or a follow-up is found and should be tracked, but will not be fixed in this session

Do not use it for a question that a proposal or a session already answers. Scrum does not start work on its own. The one exception is `item hand-to-agent`, which creates a proposal or session only when you run it.

## Items, proposals and Sagas

Three things look alike; each has one job.

| Object | Answers | Holds |
| --- | --- | --- |
| Item (`hagi scrum item`) | What to do, and why | Title, description, acceptance criteria, repositories, severity, status, responsible party, links |
| Proposal (`hagi proposal`) | How it is done | The OpenSpec change, design, tasks and the session that runs them |
| Saga (`hagi saga`) | An executable run of a plan | Its own claims, ticks and checks |

- Write the reason and the acceptance criteria in the item. Write the approach in the proposal, and link the item to it with `item link --kind proposal --id <proposal-id>`.
- A Saga is a run. Its own claims, ticks and checks belong to the Saga. Do not copy them into the item; at most link the Saga with `--kind saga --id <saga-id>`.
- An item does not need a proposal, a session or a Saga. Links are optional and can be many.
- Proposals made before Scrum existed are not in the backlog. Bring one in with `item adopt <proposal-id>`.
- Pick the type by what the work is. A `story` is a user-visible outcome. A `task` is an internal step, a spike or an investigation. A `bug` is a defect; it needs `--severity` and starts as `draft`.

## Do not create items for trivial work

Do not create an item for a small change you will finish in the same turn, a typo, a one-line fix, or a step inside a proposal's task list. An item that is never looked at is noise in the backlog and in the feed. Create one when the work spans sessions, needs an owner, must be tracked against a sprint, or the user asks for it.

## Agent standard moves

1. **Before starting, read the brief:** `hagi scrum brief`. It shows this sprint, the items you hold, suggested next items and what needs a look. It only reads. It needs your session ID: see [Who is calling](#who-is-calling).
2. **Find or create the item.** `hagi scrum backlog --owner none` lists unowned items. Create one with `hagi scrum item create --type task --title "..." --description "..."` only when it is worth tracking.
3. **Claim it:** `hagi scrum item claim <item-id>`. The item becomes yours and goes in progress. If someone else holds it, the claim is refused and exits `30`; the message names the holder. A closed item cannot be claimed: reopen it first (see move 7 for an archived one). Do not take it over with `item assign` unless the user asks you to. Use `item assign` for a deliberate handover.
4. **Link the work:** `hagi scrum item link <item-id> --kind proposal --id <proposal-id>` (or `session`) so the feed shows where the work happens.
5. **Move the status as the work moves:** `hagi scrum item set-status <item-id> --status in-review`, and so on. To pause, set `blocked` with `--reason "<why>"`; to resume, set `in-progress`.
6. **Close with a reason.** `hagi scrum item close <item-id> --outcome done [--note "One sentence on why it is closed."]` `--outcome` is required; `--note` is optional and says what happened in one sentence. `--reason` is optional: it is the reason the feed shows, as written. Without `--reason`, the feed shows the note when provided. A story or task takes `done`, `duplicate`, `wont-do`, `deferred` or `superseded`. A bug takes `fixed`, `by-design`, `cannot-reproduce`, `external`, `duplicate` or `wont-fix`.
7. **Archive when finished:** `hagi scrum item archive <item-id>` removes a closed item from the default backlog. It stays in the archive view.

**Holder note.** `item close` and `item set-status` print one extra line after the normal result when another party holds the item and it is `in-progress` or `in-review`: `Note: held by <kind>:<id> (was <status>).` The change still happens and the exit code does not change. With `--json` the result carries a `notice` string, which appears only in this case. It is information, not a refusal: nothing needs confirming, but say in your report when you closed or changed work that someone else was doing.

If the item turns out to be wrong, reopen it with `item reopen` rather than creating a copy. If it was archived, run `item unarchive` first: reopening an archived item is refused with exit `29`. Reopening returns it to `todo` unless you pass `--status`.

## Who is calling

Each write records an actor: a human, or an agent with its name and its session.

- `--actor human|agent`, `--session <id>` and `--agent <name>` state it explicitly.
- With none of them, the environment variable `HAGI_SESSION_ID` means you are an agent in that session. Without it, the caller is `human`.
- An agent's name is what the feed and the item's responsible party show, such as `claude` or `codex`. Pass `--agent <name>` to set it yourself. Without it, the CLI reads the executor of your session (one read) and uses its short name; if that read fails, the name is `agent`. The write still goes ahead.
- The session is recorded with the name, so the backend can match "me" to your session. Claims and the brief depend on it: always pass your own session.
- Claims record your session; the backend only recognises sessions that exist in its own chat sessions, otherwise the item shows as lost; tell the user before claiming when `hagi chat get --session-id $HAGI_SESSION_ID` returns 404.
- If you are an agent and `HAGI_SESSION_ID` is not set, pass `--session <your-session-id>` yourself. Do not guess the ID, and do not write as `human` to get around it.
- The CLI does not invent, store or verify an identity. Use your own session ID and agent name, never ones you were not given.
- `--reason <text>` gives the reason for a change. It is recorded with the event in the feed.

## Commands

### Reads

| Command | Use |
| --- | --- |
| `hagi scrum brief` | The brief for the caller (read-only): this sprint, the items you hold, suggested next items and what needs a look. A blocked item shows its reason as `blocked longest: <reason>` when the block recorded one. The last line reads `To triage: N` only when N bugs are waiting in draft. Options: `--actor`, `--session`, `--agent`, `--json`. |
| `hagi scrum backlog` | List items. Options: `--initiative <id>`, `--status <status>`, `--owner <owner>`, `--archive active\|archived\|all`, `--json`. Archived items are hidden unless `--archive` says otherwise. |
| `hagi scrum item show <item-id>` | One item with its links, sprint history and whether it is lost. Option: `--json`. |
| `hagi scrum sprint show [sprint-id]` | A sprint with its counts and items. Without an ID: the active sprint, or else the planning one. Takes an ID only. Option: `--json`. |
| `hagi scrum feed` | The event stream, newest first. Options: `--who all\|agent\|me`, `--target-kind initiative\|item\|sprint`, `--target-id <id>`, `--limit <n>`, `--json`. |
| `hagi scrum check` | Check the Scrum files (format, IDs, references, events). It reports only and changes nothing. A failing check exits non-zero. |

Statuses for `backlog --status` and `item set-status`: `draft`, `ready`, `todo`, `in-progress`, `in-review`, `blocked`, `closed`. Owners for `backlog --owner`: `none`, `human:<id>` or `agent:<id>`.

### Initiatives

| Command | Use |
| --- | --- |
| `hagi scrum initiative create --title <text> --priority p0\|p1\|p2\|p3` | Create a goal that items can belong to. Options: `--goal`, `--scope`, `--acceptance`. |
| `hagi scrum initiative update <initiative-id>` | Change the title, goal, scope (`--scope`), acceptance or priority (`--priority p0\|p1\|p2\|p3`). A field you leave out is kept; an empty `--goal`, `--scope` or `--acceptance` clears it. Options: `--title`, `--goal`, `--scope`, `--acceptance`, `--priority`, `--revision`, `--reason`. |
| `hagi scrum initiative set-status <initiative-id> --status planned\|active\|done\|dropped` | Change an initiative's status. |
| `hagi scrum initiative archive <initiative-id>` / `unarchive <initiative-id>` | Archive a finished initiative, or bring it back. |

There is no command that lists initiatives. To find an initiative's ID, read `hagi scrum backlog --json`: an item's `initiativeId` field is the initiative it belongs to. Use that ID with `--initiative`.

### Items

| Command | Use |
| --- | --- |
| `hagi scrum item create --type story\|bug\|task --title <text>` | Create an item. A bug starts as `draft`; other types start as `todo`. Options include `--description`, `--initiative`, `--status`, `--repo` (repeat), `--acceptance` (repeat), `--severity critical\|major\|minor\|trivial`, `--source human\|agent\|review-finding\|test-failure`, `--source-reference`, `--found-in-kind item\|session` with `--found-in-id`. |
| `hagi scrum item update <item-id>` | Change the title, description, acceptance criteria (`--acceptance` replaces the list), repositories (`--repo` replaces the list), severity or initiative (`--initiative <initiative-id>` moves it in; `--initiative none` takes it out). Clear with `--clear-acceptance`, `--clear-repos`, `--clear-severity`. |
| `hagi scrum item rank <item-id> --top` or `--before <item-id>` | Move an item in the backlog order. Repeated moves make the rank key longer. There is no length limit on a rank key, and this is accepted: do not rebalance or rewrite ranks to shorten them. |
| `hagi scrum item set-status <item-id> --status <status>` | Set a status. To close, use `item close`. Prints the holder note when another party holds the item (see move 5). |
| `hagi scrum item claim <item-id>` | Take an unowned or lost item. A closed item cannot be claimed: reopen it first. Refused, exit `30`, if someone else holds it. |
| `hagi scrum item assign <item-id> --to human:<id>\|agent:<id>` | Change the responsible party. Anyone may do it at any time, and it replaces the current holder. Add `--via session:<id>\|proposal:<id>` for an agent. `--clear` removes the responsible party. |
| `hagi scrum item close <item-id> --outcome <outcome> [--note <sentence>] [--reason <text>]` | Close an item. `--outcome` is required; `--note` and `--reason` are optional (`--reason` is the reason the feed shows). Prints the holder note when another party holds the item. |
| `hagi scrum item reopen <item-id>` | Reopen a closed item. Optional `--status` for the status it returns to; without it, the item returns to `todo`. An archived item is refused (exit `29`): unarchive it first. |
| `hagi scrum item archive <item-id>` / `unarchive <item-id>` | Archive a closed item, or bring it back. |
| `hagi scrum item link <item-id> --kind <kind> --id <id>` / `unlink` | Record, or remove the record of, a relation to a `proposal`, `session`, `hagitask-session`, `saga` or `scheduled-plan`. |
| `hagi scrum item by-ref --kind <kind> --id <id>` | Find Scrum items linked to or responsible through a referenced `proposal`, `session`, `hagitask-session`, `saga` or `scheduled-plan`. |
| `hagi scrum item adopt <proposal-id>` | Make a proposal that Scrum does not know yet into a task item linked to it. Option: `--initiative`. |
| `hagi scrum item hand-to-agent <item-id> --target proposal\|session --project <project-id>` | Create a proposal or a session for an agent to work on the item, and make that agent responsible. Optional convenience. |

Writes to an existing object also take `--revision <n>` (`item claim` does not): the revision you read with `item show` or `sprint show`. Without it the CLI reads the current revision just before writing. A write refused because the object changed exits `30`; read it again and retry.

### Settings

| Command | Use |
| --- | --- |
| `hagi scrum settings show` | The sprint length, the default definition of done and the revision. Option: `--json`. |
| `hagi scrum settings update` | Change the sprint length (`--sprint-length-days <n>`, 1 to 365) or the default definition of done (`--definition-of-done <text>`; an empty string clears it). The first update creates the settings file. Options also take `--revision`, `--reason`, `--json`. |

### Sprints

| Command | Use |
| --- | --- |
| `hagi scrum sprint plan` | Create a planning sprint. The backend numbers it. Only one planning sprint may exist. Options: `--goal`, `--start yyyy-MM-dd`, `--end yyyy-MM-dd`. |
| `hagi scrum sprint update <sprint-id>` | Change the goal, dates or WIP limit (`--wip-limit <n>`, `--clear-wip-limit`). |
| `hagi scrum sprint add <sprint-id> <item-id>` / `remove <sprint-id> <item-id>` | Add an item to a planning or active sprint, or take it out. Items added to an active sprint are marked off-plan. `remove` takes an item out of a sprint; it goes back to the backlog and is not deleted. |
| `hagi scrum sprint start <sprint-id>` | Start a planning sprint. The items in it become the commitment. Only one active sprint may exist. Options: `--goal`, `--start`, `--end`. |
| `hagi scrum sprint close <sprint-id>` | Close an active sprint and write its report. Unfinished items carry over. |
| `hagi scrum sprint report <sprint>` | Print the report of a closed sprint. Takes the sprint ID or its number (for example `3`). A sprint that is not closed, or a closed one with no report, fails with exit `24` and says why. Option: `--json` (the sprint and `reportMarkdown`). |
| `hagi scrum sprint archive <sprint-id>` / `unarchive <sprint-id>` | Archive a closed sprint, or bring it back. |

## Exit codes

| Exit code | Meaning |
| --- | --- |
| `0` | Success. |
| `2` | Usage error (a missing or invalid option, such as an unknown `--outcome` for `item close`). No request was sent. |
| `20` | The backend refused the input as invalid, and nothing changed: a close outcome that does not fit the item's type (a bug closed with `done`), `set-status --status closed` (use `item close`), or a `link` to an ID that does not exist. |
| `24` | The item, initiative or sprint does not exist. |
| `29` | The item is archived, so the write is refused. Unarchive it first with `item unarchive`. |
| `30` | A write was refused and nothing changed: a claim held by someone else, a claim on a closed item (reopen it first), a stale revision, a missing revision, or a check that found problems. The message says why. |
| `60` | Transport failure: the backend could not be reached. |

Other backend errors use the exit codes in [`cli-usage.md`](cli-usage.md#exit-codes), where `20` is HTTP 400 validation and `29` is HTTP 409 conflict.

## No delete command

Scrum has no delete verb for items, initiatives or sprints anywhere in its command tree. To take a thing out of the way, close it (items), archive it (items, initiatives and sprints) or take it out of a sprint (`sprint remove`). Do not look for a delete verb, and do not delete Scrum files by hand.

## If `hagi scrum` says `unknown command`

An `error: unknown command` from `hagi scrum` means the `hagi` that ran is older than this reference, for example an old copy earlier on `PATH`. Run the built-in one instead, then run the command again:

- `"$HAGI_CLI_PATH" scrum brief` runs the built-in `hagi`, which has the server's version.
- If `HAGI_CLI_PATH` is not set, you are outside a HagiCode session: use the `hagi` from the server package (`<package-root>/bin/hagi`) or `./dev-bin/hagi` in a source checkout.

Do not work around it by editing the Scrum files or by writing a different command.
