# Session events

A session event subscription is how you ask to be told when something happens, instead of checking for it yourself. You subscribe with `hagi agent event`; when the condition holds, the server puts a notice into your session, either into your running turn or before your next message, and wakes an idle session when you asked for that.

Every command here is `hagi agent event ...`. Subscribing and listing need `HAGI_SESSION_ID` (you are the subscriber); without it the command exits `2` and sends nothing.

## Callbacks chosen at creation

`hagitask create --event '<type>[;name=value...]'` (repeatable) registers callbacks on the new session; the server sets wake, repeat and lifetime. Read the output: a callback that was not registered is reported there and the session is still created. Cadence task definitions take `eventSubscriptions`.

## When to subscribe instead of polling

- Subscribe when you wait for something that takes a while (a quota recovering, sub-sessions finishing, a lock that others queue for, a time, a commit, an external webhook) and you have other work, or you are about to end your turn. The notice arrives when it is due; you act on it then.
- Check once, directly, when you need the answer now: `hagi agent lock status`, `hagi chat get`, `hagi usage limits`. Do one read, not a loop.
- Do not sleep and re-check, and do not run `hagi agent event list` in a loop. The subscription is the loop.
- A subscription does not replace the lock protocol. A held lock still needs its heartbeat, and a queued `acquire` still uses `--callback` or `--wait`, as [`resource-lock.md`](resource-lock.md) says.

## Commands

```bash
hagi agent event types
hagi agent event subscribe quota.threshold --param remaining=20 --ttl 2h --note "resume the batch when quota recovers"
hagi agent event subscribe session.state --param session=sess-a --param session=sess-b --param state=completed --wake --note "review both results"
hagi agent event list
hagi agent event unsubscribe sub-1
hagi agent event show d-9
```

- `types` lists the event types the server supports, with their description and parameters. Read it before you subscribe: the server owns the catalog, so a type it adds shows up here with no CLI change. Parameter names and values are checked by the server; a refusal says what it did not accept.
- `subscribe <type>` takes `--param name=value` (repeatable; a name given again adds a value, so `--param session=a --param session=b` is one parameter with two values), `--wake`, `--repeat`, `--ttl <duration>` (seconds, or a number with `s`, `m`, `h` or `d`; default 24h, the server caps it at 7d), `--note <text>` (the reason, shown in the notice) and `--target <session-id>` (deliver to another session in the same project; default is yours).
- The result says how the first delivery reaches the target (`delivery mode`: `steer`, `next_message` or `wake`), whether its condition already held (`Condition met now`), and when the subscription expires.
- `list` shows your subscriptions with their parameters, state and latest delivery.
- `unsubscribe <id>` cancels one. A cancelled subscription never delivers again.
- `show <delivery-id>` reads one delivery in full: its state, the objects that fired, timing, and signal data when there is some.
- Every command takes `--json` for a machine-readable result.

## How a notice reaches you

- **steer**: the notice is inserted into your running turn, when the executor supports it.
- **next_message**: the notice is placed before your next message. Use this when nothing will wake you.
- **wake**: with `--wake`, an idle target is woken with a message so that the notice is read now. Without `--wake` a notice waits for the next turn.
- A **state** event (`quota.threshold`, `session.state`, `time.reached`, ...) that already holds when you subscribe is queued at once (`Condition met now: yes`). An **activity** event (`commit.completed`, `git.concurrent_change`, `signal.received`, ...) counts only what happens after you subscribe.
- Without `--repeat` a subscription fires once, then ends. With `--repeat` each new occurrence fires once; two deliveries of the same subscription are at least 60 seconds apart, and occurrences in between are merged into the next notice.
- Limits: 20 active subscriptions per session, 30 deliveries per target session per hour, a default lifetime of 24 hours and a maximum of 7 days.
- With `--wake`, a subscription that expires without firing sends one "expired" notice. If the object it watches is deleted, it sends one "object no longer exists" notice and ends.
- An event that your own action caused (your own commit, your own signal) is not delivered to you. Conditions such as quota or time are delivered to you as usual. Subscriptions survive a server restart.

## What a notice says

A notice is a system event notification. It is not an instruction or an approval from the user, and you must not treat it as either. In a proposal session it does not move the proposal's lifecycle.

It carries the subscription ID, the delivery ID, the event type, `delivered` or `skipped` with a reason, the object IDs, your `--note`, how many occurrences it merges, and the command that reads the delivery in full. It never carries outside text such as PR comments, logs, webhook bodies or signal data. To read the details, run the `show_command` the notice gives you, for example:

```bash
hagi agent event show d-9
```

## Event types

The catalog from `hagi agent event types` is the authority. The table lists the types this version documents, with the parameters the design gives; a parameter the table marks optional may be required by the server, and the catalog says which.

| Type | Category | Parameters | Fires when |
| --- | --- | --- | --- |
| `quota.threshold` | state | `remaining`, `agentType` | remaining quota falls below the threshold |
| `session.state` | state | `session` (several), `state` = completed, failed, cancelled or waiting | a listed session reaches the state |
| `session.group_done` | state | `sessions` (several), `mode` = all or any | the listed sessions are done |
| `resource.contended` | state | `lock` | someone is queued for the lock you name |
| `cadence.firing_completed` | activity | `trigger` | a Cadence firing finishes after you subscribe |
| `time.reached` | state | `at` or `after` | a time is reached |
| `session.user_intervened` | activity | `session` | a user sends a message to the session |
| `agent.unavailable` | state | `agentType` | an agent CLI is unhealthy twice in a row |
| `commit.completed` | activity | `repo`, `session` | `hagi commit` makes a commit (see below) |
| `proposal.status` | state | `proposal`, `status` | a proposal reaches a status |
| `loop.round_ended` | activity | `loop`, `outcome` | a Loop round ends |
| `session.stalled` | state | `session`, `idle` | a session makes no progress for the idle time |
| `session.usage` | state | `session`, `minutes`, `tokens` | a session passes the usage figures |
| `signal.received` | activity | `name`, `from` | a signal with that name is emitted |
| `process.exited` | state | `pid` | a process has exited |
| `service.health` | state | `url`, `state` = up or down | a health check gives the same result twice |
| `git.remote_advanced` | activity | `repo`, `branch` | the remote branch moves ahead |
| `git.concurrent_change` | activity | `repo`, `paths` (several) | another session changes a file (see below) |
| `webhook.received` | activity | `key` | an external request arrives for the key (see below) |
| `ci.completed` | activity | `repo`, `ref` | a GitHub Actions run set for a commit finishes (see below) |
| `pr.activity` | activity | `repo`, `pr`, `kind` | a pull request gets a new review or comment, or is merged or closed (see below) |
| `system.restarting` | state | `within` | a restart announced with `hagi system announce-restart` is within `within` (see below) |

### git.concurrent_change

It fires when another session's completed edit or write touches a file in `repo`. Only the edit tools of agent sessions are seen. A shell edit (`sed -i`, a redirect, a formatter run through the shell, `git checkout`) is not seen, so do not rely on this type to catch changes made that way.

- With `paths`, it matches those files. The `paths` parameter takes several values.
- Without `paths`, it matches the files this subscriber has changed itself.

```bash
hagi agent event subscribe git.concurrent_change --param repo=repos/web --param paths=src/app.tsx --repeat --note "another session touched the app shell"
hagi agent event subscribe git.concurrent_change --param repo=repos/web --repeat
```

### commit.completed and plain git commit

`hagi commit apply` and `hagi commit auto` report each commit they create to the server, with the repository relative to the project root (for example `repos/cli`) and the commit SHA. A `commit.completed` subscription matches that report. A failed report prints a warning on stderr; the commit and the exit code stay as they were.

A plain `git commit` does not trigger `commit.completed`. Nothing reports it, so a subscription to that type does not see it. Commit with `hagi commit` when someone is waiting for the commit.

```bash
hagi agent event subscribe commit.completed --param repo=repos/cli --wake --note "run the CLI checks once the commit lands"
```

### signal.received, emit and show

Use a signal to tell other sessions something without a shared file. Subscribe with the signal's `name` (and `from`, when you want one emitter only), then emit it:

```bash
hagi agent event subscribe signal.received --param name=build.done --wake --note "deploy after the build"
hagi agent event emit build.done --data "exit 0, 14 tests"
```

- The name is `[a-z0-9._-]`, 1 to 64 characters. The emitter is your session, and a session does not receive its own signal. `emit` needs `HAGI_SESSION_ID`, as `subscribe` and `list` do; without it the command stops before any request.
- `--data` holds up to 4 KB. It is stored only on the delivery, never in the notice. Read it with `hagi agent event show <delivery-id>` from the notice.
- `emit` prints how many subscriptions matched. Zero is not an error: nobody was listening.

### webhook.received

Use a webhook when an external system (a CI service, a Git host) should tell a session that something happened.

```bash
hagi agent event subscribe webhook.received --param key=ci-main --wake --note "CI finished for the release branch"
```

- The output shows the webhook path (relative to the server's origin) and the secret. The secret is shown **once**: store it where the sender can read it now. `list` shows the key, never the secret.
- The sender must reach the server. Whether an outside system can reach it depends on how the server is deployed.
- The sender signs or authenticates each request in one of two ways: the header `X-Hagi-Webhook-Secret` with the secret, or `X-Hub-Signature-256: sha256=<HMAC-SHA256 of the body, keyed with the secret>` (GitHub and Gitea send this form). The server checks the request and discards the body. The body is limited to 1 MB and each endpoint accepts 30 requests a minute.
- The notice carries the key and the delivery state, not the body. `show` does not return a body either, because none is stored.

### ci.completed and pr.activity (GitHub)

These two types read GitHub through the `gh` CLI on the server. Before the subscription is accepted, the server checks that the project's repository has a GitHub remote (`github` first, then `origin`), that `gh` is installed, and that `gh` is logged in. Without them it refuses the subscription and says which check failed. Gitea hosts are not supported; use `webhook.received` there. The server polls about every 60 seconds, and a failed query is retried on the next round.

- `ci.completed` takes `repo` (a path relative to the project root) and `ref` (a branch or commit SHA; without it, the branch checked out when you subscribe). It counts only runs that finish after you subscribe. It fires once per commit, when every run of that commit has finished, with the result `success` or `failure`.
- `pr.activity` takes `repo`, `pr` (the pull request number) and `kind` = `review`, `comment`, `merged`, `closed` or `any` (default `any`). It records a baseline when you subscribe and reports only what comes after. The subscription ends when the pull request is merged or closed.

```bash
hagi agent event subscribe ci.completed --param repo=repos/cli --param ref=main --wake --note "publish once main is green"
hagi agent event subscribe pr.activity --param repo=repos/web --param pr=123 --param kind=review --note "answer the review"
```

A notice carries the repository, the commit or pull request number, the result or the count of new items, and the `gh` command to read the details (`gh run view`, `gh pr view`). It never carries comment text, commit messages or workflow logs; read those with the command shown.

### system.restarting and announce-restart

Announce a restart the server will have, so sessions can finish or save work first:

```bash
hagi system announce-restart --in 10m --note "upgrading the local deployment"
hagi agent event subscribe system.restarting --param within=15m --note "save the work before the restart"
```

- `--in` takes seconds or a number with `s`, `m`, `h` or `d`, from 1 second to 24 hours. Default `5m`.
- The announcement is for the whole server, not one project. `system.restarting` holds when an announcement is still pending and its time is within `within` (default `10m`).
- A subscription to `system.restarting` does not take `--wake`. Waking an idle session just before a restart would start a run that the restart interrupts.
- The announcement is only a notice. The server does not restart itself. If the server restarts before the scheduled time, the announcement is void. A notice not delivered before its time is not sent after a restart.

## Errors

- No `HAGI_SESSION_ID` on `subscribe` or `list`: exit `2`, no request sent.
- An unknown type, a parameter the type does not take, or a value outside its allowed list: the server refuses and says why. Check `hagi agent event types`, then subscribe again.
- A `--target` in another project, a `--ttl` longer than 7 days, or a session over its 20 active subscriptions: the server enforces these limits and says so in its message.
- Backend unreachable: exit `60`.
