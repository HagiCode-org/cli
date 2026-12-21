import type { Command } from "commander"
import { formatCadenceScheduleHuman } from "../../formatters/cadenceSchedule"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { addProjectIdOption, requireProjectId, type ProjectOption } from "./shared"

type ScheduleOptions = ProjectOption & { from?: string; to?: string; maxPerTrigger?: string }

const DAY_MS = 24 * 60 * 60 * 1000
/** The backend refuses a longer range with INVALID_ARGUMENT. */
const MAX_RANGE_DAYS = 62
const DEFAULT_RANGE_DAYS = 7

function parseInstant(raw: string, flag: string): Date {
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) {
    throw new CliUsageError(`${flag} must be a valid RFC 3339 timestamp.`)
  }
  return date
}

export function resolveScheduleRange(options: { from?: string; to?: string }, now: Date = new Date()): { from: Date; to: Date } {
  const fromText = normalizeOptionalString(options.from)
  const toText = normalizeOptionalString(options.to)
  const from = fromText ? parseInstant(fromText, "--from") : now
  const to = toText ? parseInstant(toText, "--to") : new Date(from.getTime() + DEFAULT_RANGE_DAYS * DAY_MS)

  if (to.getTime() <= from.getTime()) {
    throw new CliUsageError("--to must be later than --from.")
  }
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
    throw new CliUsageError(`The range is at most ${MAX_RANGE_DAYS} days.`)
  }
  return { from, to }
}

export function registerCadenceScheduleCommand(cadence: Command, dependencies: AppDependencies): void {
  addJsonOption(
    addProjectIdOption(
      cadence
        .command("schedule")
        .description("Project when each clock trigger (once, daily, weekly, interval) will fire in a time range, with the gate forecast. Read-only: it never fires a trigger."),
    )
      .option("--from <timestamp>", "Start of the range, RFC 3339, inclusive. Defaults to now.")
      .option("--to <timestamp>", `End of the range, RFC 3339, exclusive. Defaults to ${DEFAULT_RANGE_DAYS} days after --from; at most ${MAX_RANGE_DAYS} days.`)
      .option("--max-per-trigger <n>", "Most occurrences one trigger returns (1 to 1000, default 200)."),
  ).action(async function cadenceScheduleAction(this: Command, options: ScheduleOptions) {
    const projectId = requireProjectId(options)
    const { from, to } = resolveScheduleRange(options)

    let maxPerTrigger: number | undefined
    const rawMax = normalizeOptionalString(options.maxPerTrigger)
    if (rawMax !== undefined) {
      maxPerTrigger = Number(rawMax)
      if (!/^\d+$/.test(rawMax) || maxPerTrigger < 1 || maxPerTrigger > 1000) {
        throw new CliUsageError("--max-per-trigger must be a whole number from 1 to 1000.")
      }
    }

    const context = createCommandContext(this, dependencies)
    const schedule = await context.api.listCadenceSchedule({
      projectId,
      from: from.toISOString(),
      to: to.toISOString(),
      ...(maxPerTrigger !== undefined ? { maxPerTrigger } : {}),
    })

    context.io.stdout(context.outputJson ? formatJson(schedule) : formatCadenceScheduleHuman(schedule))
  })
}
