import type {
  ListRunsDto,
  ReportRunDto,
  ResourceDefinitionDto,
  ResourceGuidanceDto,
  ResourceLeaseDto,
  ResourceReportFieldDto,
  ResourceRunRecordDto,
  ResourceSchedulerSnapshotDto,
  ListResourcesDto,
} from "../runtime/hagiApi"
import { renderKeyValueTable, renderTable } from "./table"

/** Seconds with one decimal, the unit every resource line uses. */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`
}

/** `estimated run p50 12.3s, p90 40.0s`, or nothing when history has too few samples for an estimate (design D9). */
export function estimateText(p50Ms: number | null | undefined, p90Ms: number | null | undefined): string {
  if (p50Ms === null || p50Ms === undefined) return ""
  const p90 = p90Ms === null || p90Ms === undefined ? "" : `, p90 ${formatSeconds(p90Ms)}`
  return `estimated run p50 ${formatSeconds(p50Ms)}${p90}`
}

/** One line per report field: the name, whether it is required, and what it asks for. */
export function reportFieldLines(fields: readonly ResourceReportFieldDto[]): string[] {
  return fields.map((field) => `  ${field.name}${field.required ? " (required)" : ""}: ${field.description}`)
}

/** The lines printed on grant: the lease ID, what to report, and the command that reports it (design D8). */
export function grantLines(input: { leaseId: string; guidance: ResourceGuidanceDto | null }): string[] {
  const lines = [`hagi-resource: lease=${input.leaseId} (keep it: report fields and release use it)`]
  const fields = input.guidance?.reportFields ?? []
  if (fields.length > 0) {
    lines.push("hagi-resource: report fields, submitted with `hagi agent resource report <leaseId> key=value`:")
    lines.push(...reportFieldLines(fields))
  }
  return lines
}

/** The message that names the server's missing required fields after a run or a report. Never a failure (design D8). */
export function missingFieldsLine(missing: readonly string[], leaseId: string): string | undefined {
  if (missing.length === 0) return undefined
  return `hagi-resource: required report fields still missing: ${missing.join(", ")}. Add them with: hagi agent resource report ${leaseId} <key>=<value>`
}

/** Bytes as MiB, the unit a run summary uses. */
export function formatMebibytes(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))}MiB`
}

export function formatAmountsText(amounts: Record<string, number>): string {
  return Object.entries(amounts)
    .map(([pool, value]) => `${pool}=${pool === "memory" ? formatMebibytes(value) : value}`)
    .join(" ")
}

function listedRequest(request: Record<string, number>): string {
  const text = formatAmountsText(request)
  return text.length > 0 ? text : "-"
}

/** `hagi agent resource list`: one row per definition, then the pools and any invalid definition file. */
export function formatResourceList(list: ListResourcesDto): string {
  const table =
    list.resources.length === 0
      ? "No resource definitions apply here. Unknown names are one directory resource each.\n"
      : `${renderTable<ResourceDefinitionDto>(
          [
            { header: "NAME", value: (row) => row.name },
            // The display columns appear only when some definition has something to put in them.
            ...(list.resources.some((row) => row.displayName) ? [{ header: "DISPLAY NAME", value: (row: ResourceDefinitionDto) => row.displayName || "-" }] : []),
            ...(list.resources.some((row) => row.tags.length > 0) ? [{ header: "TAGS", value: (row: ResourceDefinitionDto) => row.tags.join(", ") || "-" }] : []),
            { header: "TYPE", value: (row) => row.type },
            { header: "SCOPE", value: (row) => row.scope },
            { header: "ORIGIN", value: (row) => row.origin },
            { header: "STATUS", value: (row) => row.status },
            { header: "REQUEST", value: (row) => listedRequest(row.request) },
            { header: "SOURCE", value: (row) => row.sourceFile },
          ],
          list.resources,
        )}\n`
  const pools = Object.keys(list.pools).length > 0 ? `\nPools on ${list.node}: ${formatAmountsText(list.pools)}\n` : ""
  const invalid = list.invalidFiles.map((file) => `\nInvalid definition file (ignored): ${file}\n`).join("")
  return `${table}${pools}${invalid}`
}

/** `hagi agent resource show <name>`: the definition, its report fields, and what history says about it. */
export function formatResourceDefinition(resource: ResourceDefinitionDto): string {
  const rows: Array<[string, string | undefined]> = [
    ["Name", resource.name],
    ["Display name", resource.displayName || undefined],
    ["Description", resource.description || undefined],
    ["Tags", resource.tags.join(", ") || undefined],
    ["Type", resource.type],
    ["Scope", resource.scope],
    ["Origin", resource.origin],
    ["Status", resource.status === "pending" ? "pending (takes no part in scheduling until confirmed on the web page)" : resource.status],
    ["Source", resource.sourceFile || undefined],
    ["Request", listedRequest(resource.request)],
    ["Pinned", resource.pin ? "yes (history does not change the request)" : "no"],
    ["Concurrency", resource.type === "rate" ? String(resource.concurrency) : undefined],
    ["Per hour", resource.type === "rate" ? String(resource.perHour) : undefined],
    [
      "Suggested memory",
      resource.suggestedMemoryBytes === null ? `none yet (${resource.sampleCount}/5 samples)` : `${formatMebibytes(resource.suggestedMemoryBytes)} from ${resource.sampleCount} runs`,
    ],
    ["Run time", estimateText(resource.estimatedRunP50Ms, resource.estimatedRunP90Ms) || undefined],
    ["Parsers", resource.parsers.length > 0 ? resource.parsers.map((parser) => `${parser.kind} ${parser.path}`).join("; ") : undefined],
  ]
  const fields = resource.reportFields.length > 0 ? `\nReport fields:\n${reportFieldLines(resource.reportFields).join("\n")}\n` : "\nReport fields: none declared.\n"
  return `${renderKeyValueTable(rows)}${fields}`
}

/** `hagi agent resource history <name>`: one row per finished run, newest first, then the suggestion and the estimates. */
export function formatRunHistory(name: string, history: ListRunsDto): string {
  const table =
    history.runs.length === 0
      ? `No runs of ${name} yet.\n`
      : `${renderTable<ResourceRunRecordDto>(
          [
            { header: "COMPLETED", value: (row) => row.completedAt ?? "-" },
            { header: "LEASE", value: (row) => row.leaseId },
            { header: "KIND", value: (row) => row.kind },
            { header: "EXIT", value: (row) => (row.forcedRelease ? "forced" : String(row.exitCode)) },
            { header: "QUEUED", value: (row) => formatSeconds(row.queueMs) },
            { header: "RAN", value: (row) => formatSeconds(row.runMs) },
            { header: "PEAK", value: (row) => (row.memoryPeakBytes === null ? "unmeasured" : formatMebibytes(row.memoryPeakBytes)) },
            { header: "VRAM", value: (row) => (row.vramPeakBytes === null ? "unmeasured" : formatMebibytes(row.vramPeakBytes)) },
            { header: "OOM", value: (row) => (row.oomKilled ? "yes" : "no") },
            { header: "LOST", value: (row) => (row.leaseLost ? "yes" : "no") },
          ],
          history.runs,
        )}\n`
  const suggestion =
    history.suggestedMemoryBytes === null
      ? `No memory suggestion yet (${history.sampleCount}/5 valid samples).`
      : `Memory suggestion: ${formatMebibytes(history.suggestedMemoryBytes)} from ${history.sampleCount} valid samples.`
  const estimate = estimateText(history.estimatedRunP50Ms, history.estimatedRunP90Ms)
  return `${table}\n${suggestion}\n${estimate ? `${estimate[0]!.toUpperCase()}${estimate.slice(1)}.\n` : ""}`
}

/** The lines `hagi agent resource report` prints after the server took the fields. */
export function formatReportResult(leaseId: string, fields: Record<string, string>, result: ReportRunDto): string {
  const names = Object.keys(fields).join(", ")
  const missing = missingFieldsLine(result.missingRequiredFields, leaseId)
  return `Reported ${names} on lease ${leaseId}.\n${missing ? `${missing}\n` : ""}`
}

/** A lease line for queued and held states: its place, and its estimate when history has one. */
export function formatLeaseState(lease: ResourceLeaseDto, guidance: ResourceGuidanceDto | null): string {
  const estimate = estimateText(guidance?.estimatedRunP50Ms, guidance?.estimatedRunP90Ms)
  const base = lease.state === "Queued" ? `queued at position ${lease.position}` : lease.state.toLowerCase()
  return `lease=${lease.leaseId} ${base}${estimate ? `; ${estimate}` : ""}`
}

/** The lines of a release answer, for the holder and for `release`. */
export function releaseLine(leaseId: string, state: string): string {
  return `lease=${leaseId} ${state.toLowerCase()}`
}
