import type { Command } from "commander"
import { formatJson } from "../formatters/json"
import { collectRepeatable, parseWholeInt } from "../formatters/object"
import { ADJUTANT_PACES, type AdjutantPaceName, type AdjutantQuotaPaceInput, type AdjutantReportView } from "../runtime/adjutantTypes"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../runtime/commandContext"
import { CliUsageError } from "../runtime/errors"

type ReportOptions = { needsUser?: string[]; quota?: string[]; stillInEffect?: string[]; note?: string }

/** `--quota <platform>:<remaining percent>:<pace>`, for example `claude:61:fast`. */
export function parseQuotaPace(raw: string): AdjutantQuotaPaceInput {
  const [platform, remaining, pace, ...rest] = raw.split(":").map((part) => part.trim())
  const remainingPercent = Number(remaining)
  if (!platform || !remaining || !Number.isFinite(remainingPercent) || !ADJUTANT_PACES.includes(pace as AdjutantPaceName) || rest.length > 0) {
    throw new CliUsageError(`--quota takes <platform>:<remaining percent>:<${ADJUTANT_PACES.join("|")}>, for example claude:61:fast.`)
  }
  return { platform, remainingPercent, pace: pace as AdjutantPaceName }
}

function formatReport(report: AdjutantReportView): string {
  const lines = [`${report.createdAt ?? "-"}  ${report.changed ? "Changed" : "No change"}`]
  lines.push(...report.actions.map((action) => `  ${action.suggested ? "Suggested" : "Done"}: ${action.summary}`))
  lines.push(...report.needsUser.map((item) => `  Needs you: ${item}`))
  if (report.quota.length > 0) {
    lines.push(`  Quota: ${report.quota.map((item) => `${item.platform} ${item.remainingPercent}% ${item.pace}`).join(", ")}`)
  }
  lines.push(...report.stillInEffect.map((item) => `  Still in effect: ${item}`))
  if (report.note) {
    lines.push(`  Note: ${report.note}`)
  }
  return `${lines.join("\n")}\n`
}

export function registerAdjutantCommands(program: Command, dependencies: AppDependencies): void {
  const adjutant = program.command("adjutant").description("The adjutant's status reports: submit one for a wake, or read the stored ones.")

  addJsonOption(adjutant.command("report").description("Submit the status of this wake. Only the adjutant's own session may."))
    .option("--quota <platform:percent:pace>", `One platform's remaining percent and pace (${ADJUTANT_PACES.join(", ")}). Repeatable.`, collectRepeatable)
    .option("--needs-user <text>", "Something the user must handle. Repeatable.", collectRepeatable)
    .option("--still-in-effect <text>", "A change made earlier that is still active. Repeatable.", collectRepeatable)
    .option("--note <text>", "One sentence about this wake.")
    .action(async function adjutantReportAction(this: Command, raw: ReportOptions) {
      const quota = (raw.quota ?? []).map(parseQuotaPace)
      const context = createCommandContext(this, dependencies)
      const report = await context.api.submitAdjutantReport({
        needsUser: raw.needsUser ?? [],
        quota,
        stillInEffect: raw.stillInEffect ?? [],
        note: normalizeOptionalString(raw.note),
      })
      context.io.stdout(context.outputJson ? formatJson(report) : formatReport(report))
    })

  addJsonOption(adjutant.command("reports").description("List the stored reports, newest first."))
    .option("--limit <n>", "How many to read, at most 100. Default 20.")
    .action(async function adjutantReportsAction(this: Command, raw: { limit?: string }) {
      const limit = raw.limit === undefined ? 0 : parseWholeInt(raw.limit, "--limit", 1)
      const context = createCommandContext(this, dependencies)
      const reports = await context.api.listAdjutantReports(limit)
      context.io.stdout(context.outputJson ? formatJson(reports) : reports.length > 0 ? reports.map(formatReport).join("\n") : "No reports yet.\n")
    })
}
