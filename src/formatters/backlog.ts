import type {
  BacklogBriefDto,
  BacklogBriefEntryDto,
  BacklogBriefMilestoneDto,
  BacklogBriefSectionDto,
  BacklogCheckReportDto,
  BacklogClaimDto,
  BacklogEventDto,
  BacklogItemDetailDto,
  BacklogItemDto,
  BacklogMilestoneDto,
  BacklogResponsibleDto,
  BacklogSettingsDto,
} from "../runtime/backlogMapping"
import { renderKeyValueTable, renderTable } from "./table"

/**
 * Human text for the `hagi backlog` read commands. The brief text is a fixed shape: the same stored state and
 * the same caller always print the same text, and the golden fixture `tests/fixtures/backlog/brief-expected.txt` pins it.
 */

function responsibleText(responsible: BacklogResponsibleDto | null): string {
  if (!responsible) {
    return "none"
  }

  const via = responsible.via ? ` via ${responsible.via.kind} ${responsible.via.id}` : ""
  return `${responsible.kind}:${responsible.id}${via}`
}

function listText(values: string[]): string | undefined {
  return values.length > 0 ? values.join("; ") : undefined
}

/** The status, and for a closed item its close outcome: `closed (wont-do)`, `closed (fixed)`. */
function statusText(item: BacklogItemDto): string {
  if (item.status !== "closed") {
    return item.status
  }

  const outcome = item.closeReason ?? item.resolution
  return outcome ? `closed (${outcome})` : "closed"
}

/**
 * Display names of feed targets, keyed by `kind:id`: an item or milestone title. A target with no name in the map
 * is shown by its ID.
 */
export type BacklogTargetNames = ReadonlyMap<string, string>

type BriefSection = "mine" | "next" | "attention" | "due"

/**
 * The trailing text of one brief line and whether it describes a lost owner. `orphaned` entries are counted against the
 * brief's orphan total, so a shown orphan is not repeated in the "Orphaned:" line.
 */
function briefNote(section: BriefSection, entry: BacklogBriefEntryDto): { text: string | undefined; orphaned: boolean } {
  if (section === "mine") {
    const via = entry.item.responsible?.via
    return { text: via ? `${via.kind} ${via.id}` : undefined, orphaned: false }
  }

  if (section === "due") {
    const item = entry.item
    return { text: item.dueDate ? `due ${item.dueDate}${item.overdue ? " (overdue)" : ""}` : undefined, orphaned: false }
  }

  if (section === "next") {
    return entry.item.responsible === null ? { text: "no owner", orphaned: false } : { text: orphanText(entry), orphaned: true }
  }

  switch (entry.reason) {
    case "waiting-for-review":
      return { text: "waiting for review", orphaned: false }
    case "blocked":
      return { text: withDetail("blocked", entry.detail), orphaned: false }
    case "blocked-longest":
      return { text: withDetail("blocked longest", entry.detail), orphaned: false }
    case "orphaned":
      return { text: orphanText(entry), orphaned: true }
    default:
      return { text: entry.reason ?? undefined, orphaned: false }
  }
}

/** A blocked line carries the reason of the block after a colon, when the blocking event recorded one. */
function withDetail(label: string, detail: string | null): string {
  return detail ? `${label}: ${detail}` : label
}

function orphanText(entry: BacklogBriefEntryDto): string {
  const via = entry.item.responsible?.via
  const who = via ? `${via.kind} ${via.id}` : "owner"
  return entry.viaState ? `orphaned (${who} ${entry.viaState})` : `orphaned (${who})`
}

function briefSection(title: string, section: BriefSection, body: BacklogBriefSectionDto, shownOrphans: Set<string>): string[] {
  const lines = [`${title} (${body.entries.length + body.more})`]
  if (body.entries.length === 0 && body.more === 0) {
    lines.push("- none")
  }

  for (const entry of body.entries) {
    const note = briefNote(section, entry)
    if (note.orphaned) {
      shownOrphans.add(entry.item.id)
    }

    const parts = [entry.item.status, entry.item.title]
    if (note.text) {
      parts.push(note.text)
    }

    lines.push(`- ${parts.join(" | ")}`)
  }

  if (body.more > 0) {
    lines.push(`- ${body.more} more`)
  }

  return lines
}

/** `2026-12-31, 16 days left`, `2026-12-01, overdue by 3 days`, or `no target date`. */
function dueWindowText(date: string | null, daysLeft: number | null, overdue: boolean): string {
  if (!date) {
    return "no target date"
  }
  if (daysLeft === null) {
    return date
  }
  if (overdue || daysLeft < 0) {
    const late = Math.abs(daysLeft)
    return `${date}, overdue by ${late} ${late === 1 ? "day" : "days"}`
  }
  if (daysLeft === 0) {
    return `${date}, due today`
  }
  return `${date}, ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`
}

function briefMilestoneLine(milestone: BacklogBriefMilestoneDto): string {
  return `- ${milestone.title} | ${milestone.done}/${milestone.total} done | ${dueWindowText(milestone.targetDate, milestone.daysLeft, milestone.overdue)}`
}

/** The brief as the compact text an agent reads before starting work (at most about 25 lines). */
export function formatBacklogBriefHuman(brief: BacklogBriefDto): string {
  const lines: string[] = []
  if (brief.milestones.length > 0) {
    lines.push(`Milestones (${brief.milestones.length})`)
    lines.push(...brief.milestones.map(briefMilestoneLine))
  } else {
    lines.push("No active milestones.")
  }

  const shownOrphans = new Set<string>()
  lines.push(...briefSection("Mine", "mine", brief.mine, shownOrphans))
  lines.push(...briefSection("Next", "next", brief.next, shownOrphans))
  lines.push(...briefSection("Attention", "attention", brief.attention, shownOrphans))
  lines.push(...briefSection("Due", "due", brief.due, shownOrphans))

  if (brief.orphanCount > shownOrphans.size) {
    lines.push(`Orphaned: ${brief.orphanCount} in total`)
  }

  // The overdue items listed under "Due" are not counted twice: the line shows only when more are overdue than are listed.
  const shownOverdue = brief.due.entries.filter((entry) => entry.item.overdue).length
  if (brief.overdueCount > shownOverdue) {
    lines.push(`Overdue: ${brief.overdueCount} in total`)
  }

  // The triage line is the last line, and only appears when there is something to triage.
  if (brief.triageCount > 0) {
    lines.push(`To triage: ${brief.triageCount}`)
  }

  return `${lines.join("\n")}\n`
}

export function formatBacklogItemsHuman(items: BacklogItemDto[]): string {
  if (items.length === 0) {
    return "No items.\n"
  }

  return `${renderTable(
    [
      { header: "ID", value: (item) => item.id },
      { header: "Type", value: (item) => item.type },
      { header: "Status", value: (item) => statusText(item) },
      { header: "Responsible", value: (item) => responsibleText(item.responsible) },
      { header: "Milestone", value: (item) => item.milestoneId ?? "-" },
      { header: "Due", value: (item) => (item.dueDate ? (item.overdue ? `${item.dueDate} (overdue)` : item.dueDate) : "-") },
      { header: "Title", value: (item) => item.title },
    ],
    items,
  )}\n`
}

export function formatBacklogItemDetailHuman(detail: BacklogItemDetailDto): string {
  const item = detail.item
  const head = `Item ${item.id}: ${item.title}`
  const orphan = detail.orphaned ? "orphaned (no one is working on it)" : undefined
  const table = renderKeyValueTable([
    ["Type", item.type],
    ["Status", item.status],
    ["Close reason", item.closeReason ?? undefined],
    ["Close note", item.closeNote ?? undefined],
    ["Resolution", item.resolution ?? undefined],
    ["Severity", item.severity ?? undefined],
    ["Milestone", item.milestoneId ?? undefined],
    ["Due", item.dueDate ? (item.overdue ? `${item.dueDate} (overdue)` : item.dueDate) : undefined],
    ["Responsible", responsibleText(item.responsible)],
    ["Owner state", detail.viaState ?? undefined],
    ["Attention", orphan],
    ["Blocked since", item.blockedSince ?? undefined],
    ["Source", item.source ? (item.source.reference ? `${item.source.kind} ${item.source.reference}` : item.source.kind) : undefined],
    ["Found in", item.foundIn ? `${item.foundIn.kind} ${item.foundIn.id}` : undefined],
    ["Repos", listText(item.repos)],
    ["Acceptance", listText(item.acceptance)],
    ["Links", listText(item.links.map((link) => `${link.kind} ${link.id} (${link.role})`))],
    ["Archived", item.archived ? "yes" : undefined],
    ["Revision", String(item.revision)],
    ["Description", item.description || undefined],
  ])

  return `${head}\n${table}`
}

function actorText(event: BacklogEventDto): string {
  return event.actor ? `${event.actor.kind}:${event.actor.id}` : "-"
}

/** The close outcome an event recorded, for an `item.close`: `done`, `wont-do`, `fixed`. Null for any other event. */
function closeOutcomeText(event: BacklogEventDto): string | null {
  if (event.action !== "item.close" || !event.after) {
    return null
  }

  const outcome = event.after["closeReason"] ?? event.after["resolution"]
  return typeof outcome === "string" ? outcome : null
}

/**
 * The reason cell. A close with no --reason stores its note as the event reason , so that case is marked as the
 * note; a free-text reason is shown as written.
 */
function feedReasonText(event: BacklogEventDto): string {
  if (!event.reason) {
    return "-"
  }

  const note = event.action === "item.close" && event.after ? event.after["closeNote"] : undefined
  return note === event.reason ? `(close note) ${event.reason}` : event.reason
}

function feedTargetText(event: BacklogEventDto, names: BacklogTargetNames): string {
  if (!event.target) {
    return "-"
  }

  const name = names.get(`${event.target.kind}:${event.target.id}`)
  return name ? `${name} (${event.target.kind} ${event.target.id})` : `${event.target.kind} ${event.target.id}`
}

/** The event stream as a table. A close shows its outcome after the action, and the reason as written. */
export function formatBacklogFeedHuman(events: BacklogEventDto[], names: BacklogTargetNames = new Map()): string {
  if (events.length === 0) {
    return "No events.\n"
  }

  return `${renderTable(
    [
      { header: "When", value: (event) => event.ts ?? "-" },
      { header: "Actor", value: (event) => actorText(event) },
      {
        header: "Action",
        value: (event) => {
          const outcome = closeOutcomeText(event)
          return outcome ? `${event.action} (${outcome})` : event.action
        },
      },
      { header: "Target", value: (event) => feedTargetText(event, names) },
      { header: "Reason", value: (event) => feedReasonText(event) },
    ],
    events,
  )}\n`
}

export function formatBacklogCheckHuman(report: BacklogCheckReportDto): string {
  const lines: string[] = [report.ok ? "Backlog check: no problems found." : `Backlog check: ${report.findings.length} problem${report.findings.length === 1 ? "" : "s"} found. Nothing was changed.`]

  for (const finding of report.findings) {
    lines.push(`  ${finding.code}  ${finding.path}  ${finding.message}`)
  }

  if (report.hints.length > 0) {
    lines.push("Hints (not errors):")
    for (const hint of report.hints) {
      lines.push(`  ${hint.code}  ${hint.path}  ${hint.message}`)
    }
  }

  return `${lines.join("\n")}\n`
}

/**
 * Human text for the write verbs. A write prints one summary line, then the object as the backend stored it, so the
 * revision the next write needs is visible.
 */
export function formatBacklogItemWriteHuman(summary: string, item: BacklogItemDto): string {
  return `${summary}\n${renderKeyValueTable([
    ["Item", `${item.id}: ${item.title}`],
    ["Status", statusText(item)],
    ["Responsible", responsibleText(item.responsible)],
    ["Milestone", item.milestoneId ?? undefined],
    ["Due", item.dueDate ? (item.overdue ? `${item.dueDate} (overdue)` : item.dueDate) : undefined],
    ["Revision", String(item.revision)],
  ])}`
}

export function formatBacklogMilestoneWriteHuman(summary: string, milestone: BacklogMilestoneDto): string {
  return `${summary}\n${renderKeyValueTable([
    ["Milestone", `${milestone.id}: ${milestone.title}`],
    ["Status", milestone.status],
    ["Priority", milestone.priority],
    ["Target date", milestone.targetDate ? dueWindowText(milestone.targetDate, milestone.daysLeft, milestone.overdue) : undefined],
    ["Progress", `${milestone.done}/${milestone.total} done`],
    ["Archived", milestone.archived ? "yes" : undefined],
    ["Revision", String(milestone.revision)],
  ])}`
}

/** The milestones as a table: status, priority, target date with days left, and progress. */
export function formatBacklogMilestonesHuman(milestones: BacklogMilestoneDto[]): string {
  if (milestones.length === 0) {
    return "No milestones.\n"
  }

  return `${renderTable(
    [
      { header: "ID", value: (milestone) => milestone.id },
      { header: "Status", value: (milestone) => (milestone.archived ? `${milestone.status} (archived)` : milestone.status) },
      { header: "Priority", value: (milestone) => milestone.priority },
      { header: "Target", value: (milestone) => dueWindowText(milestone.targetDate, milestone.daysLeft, milestone.overdue) },
      { header: "Progress", value: (milestone) => `${milestone.done}/${milestone.total}` },
      { header: "Title", value: (milestone) => milestone.title },
    ],
    milestones,
  )}\n`
}

/** The backlog settings as the backend stores them. A default definition of done that is empty is shown as `none`. */
export function formatBacklogSettingsHuman(settings: BacklogSettingsDto): string {
  return renderKeyValueTable([
    ["Due soon window", `${settings.dueSoonDays} ${settings.dueSoonDays === 1 ? "day" : "days"}`],
    ["Definition of done", settings.defaultDefinitionOfDone || "none"],
    ["Revision", String(settings.revision)],
    ["Updated", settings.updatedAt ?? undefined],
  ])
}

export function formatBacklogSettingsWriteHuman(summary: string, settings: BacklogSettingsDto): string {
  return `${summary}\n${formatBacklogSettingsHuman(settings)}`
}

export function formatBacklogClaimHuman(claim: BacklogClaimDto, actorText: string): string {
  const item = claim.item
  if (!item) {
    return `Claim of item for ${actorText} was not applied.\n`
  }

  const took = claim.tookOverOrphan ? " (took over from a lost owner)" : ""
  return formatBacklogItemWriteHuman(`Claimed item ${item.id} for ${actorText}${took}.`, item)
}
