import type { Command } from "commander"
import { addJsonOption, normalizeOptionalString } from "../../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"
import type { BacklogActorInput, BacklogItemDto, BacklogResponsibleDto } from "../../runtime/backlogMapping"
import { addBacklogActorOptions } from "./options"

/**
 * Shared pieces of the `hagi backlog` write verbs (goal.md section 10). The verbs themselves live in `itemWrite.ts`,
 * and `milestone.ts`; this module holds the flags, the revision rule and the parsers they share.
 */

/** The fixed vocabularies from goal.md. The backend is the authority; these only catch typos before a call is made. */
export const BACKLOG_ITEM_TYPES = ["story", "bug", "task"] as const
export const BACKLOG_ITEM_STATUSES = ["draft", "ready", "todo", "in-progress", "in-review", "blocked", "closed"] as const
export const BACKLOG_MILESTONE_STATUSES = ["planned", "active", "done", "dropped"] as const
export const BACKLOG_PRIORITIES = ["p0", "p1", "p2", "p3"] as const
export const BACKLOG_SEVERITIES = ["critical", "major", "minor", "trivial"] as const
/** The close outcomes: close reasons for a story or task, and bug resolutions. The backend checks the item type; this catches typos first. */
export const BACKLOG_CLOSE_OUTCOMES = ["done", "duplicate", "wont-do", "deferred", "superseded", "fixed", "by-design", "cannot-reproduce", "external", "wont-fix"] as const
export const BACKLOG_SOURCE_KINDS = ["human", "agent", "review-finding", "test-failure"] as const
export const BACKLOG_FOUND_IN_KINDS = ["item", "session"] as const
export const BACKLOG_HANDOFF_TARGETS = ["proposal", "session"] as const
export const BACKLOG_VIA_KINDS = ["session", "proposal"] as const

/** Options every write takes: the caller, the event reason and the output format. */
export function addBacklogWriteBase(command: Command): Command {
  return addJsonOption(addBacklogActorOptions(command)).option("--reason <text>", "Why you make this change. It is recorded with the event in the feed.")
}

/** Options for writes to an existing object: the revision you read. Without it the CLI reads the current one first. */
export function addBacklogRevisionOption(command: Command): Command {
  return command.option(
    "--revision <n>",
    "The revision you read (from `item show` or `milestone list`). The write is refused if the object changed since. Without it, the CLI reads the current revision just before writing.",
  )
}

/** A repeatable option: each use appends one value. */
export function collectRepeated(value: string, previous?: string[]): string[] {
  return [...(previous ?? []), value]
}

export function trimmedOrUndefined(raw: string | undefined | null): string | undefined {
  return normalizeOptionalString(raw)
}

/** A required text flag that must not be blank. */
export function requireTextOption(raw: string | undefined, flag: string): string {
  const value = trimmedOrUndefined(raw)
  if (!value) {
    throw new CliUsageError(`${flag} is required.`)
  }

  return value
}

/** A value that must be one of a fixed set. Rejected before any call. */
export function parseOneOf<T extends string>(raw: string | undefined, flag: string, allowed: readonly T[]): T | undefined {
  const value = trimmedOrUndefined(raw)
  if (value === undefined) {
    return undefined
  }

  if (!(allowed as readonly string[]).includes(value)) {
    throw new CliUsageError(`${flag} must be one of: ${allowed.join(", ")}.`)
  }

  return value as T
}

export function requireOneOf<T extends string>(raw: string | undefined, flag: string, allowed: readonly T[]): T {
  const value = parseOneOf(raw, flag, allowed)
  if (value === undefined) {
    throw new CliUsageError(`${flag} is required (one of: ${allowed.join(", ")}).`)
  }

  return value
}

/** A revision the caller read. Revisions start at 1, so 0 and negative numbers are rejected. */
export function parseBacklogRevision(raw: string | undefined): number | undefined {
  const value = trimmedOrUndefined(raw)
  if (value === undefined) {
    return undefined
  }

  if (!/^[1-9]\d*$/.test(value)) {
    throw new CliUsageError("--revision must be a whole number of 1 or more.")
  }

  return Number(value)
}

/** Dates are `yyyy-MM-dd`, inclusive, as the backend stores them. A blank value is malformed, not "not given". */
export function parseBacklogDate(raw: string | undefined, flag: string): string | undefined {
  if (raw === undefined) {
    return undefined
  }

  const value = raw.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new CliUsageError(`${flag} must be a date as yyyy-MM-dd.`)
  }

  return value
}

/** `kind:id`, e.g. `human:local` or `agent:claude`. The kind must be one of `kinds`. */
export function parseBacklogKindRef(raw: string, flag: string, kinds: readonly string[]): { kind: string; id: string } {
  const value = raw.trim()
  const separator = value.indexOf(":")
  const kind = value.slice(0, separator)
  const id = value.slice(separator + 1).trim()
  if (separator <= 0 || !kinds.includes(kind) || !id) {
    throw new CliUsageError(`${flag} must be ${kinds.map((item) => `${item}:<id>`).join(" or ")}.`)
  }

  return { kind, id }
}

/**
 * Picks the revision a write sends. An explicit `--revision` is used as given. Otherwise the current revision is read just
 * before the write, so the write is still refused if someone changes the object in between.
 */
export async function revisionOrRead(explicit: number | undefined, readCurrent: () => Promise<number>): Promise<number> {
  return explicit ?? (await readCurrent())
}

export type BacklogWriteOutcome = {
  succeeded: boolean
  conflict: string | null
}

/** The fields of a stored object worth showing when a write was refused. Only scalar values are shown, in this order. */
const LATEST_FIELDS: ReadonlyArray<readonly [key: string, label: string]> = [
  ["type", "Type"],
  ["title", "Title"],
  ["status", "Status"],
  ["priority", "Priority"],
    ["goal", "Goal"],
  ["dueDate", "Due"],
  ["targetDate", "Target date"],
  ["closeReason", "Close reason"],
  ["resolution", "Resolution"],
  ["severity", "Severity"],
  ["milestoneId", "Milestone"],
  ["archived", "Archived"],
  ["revision", "Revision"],
]

/**
 * The object the backend returns with a refused write: the item or milestone it found stored. Null when the
 * backend sent none.
 */
function storedObjectOf(outcome: BacklogWriteOutcome): Record<string, unknown> | null {
  const withObjects = outcome as BacklogWriteOutcome & { item?: unknown; milestone?: unknown }
  const stored = withObjects.item ?? withObjects.milestone ?? null
  return stored !== null && typeof stored === "object" ? (stored as Record<string, unknown>) : null
}

/** Lines that show the stored version a refused write found, in text mode. */
function describeStored(stored: Record<string, unknown>): string[] {
  const lines = LATEST_FIELDS.flatMap(([key, label]) => {
    const value = stored[key]
    if (value === null || value === undefined || value === "" || value === false) {
      return []
    }

    return [`  ${label}: ${String(value)}`]
  })

  const responsible = stored.responsible as { kind?: unknown; id?: unknown } | null | undefined
  if (responsible && typeof responsible === "object") {
    lines.push(`  Responsible: ${String(responsible.kind)}:${String(responsible.id)}`)
  }

  return lines
}

/**
 * Throws when the backend did not apply a write. A conflict names the stored revision and, when the backend sent it, the stored
 * version itself (text: key fields; `--json`: the whole object under `details.latest`), so the caller can merge without reading again.
 * Nothing was changed in either case.
 */
export function assertWriteApplied(outcome: BacklogWriteOutcome, label: string, sentRevision: number | null, storedRevision: number | null): void {
  if (outcome.succeeded) {
    return
  }

  const stored = storedObjectOf(outcome)
  const latestLines = stored ? describeStored(stored) : []
  const details = stored ? { latest: stored } : undefined
  const latestText = latestLines.length > 0 ? [`Latest stored version${storedRevision === null ? "" : ` (revision ${storedRevision})`}:`, ...latestLines].join("\n") + "\n" : ""

  switch (outcome.conflict) {
    case "stale":
      throw new CliOperationFailedError(
        `${label} changed since you read it: the stored revision is ${storedRevision ?? "unknown"}, you sent ${sentRevision ?? "none"}. ` +
          "Nothing was changed.\n" +
          latestText +
          "Check what changed against the stored version above (or read it with the show command), then retry.",
        { details },
      )
    case "revision-required":
      throw new CliOperationFailedError(`${label} needs the revision you read. Nothing was changed.`, { details })
    case "missing":
      throw new CliOperationFailedError(`${label} no longer exists. Nothing was changed.`, { details })
    default:
      throw new CliOperationFailedError(`${label} was not changed. Nothing was changed.`, { details })
  }
}

/** The object a successful write stored. A write that succeeded without its object is a backend fault. */
export function storedOf<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new CliOperationFailedError(`The backend did not return the ${what} after the write.`)
  }

  return value
}

/** Who a write or claim was made by, as `kind:id`, for messages. */
export function actorText(actor: { kind: string; id: string }): string {
  return `${actor.kind}:${actor.id}`
}

/** The statuses in which the holder is working on the item right now (goal.md section 15). */
const BEING_WORKED_STATUSES: ReadonlySet<string> = new Set(["in-progress", "in-review"])

/**
 * The non-blocking note after `item close` and `item set-status` (goal.md section 15): the item is held by another party and
 * was in progress or in review. Null when the caller holds it, nobody holds it, or it is in another state. The write still runs.
 */
export function heldByOtherNotice(before: BacklogItemDto, actor: BacklogActorInput): string | null {
  const responsible = before.responsible
  if (responsible === null || !BEING_WORKED_STATUSES.has(before.status) || isHeldBy(responsible, actor)) {
    return null
  }

  return `Note: held by ${actorText(responsible)} (was ${before.status}).`
}

/** The goal.md section 5 rule: a holder with a session is the caller when the session matches; otherwise kind and id must match. */
function isHeldBy(responsible: BacklogResponsibleDto, actor: BacklogActorInput): boolean {
  if (responsible.via) {
    return responsible.via.kind === "session" && actor.session !== undefined && actor.session !== null && responsible.via.id === actor.session
  }

  return responsible.kind === actor.kind && responsible.id === actor.id
}
