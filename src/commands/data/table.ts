import type { Command } from "commander"
import { formatJsonLines, toStoredChange, toStoredRow } from "../../formatters/data"
import { formatJson } from "../../formatters/json"
import { createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import {
  addBatchOption,
  addScopeOptions,
  addWhereOption,
  addWriterOption,
  dataExit,
  itemFieldsJson,
  itemRevision,
  itemText,
  noteTruncated,
  parseDataObject,
  parseExpectRevision,
  parseLimit,
  parseWhere,
  readDataItems,
  refuseWithBatch,
  resolveScope,
  warnSkippedLines,
  writerIdentity,
  type ScopeOptions,
} from "./shared"

type KeyOptions = ScopeOptions & { key?: string; batch?: string }
type UpsertOptions = KeyOptions & { task?: string; data?: string; merge?: boolean; expectRevision?: string }
type PageOptions = ScopeOptions & { limit?: string; offset?: string }

const KEY_HELP = "Key of the row (required)."
const EXPECT_HELP = "Refuse (exit 29) unless the row is at this revision."

export function registerDataTableCommands(data: Command, dependencies: AppDependencies): void {
  const table = data.command("table").description("Tables: one current row per key, changes recorded separately.")

  addBatchOption(
    addWriterOption(addScopeOptions(table.command("upsert <table>").description("Write rows. A row is replaced unless --merge is given."))),
    '{"key","data","task"?,"merge"?,"expectRevision"?}; --task and --merge apply to items without them',
  )
    .option("--key <key>", KEY_HELP)
    .option("--task <task>", "The task that writes.")
    .option("--data <json>", "Business fields as a JSON object (required).")
    .option("--merge", "Shallow merge into the current row.")
    .option("--expect-revision <n>", EXPECT_HELP)
    .action(async function dataTableUpsertAction(this: Command, name: string, options: UpsertOptions) {
      const context = createCommandContext(this, dependencies)
      if (options.batch !== undefined) {
        refuseWithBatch(options, { key: "--key", data: "--data", expectRevision: "--expect-revision" })
        const items = await readDataItems(options.batch, ["key", "data", "task", "merge", "expectRevision"])
        const { items: results } = await context.api.upsertDataRows({
          scope: resolveScope(options, context.env),
          table: name,
          items: items.map((item, position) => {
            if (item.data === undefined) {
              throw new CliUsageError(`Item ${position + 1} needs "data".`)
            }

            return {
              key: itemText(item, "key", position),
              task: normalizeOptionalString((item.task as string | undefined) ?? options.task),
              fieldsJson: itemFieldsJson(item, position),
              merge: item.merge === undefined ? options.merge === true : item.merge === true,
              expectRevision: itemRevision(item, position),
            }
          }),
          ...writerIdentity(options, context.env),
        })
        const printed = results.map((entry) => ({ created: entry.created, row: toStoredRow(entry.row) }))
        const created = printed.filter((entry) => entry.created).length
        context.io.stdout(
          context.outputJson
            ? formatJson({ results: printed, created, updated: printed.length - created })
            : `created: ${created}, updated: ${printed.length - created}\n${printed.map((entry) => JSON.stringify(entry.row)).join("\n")}\n`,
        )
        return
      }

      const result = await context.api.upsertDataRow({
        scope: resolveScope(options, context.env),
        table: name,
        key: requireOptionValue(options.key, "--key"),
        task: normalizeOptionalString(options.task),
        fieldsJson: JSON.stringify(parseDataObject(requireOptionValue(options.data, "--data"))),
        merge: options.merge === true,
        expectRevision: parseExpectRevision(options.expectRevision),
        ...writerIdentity(options, context.env),
      })
      const row = toStoredRow(result.row)
      context.io.stdout(context.outputJson ? formatJson({ created: result.created, row }) : `${result.created ? "created" : "updated"}\n${JSON.stringify(row)}\n`)
    })

  addBatchOption(addScopeOptions(table.command("get <table>").description("Print rows by key. Exit 38 when one is missing.")), 'a key string or {"key"}')
    .option("--key <key>", KEY_HELP)
    .action(async function dataTableGetAction(this: Command, name: string, options: KeyOptions) {
      const context = createCommandContext(this, dependencies)
      if (options.batch !== undefined) {
        refuseWithBatch(options, { key: "--key" })
        const keys = (await readDataItems(options.batch, ["key"], true)).map((item, position) => itemText(item, "key", position))
        const { items } = await context.api.getDataRows(resolveScope(options, context.env), name, keys)
        const results = items.map((entry, position) => ({ key: keys[position], found: entry.found, row: entry.found && entry.row ? toStoredRow(entry.row) : undefined }))
        context.io.stdout(context.outputJson ? formatJson({ results }) : results.map((entry) => `${entry.key}\t${entry.row ? JSON.stringify(entry.row) : "Not found."}\n`).join(""))
        if (results.some((entry) => !entry.found)) {
          throw dataExit("DATA_NOT_FOUND")
        }
        return
      }

      const result = await context.api.getDataRow(resolveScope(options, context.env), name, requireOptionValue(options.key, "--key"))
      const row = result.found && result.row ? toStoredRow(result.row) : undefined
      context.io.stdout(context.outputJson ? formatJson({ found: result.found, row }) : `${row ? JSON.stringify(row) : "Not found."}\n`)
      if (!result.found) {
        throw dataExit("DATA_NOT_FOUND")
      }
    })

  addBatchOption(
    addWriterOption(addScopeOptions(table.command("delete <table>").description("Delete rows. A missing row is not an error."))),
    'a key string or {"key","expectRevision"?}',
  )
    .option("--key <key>", KEY_HELP)
    .option("--expect-revision <n>", EXPECT_HELP)
    .action(async function dataTableDeleteAction(this: Command, name: string, options: KeyOptions & { expectRevision?: string }) {
      const context = createCommandContext(this, dependencies)
      if (options.batch !== undefined) {
        refuseWithBatch(options, { key: "--key", expectRevision: "--expect-revision" })
        const items = await readDataItems(options.batch, ["key", "expectRevision"], true)
        const { items: results } = await context.api.deleteDataRows({
          scope: resolveScope(options, context.env),
          table: name,
          items: items.map((item, position) => ({ key: itemText(item, "key", position), expectRevision: itemRevision(item, position) })),
          ...writerIdentity(options, context.env),
        })
        const printed = results.map((entry) => ({ deleted: entry.deleted, row: entry.row ? toStoredRow(entry.row) : undefined }))
        const deleted = printed.filter((entry) => entry.deleted).length
        context.io.stdout(context.outputJson ? formatJson({ results: printed, deleted }) : `deleted: ${deleted}, missing: ${printed.length - deleted}\n`)
        return
      }

      const result = await context.api.deleteDataRow({
        scope: resolveScope(options, context.env),
        table: name,
        key: requireOptionValue(options.key, "--key"),
        expectRevision: parseExpectRevision(options.expectRevision),
        ...writerIdentity(options, context.env),
      })
      const row = result.row ? toStoredRow(result.row) : undefined
      context.io.stdout(context.outputJson ? formatJson({ deleted: result.deleted, row }) : result.deleted ? "deleted\n" : "No such row.\n")
    })

  addWhereOption(addScopeOptions(table.command("query <table>").description("List rows ordered by key.")))
    .option("--limit <n>", "Most rows to return (default 100).")
    .option("--offset <n>", "Rows to skip.")
    .action(async function dataTableQueryAction(this: Command, name: string, options: PageOptions & { where?: string[] }) {
      const context = createCommandContext(this, dependencies)
      const offset = parseLimit(options.offset, "--offset", 0)
      const result = await context.api.queryDataRows({
        scope: resolveScope(options, context.env),
        table: name,
        where: parseWhere(options.where),
        limit: parseLimit(options.limit),
        offset,
      })
      const rows = result.rows.map(toStoredRow)
      warnSkippedLines(context, result.skippedLines)
      if (context.outputJson) {
        context.io.stdout(formatJson({ rows, total: result.total, skippedLines: result.skippedLines }))
        return
      }
      context.io.stdout(formatJsonLines(rows, "No rows."))
      noteTruncated(context, offset + rows.length, result.total)
    })

  addScopeOptions(table.command("history <table>").description("List the changes of one row, newest first."))
    .option("--key <key>", KEY_HELP)
    .option("--limit <n>", "Most changes to return (default 100).")
    .option("--offset <n>", "Changes to skip.")
    .action(async function dataTableHistoryAction(this: Command, name: string, options: PageOptions & KeyOptions) {
      const context = createCommandContext(this, dependencies)
      const offset = parseLimit(options.offset, "--offset", 0)
      const result = await context.api.listDataRowHistory({
        scope: resolveScope(options, context.env),
        table: name,
        key: requireOptionValue(options.key, "--key"),
        limit: parseLimit(options.limit),
        offset,
      })
      const items = result.items.map(toStoredChange)
      if (context.outputJson) {
        context.io.stdout(formatJson({ items, total: result.total }))
        return
      }
      context.io.stdout(formatJsonLines(items, "No changes."))
      noteTruncated(context, offset + items.length, result.total)
    })
}
