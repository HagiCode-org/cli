import type {
  QuotaAgentPolicy,
  QuotaCommandPreview,
  QuotaCommandResult,
  QuotaCommandTemplate,
  QuotaDispatchRecord,
  QuotaOverview,
  QuotaRate,
  QuotaResourceWait,
  QuotaSessionOverride,
  QuotaSessionRow,
  QuotaSourceWindow,
} from "../runtime/quotaTypes"
import { renderTable } from "./table"

const COMMAND_TEXT_WIDTH = 60

export function formatQuotaOverviewHuman(overview: QuotaOverview): string {
  const agents = renderTable(
    [
      { header: "Agent", value: (row) => row.agentType },
      { header: "Remaining %", value: (row) => String(row.source?.remainingPercent ?? "-") },
      { header: "Level", value: (row) => row.source?.level ?? "-" },
      { header: "Window", value: (row) => row.source?.limitingWindow ?? "-" },
      { header: "Resets At", value: (row) => row.source?.resetsAt ?? "-" },
      { header: "Warn %", value: (row) => String(row.policy?.warningPercent ?? "-") },
      { header: "Low Action", value: (row) => row.policy?.lowAction ?? "-" },
      { header: "Pause %", value: (row) => String(row.policy?.pausePercent ?? "off") },
      { header: "Sessions", value: (row) => String(row.sessionCount) },
    ],
    overview.agents,
  )

  const windows = quotaWindowRows(overview)
  const windowsSection = windows.some((row) => row.window.rate !== undefined)
    ? `Windows\n${renderTable(
        [
          { header: "Agent", value: (row) => row.agentType },
          { header: "Window", value: (row) => row.window.kind },
          { header: "Remaining %", value: (row) => String(row.window.remainingPercent) },
          { header: "Resets At", value: (row) => row.window.resetsAt ?? "-" },
          { header: "Actual %/h", value: (row) => formatRatePerHour(row.window.rate?.actualPercentPerHour) },
          { header: "Available %/h", value: (row) => formatRatePerHour(row.window.rate?.availablePercentPerHour) },
          { header: "Verdict", value: (row) => formatVerdict(row.window.rate) },
        ],
        windows,
      )}\n\n`
    : ""

  const sessions =
    overview.sessions.length === 0 ? "No current sessions." : formatQuotaSessionTable(overview.sessions)

  const commands =
    overview.commands.length === 0
      ? "No live commands."
      : renderTable(
          [
            { header: "Command", value: (row) => row.id },
            { header: "Target", value: (row) => (row.tier === "agent" ? (row.agentType ?? "-") : row.sessionIds.join(",")) },
            { header: "Preset", value: (row) => row.preset },
            { header: "Ends", value: (row) => row.endsAt ?? row.endRule },
            { header: "State", value: (row) => row.state },
            { header: "Text", value: (row) => shorten(row.text) },
          ],
          overview.commands,
        )

  return `Quota by agent\n${agents}\n\n${windowsSection}Sessions\n${sessions}\n\nCommands\n${commands}\n`
}

type QuotaWindowRow = { agentType: string; window: QuotaSourceWindow }

/** Every account window of every agent, in overview order. */
function quotaWindowRows(overview: QuotaOverview): QuotaWindowRow[] {
  return overview.agents.flatMap((agent) => (agent.source?.windows ?? []).map((window) => ({ agentType: agent.agentType, window })))
}

function formatRatePerHour(value: number | undefined): string {
  return value === undefined ? "-" : value.toFixed(2)
}

function formatVerdict(rate: QuotaRate | undefined): string {
  if (rate === undefined) {
    return "-"
  }
  return rate.reason ? `${rate.verdict} (${rate.reason})` : rate.verdict
}

export function formatQuotaSessionTable(rows: QuotaSessionRow[]): string {
  return renderTable(
    [
      { header: "Session", value: (row) => row.sessionId },
      { header: "Agent", value: (row) => row.agentType || "-" },
      { header: "Status", value: (row) => row.status },
      { header: "Paused By", value: (row) => row.pauseReason ?? "-" },
      { header: "Rule", value: (row) => (row.effective ? `${row.effective.origin}:${row.effective.action}` : "-") },
      { header: "Override", value: (row) => overrideText(row.override) },
      { header: "Title", value: (row) => row.title },
    ],
    rows,
  )
}

function overrideText(override: QuotaSessionOverride | undefined): string {
  const fields = Object.entries(override ?? {}).filter(([, value]) => value !== undefined)
  return fields.length === 0 ? "-" : fields.map(([key, value]) => `${key}=${value}`).join(" ")
}

export function formatQuotaCommandResultHuman(result: QuotaCommandResult): string {
  const actual = result.actual
  const lines = [
    `Sent ${result.commandIds.join(", ")}${actual ? `: ${actual.immediate} immediate, ${actual.waiting} waiting, ${actual.skipped} skipped` : ""}.`,
  ]
  lines.push(...targetLines(actual))
  return `${lines.join("\n")}\n`
}

export function formatQuotaPreviewHuman(preview: QuotaCommandPreview): string {
  const counts = `Would send: ${preview.immediate} immediate, ${preview.waiting} waiting, ${preview.skipped} skipped. Nothing was sent.`
  return `${[counts, ...targetLines(preview)].join("\n")}\n`
}

function targetLines(preview: QuotaCommandPreview | undefined): string[] {
  return (preview?.targets ?? []).map(
    (target) => `  ${target.sessionId}  ${target.outcome}${target.reason ? ` (${target.reason})` : ""}  ${target.title}`,
  )
}

export function formatQuotaAgentPolicyHuman(agentType: string, policy: QuotaAgentPolicy): string {
  return `${[
    `Agent: ${agentType}`,
    `Warn %: ${policy.warningPercent}`,
    `Low action: ${policy.lowAction}`,
    `Surplus action: ${policy.surplusAction}`,
    `Reset action: ${policy.resetAction}`,
    `Surplus within minutes: ${policy.surplusWithinMinutes}`,
    `Surplus min remaining %: ${policy.surplusMinRemainingPercent}`,
    `Pause %: ${policy.pausePercent ?? "off"}`,
  ].join("\n")}\n`
}

export function formatQuotaTemplatesHuman(templates: QuotaCommandTemplate[]): string {
  if (templates.length === 0) {
    return "No saved commands.\n"
  }
  return `${renderTable(
    [
      { header: "Template", value: (row) => row.id },
      { header: "Name", value: (row) => row.name },
      { header: "Preset", value: (row) => row.preset },
      { header: "End Rule", value: (row) => row.endRule },
      { header: "Minutes", value: (row) => String(row.durationMinutes ?? "-") },
      { header: "Text", value: (row) => shorten(row.text) },
    ],
    templates,
  )}\n`
}

export function formatQuotaRecordsHuman(records: QuotaDispatchRecord[]): string {
  if (records.length === 0) {
    return "No dispatch records.\n"
  }
  return `${renderTable(
    [
      { header: "Created At", value: (row) => row.createdAt ?? "-" },
      { header: "Session", value: (row) => row.sessionId },
      { header: "Kind", value: (row) => row.kind },
      { header: "Event", value: (row) => row.event },
      { header: "Status", value: (row) => row.status },
      { header: "Command", value: (row) => row.commandId ?? "-" },
      { header: "Reason", value: (row) => row.reason ?? "-" },
    ],
    records,
  )}\n`
}

export function formatQuotaWaitsHuman(waits: QuotaResourceWait[]): string {
  if (waits.length === 0) {
    return "No session is waiting for a lock or a resource.\n"
  }
  return `${renderTable(
    [
      { header: "Session", value: (row) => row.sessionId },
      { header: "Paused By", value: (row) => row.pauseReason ?? "-" },
      { header: "Wake For", value: (row) => row.resourceNames.join(",") || "-" },
      { header: "Queued For", value: (row) => row.queuedResourceNames.join(",") || "-" },
    ],
    waits,
  )}\n`
}

function shorten(text: string): string {
  return text.length > COMMAND_TEXT_WIDTH ? `${text.slice(0, COMMAND_TEXT_WIDTH)}…` : text
}
