# Agent Loops

## Agent Loops (`hagi loop`)

A Loop keeps one goal running: a **controller** session plus a **ledger** the server keeps. Each round clears the controller's
context, sends it the ledger, lets it work (itself or through **worker** sessions) and merges its report into the ledger.

| Command | Effect |
| --- | --- |
| `loop templates --project-id <id>` | Read. The project's `.hagicode/loop/templates`, and the files that could not be used. |
| `loop list [--project-id <id>] [--include-archived]` | Read. Status, attention, round, open decisions, why it waits. |
| `loop get --id <id>` | Read. Settings, ledger (with `revision`), decisions, current round. |
| `loop rounds --id <id> [--page <n>] [--page-size <n>]` | Read. Newest first, with each round's header message id. |
| `loop create --project-id --hero-id --goal --acceptance [--repository <path>]...` | Creates the controller. Starts model work. |
| `loop convert --session-id --goal --acceptance` | Turns an idle chat into a controller; it keeps its own repository scope. |
| `loop ledger set --id --revision <n> [--goal] [--acceptance] [--next-step] [--done <file\|->]` | A stale revision is refused (exit `29`). `--done` replaces the finished items. |
| `loop settings --id ...` | Only the given settings change: interval, round timeout, parallel workers, quota floor, pause-until, time window, writable repositories, daily limits, push, session list. |
| `loop resolve-decision --id --decision-id` with `--answer <text>` or `--ignore` | Closes one open decision; the next round is told. |
| `loop note --id` with `--text <text>` or `--clear` | Message held for the next round. |
| `loop enable`, `disable`, `stop`, `run`, `archive --id`, and `loop pause-all` | `disable` lets the round finish; `stop` cancels it; `run` starts a round now; `archive` is final. |
| `loop wake --id [--note <text>]` | Wakes a sleeping Loop and starts a round; an awake Loop gets the note in its next round. Refused while paused. |
| `loop sleep --id` | Puts the Loop to sleep now, or after the running round. **It turns a paused Loop on.** |

Every command that is not a read needs an explicit request from the user. Only the user changes a Loop's goal and criteria.

### Many at once

`create`, `enable`, `disable`, `wake`, `sleep`, `run`, `archive` and `resolve-decision` take `--batch <file|->`: 1 to 1000
entries (a JSON array or one JSON per line) in one call. Use it instead of one command per Loop.

```bash
hagi loop enable|disable|run|sleep|archive --batch <file|->   # "<loop-id>" or {"id"}
hagi loop wake --batch <file|-> [--note <text>]               # "<loop-id>" or {"id","note"?}
hagi loop resolve-decision --batch <file|->                   # {"id","decisionId","answer"} or {"id","decisionId","ignore":true}
hagi loop create --batch <file|-> [--project-id <id>] [--hero-id <id>]  # {"projectId","heroId","goal","acceptance","name"?,"repository"?:[],"showInSessionList"?,"allowPush"?,"maxRoundsPerDay"?,"maxCostUsdPerDay"?,"timeZone"?}
```

- Each entry succeeds or fails on its own, with the checks of its single command; nothing is rolled back. Results keep the
  entry order (`--json`: `{ results: [{ id, name, success, message, errorStatus?, errorCode?, decisionId?, loop? }], count, succeeded, failed }`).
  Exit `30` when any entry failed: report which ones, and do not rerun the ones that succeeded.
- A malformed entry (unknown member, both or neither of `answer` and `ignore`, a missing required value) refuses the whole
  command before anything is sent.
- For `create`, options on the command line are the defaults of the entries. `create`, `run` and `wake` start model work for
  every entry that succeeds.
- `stop`, `note`, `convert`, `ledger set`, `settings` and `pause-all` have no batch form.
- The adjutant's split-duty mode refuses the batch calls; it uses the single commands.

- Sessions of a hidden Loop appear in `chat list` and `proposal list` only with `--include-loop-sessions`.
- Read the messages of one round with `chat messages --session-id <controller> --from-message-id <header> --before-message-id <next header>`.
- Inside a round, create a worker with the `hagi hagitask create` command the round message gives (`--repository` and the `loop.id`,
  `loop.role=worker` metadata). `chat create` declares no repository scope, so it cannot create a worker.
- `Service is unimplemented` (exit `50`) means the server is older than the Loop service.
