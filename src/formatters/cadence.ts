import type {
  CadenceBindingView,
  CadenceDeciderFireResult,
  CadenceDispatchPolicy,
  CadenceFileProblem,
  CadenceFiringActionResult,
  CadenceFiringPage,
  CadenceFiringRecord,
  CadenceGate,
  CadenceTaskDefinition,
  CadenceTaskDefinitionList,
  CadenceTaskDefinitionRunResult,
  CadenceTaskDefinitionSaveResult,
  CadenceTrigger,
  CadenceTriggerFireResult,
  CadenceTriggerList,
  CadenceWake,
} from "../runtime/cadenceTypes"
import { renderKeyValueTable, renderTable } from "./table"

/** One short line that says when a trigger wakes, for example `daily 09:00 Asia/Shanghai` or `every 60 min`. */
export function describeWake(wake?: CadenceWake): string {
  if (!wake) {
    return "-"
  }
  const zone = wake.timeZone ? ` ${wake.timeZone}` : ""
  switch (wake.type) {
    case "once":
      return `once ${wake.date ?? "?"} ${wake.time ?? "?"}${zone}`
    case "daily":
      return `daily ${wake.time ?? "?"}${zone}`
    case "weekly":
      return `weekly ${(wake.daysOfWeek ?? []).join(",")} ${wake.time ?? "?"}${zone}`
    case "interval": {
      const parts = [`every ${wake.everyMinutes ?? "?"} min`]
      if (wake.anchorAt) {
        parts.push(`from ${wake.anchorAt}`)
      }
      if (wake.windowStart || wake.windowEnd) {
        parts.push(`(window ${wake.windowStart ?? ".."}..${wake.windowEnd ?? ".."})`)
      }
      return parts.join(" ")
    }
    case "firingCompleted":
      return `after firing of ${wake.source?.triggerId ?? "?"} (poll ${wake.pollMinutes ?? 15} min)`
    case "usageSnapshotUpdated":
      return `usage snapshot updated (poll ${wake.pollMinutes ?? 15} min)`
    default:
      return wake.type
  }
}

function describeGate(gate: CadenceGate): string {
  switch (gate.type) {
    case "quota":
      return `quota >=${gate.minRemainingPercent ?? 0}% left, reset within ${gate.maxMinutesBeforeReset ?? 300} min`
    case "timeWindow":
      return `timeWindow ${(gate.ranges ?? []).map((range) => `${range.from}-${range.to}`).join(",")}`
    case "sinceLastFiring":
      return `sinceLastFiring >=${gate.minMinutes ?? "?"} min`
    case "relation":
      return `relation ${gate.hagiTaskId ?? "?"} last ${gate.outcome ?? "?"}`
    case "manualConfirmation":
      return `manual confirmation, timeout ${gate.timeoutMinutes ?? 60} min${gate.skipDuringUnattendedHours ? ", skipped during unattended hours" : ""}`
    default:
      return gate.type
  }
}

function describeDispatch(dispatch: CadenceDispatchPolicy): string {
  return (
    [
      dispatch.maxParallel === undefined ? undefined : `${dispatch.maxParallel} parallel at most`,
      dispatch.spacingSeconds === undefined ? undefined : `spacing ${dispatch.spacingSeconds}s`,
      dispatch.jitterSeconds === undefined ? undefined : `jitter ${dispatch.jitterSeconds}s`,
      dispatch.order === undefined ? undefined : `order ${dispatch.order}`,
      dispatch.minRemainingPercent === undefined ? undefined : `quota >=${dispatch.minRemainingPercent}% left`,
      dispatch.maxWaitMinutes === undefined ? undefined : `wait ${dispatch.maxWaitMinutes} min at most`,
    ]
      .filter(Boolean)
      .join(", ") || "queued with defaults"
  )
}

function describeDecider(trigger: CadenceTrigger): string {
  const mode = trigger.decider?.mode ?? "none"
  return mode === "session" ? `session (hero ${trigger.decider?.heroId ?? "?"}, ${trigger.decider?.timeoutMinutes ?? 120} min)` : mode
}

export function formatCadenceTriggerHuman(trigger: CadenceTrigger): string {
  return renderKeyValueTable([
    ["ID", trigger.id],
    ["Name", trigger.name],
    ["Description", trigger.description],
    ["Enabled", trigger.enabled ? "yes" : "no"],
    ["Wake", describeWake(trigger.wake)],
    ["Gates", trigger.gates.length > 0 ? trigger.gates.map(describeGate).join("; ") : "none"],
    ["Decider", describeDecider(trigger)],
    ["Overlap", trigger.fire?.overlap ?? "skip"],
    ["Max per firing", trigger.fire?.maxPerFiring === undefined ? undefined : String(trigger.fire.maxPerFiring)],
    ["Dispatch", trigger.fire?.dispatch ? describeDispatch(trigger.fire.dispatch) : undefined],
    ["Bindings", trigger.bindings.length > 0 ? trigger.bindings.map((binding) => `${binding.hagiTaskId}${binding.enabled ? "" : " (off)"}`).join(", ") : "none"],
  ])
}

function formatProblemsHuman(problems: CadenceFileProblem[]): string {
  if (problems.length === 0) {
    return ""
  }
  return `\nProblems (${problems.length})\n${renderTable(
    [
      { header: "File", value: (problem) => problem.filePath },
      { header: "Message", value: (problem) => problem.message },
    ],
    problems,
  )}\n`
}

export function formatCadenceTriggerListHuman(list: CadenceTriggerList): string {
  const body =
    list.triggers.length === 0
      ? "No Cadence triggers found.\n"
      : `${renderTable(
          [
            { header: "ID", value: (trigger) => trigger.id },
            { header: "Name", value: (trigger) => trigger.name },
            { header: "Enabled", value: (trigger) => (trigger.enabled ? "yes" : "no") },
            { header: "Wake", value: (trigger) => describeWake(trigger.wake) },
            { header: "Decider", value: (trigger) => trigger.decider?.mode ?? "none" },
            { header: "Bindings", value: (trigger) => String(trigger.bindings.length) },
          ],
          list.triggers,
        )}\n`
  return `${body}${formatProblemsHuman(list.problems)}`
}

export function formatCadenceBindingsHuman(bindings: CadenceBindingView[]): string {
  if (bindings.length === 0) {
    return "The trigger has no bindings.\n"
  }
  return `${renderTable(
    [
      { header: "HagiTask", value: (binding) => binding.hagiTaskId },
      { header: "Enabled", value: (binding) => (binding.enabled ? "yes" : "no") },
      { header: "Definition", value: (binding) => (binding.missing ? "missing" : "ok") },
    ],
    bindings,
  )}\n`
}

export function formatCadenceTaskHuman(task: CadenceTaskDefinition): string {
  return renderKeyValueTable([
    ["ID", task.id],
    ["Name", task.name],
    ["Description", task.description],
    ["Preset task", task.presetTaskId || undefined],
    ["Prompt ID", task.promptId],
    ["Script key", task.scriptKey],
    ["Hero", task.agent?.heroId],
    ["Quota profile", task.agent?.quotaProfileId],
    ["Preflight", task.preflight ? `${task.preflight.runtime} ${task.preflight.file} (${task.preflight.timeoutSeconds ?? 30}s)` : undefined],
  ])
}

export function formatCadenceTaskListHuman(list: CadenceTaskDefinitionList): string {
  const body =
    list.definitions.length === 0
      ? "No Cadence HagiTask definitions found.\n"
      : `${renderTable(
          [
            { header: "ID", value: (task) => task.id },
            { header: "Name", value: (task) => task.name },
            { header: "Preset task", value: (task) => task.presetTaskId || task.promptId || "-" },
            { header: "Hero", value: (task) => task.agent?.heroId ?? "-" },
          ],
          list.definitions,
        )}\n`
  return `${body}${formatProblemsHuman(list.problems)}`
}

export function formatCadenceTaskSaveHuman(heading: string, saved: CadenceTaskDefinitionSaveResult): string {
  const warnings = saved.warnings.length === 0 ? "" : `\nWarnings\n${saved.warnings.map((warning) => `  ${warning.field}: ${warning.message}`).join("\n")}\n`
  return `${heading}\n${formatCadenceTaskHuman(saved.definition)}${warnings}`
}

export function formatCadenceTaskRunHuman(run: CadenceTaskDefinitionRunResult): string {
  return `Cadence task run created a session\n${renderKeyValueTable([
    ["Session", run.sessionId],
    ["First message sent", run.dispatched ? "yes" : "no"],
    ["Skip reason", run.skipReason],
  ])}`
}

function recordTarget(record: CadenceFiringRecord): string {
  return record.hagiTaskId ?? (record.role === "decider" ? "(decider)" : "-")
}

function recordReason(record: CadenceFiringRecord): string {
  const parts = [record.gate ? `${record.gate}${record.gateReason ? `:${record.gateReason}` : ""}` : record.reason, record.occurrences && record.occurrences > 1 ? `x${record.occurrences}` : undefined,
    record.notBefore ? `not before ${record.notBefore}` : undefined,
    record.profileNotInEffect ? "quota profile not in effect" : undefined,
  ]
  return parts.filter(Boolean).join(" ") || "-"
}

/** The confirmation columns appear only when a record carries one, so logs without confirmations print as before. */
function hasConfirmationFields(records: CadenceFiringRecord[]): boolean {
  return records.some((record) => record.confirmationState !== undefined || record.reasonCode !== undefined || record.expiresAt !== undefined)
}

export function formatCadenceFiringRecordsHuman(records: CadenceFiringRecord[]): string {
  const columns = [
    { header: "Started", value: (record: CadenceFiringRecord) => record.startedAt },
    { header: "Trigger", value: (record: CadenceFiringRecord) => record.triggerId },
    { header: "HagiTask", value: recordTarget },
    { header: "Kind", value: (record: CadenceFiringRecord) => record.triggerKind },
    { header: "Outcome", value: (record: CadenceFiringRecord) => record.outcome },
    { header: "Reason", value: recordReason },
  ]
  if (hasConfirmationFields(records)) {
    columns.push(
      { header: "Confirmation", value: (record: CadenceFiringRecord) => record.confirmationState ?? "-" },
      { header: "Expires", value: (record: CadenceFiringRecord) => record.expiresAt ?? "-" },
      { header: "Code", value: (record: CadenceFiringRecord) => record.reasonCode ?? "-" },
    )
  }
  columns.push({ header: "Session", value: (record: CadenceFiringRecord) => record.sessionId ?? "-" })
  return renderTable(columns, records)
}

/** The records of a firing after `hagi cadence firing confirm` or `cancel`, under a line that names the result. */
export function formatCadenceFiringActionHuman(action: CadenceFiringActionResult, result: "confirmed" | "canceled"): string {
  const body = action.records.length === 0 ? "No records were returned.\n" : `${formatCadenceFiringRecordsHuman(action.records)}\n`
  return `Firing ${action.firingId} ${result}\n${body}`
}

export function formatCadenceFiringPageHuman(page: CadenceFiringPage): string {
  const body = page.records.length === 0 ? "No Cadence firings found.\n" : `${formatCadenceFiringRecordsHuman(page.records)}\n`
  const next = page.nextToken ? `\nMore records follow. Pass --continuation-token ${page.nextToken}\n` : ""
  const problems =
    page.problems.length === 0
      ? ""
      : `\nUnreadable log lines (${page.problems.length})\n${page.problems.map((problem) => `  ${problem.filePath}:${problem.lineNumber} ${problem.message}`).join("\n")}\n`
  return `${body}${next}${problems}`
}

export function formatCadenceTriggerFireHuman(result: CadenceTriggerFireResult): string {
  const body = result.records.length === 0 ? "No records were written.\n" : `${formatCadenceFiringRecordsHuman(result.records)}\n`
  return `Trigger fired. Firing ${result.firingId}\n${body}`
}

export function formatCadenceDeciderFireHuman(result: CadenceDeciderFireResult): string {
  if (!result.accepted) {
    return `Fire refused: ${result.reason ?? "unknown"}${result.message ? ` - ${result.message}` : ""}\n`
  }
  return `Fire accepted\n${renderKeyValueTable([
    ["Session", result.sessionId],
    ["First message sent", result.dispatched ? "yes" : "no"],
    ["Note", result.reason ? `${result.reason}${result.message ? ` - ${result.message}` : ""}` : undefined],
  ])}`
}
