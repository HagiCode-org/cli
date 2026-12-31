import type { Command } from "commander"
import { formatJsonLines, toStoredRecord } from "../../formatters/data"
import { formatJson } from "../../formatters/json"
import { collectRepeatable } from "../../formatters/object"
import { createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import {
  addBatchOption,
  addScopeOptions,
  addWhereOption,
  addWriterOption,
  buildFieldsJson,
  dataExit,
  itemFieldsJson,
  itemText,
  noteTruncated,
  parseLimit,
  parseTime,
  parseWhere,
  readDataItems,
  refuseWithBatch,
  resolveScope,
  warnSkippedLines,
  writerIdentity,
  type ScopeOptions,
} from "./shared"

type AppendOptions = ScopeOptions & { task?: string; key?: string; field?: string[]; data?: string; ts?: string; correct?: boolean; failOnDuplicate?: boolean; batch?: string }
type FilterOptions = ScopeOptions & { since?: string; until?: string; where?: string[] }
type QueryOptions = FilterOptions & { limit?: string; offset?: string; allRevisions?: boolean }

function addTimeOptions(command: Command): Command {
  return addWhereOption(
    command
      .option("--since <span|time>", "Only keys first recorded since then: 24h, 7d or an ISO 8601 time.")
      .option("--until <span|time>", "Only keys first recorded until then."),
  )
}

export function registerDataLedgerCommands(data: Command, dependencies: AppDependencies): void {
  addBatchOption(
    addWriterOption(addScopeOptions(data.command("append <ledger>").description("Append records to a ledger. A key is unique for good: a used key answers duplicate and writes nothing."))),
    '{"key","data"?,"task"?,"ts"?,"correct"?}; --task and --correct apply to items without them',
  )
    .option("--task <task>", "The task that did it (required).")
    .option("--key <key>", "Unique key of the thing done (required). Put the period or date in the key of a repeating action.")
    .option("--field <name=value>", "A business field. Repeat for several.", collectRepeatable)
    .option("--data <json>", "Business fields as a JSON object.")
    .option("--ts <time>", "Time of the record, for backfilling. The default is now.")
    .option("--correct", "Append a correction of an existing key. It is a whole record: fields not given are not carried over.")
    .option("--fail-on-duplicate", "Exit 39 when the key already exists.")
    .action(async function dataAppendAction(this: Command, ledger: string, options: AppendOptions) {
      const context = createCommandContext(this, dependencies)
      if (options.batch !== undefined) {
        refuseWithBatch(options, { key: "--key", field: "--field", data: "--data", ts: "--ts" })
        const items = await readDataItems(options.batch, ["key", "data", "task", "ts", "correct"])
        const scope = resolveScope(options, context.env)
        const { items: results } = await context.api.appendDataRecords({
          scope,
          name: ledger,
          items: items.map((item, position) => ({
            task: itemText(item, "task", position, options.task),
            key: itemText(item, "key", position),
            fieldsJson: itemFieldsJson(item, position),
            ts: parseTime(item.ts as string | undefined, "ts", dependencies.now),
            correct: item.correct === undefined ? options.correct === true : item.correct === true,
          })),
          ...writerIdentity(options, context.env),
        })
        const printed = results.map((entry) => ({ status: entry.status, record: toStoredRecord(entry.record) }))
        const duplicates = printed.filter((entry) => entry.status === "duplicate").length
        context.io.stdout(
          context.outputJson
            ? formatJson({ results: printed, appended: printed.length - duplicates, duplicates })
            : `appended: ${printed.length - duplicates}, duplicate: ${duplicates}\n${printed.map((entry) => `${entry.status}\t${JSON.stringify(entry.record)}`).join("\n")}\n`,
        )
        if (options.failOnDuplicate && duplicates > 0) {
          throw dataExit("DATA_DUPLICATE")
        }
        return
      }

      const result = await context.api.appendDataRecord({
        scope: resolveScope(options, context.env),
        name: ledger,
        task: requireOptionValue(options.task, "--task"),
        key: requireOptionValue(options.key, "--key"),
        fieldsJson: buildFieldsJson(options.data, options.field),
        ts: parseTime(options.ts, "--ts", dependencies.now),
        correct: options.correct === true,
        ...writerIdentity(options, context.env),
      })
      const record = toStoredRecord(result.record)
      context.io.stdout(context.outputJson ? formatJson({ status: result.status, record }) : `status: ${result.status}\n${JSON.stringify(record)}\n`)
      if (options.failOnDuplicate && result.status === "duplicate") {
        throw dataExit("DATA_DUPLICATE")
      }
    })

  addBatchOption(
    addScopeOptions(data.command("has <ledger>").description("Print the current record of each key. Exit 38 when a key was never recorded.")),
    'a key string or {"key"}',
  )
    .option("--key <key>", "The key to look for (required).")
    .action(async function dataHasAction(this: Command, ledger: string, options: ScopeOptions & { key?: string; batch?: string }) {
      const context = createCommandContext(this, dependencies)
      if (options.batch !== undefined) {
        refuseWithBatch(options, { key: "--key" })
        const keys = (await readDataItems(options.batch, ["key"], true)).map((item, position) => itemText(item, "key", position))
        const { items } = await context.api.hasDataRecords(resolveScope(options, context.env), ledger, keys)
        const results = items.map((entry, position) => ({ key: keys[position], found: entry.found, record: entry.found && entry.record ? toStoredRecord(entry.record) : undefined }))
        context.io.stdout(context.outputJson ? formatJson({ results }) : results.map((entry) => `${entry.key}\t${entry.record ? JSON.stringify(entry.record) : "Not found."}\n`).join(""))
        if (results.some((entry) => !entry.found)) {
          throw dataExit("DATA_NOT_FOUND")
        }
        return
      }

      const result = await context.api.hasDataRecord(resolveScope(options, context.env), ledger, requireOptionValue(options.key, "--key"))
      const record = result.found && result.record ? toStoredRecord(result.record) : undefined
      context.io.stdout(context.outputJson ? formatJson({ found: result.found, record }) : `${record ? JSON.stringify(record) : "Not found."}\n`)
      if (!result.found) {
        throw dataExit("DATA_NOT_FOUND")
      }
    })

  addTimeOptions(addScopeOptions(data.command("count <ledger>").description("Count distinct keys. Time matches the first record of a key, --where its current value.")))
    .action(async function dataCountAction(this: Command, ledger: string, options: FilterOptions) {
      const context = createCommandContext(this, dependencies)
      const result = await context.api.countDataRecords({
        scope: resolveScope(options, context.env),
        name: ledger,
        since: parseTime(options.since, "--since", dependencies.now),
        until: parseTime(options.until, "--until", dependencies.now),
        where: parseWhere(options.where),
      })
      warnSkippedLines(context, result.skippedLines)
      context.io.stdout(context.outputJson ? formatJson(result) : `${result.count}\n`)
    })

  addTimeOptions(addScopeOptions(data.command("query <ledger>").description("List records, newest first: the current value of each key.")))
    .option("--limit <n>", "Most records to return (default 100).")
    .option("--offset <n>", "Records to skip.")
    .option("--all-revisions", "Return every line, corrections included.")
    .action(async function dataQueryAction(this: Command, ledger: string, options: QueryOptions) {
      const context = createCommandContext(this, dependencies)
      const offset = parseLimit(options.offset, "--offset", 0)
      const result = await context.api.queryDataRecords({
        scope: resolveScope(options, context.env),
        name: ledger,
        since: parseTime(options.since, "--since", dependencies.now),
        until: parseTime(options.until, "--until", dependencies.now),
        where: parseWhere(options.where),
        limit: parseLimit(options.limit),
        offset,
        allRevisions: options.allRevisions === true,
      })
      const records = result.records.map(toStoredRecord)
      warnSkippedLines(context, result.skippedLines)
      if (context.outputJson) {
        context.io.stdout(formatJson({ records, total: result.total, skippedLines: result.skippedLines }))
        return
      }
      context.io.stdout(formatJsonLines(records, "No records."))
      noteTruncated(context, offset + records.length, result.total)
    })
}
