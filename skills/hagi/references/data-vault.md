# Data vault (`hagi data`)

A `data` vault holds structured data that outlives a session: what was already done, where to resume, and small keyed tables. The server is the only writer. You may read the files directly or with `grep`; write them only with `hagi data`. Do not create your own `jsonl` or state file for this.

The built-in vault `Data` (id `hagidata`) always exists, so a project needs no setup and the session does not need a data vault in its scope. `--vault <id>` picks another data vault.

## Which form

| You need to | Use | File |
| --- | --- | --- |
| Remember that something was done, check it before doing it again, count it over a time window | Ledger | `<project>/<name>.jsonl`, append only |
| Keep where a task stopped, so the next run continues | Run state | `<project>/<task>.state.json`, replaced as a whole |
| Keep one current value per item and update it | Table | `<project>/<name>.table.jsonl`, one line per key |

Ledger, task and table names match `^[a-z0-9][a-z0-9_-]{0,63}$`.

## What does not belong here

- Long text and files: use a `folder` vault or the project.
- Secrets. The files are plain text and the service does not authenticate writers.
- Batches of generated output such as many images or documents.
- Task records of the Backlog: use `hagi backlog`.

A record or row is at most 64 KiB and a table at most 5000 rows. Tables filter by `field=value` only; there are no joins or transactions. The vault has no backup and no git sync.

## Project and common options

Commands write the current project (`HAGI_PROJECT_ID`). Outside a session pass `--project <id|name>` and `--writer <name>`; with neither a project nor `--shared` the command exits `2`. `--shared` uses the `shared/` directory, which every project of this HagiCode instance sees. All commands take `--json`. `ts`, `project`, `task`, `key` and `_meta` are reserved field names.

```bash
hagi data list                      # every dataset; --project or --shared narrows it
```

## Ledger

```bash
hagi data append publish --task publish --key post-42 --field url=https://example.com/42
hagi data has publish --key post-42                 # exit 38 when never recorded
hagi data count publish --since 24h --where status=done
hagi data query publish --since 7d --where status=pending --limit 50
```

`append` answers `status: appended` or `status: duplicate` (the `status` field with `--json`). A duplicate writes nothing and returns the current record. Both exit `0` unless you pass `--fail-on-duplicate`, which exits `39` for a duplicate. `--data '<json object>'` passes several fields, and `--ts` backfills an earlier time.

`--correct` appends a new line for an existing key and marks it as a correction. The new line is the whole record, so repeat the fields you want to keep. When you `grep` a ledger, the last line of a key is its current value. `query` does that for you; `--all-revisions` returns every line.

`count` counts distinct keys. The time window applies to the first record of a key and `--where` to its current value, so pending and failed records count unless you filter on `status`.

### Designing a key

A key is unique in its ledger for good; nothing expires or releases it. Name the thing done, and for a repeating action add the period or date in UTC, for example `daily-report:2026-12-30` or `digest:2026-w53`. A retry after a confirmed failure needs a new key such as `post-42:retry-1`.

### Actions with side effects

`has` followed by `append` leaves a gap in which two runs can both act. Claim the key first:

1. `hagi data append publish --task publish --key post-42 --field status=pending --fail-on-duplicate`. Act only if this prints `appended`. On `duplicate` or any failure, do not act.
2. After success: `append ... --key post-42 --correct --field status=done --field url=...`.
3. If the action failed and you confirmed it had no effect: `--correct --field status=failed`. To retry, claim `post-42:retry-1`; only one of several retriers gets `appended`.
4. If you crashed, timed out or lost the reply to the claim, the record stays `pending` and you do not know whether the action happened. Do not repeat it. Check the target system (is the post there?), then correct to `done` or `failed`. If you cannot check, leave it `pending` and tell the user.

`status` is a convention of this guide; the server does not validate it.

## Run state

```bash
hagi data state get patrol                          # exit 38 when there is none
hagi data state set patrol --data '{"cursor":120}' --expect-revision 3
hagi data state history patrol
```

`set` replaces the whole object and keeps the old version. Each write adds one to `revision`. Pass the revision you read as `--expect-revision` (`0` when there was no state), so that two runs cannot overwrite each other: a mismatch exits `29` and changes nothing. Read again and redo your change.

## Table

```bash
hagi data table upsert articles --key intro --data '{"title":"Intro","state":"draft"}'
hagi data table upsert articles --key intro --data '{"state":"published"}' --merge
hagi data table get articles --key intro            # exit 38 when there is none
hagi data table query articles --where state=draft
hagi data table history articles --key intro
hagi data table delete articles --key intro
```

`upsert` replaces the whole row; `--merge` shallow merges inside the server's lock. `--task` records who wrote last. `--expect-revision` guards `upsert` and `delete` with the row revision in `_meta.revision`. The table file holds only current rows, so `grep` shows current values; changes are kept separately and read with `history`.

## Batches

Several items go in one call, not in a loop. `--batch <file>` (`-` reads stdin) takes a JSON array or one JSON per line, 1 to 1000 items, on `append`, `has`, `table upsert`, `table get` and `table delete`.

```bash
printf '%s\n' '{"key":"post-1","data":{"status":"done"}}' '{"key":"post-2"}' | hagi data append publish --task publish --batch -
printf '%s\n' '{"key":"intro","data":{"state":"draft"}}' '{"key":"faq","data":{"state":"done"}}' | hagi data table upsert articles --batch -
hagi data has publish --batch - <<< '["post-1","post-2"]'
```

| Command | Item |
| --- | --- |
| `append` | `{"key","data"?,"task"?,"ts"?,"correct"?}`; `--task` and `--correct` cover items without their own |
| `table upsert` | `{"key","data","task"?,"merge"?,"expectRevision"?}`; `--task` and `--merge` likewise |
| `table delete` | a key string or `{"key","expectRevision"?}` |
| `has`, `table get` | a key string or `{"key"}` |

Results follow the order of the items. A bad item (invalid name, revision conflict, correction of a missing key, size) fails the whole write and nothing is written; the error names the item. A duplicate key on `append` is not a failure: it is reported per item, and `--fail-on-duplicate` exits `39` when any item was a duplicate, after the others were appended. `has` and `table get` exit `38` when any key is missing. To claim several keys before a side effect, act only on the items answered `appended`.

## Exit codes

`0` success, `2` usage, `29` revision conflict, `38` not found (`has`, `state get`, `table get`), `39` duplicate with `--fail-on-duplicate`. Other backend and transport codes are in [`cli-usage.md`](cli-usage.md#exit-codes). When the service is down the command fails and nothing is queued.
