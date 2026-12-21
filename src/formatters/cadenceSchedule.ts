import type { ScheduleBandDto, ScheduleOccurrenceDto, ScheduleResultDto } from "../runtime/hagiApi"
import { renderTable, type TableColumn } from "./table"

function forecastDetail(item: ScheduleOccurrenceDto): string {
  if (item.forecast === "blocked") {
    return `blocked by ${item.blockedBy ?? "a gate"}`
  }
  if (item.forecast === "runtime") {
    return `judged at firing: ${item.runtimeGates.join(", ") || "-"}`
  }
  return "open"
}

export function formatCadenceScheduleHuman(schedule: ScheduleResultDto): string {
  const sections: string[] = [`As of ${schedule.asOf}`]

  if (schedule.occurrences.length === 0) {
    sections.push("No clock trigger fires in this range.")
  } else {
    const columns: TableColumn<ScheduleOccurrenceDto>[] = [
      { header: "At", value: (item) => item.at },
      { header: "Trigger", value: (item) => item.triggerId },
      { header: "Enabled", value: (item) => (item.enabled ? "yes" : "no") },
      { header: "Forecast", value: forecastDetail },
    ]
    sections.push(`Occurrences (${schedule.occurrences.length})\n${renderTable(columns, schedule.occurrences)}`)
  }

  if (schedule.bands.length > 0) {
    const columns: TableColumn<ScheduleBandDto>[] = [
      { header: "Trigger", value: (item) => item.triggerId },
      { header: "Enabled", value: (item) => (item.enabled ? "yes" : "no") },
      { header: "Every (min)", value: (item) => String(item.everyMinutes) },
      { header: "Firings", value: (item) => String(item.count) },
      { header: "From", value: (item) => item.from },
      { header: "To", value: (item) => item.to },
    ]
    sections.push(`Dense interval triggers (${schedule.bands.length})\n${renderTable(columns, schedule.bands)}`)
  }

  if (schedule.truncatedTriggerIds.length > 0) {
    sections.push(`Cut at --max-per-trigger: ${schedule.truncatedTriggerIds.join(", ")}. Ask for a narrower range to see the rest.`)
  }

  return `${sections.join("\n\n")}\n`
}
