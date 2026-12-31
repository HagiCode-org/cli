# Backlog

`hagi backlog` is the personal backlog: items grouped by milestones, with an optional due date on an item and an optional target date on a milestone, and an event feed that records who made each change, a human or an agent. There are no sprints: time is carried by dates. Every command goes through the backend over gRPC, and every write is recorded. Agents and people have the same rights: an agent may create a milestone, create or change an item, set its due date, change its status, close and archive. Nothing is hidden from either side.

Every command is `hagi backlog <family> <verb>`. Use the built-in `hagi` (`HAGI_CLI_PATH`; its directory is first on `PATH` in a HagiCode session).

## When to use Backlog

Use it when:

- the user asks what to work on next, what is in progress, what is blocked, what is overdue or due soon, or what a milestone contains
- the work will take more than one session and someone needs a record of its status between the proposal and its end
- the user asks to plan, track, prioritise or hand over work (`item assign`, `--due`, `milestone create --target-date`)
- a bug or a follow-up is found and should be tracked, but will not be fixed in this session

Do not use it for a question that a proposal or a session already answers. Backlog does not start work on its own. The one exception is `item hand-to-agent`, which creates a proposal or session only when you run it.

## Items, proposals and Sagas

Three things look alike; each has one job.

| Object | Answers | Holds |
| --- | --- | --- |
| Item (`hagi backlog item`) | What to do, and why | Title, description, acceptance criteria, repositories, severity, status, responsible party, links |
| Proposal (`hagi proposal`) | How it is done | The OpenSpec change, design, tasks and the session that runs them |
| Saga (`hagi saga`) | An executable run of a plan | Its own claims, ticks and checks |

- Write the reason and the acceptance criteria in the item. Write the approach in the proposal, and link the item to it with `item link --kind proposal --id <proposal-id>`.
- A Saga is a run. Its own claims, ticks and checks belong to the Saga. Do not copy them into the item; at most link the Saga with `--kind saga --id <saga-id>`.
- An item does not need a proposal, a session or a Saga. Links are optional and can be many.
- Proposals made before Backlog existed are not in the backlog. Bring one in with `item adopt <proposal-id>`.
- Pick the type by what the work is. A `story` is a user-visible outcome. A `task` is an internal step, a spike or an investigation. A `bug` is a defect; it needs `--severity` and starts as `draft`.

## Do not create items for trivial work

Do not create an item for a small change you will finish in the same turn, a typo, a one-line fix, or a step inside a proposal's task list. An item that is never looked at is noise in the backlog and in the feed. Create one when the work spans sessions, needs an owner, must be tracked against a date or a milestone, or the user asks for it.

## Agent standard moves

1. **Before starting, read the brief:** `hagi backlog brief`. It shows the active milestones with their progress, the items you hold, suggested next items, what is due soon or overdue and what needs a look. It only reads. It needs your session ID: see [Who is calling](#who-is-calling).
2. **Find or create the item.** `hagi backlog list --owner none` lists unowned items. Create one with `hagi backlog item create --type task --title "..." --description "..."` only when it is worth tracking.
3. **Claim it:** `hagi backlog item claim <item-id>`. The item becomes yours and goes in progress. If someone else holds it, the claim is refused and exits `30`; the message names the holder. A closed item cannot be claimed: reopen it first (see move 7 for an archived one). Do not take it over with `item assign` unless the user asks you to. Use `item assign` for a deliberate handover.
4. **Link the work:** `hagi backlog item link <item-id> --kind proposal --id <proposal-id>` (or `session`) so the feed shows where the work happens.
5. **Move the status as the work moves:** `hagi backlog item set-status <item-id> --status in-review`, and so on. To pause, set `blocked` with `--reason "<why>"`; to resume, set `in-progress`.
6. **Close with a reason.** `hagi backlog item close <item-id> --outcome done [--note "One sentence on why it is closed."]` `--outcome` is required; `--note` is optional and says what happened in one sentence. `--reason` is optional: it is the reason the feed shows, as written. Without `--reason`, the feed shows the note when provided. A story or task takes `done`, `duplicate`, `wont-do`, `deferred` or `superseded`. A bug takes `fixed`, `by-design`, `cannot-reproduce`, `external`, `duplicate` or `wont-fix`.
7. **Archive when finished:** `hagi backlog item archive <item-id>` removes a closed item from the default backlog. It stays in the archive view.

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
| `hagi backlog brief` | The brief for the caller (read-only): the active milestones with progress and days left, the items you hold, suggested next items, the items that are due soon or overdue and what needs a look. A blocked item shows its reason as `blocked longest: <reason>` when the block recorded one. The last line reads `To triage: N` only when N bugs are waiting in draft. Options: `--actor`, `--session`, `--agent`, `--json`. |
| `hagi backlog list` | List items. Options: `--milestone <id>`, `--status <status>`, `--owner <owner>`, `--archive active\|archived\|all`, `--due-from <yyyy-MM-dd>`, `--due-to <yyyy-MM-dd>`, `--overdue` (open items whose due date has passed), `--json`. Items without a due date are left out when a due filter is given. Archived items are hidden unless `--archive` says otherwise. |
| `hagi backlog item show <item-id>` | One item with its links, its milestone, its due date and whether it is lost. Option: `--json`. |
| `hagi backlog milestone list` | List milestones with status, priority, target date, progress (`done/total`) and days left. Archived ones are hidden unless `--archived` is given. Option: `--json`. |
| `hagi backlog feed` | The event stream, newest first. Options: `--who all\|agent\|me`, `--target-kind milestone\|item`, `--target-id <id>`, `--limit <n>`, `--json`. |
| `hagi backlog check` | Check the Backlog files (format, IDs, references, events). It reports only and changes nothing. A failing check exits non-zero. |

Statuses for `list --status` and `item set-status`: `draft`, `ready`, `todo`, `in-progress`, `in-review`, `blocked`, `closed`. Owners for `list --owner`: `none`, `human:<id>` or `agent:<id>`.

### Milestones

A milestone is a goal that items belong to. Give it a target date to make it a deadline: the brief and `milestone list` then show days left, or `overdue`.

| Command | Use |
| --- | --- |
| `hagi backlog milestone create --title <text> --priority p0\|p1\|p2\|p3` | Create a milestone. Options: `--goal`, `--scope`, `--acceptance`, `--target-date <yyyy-MM-dd>`. |
| `hagi backlog milestone update <milestone-id>` | Change the title, goal, scope, acceptance, priority or target date. A field you leave out is kept; an empty `--goal`, `--scope` or `--acceptance` clears it; `--clear-target-date` removes the date. Options: `--title`, `--goal`, `--scope`, `--acceptance`, `--priority`, `--target-date`, `--clear-target-date`, `--revision`, `--reason`. |
| `hagi backlog milestone set-status <milestone-id> --status planned\|active\|done\|dropped` | Change a milestone's status. |
| `hagi backlog milestone archive <milestone-id>` / `unarchive <milestone-id>` | Archive a finished milestone, or bring it back. |

Use `milestone list` to find a milestone's ID, then pass it to `--milestone`.

### Items

| Command | Use |
| --- | --- |
| `hagi backlog item create --type story\|bug\|task --title <text>` | Create an item. A bug starts as `draft`; other types start as `todo`. Options include `--description`, `--milestone`, `--due <yyyy-MM-dd>`, `--status`, `--repo` (repeat), `--acceptance` (repeat), `--severity critical\|major\|minor\|trivial`, `--source human\|agent\|review-finding\|test-failure`, `--source-reference`, `--found-in-kind item\|session` with `--found-in-id`. |
| `hagi backlog item update <item-id>` | Change the title, description, acceptance criteria (`--acceptance` replaces the list), repositories (`--repo` replaces the list), severity, milestone (`--milestone <milestone-id>` moves it in; `--milestone none` takes it out) or due date (`--due <yyyy-MM-dd>`; `--clear-due` removes it). Clear with `--clear-acceptance`, `--clear-repos`, `--clear-severity`. |
| `hagi backlog item rank <item-id> --top` or `--before <item-id>` | Move an item in the backlog order. Repeated moves make the rank key longer. There is no length limit on a rank key, and this is accepted: do not rebalance or rewrite ranks to shorten them. |
| `hagi backlog item set-status <item-id> --status <status>` | Set a status. To close, use `item close`. Prints the holder note when another party holds the item (see move 5). |
| `hagi backlog item claim <item-id>` | Take an unowned or lost item. A closed item cannot be claimed: reopen it first. Refused, exit `30`, if someone else holds it. |
| `hagi backlog item assign <item-id> --to human:<id>\|agent:<id>` | Change the responsible party. Anyone may do it at any time, and it replaces the current holder. Add `--via session:<id>\|proposal:<id>` for an agent. `--clear` removes the responsible party. |
| `hagi backlog item close <item-id> --outcome <outcome> [--note <sentence>] [--reason <text>]` | Close an item. `--outcome` is required; `--note` and `--reason` are optional (`--reason` is the reason the feed shows). Prints the holder note when another party holds the item. |
| `hagi backlog item reopen <item-id>` | Reopen a closed item. Optional `--status` for the status it returns to; without it, the item returns to `todo`. An archived item is refused (exit `29`): unarchive it first. |
| `hagi backlog item archive <item-id>` / `unarchive <item-id>` | Archive a closed item, or bring it back. |
| `hagi backlog item link <item-id> --kind <kind> --id <id>` / `unlink` | Record, or remove the record of, a relation to a `proposal`, `session`, `hagitask-session` or `saga`. |
| `hagi backlog item by-ref --kind <kind> --id <id>` | Find Backlog items linked to or responsible through a referenced `proposal`, `session`, `hagitask-session` or `saga`. |
| `hagi backlog item adopt <proposal-id>` | Make a proposal that Backlog does not know yet into a task item linked to it. Option: `--milestone`. |
| `hagi backlog item hand-to-agent <item-id> --target proposal\|session --project <project-id>` | Create a proposal or a session for an agent to work on the item, and make that agent responsible. Optional convenience. |

Writes to an existing object also take `--revision <n>` (`item claim` does not): the revision you read with `item show` or `milestone list`. Without it the CLI reads the current revision just before writing. A write refused because the object changed exits `30`; read it again and retry.

### Several writes at once: `--batch`

Every item and milestone write below except `item adopt` and `item hand-to-agent` takes `--batch <file|->`: a JSON array or one JSON per line, 1 to 1000 entries, sent as one backend call. Use it instead of a loop.

```bash
printf '%s\n' '{"title":"First"}' '{"title":"Second","type":"bug","severity":"minor"}' | hagi backlog item create --type task --batch -
printf '%s\n' '"<item-id>"' '"<item-id>"' | hagi backlog item close --outcome done --batch -
```

- An entry uses the option names in camelCase (`sourceReference`, `clearDue`, `targetDate`); `repo` and `acceptance` are arrays. The object is `itemId` or `milestoneId`, and an entry that is only that ID may be a bare string.
- Options on the command line (`--outcome`, `--status`, `--type`, `--reason`, ...) are defaults for entries that leave them out. A positional ID and `--revision` are refused: put them in the entries.
- All or nothing: the first refused entry fails the whole call with `Item N: ...` (counted from 1) and nothing is written. A claim someone else holds counts as refused.
- Entries apply in order, so a later one sees an earlier one. The backend reads the revisions; give `"revision"` in an entry only to refuse the write when the object changed since you read it.
- Results come back in input order. There is no holder note in batch mode, and a revision conflict exits `29`.
- The all-or-nothing guarantee covers refusals and write errors, not a backend process that dies in the middle of writing.
- The adjutant may not use `--batch`: its duties act on one item per call.

### Settings

| Command | Use |
| --- | --- |
| `hagi backlog settings show` | The due-soon window, the default definition of done and the revision. Option: `--json`. |
| `hagi backlog settings update` | Change the due-soon window (`--due-soon-days <n>`, 1 to 365: an open item is due soon when it is due within that many days) or the default definition of done (`--definition-of-done <text>`; an empty string clears it). The first update creates the settings file. Options also take `--revision`, `--reason`, `--json`. |

## Exit codes

| Exit code | Meaning |
| --- | --- |
| `0` | Success. |
| `2` | Usage error (a missing or invalid option, such as an unknown `--outcome` for `item close`). No request was sent. |
| `20` | The backend refused the input as invalid, and nothing changed: a close outcome that does not fit the item's type (a bug closed with `done`), `set-status --status closed` (use `item close`), or a `link` to an ID that does not exist. |
| `24` | The item or milestone does not exist. |
| `29` | The item is archived, so the write is refused. Unarchive it first with `item unarchive`. |
| `30` | A write was refused and nothing changed: a claim held by someone else, a claim on a closed item (reopen it first), a stale revision, a missing revision, or a check that found problems. The message says why. |
| `60` | Transport failure: the backend could not be reached. |

Other backend errors use the exit codes in [`cli-usage.md`](cli-usage.md#exit-codes), where `20` is HTTP 400 validation and `29` is HTTP 409 conflict.

## No delete command

Backlog has no delete verb for items or milestones anywhere in its command tree. To take a thing out of the way, close it (items), archive it (items and milestones) or take it out of its milestone (`item update --milestone none`). Do not look for a delete verb, and do not delete Backlog files by hand.

## If `hagi backlog` says `unknown command`

An `error: unknown command` from `hagi backlog` means the `hagi` that ran is older than this reference, for example an old copy earlier on `PATH`. Run the built-in one instead, then run the command again:

- `"$HAGI_CLI_PATH" backlog brief` runs the built-in `hagi`, which has the server's version.
- If `HAGI_CLI_PATH` is not set, you are outside a HagiCode session: use the `hagi` from the server package (`<package-root>/bin/hagi`) or `./dev-bin/hagi` in a source checkout.

Do not work around it by editing the Backlog files or by writing a different command.
