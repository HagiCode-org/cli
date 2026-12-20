import type { SessionTelemetryListDto, SessionTelemetryRecordDto, SessionTelemetrySummaryDto } from "../runtime/hagiApi"
import { renderKeyValueTable, renderTable, type TableColumn } from "./table"

const COLLECTION_STATUS_PREFIX = "SESSION_TELEMETRY_COLLECTION_STATUS_"
const COLLECTION_STATE_PREFIX = "SESSION_TELEMETRY_COLLECTION_STATE_"
const END_STATUS_PREFIX = "SESSION_TELEMETRY_END_STATUS_"
const METRIC_GROUP_PREFIX = "SESSION_TELEMETRY_METRIC_GROUP_"
const DYNAMIC_KIT_NAMESPACE = "dynamic-kit"
const DYNAMIC_SKILL_SOURCE = "dynamic"

/** A protobuf enum name in the lowercase words the CLI prints, for example `completed`. Unknown or unset values read as `unknown`. */
function enumWord(value: string | null | undefined, prefix: string): string {
  if (!value || value.endsWith("_UNSPECIFIED")) {
    return "unknown"
  }
  return value.startsWith(prefix) ? value.slice(prefix.length).toLowerCase() : value.toLowerCase()
}

export function formatTelemetryCollectionStatus(status: string): "enabled" | "disabled" | "unknown" {
  const word = enumWord(status, COLLECTION_STATUS_PREFIX)
  return word === "enabled" || word === "disabled" ? word : "unknown"
}

/** The line a human reads when collection is off: no record is returned, which is not the same as empty statistics. */
export const TELEMETRY_DISABLED_LINE =
  "Session telemetry collection is switched off, so no record is returned. This is not the same as zero statistics.\n"

function countOf(value: number | null | undefined): string {
  return value === null || value === undefined ? "-" : String(value)
}

function sumOf(values: Array<number | null | undefined>): number | undefined {
  const present = values.filter((value): value is number => typeof value === "number")
  return present.length === 0 ? undefined : present.reduce((total, value) => total + value, 0)
}

/** Dynamic Skill Kit names loaded in the session, from the `dynamic` rows of the loaded skills. Each kit is listed once. */
export function dynamicKitsOf(record: SessionTelemetryRecordDto): string[] {
  const kits = new Set<string>()
  for (const skill of record.loadedSkills ?? []) {
    if (skill.source === DYNAMIC_SKILL_SOURCE && skill.kit) {
      kits.add(skill.kit)
    }
  }
  return [...kits]
}

/** The record of one session as a human reads it. Every count is the value the backend stored, never a guess. */
export function formatSessionTelemetryRecordHuman(record: SessionTelemetryRecordDto): string {
  const startup = record.startup
  const sections: string[] = [
    `Session telemetry (${record.sessionId})\n` +
      renderKeyValueTable([
        ["Started", record.startedAt ?? undefined],
        ["Last event", record.lastEventAt ?? undefined],
        ["End status", enumWord(record.endStatus, END_STATUS_PREFIX)],
        ["Hero", startup?.hero || undefined],
        ["Agent CLI", startup?.agentCli || undefined],
        ["Model", startup?.model || undefined],
        ["Scenario", startup?.scenarioKey || undefined],
        ["Phase", startup?.phase || undefined],
        ["Schema version", record.versions ? String(record.versions.schemaVersion) : undefined],
        ["Collector version", record.versions?.collectorVersion || undefined],
      ]),
  ]

  const completeness = record.completeness ?? []
  if (completeness.length > 0) {
    sections.push(
      `Completeness\n${completeness.map((entry) => `  ${enumWord(entry.metricGroup, METRIC_GROUP_PREFIX)}: ${enumWord(entry.state, COLLECTION_STATE_PREFIX)}`).join("\n")}\n`,
    )
  }

  const dynamicKits = dynamicKitsOf(record)
  const dynamicEntries = (record.extensions ?? []).filter((entry) => entry.extensionNamespace === DYNAMIC_KIT_NAMESPACE)
  sections.push(
    `Dynamic Skill Kits\n` +
      renderKeyValueTable([["Loaded", dynamicKits.length > 0 ? dynamicKits.join(", ") : "none"]]) +
      (dynamicEntries.length > 0
        ? renderTable<(typeof dynamicEntries)[number]>(
            [
              { header: "Key", value: (entry) => entry.key },
              { header: "Value", value: (entry) => entry.label ?? countOf(entry.counter) },
            ],
            dynamicEntries,
          )
        : ""),
  )

  const skills = record.loadedSkills ?? []
  const invocations = record.skillInvocations ?? []
  const tools = record.tools ?? []
  const toolCalls = sumOf(tools.map((tool) => tool.callCount)) ?? 0
  const toolSuccesses = sumOf(tools.map((tool) => tool.successCount)) ?? 0
  const toolFailures = sumOf(tools.map((tool) => tool.failureCount)) ?? 0
  const invocationCount = sumOf(invocations.map((item) => item.count)) ?? 0
  sections.push(
    renderKeyValueTable([
      ["Loaded skills", String(skills.length)],
      ["Skill invocations", `${invocationCount} across ${invocations.length} skill${invocations.length === 1 ? "" : "s"}`],
      ["Tool calls", `${toolCalls} (succeeded ${toolSuccesses}, failed ${toolFailures}) across ${tools.length} tool${tools.length === 1 ? "" : "s"}`],
      ["Edited files", String(sumOf((record.editedFiles ?? []).map((file) => file.count)) ?? 0)],
      ["Messages", record.volume ? `${record.volume.messageCount} (${record.volume.totalBytes} bytes)` : undefined],
      ["Turns", countOf(record.process?.turnCount)],
      ["Elapsed ms", countOf(record.process?.elapsedMs)],
      ["User corrections", countOf(record.process?.userCorrections)],
    ]),
  )

  const models = record.models ?? []
  if (models.length > 0) {
    const columns: TableColumn<SessionTelemetryRecordDto["models"][number]>[] = [
      { header: "Model", value: (item) => item.model },
      { header: "Input tokens", value: (item) => countOf(item.inputTokens) },
      { header: "Output tokens", value: (item) => countOf(item.outputTokens) },
      { header: "Cache read", value: (item) => countOf(item.cacheReadTokens) },
      { header: "Cache write", value: (item) => countOf(item.cacheWriteTokens) },
      { header: "Est. cost (USD)", value: (item) => (item.estimatedCostUsd === null || item.estimatedCostUsd === undefined ? "-" : item.estimatedCostUsd.toFixed(4)) },
    ]
    sections.push(`Models\n${renderTable(columns, models)}`)
  }

  return sections.join("\n")
}

export function formatSessionTelemetryListHuman(list: SessionTelemetryListDto): string {
  if (formatTelemetryCollectionStatus(list.collectionStatus) === "disabled") {
    return TELEMETRY_DISABLED_LINE
  }

  const items = list.items ?? []
  if (items.length === 0) {
    return "No session telemetry records in this range.\n" + continuationLine(list.continuationToken)
  }

  const columns: TableColumn<SessionTelemetrySummaryDto>[] = [
    { header: "Session", value: (item) => item.sessionId },
    { header: "Started", value: (item) => item.startedAt ?? "-" },
    { header: "Hero", value: (item) => item.startup?.hero || "-" },
    { header: "Agent CLI", value: (item) => item.startup?.agentCli || "-" },
    { header: "Model", value: (item) => item.startup?.model || "-" },
    { header: "End status", value: (item) => enumWord(item.endStatus, END_STATUS_PREFIX) },
  ]

  return `Session telemetry (${items.length})\n${renderTable(columns, items)}\n${continuationLine(list.continuationToken)}`
}

function continuationLine(token: string | undefined): string {
  return token ? `More records: pass --continuation-token ${token}\n` : ""
}
