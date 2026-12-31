# Cadence (节律)

Cadence keeps reusable HagiTask **definitions** in a project and fires them from **triggers**: on a schedule, on an event, by hand, or on a model's decision. `hagi cadence` is its command line.

| Term | Meaning |
| --- | --- |
| Definition | A saved, time-free HagiTask: a preset, its input, a repository scope and one hero. Id `ht-<slug>`. Command family `cadence task`. |
| Trigger | When to fire and which definitions to fire: a wake, optional gates, a decider and a fire policy. It binds definitions by id and holds no task content. Id `trg-<slug>`. Command family `cadence trigger`. |
| Firing | One occurrence of a trigger, scheduled or manual. It writes one record per binding to the firing log. Command `cadence firing list`. |
| Decider | A trigger with `decider.mode: session` starts a model session that picks which bound definitions fire, with `cadence fire`. |

Every command except `cadence fire` needs `--project-id <id>`. All of them take `--json`.

Event callbacks: a task definition may carry `eventSubscriptions: [{ type, params: [{ name, values }] }]`; every run registers them on the new session.

## Commands

```text
hagi cadence
|-- trigger  list | get | create | update | delete | enable | disable | bind | unbind | bindings | run
|-- task     list | get | create | update | delete | run
|-- firing   list | confirm | cancel
`-- fire     --trigger-id <id> --task-id <id> [--session <id>]
```

```bash
hagi cadence trigger list --project-id "$PROJECT_ID" --json
hagi cadence trigger get --project-id "$PROJECT_ID" --id trg-code-sweep
hagi cadence task list --project-id "$PROJECT_ID" --json
hagi cadence firing list --project-id "$PROJECT_ID" --trigger-id trg-code-sweep --outcome skipped --page-size 20
```

`list` also prints the files the backend could not use (`problems`). `firing list` pages newest first; pass the printed `--continuation-token` to read the next page. Filters: `--trigger-id`, `--task-id`, `--outcome` (`queued`, `pending`, `created`, `failed`, `skipped`, `waiting`), `--state` (`waiting_for_confirmation`, `confirmed`, `canceled`, `timed_out`), `--from`, `--to` (RFC 3339), `--page-size` (1 to 500). The confirmation columns (state, expiry, reason code) appear only when a printed record carries them.

## Several writes at once: `--batch`

`task create|update|delete` and `trigger create|update|delete|enable|disable|bind|unbind` take `--batch <file|->` (`-` reads stdin): a JSON array or one JSON per line, 1 to 1000 entries, sent as one backend call. `--project-id` is still given on the command line and covers every entry.

| Command | Entry |
| --- | --- |
| `task create`, `trigger create` | the document that `--input` takes |
| `task update`, `trigger update` | the same document with the `id` of the object it replaces |
| `task delete`, `trigger delete|enable|disable` | an ID string, or `{"id"}` |
| `trigger bind` | `{"id", "taskId", "disabled"?}`; `--id`, `--task-id` and `--disabled` are defaults for the entries |
| `trigger unbind` | `{"id", "taskId"}`; `--id` and `--task-id` are defaults for the entries |

```bash
printf '%s\n' '"trg-code-sweep"' '"trg-report"' | hagi cadence trigger disable --project-id "$PROJECT_ID" --batch -
printf '%s\n' '{"taskId":"ht-code-sweep"}' '{"taskId":"ht-report"}' | hagi cadence trigger bind --project-id "$PROJECT_ID" --id trg-code-sweep --batch -
```

- All or nothing: the first refused entry fails the whole call with `Item N: ...` (counted from 1) and nothing is written. The exit code is the one the single command would give.
- Entries apply in order, so a later one sees an earlier one. Results come back in input order; `--json` prints `{results, count}`.
- Nothing runs: there is no batch form of `trigger run`, `task run`, `cadence fire` or `firing confirm|cancel`.
- The all-or-nothing guarantee covers refusals and write errors, not a backend process that dies in the middle of writing.
- The adjutant may not use `--batch`: its duties act on one object per call.

## Writing a definition or a trigger

`create` and `update` take a JSON document with `--input <file|->` (a file, `-` for stdin, or inline JSON). The backend writes `schemaVersion` and `projectId` itself, and derives an empty `id` from the name. `update` replaces the whole object and cannot change the id.

```json
{
  "name": "Code sweep",
  "presetTaskId": "preset-code-sweep",
  "presetTaskInput": { "topic": "api" },
  "scope": { "repositories": { "main": { "mode": "explicit", "items": [{ "path": "repos/api", "accessType": "write" }] } } },
  "agent": { "heroId": "<hero-id>" },
  "preflight": { "runtime": "bash", "file": "checks/guard.sh", "timeoutSeconds": 45 }
}
```

```json
{
  "name": "Code sweep",
  "enabled": true,
  "wake": { "type": "weekly", "time": "09:00", "timeZone": "America/Los_Angeles", "daysOfWeek": ["mon", "tue", "wed", "thu", "fri"] },
  "gates": [{ "type": "quota", "minRemainingPercent": 30 }],
  "decider": { "mode": "none" },
  "fire": { "maxPerFiring": 5, "overlap": "skip" },
  "bindings": [{ "hagiTaskId": "ht-code-sweep", "enabled": true }]
}
```

- Keys are camelCase. A task-content key (`presetTaskId`, `promptId`, `scriptKey`, `scope`, `agent`, `preflight`) belongs to a definition, not a trigger, and a schedule key belongs to a trigger, not a definition. The backend refuses the other side's keys. For an Evolution scenario task without a preset, set `promptId` (e.g. `evolution.en-US`) and optional `scriptKey` (`hagitask.evolution`) instead of `presetTaskId`.
- A name must not hold a clock time, a time zone or a frequency word (`daily`, `nightly`, `每天`): the wake already says when.
- Wake types: `once`, `daily`, `weekly`, `interval` (5 to 10080 minutes, optional `anchorAt`, `windowStart`, and `windowEnd`: ISO 8601 instants with offsets fixing the grid and inclusive window bounds, with `windowStart < windowEnd` and `windowStart <= anchorAt < windowEnd`), and the event wakes `usageSnapshotUpdated` and `firingCompleted` (with `source.triggerId`). Gate types: `quota`, `timeWindow`, `sinceLastFiring`, `relation`, `manualConfirmation`.
- `task create` and `task update` print the backend's warnings, for example a scope with no writable repository.
- To add or remove one binding use `trigger bind` and `trigger unbind`. They change only the binding list under the project gate, so two writers do not overwrite each other. `trigger update` replaces the bindings too. `trigger bindings` marks a binding `missing` when its definition was deleted.

## Pacing

A trigger's `fire.dispatch` releases the bindings of a firing into sessions at a pace: `maxParallel` (1 to 50), `spacingSeconds` and
`jitterSeconds` (0 to 86400), `order` (`binding` or `shuffle`), `minRemainingPercent` (Claude five-hour quota), `maxWaitMinutes` (1 to
1440, default 240; then the binding is skipped as `dispatch-timeout`). Without it every binding fires at once. A paced binding is first
recorded as `queued`, with `notBefore`.

## Reading the schedule: `cadence schedule`

`cadence schedule --project-id <id> [--from <rfc3339>] [--to <rfc3339>] [--max-per-trigger <n>]` is read-only. It lists when each clock trigger fires in the range (default now to seven days, at most 62 days) with a gate forecast: `open`, `blocked` (a `timeWindow` gate is closed at that instant) or `runtime` (a gate such as `quota` can only be judged at firing time; the output names it). Interval triggers denser than once an hour appear as one band, and a trigger cut at `--max-per-trigger` is named, so ask for a narrower range. Event triggers have no clock time; list them with `trigger list`. It never fires anything.

## Running things by hand

Run these only when the user asks; they create sessions.

- `cadence task run --id <definition-id>` creates one HagiTask session from the definition. The definition is not changed. The output says whether the first message was sent; `skipReason` is `preflight` or `metadata` when it was not.
- `cadence trigger run --id <trigger-id>` fires the trigger now, even when it is disabled. Gates are not evaluated, and `overlap: skip` still applies. It prints the firing id and the records it wrote.
- A disabled trigger is never fired by the scheduler, but both manual runs still work.

## Decider call: `cadence fire`

Inside the decider session of a trigger with `decider.mode: session`, `hagi cadence fire --trigger-id <id> --task-id <definition-id>` fires one bound definition. The caller is `--session`, else `HAGI_SESSION_ID`; the project comes from that session, so there is no `--project-id`. Without a session id the command exits 2 before any call.

A refusal is a normal backend answer, not a transport error. The command prints it, then exits 30. Reasons: `not-decider`, `firing-closed`, `not-bound`, `binding-disabled`, `definition-missing`, `definition-invalid`, `already-fired`, `max-per-firing`, `overlap`, `creation-failed`. A decider fires each definition at most once per firing, and refused calls do not count toward `maxPerFiring`. Do not run `cadence fire` outside a decider session.

## Reading a firing record

| Field | Meaning |
| --- | --- |
| `outcome` | `queued`, `pending`, `created`, `failed`, `skipped`, `decided`, `none-chosen`, `rejected`, `waiting` or `confirmed`. |
| `reason`, `gate`, `gateReason` | Why a record was skipped, failed or rejected; a gate skip names the gate and its reason code. `occurrences` is how many wakes a gate skip stands for. |
| `triggerKind` | `scheduled` or `manual`. |
| `role` | `decider` for the decider's own record, `fire` for an accepted call, `rejected` for a refused one. Absent on plain firings. |
| `sessionId`, `deciderSessionId` | The session that was created, and the decider that made the firing. |
| `confirmationState`, `reasonCode`, `expiresAt` | Set on confirmation records and the records of a confirmed firing: the state, the stable reason code (for example `manual_confirmation_timeout`) and, while waiting, the instant it times out. Absent on older records. |

A gate skip is not a firing: it does not count for `overlap`, `sinceLastFiring` or `relation`.

## Manual confirmation

The gate `{ "type": "manualConfirmation", "timeoutMinutes": 60, "skipDuringUnattendedHours": true }` makes a firing wait for a person after every gate before it has passed. It must be the last gate, and at most one is allowed; `timeoutMinutes` is 1 to 1440 and defaults to 60, and `skipDuringUnattendedHours` defaults to false. Inside unattended hours with the option set, the firing runs at once and its records carry `manual_confirmation_skipped_unattended_hours`.

Outside that case the firing waits as a confirmation record (`role` `confirmation`, `confirmationState` `waiting_for_confirmation`, `reasonCode` `manual_confirmation_required`, `expiresAt`). Then:

- `hagi cadence firing confirm --project-id <id> --firing-id <id>` runs it. The expiry and the preceding gates are checked again; a refusal exits non-zero and the firing stays waiting.
- `hagi cadence firing cancel --project-id <id> --firing-id <id>` ends it as `canceled` (`manual_confirmation_canceled`) and starts nothing. Only a waiting firing can be cancelled.
- Past `expiresAt` it becomes `timed_out` (`manual_confirmation_timeout`) and can no longer be confirmed.

Both commands take `--json`. A firing waiting for confirmation counts as neither a run nor a skip for `overlap`, `sinceLastFiring` or `relation`.
