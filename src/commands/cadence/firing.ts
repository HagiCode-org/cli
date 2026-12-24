import type { Command } from "commander"
import { formatCadenceFiringActionHuman, formatCadenceFiringPageHuman } from "../../formatters/cadence"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { addProjectIdOption, requireProjectId, type ProjectOption } from "./shared"

type FiringListOptions = ProjectOption & {
  triggerId?: string
  taskId?: string
  outcome?: string
  state?: string
  from?: string
  to?: string
  pageSize?: string
  continuationToken?: string
}

type FiringActionOptions = ProjectOption & { firingId: string }

/** The confirmation states a `--state` filter accepts; the backend reads the same names from the confirmation records. */
export const CADENCE_CONFIRMATION_STATES = ["waiting_for_confirmation", "confirmed", "canceled", "timed_out"] as const

function optionalConfirmationState(raw: string | undefined): string | undefined {
  const value = normalizeOptionalString(raw)
  if (value === undefined) {
    return undefined
  }
  if (!(CADENCE_CONFIRMATION_STATES as readonly string[]).includes(value)) {
    throw new CliUsageError(`--state must be one of ${CADENCE_CONFIRMATION_STATES.join(", ")}.`)
  }
  return value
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
  const firing = cadence.command("firing").description("Read the Cadence firing log: every trigger firing, its outcome and skip reason; confirm or cancel a firing that waits for manual confirmation.")

  addProjectIdOption(addJsonOption(firing.command("list").description("List firing records of a project, newest first, one page at a time.")))
    .option("--trigger-id <id>", "Only records of this trigger.")
    .option("--task-id <id>", "Only records of this HagiTask definition.")
    .option("--outcome <outcome>", "Only records with this outcome: queued, pending, created, failed, skipped or waiting.")
    .option(
      "--state <state>",
      "Only confirmation records in this state: waiting_for_confirmation, confirmed, canceled or timed_out. Confirmation records are the firings that wait for a person.",
    )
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
        confirmationState: optionalConfirmationState(options.state),
        from: optionalTimestamp(options.from, "--from"),
        to: optionalTimestamp(options.to, "--to"),
        pageSize: optionalPageSize(options.pageSize),
        continuationToken: normalizeOptionalString(options.continuationToken),
      }
      const page = await context.api.listCadenceFirings(input)
      context.io.stdout(context.outputJson ? formatJson(page) : formatCadenceFiringPageHuman(page))
    })

  addJsonOption(
    addProjectIdOption(
      firing
        .command("confirm")
        .description(
          "Confirm a firing that waits for manual confirmation, so it runs. Refused, and it stays waiting, when it has expired or a gate before the confirmation no longer passes; the command then exits non-zero.",
        ),
    ),
  )
    .requiredOption("--firing-id <id>", "Id of the waiting firing, as the firing list prints it.")
    .action(async function cadenceFiringConfirmAction(this: Command, options: FiringActionOptions) {
      const context = createCommandContext(this, dependencies)
      const action = await context.api.confirmCadenceFiring(requireProjectId(options), requireOptionValue(options.firingId, "--firing-id"))
      context.io.stdout(context.outputJson ? formatJson(action) : formatCadenceFiringActionHuman(action, "confirmed"))
    })

  addJsonOption(
    addProjectIdOption(firing.command("cancel").description("Cancel a firing that waits for manual confirmation, so nothing runs. A firing that is not waiting is refused and the command exits non-zero.")),
  )
    .requiredOption("--firing-id <id>", "Id of the waiting firing, as the firing list prints it.")
    .action(async function cadenceFiringCancelAction(this: Command, options: FiringActionOptions) {
      const context = createCommandContext(this, dependencies)
      const action = await context.api.cancelCadenceFiring(requireProjectId(options), requireOptionValue(options.firingId, "--firing-id"))
      context.io.stdout(context.outputJson ? formatJson(action) : formatCadenceFiringActionHuman(action, "canceled"))
    })
}
