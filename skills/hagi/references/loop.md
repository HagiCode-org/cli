# Agent Loops and quota profiles

## Agent Loops (`hagi loop`)

A Loop keeps one goal running: a **controller** session plus a **ledger** the server keeps. Each round clears the controller's
context, sends it the ledger, lets it work (itself or through **worker** sessions) and merges its report into the ledger.

| Command | Effect |
| --- | --- |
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

Every command that is not a read needs an explicit request from the user. Only the user changes a Loop's goal and criteria.

- Sessions of a hidden Loop appear in `chat list` and `proposal list` only with `--include-loop-sessions`.
- Read the messages of one round with `chat messages --session-id <controller> --from-message-id <header> --before-message-id <next header>`.
- Inside a round, create a worker with the `hagi hagitask create` command the round message gives (`--repository` and the `loop.id`,
  `loop.role=worker` metadata). `chat create` declares no repository scope, so it cannot create a worker.
- `Service is unimplemented` (exit `50`) means the server is older than the Loop service.

## Quota profiles (`hagi quota`)

A profile says at which remaining provider quota a session is warned or suspended. Read the quota itself with `usage limits`.

| Command | Effect |
| --- | --- |
| `quota profile list`, `quota defaults`, `quota eligibility [--executor-type] [--model-id] [--custom-endpoint]` | Read. |
| `quota child-check --parent-session-id --remaining-percent [--seconds-to-reset]` | Read: may the parent start one more child. |
| `quota profile save --name [--id] [--warning-percent] [--pause-percent] [--release-order] [--surplus-parallel]` | Creates, or with `--id` replaces the whole profile. |
| `quota profile delete --id` | Deletes a custom profile. |
| `quota override --session-id --action <action> [--profile-id]` | Changes one session: `continue-this-window`, `switch-profile` (needs `--profile-id`) or `remove-profile`. |

Give a new session a profile with `hagitask create --quota-profile-id <id> [--quota-parent-session-id <id>]` or
`proposal create --quota-profile-id <id>`. `chat get` shows a session's quota state.
