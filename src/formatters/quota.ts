import type { QuotaCommandResult, QuotaOverview, QuotaSessionOverride, QuotaSessionRow } from "../runtime/quotaTypes"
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
            { header: "Text", value: (row) => (row.text.length > COMMAND_TEXT_WIDTH ? `${row.text.slice(0, COMMAND_TEXT_WIDTH)}…` : row.text) },
          ],
          overview.commands,
        )

  return `Quota by agent\n${agents}\n\nSessions\n${sessions}\n\nCommands\n${commands}\n`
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
  for (const target of actual?.targets ?? []) {
    lines.push(`  ${target.sessionId}  ${target.outcome}${target.reason ? ` (${target.reason})` : ""}  ${target.title}`)
  }
  return `${lines.join("\n")}\n`
}
