import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatPlanSummaryHuman, toPlanView } from "../../formatters/plan"
import { renderKeyValueTable, renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import type { EditPlanOccurrenceInput } from "../../runtime/hagiApi"
import { loadStructuredJson } from "../../runtime/inputLoader"

function validateOptionalTimestamp(raw: string | undefined, flag: string): string | undefined {
  if (raw === undefined) {
    return undefined
  }
  const trimmed = raw.trim()
  if (!trimmed || Number.isNaN(Date.parse(trimmed))) {
    throw new CliUsageError(`${flag} must be a valid RFC 3339 timestamp.`)
  }
  return trimmed
}

function parseOccurrenceEditBody(raw: unknown, occurrenceAt: string, runAt: string, name?: string): EditPlanOccurrenceInput {
  if (raw === undefined) {
    return { occurrenceAt, runAt, ...(name ? { name } : {}) }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new CliUsageError("--input must contain a JSON object.")
  }
  const record = raw as Record<string, unknown>
  return {
    ...(record as Partial<EditPlanOccurrenceInput>),
    occurrenceAt,
    runAt,
    ...(name ? { name } : {}),
  }
}

export function registerPlanOccurrenceCommands(plan: Command, dependencies: AppDependencies): void {
  addJsonOption(plan.command("problems").description("List definition problems found in a project's scheduled plan files."))
    .requiredOption("--project-id <id>", "Project id.")
    .action(async function planProblemsAction(this: Command, options: { projectId: string }) {
      const projectId = requireOptionValue(options.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      const problems = await context.api.listPlanProblems(projectId)

      if (context.outputJson) {
        context.io.stdout(formatJson({ projectId, problems }))
        return
      }

      if (problems.length === 0) {
        context.io.stdout("No scheduled plan problems found.\n")
        return
      }

      context.io.stdout(
        `Plan problems (${problems.length})\n${renderTable(
          [
            { header: "File", value: (item) => item.filePath },
            { header: "Message", value: (item) => item.message },
          ],
          problems,
        )}\n`,
      )
    })

  const occurrence = plan.command("occurrence").description("Inspect, edit, or delete individual scheduled plan occurrences.")

  addJsonOption(occurrence.command("list").description("List scheduled plan occurrences over a time range."))
    .option("--project-id <id>", "Filter by project id.")
    .option("--range-start <timestamp>", "Start timestamp (RFC 3339).")
    .option("--range-end <timestamp>", "End timestamp (RFC 3339).")
    .option("--time-zone <tz>", "Display IANA time zone, e.g. Asia/Shanghai.")
    .option("--cursor <cursor>", "Pagination cursor from a previous call.")
    .option("--collapse-daily", "Collapse repeated daily occurrences.")
    .option("--as-of <timestamp>", "Reference timestamp (RFC 3339).")
    .action(async function occurrenceListAction(
      this: Command,
      options: {
        projectId?: string
        rangeStart?: string
        rangeEnd?: string
        timeZone?: string
        cursor?: string
        collapseDaily?: boolean
        asOf?: string
      },
    ) {
      const rangeStart = validateOptionalTimestamp(options.rangeStart, "--range-start")
      const rangeEnd = validateOptionalTimestamp(options.rangeEnd, "--range-end")
      const asOf = validateOptionalTimestamp(options.asOf, "--as-of")
      const context = createCommandContext(this, dependencies)
      const page = await context.api.listPlanOccurrences({
        ...(options.projectId?.trim() ? { projectId: options.projectId.trim() } : {}),
        ...(rangeStart ? { rangeStart } : {}),
        ...(rangeEnd ? { rangeEnd } : {}),
        ...(options.timeZone?.trim() ? { displayTimeZone: options.timeZone.trim() } : {}),
        ...(options.cursor?.trim() ? { cursor: options.cursor.trim() } : {}),
        ...(options.collapseDaily ? { collapseDaily: true } : {}),
        ...(asOf ? { asOf } : {}),
      })

      if (context.outputJson) {
        context.io.stdout(formatJson(page))
        return
      }

      const entries = page.entries ?? []
      if (entries.length === 0) {
        context.io.stdout("No scheduled plan occurrences found.\n")
        return
      }

      context.io.stdout(
        `Occurrences (${entries.length}, tz: ${page.displayTimeZone})\n${renderTable(
          [
            { header: "Plan ID", value: (item) => item.planId },
            { header: "Name", value: (item) => item.name },
            { header: "Occurrence At", value: (item) => item.occurrenceAt ?? "-" },
            { header: "State", value: (item) => item.state },
            { header: "Modified", value: (item) => (item.isModified ? "yes" : "no") },
          ],
          entries,
        )}${page.nextCursor ? `\nnextCursor  ${page.nextCursor}` : ""}\n`,
      )
    })

  addJsonOption(occurrence.command("edit").description("Override one occurrence of a recurring scheduled plan."))
    .requiredOption("--id <plan-id>", "Scheduled plan id.")
    .requiredOption("--occurrence-at <timestamp>", "Original occurrence timestamp (RFC 3339).")
    .requiredOption("--run-at <timestamp>", "New run timestamp (RFC 3339).")
    .option("--name <name>", "Optional override name for this occurrence.")
    .option("--input <file|->", "Optional JSON document carrying agentPool / payload overrides.")
    .action(async function occurrenceEditAction(
      this: Command,
      options: { id: string; occurrenceAt: string; runAt: string; name?: string; input?: string },
    ) {
      const planId = requireOptionValue(options.id, "--id")
      const occurrenceAt = validateOptionalTimestamp(options.occurrenceAt, "--occurrence-at")!
      const runAt = validateOptionalTimestamp(options.runAt, "--run-at")!
      const rawInput = options.input ? await loadStructuredJson(options.input) : undefined
      const body = parseOccurrenceEditBody(rawInput, occurrenceAt, runAt, options.name?.trim() || undefined)
      const context = createCommandContext(this, dependencies)
      const updated = toPlanView(await context.api.editPlanOccurrence(planId, body))

      context.io.stdout(context.outputJson ? formatJson({ plan: updated }) : formatPlanSummaryHuman(updated))
    })

  addJsonOption(occurrence.command("delete").description("Skip or delete one occurrence of a recurring scheduled plan."))
    .requiredOption("--id <plan-id>", "Scheduled plan id.")
    .option("--occurrence-at <timestamp>", "Occurrence timestamp (RFC 3339) to skip.")
    .action(async function occurrenceDeleteAction(this: Command, options: { id: string; occurrenceAt?: string }) {
      const planId = requireOptionValue(options.id, "--id")
      const occurrenceAt = validateOptionalTimestamp(options.occurrenceAt, "--occurrence-at")
      const context = createCommandContext(this, dependencies)
      const updated = toPlanView(await context.api.deletePlanOccurrence(planId, occurrenceAt))

      context.io.stdout(
        context.outputJson
          ? formatJson({ plan: updated })
          : renderKeyValueTable([
              ["id", updated.id],
              ["name", updated.name],
              ["state", updated.state],
            ]) + "\n",
      )
    })
}
