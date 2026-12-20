import type { Command } from "commander"
import { formatCadenceFiringPageHuman } from "../../formatters/cadence"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { addProjectIdOption, requireProjectId, type ProjectOption } from "./shared"

type FiringListOptions = ProjectOption & {
  triggerId?: string
  taskId?: string
  outcome?: string
  from?: string
  to?: string
  pageSize?: string
  continuationToken?: string
}

function optionalTimestamp(raw: string | undefined, flag: string): string | undefined {
  const value = normalizeOptionalString(raw)
  if (value === undefined) {
    return undefined
  }
  if (Number.isNaN(Date.parse(value))) {
    throw new CliUsageError(`${flag} must be a valid RFC 3339 timestamp.`)
  }
  return value
}

function optionalPageSize(raw: string | undefined): number | undefined {
  const value = normalizeOptionalString(raw)
  if (value === undefined) {
    return undefined
  }
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
    throw new CliUsageError("--page-size must be an integer from 1 to 500.")
  }
  return parsed
}

export function registerCadenceFiringCommands(cadence: Command, dependencies: AppDependencies): void {
  const firing = cadence.command("firing").description("Read the Cadence firing log: every trigger firing, its outcome and skip reason.")

  addProjectIdOption(addJsonOption(firing.command("list").description("List firing records of a project, newest first, one page at a time.")))
    .option("--trigger-id <id>", "Only records of this trigger.")
    .option("--task-id <id>", "Only records of this HagiTask definition.")
    .option("--outcome <outcome>", "Only records with this outcome: pending, created, failed or skipped.")
    .option("--from <time>", "Only records from this RFC 3339 time.")
    .option("--to <time>", "Only records up to this RFC 3339 time.")
    .option("--page-size <n>", "Records per page, 1 to 500. The backend default is 50.")
    .option("--continuation-token <token>", "The token a previous page printed, to read the next page.")
    .action(async function cadenceFiringListAction(this: Command, options: FiringListOptions) {
      const context = createCommandContext(this, dependencies)
      const projectId = requireProjectId(options)
      const input = {
        projectId,
        triggerId: normalizeOptionalString(options.triggerId),
        hagiTaskId: normalizeOptionalString(options.taskId),
        outcome: normalizeOptionalString(options.outcome),
        from: optionalTimestamp(options.from, "--from"),
        to: optionalTimestamp(options.to, "--to"),
        pageSize: optionalPageSize(options.pageSize),
        continuationToken: normalizeOptionalString(options.continuationToken),
      }
      const page = await context.api.listCadenceFirings(input)
      context.io.stdout(context.outputJson ? formatJson(page) : formatCadenceFiringPageHuman(page))
    })
}
