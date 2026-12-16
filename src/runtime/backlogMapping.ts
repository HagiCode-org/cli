/**
 * The Backlog part of the CLI facade: the DTO types the CLI works with, the mapping from the backend's
 * `hagicode.project.v1.BacklogService` messages to those DTOs, and the mapping from CLI inputs to request messages.
 *
 * Mapping rules:
 * - An unset `optional` field or message is `null` in a DTO. A plain `string` keeps its value, `""` included.
 * - A timestamp is an ISO 8601 UTC string; an unset one is `null`.
 * - A write result keeps `succeeded`, and `conflict` is `null` when the write had no conflict (proto `""`). Rule refusals are
 *   errors thrown by the call, never results, so a result is always the object the backend stored (or the latest one on
 *   a conflict).
 * - `expectedRevision` is `null` when the caller sends none; proto `0` means none on the wire.
 *
 * This module has no transport. The facade (`hagiApi.ts`) calls the RPCs and passes the answers through these functions.
 */
import type { MessageInitShape } from "@bufbuild/protobuf"
import { timestampDate, type Timestamp } from "@bufbuild/protobuf/wkt"
import {
  BacklogActorSchema,
  BacklogRefSchema,
  BacklogResponsibleSchema,
  type BacklogActor,
  type BacklogBrief,
  type BacklogBriefEntry,
  type BacklogBriefSection,
  type BacklogBriefMilestone,
  type BacklogCheckFinding,
  type BacklogCheckReport,
  type BacklogClaimResult,
  type BacklogEvent,
  type BacklogHandToAgentWriteResult,
  type BacklogItem,
  type BacklogItemDetail,
  type BacklogItemWriteResult,
  type BacklogLinkView,
  type BacklogMilestone,
  type BacklogMilestoneWriteResult,
  type BacklogReferenceMatch,
  type BacklogRef,
  type BacklogResponsible,
  type BacklogSettings,
  type BacklogSettingsWriteResult,
  type BacklogSource,
} from "../generated/grpc/hagicode/project/v1/backlog_pb"
import { CliOperationFailedError } from "./errors"

// ----- DTO types (the CLI view) -----

export type BacklogActorKind = "human" | "agent"

export type BacklogActorDto = {
  kind: string
  id: string
  /** The session an agent declared it works in, or null. */
  session: string | null
}

export type BacklogRefDto = { kind: string; id: string }

/** The one place responsibility is stored. `via` is set only when an agent holds the item through a session or proposal. */
export type BacklogResponsibleDto = {
  kind: string
  id: string
  via: BacklogRefDto | null
}

/** An entry of `links[]`. `role` is `related`, or `responsible` for the read-only view derived from `responsible.via`. */
export type BacklogLinkDto = {
  kind: string
  id: string
  role: string
  linkedAt: string | null
  linkedBy: BacklogActorDto | null
}

export type BacklogSourceDto = {
  kind: string
  reference: string | null
}

export type BacklogItemDto = {
  id: string
  type: string
  title: string
  description: string
  milestoneId: string | null
  rank: string
  status: string
  closeReason: string | null
  closeNote: string | null
  resolution: string | null
  severity: string | null
  source: BacklogSourceDto | null
  foundIn: BacklogRefDto | null
  repos: string[]
  acceptance: string[]
  links: BacklogLinkDto[]
  /** `yyyy-MM-dd`, or null when the item has no due date. */
  dueDate: string | null
  responsible: BacklogResponsibleDto | null
  createdBy: BacklogActorDto | null
  createdAt: string | null
  updatedAt: string | null
  closedAt: string | null
  closedBy: BacklogActorDto | null
  archived: boolean
  archivedAt: string | null
  blockedSince: string | null
  revision: number
  /** Derived by the backend: the item is open, has a due date, and the date is before today. */
  overdue: boolean
}

export type BacklogMilestoneDto = {
  id: string
  title: string
  goal: string
  scopeNote: string
  acceptance: string
  priority: string
  status: string
  createdBy: BacklogActorDto | null
  createdAt: string | null
  updatedAt: string | null
  archived: boolean
  archivedAt: string | null
  revision: number
  /** `yyyy-MM-dd`, or null when the milestone has no target date. */
  targetDate: string | null
  /** Derived by the backend: the not-archived items of the milestone, and those closed as done or fixed. */
  total: number
  done: number
  /** The target date is before today and the milestone is neither done nor dropped. */
  overdue: boolean
  /** Days from today to the target date, negative once past; null when there is no target date. */
  daysLeft: number | null
}

export type BacklogSettingsDto = {
  /** An open item is "due soon" when its due date is within this many days from today. */
  dueSoonDays: number
  defaultDefinitionOfDone: string
  revision: number
  updatedAt: string | null
}

export type BacklogEventDto = {
  ts: string | null
  actor: BacklogActorDto | null
  action: string
  target: BacklogRefDto | null
  /** The before and after values, as the JSON the event stored. Null when the event carries none. */
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  reason: string | null
}

/** `viaState` is `alive`, `ended`, `missing` or `unknown`, and null when the item has no via. */
export type BacklogItemDetailDto = {
  item: BacklogItemDto
  viaState: string | null
  orphaned: boolean
}

export type BacklogReferenceMatchDto = {
  item: BacklogItemDto
  role: string
}

export type BacklogCheckFindingDto = {
  code: string
  path: string
  message: string
}

export type BacklogCheckReportDto = {
  ok: boolean
  findings: BacklogCheckFindingDto[]
  hints: BacklogCheckFindingDto[]
}

export type BacklogBriefMilestoneDto = {
  id: string
  title: string
  targetDate: string | null
  done: number
  total: number
  daysLeft: number | null
  overdue: boolean
}

export type BacklogBriefEntryDto = {
  item: BacklogItemDto
  reason: string | null
  viaState: string | null
  /** For a blocked attention entry: the reason of the latest event that blocked it. Null when there is none. */
  detail: string | null
}

export type BacklogBriefSectionDto = {
  entries: BacklogBriefEntryDto[]
  /** Items beyond the section limit, counted but not listed. */
  more: number
}

/** The brief an agent reads before it starts. `milestones` lists the active milestones, nearest target date first. */
export type BacklogBriefDto = {
  milestones: BacklogBriefMilestoneDto[]
  mine: BacklogBriefSectionDto
  next: BacklogBriefSectionDto
  attention: BacklogBriefSectionDto
  /** Open items that are overdue or due within the due-soon window, earliest due date first. */
  due: BacklogBriefSectionDto
  orphanCount: number
  /** Active bugs in draft: the owner's triage queue. The brief text shows it only when it is above zero. */
  triageCount: number
  /** Open, not archived items whose due date is before today. */
  overdueCount: number
}

/**
 * The outcome of a write. `conflict` is null on success; otherwise it is `revision-required`, `stale` or `missing`, and
 * `item`, `milestone` or `settings` is the latest stored object.
 */
export type BacklogWriteFlagsDto = {
  succeeded: boolean
  conflict: string | null
}

export type BacklogItemWriteDto = BacklogWriteFlagsDto & { item: BacklogItemDto | null }
export type BacklogMilestoneWriteDto = BacklogWriteFlagsDto & { milestone: BacklogMilestoneDto | null }
export type BacklogSettingsWriteDto = BacklogWriteFlagsDto & { settings: BacklogSettingsDto | null }
export type BacklogHandToAgentWriteDto = BacklogItemWriteDto & {
  /** The id of the proposal or session the backend created for the item. */
  createdId: string | null
}

/**
 * A claim. `rejection` is `archived`, `closed` or `owned` when the claim is refused; `owner` names the party that holds the
 * item in that case. `tookOverOrphan` is true when the claim replaced a lost owner.
 */
export type BacklogClaimDto = {
  succeeded: boolean
  rejection: string | null
  item: BacklogItemDto | null
  owner: BacklogResponsibleDto | null
  tookOverOrphan: boolean
}

// ----- Input types (the CLI view of a request) -----

/** The caller. The backend records it as declared; `session` is set when an agent works inside a session. */
export type BacklogActorInput = {
  kind: BacklogActorKind
  id: string
  session?: string | null
}

export type BacklogRefInput = { kind: string; id: string }

export type BacklogResponsibleInput = {
  kind: BacklogActorKind
  id: string
  /** Only an agent may carry a via, and only a session or a proposal. */
  via?: BacklogRefInput | null
}

/** The revision the caller read. `null` sends none, which the backend treats as an unconditional write. */
export type BacklogRevisionInput = number | null

export type BacklogArchiveFilterInput = "active" | "archived" | "all"

/** `'none'` selects items with no responsible party; a ref selects the items that party holds. */
export type BacklogOwnerFilterInput = "none" | BacklogRefInput

export type BacklogItemListInput = {
  milestoneId?: string | null
  status?: string | null
  owner?: BacklogOwnerFilterInput | null
  /** Defaults to `active`. */
  archive?: BacklogArchiveFilterInput
  /** Inclusive `yyyy-MM-dd` bounds on the due date. */
  dueFrom?: string | null
  dueTo?: string | null
  /** Only open items whose due date is before today. */
  overdueOnly?: boolean
}

export type BacklogFeedInput = {
  who: "all" | "agent" | "me"
  /** Required when `who` is `me`. */
  actor?: BacklogActorInput | null
  targetKind?: string | null
  targetId?: string | null
  /** Null or zero means the backend default (50); the maximum is 500. */
  limit?: number | null
}

export type CreateBacklogMilestoneInput = {
  actor: BacklogActorInput
  title: string
  goal: string
  scopeNote: string
  acceptance: string
  priority: string
  /** `yyyy-MM-dd`. */
  targetDate?: string | null
  reason?: string | null
}

export type UpdateBacklogMilestoneInput = {
  actor: BacklogActorInput
  milestoneId: string
  expectedRevision: BacklogRevisionInput
  /** A field left out is kept; a field given replaces the stored value. */
  title?: string
  goal?: string
  scopeNote?: string
  acceptance?: string
  priority?: string
  /** A string sets the target date; null removes it; left out keeps it. */
  targetDate?: string | null
  reason?: string | null
}

export type SetBacklogMilestoneStatusInput = {
  actor: BacklogActorInput
  milestoneId: string
  expectedRevision: BacklogRevisionInput
  status: string
  reason?: string | null
}

/** Used by archive and unarchive of a milestone. */
export type BacklogMilestoneArchiveInput = {
  actor: BacklogActorInput
  milestoneId: string
  expectedRevision: BacklogRevisionInput
  reason?: string | null
}

export type CreateBacklogItemInput = {
  actor: BacklogActorInput
  type: string
  title: string
  description: string
  milestoneId?: string | null
  /** `yyyy-MM-dd`. */
  dueDate?: string | null
  status?: string | null
  repos: string[]
  acceptance: string[]
  severity?: string | null
  sourceKind?: string | null
  sourceReference?: string | null
  foundIn?: BacklogRefInput | null
  reason?: string | null
}

export type UpdateBacklogItemInput = {
  actor: BacklogActorInput
  itemId: string
  expectedRevision: BacklogRevisionInput
  title?: string
  description?: string
  /** Given (even empty) replaces the stored list; left out keeps it. */
  acceptance?: string[]
  /** Given (even empty) replaces the stored list; left out keeps it. */
  repos?: string[]
  /** A string sets the severity; null removes it; left out keeps it. */
  severity?: string | null
  /** Moves the item into this milestone. Left out keeps it. */
  milestoneId?: string
  /** Clears the milestone, so the item goes to "no milestone". Used with no `milestoneId`. */
  unsetMilestone?: boolean
  /** A string sets the due date; null removes it; left out keeps it. */
  dueDate?: string | null
  reason?: string | null
}

export type RankBacklogItemInput = {
  actor: BacklogActorInput
  itemId: string
  expectedRevision: BacklogRevisionInput
  /** Exactly one of `top` and `beforeItemId`. */
  top: boolean
  beforeItemId?: string | null
  reason?: string | null
}

export type SetBacklogItemStatusInput = {
  actor: BacklogActorInput
  itemId: string
  expectedRevision: BacklogRevisionInput
  status: string
  reason?: string | null
}

export type AssignBacklogItemInput = {
  actor: BacklogActorInput
  itemId: string
  expectedRevision: BacklogRevisionInput
  /** Null clears the responsible party. */
  responsible: BacklogResponsibleInput | null
  reason?: string | null
}

/** A claim carries no revision: the backend makes it atomic and refuses it when another party holds the item. */
export type ClaimBacklogItemInput = {
  actor: BacklogActorInput
  itemId: string
}

export type CloseBacklogItemInput = {
  actor: BacklogActorInput
  itemId: string
  expectedRevision: BacklogRevisionInput
  outcome: string
  note?: string | null
  /** Why the item is closed, as written. Null or absent: the feed shows the note as the reason when provided. */
  reason?: string | null
}

export type ReopenBacklogItemInput = {
  actor: BacklogActorInput
  itemId: string
  expectedRevision: BacklogRevisionInput
  targetStatus?: string | null
  reason?: string | null
}

/** Used by archive and unarchive of an item. */
export type BacklogItemArchiveInput = {
  actor: BacklogActorInput
  itemId: string
  expectedRevision: BacklogRevisionInput
  reason?: string | null
}

/** Used by link and unlink of an item. */
export type BacklogItemLinkInput = {
  actor: BacklogActorInput
  itemId: string
  expectedRevision: BacklogRevisionInput
  kind: string
  id: string
  reason?: string | null
}

/** Adopts a proposal the item system does not know yet. The call carries no revision. */
export type AdoptBacklogProposalInput = {
  actor: BacklogActorInput
  proposalId: string
  milestoneId?: string | null
  reason?: string | null
}

export type HandBacklogItemToAgentInput = {
  actor: BacklogActorInput
  itemId: string
  expectedRevision: BacklogRevisionInput
  /** `proposal` or `session`: what the backend creates for the agent. */
  target: "proposal" | "session"
  projectId: string
  reason?: string | null
}

export type UpdateBacklogSettingsInput = {
  actor: BacklogActorInput
  expectedRevision: BacklogRevisionInput
  dueSoonDays?: number
  defaultDefinitionOfDone?: string
  reason?: string | null
}

// ----- Proto to DTO -----

const timeOf = (value: Timestamp | undefined): string | null => (value ? timestampDate(value).toISOString() : null)

const textOf = (value: string | undefined): string | null => value ?? null

const refOf = (value: BacklogRef | undefined): BacklogRefDto | null => (value ? { kind: value.kind, id: value.id } : null)

export function mapBacklogActor(value: BacklogActor): BacklogActorDto {
  return { kind: value.kind, id: value.id, session: textOf(value.session) }
}

const actorOf = (value: BacklogActor | undefined): BacklogActorDto | null => (value ? mapBacklogActor(value) : null)

export function mapBacklogResponsible(value: BacklogResponsible | undefined): BacklogResponsibleDto | null {
  return value ? { kind: value.kind, id: value.id, via: refOf(value.via) } : null
}

export function mapBacklogLink(value: BacklogLinkView): BacklogLinkDto {
  return {
    kind: value.kind,
    id: value.id,
    role: value.role,
    linkedAt: timeOf(value.linkedAt),
    linkedBy: actorOf(value.linkedBy),
  }
}

function mapBacklogSource(value: BacklogSource | undefined): BacklogSourceDto | null {
  return value ? { kind: value.kind, reference: textOf(value.reference) } : null
}

export function mapBacklogItem(value: BacklogItem): BacklogItemDto {
  return {
    id: value.id,
    type: value.type,
    title: value.title,
    description: value.description,
    milestoneId: textOf(value.milestoneId),
    rank: value.rank,
    status: value.status,
    closeReason: textOf(value.closeReason),
    closeNote: textOf(value.closeNote),
    resolution: textOf(value.resolution),
    severity: textOf(value.severity),
    source: mapBacklogSource(value.source),
    foundIn: refOf(value.foundIn),
    repos: [...value.repos],
    acceptance: [...value.acceptance],
    links: value.links.map(mapBacklogLink),
    dueDate: textOf(value.dueDate),
    responsible: mapBacklogResponsible(value.responsible),
    createdBy: actorOf(value.createdBy),
    createdAt: timeOf(value.createdAt),
    updatedAt: timeOf(value.updatedAt),
    closedAt: timeOf(value.closedAt),
    closedBy: actorOf(value.closedBy),
    archived: value.archived,
    archivedAt: timeOf(value.archivedAt),
    blockedSince: timeOf(value.blockedSince),
    revision: value.revision,
    overdue: value.overdue,
  }
}

export function mapBacklogMilestone(value: BacklogMilestone): BacklogMilestoneDto {
  return {
    id: value.id,
    title: value.title,
    goal: value.goal,
    scopeNote: value.scopeNote,
    acceptance: value.acceptance,
    priority: value.priority,
    status: value.status,
    createdBy: actorOf(value.createdBy),
    createdAt: timeOf(value.createdAt),
    updatedAt: timeOf(value.updatedAt),
    archived: value.archived,
    archivedAt: timeOf(value.archivedAt),
    revision: value.revision,
    targetDate: textOf(value.targetDate),
    total: value.total,
    done: value.done,
    overdue: value.overdue,
    daysLeft: value.daysLeft ?? null,
  }
}

export function mapBacklogSettings(value: BacklogSettings): BacklogSettingsDto {
  return {
    dueSoonDays: value.dueSoonDays,
    defaultDefinitionOfDone: value.defaultDefinitionOfDone,
    revision: value.revision,
    updatedAt: timeOf(value.updatedAt),
  }
}

export function mapBacklogEvent(value: BacklogEvent): BacklogEventDto {
  return {
    ts: timeOf(value.ts),
    actor: actorOf(value.actor),
    action: value.action,
    target: refOf(value.target),
    before: value.before ?? null,
    after: value.after ?? null,
    reason: textOf(value.reason),
  }
}

export function mapBacklogItemDetail(value: BacklogItemDetail): BacklogItemDetailDto {
  return {
    item: mapBacklogItem(requireMessage(value.item, "item")),
    viaState: textOf(value.viaState),
    orphaned: value.orphaned,
  }
}

export function mapBacklogReferenceMatch(value: BacklogReferenceMatch): BacklogReferenceMatchDto {
  return { item: mapBacklogItem(requireMessage(value.item, "item")), role: value.role }
}

function mapBacklogCheckFinding(value: BacklogCheckFinding): BacklogCheckFindingDto {
  return { code: value.code, path: value.path, message: value.message }
}

export function mapBacklogCheckReport(value: BacklogCheckReport): BacklogCheckReportDto {
  return {
    ok: value.ok,
    findings: value.findings.map(mapBacklogCheckFinding),
    hints: value.hints.map(mapBacklogCheckFinding),
  }
}

function mapBacklogBriefMilestone(value: BacklogBriefMilestone): BacklogBriefMilestoneDto {
  return {
    id: value.id,
    title: value.title,
    targetDate: textOf(value.targetDate),
    done: value.done,
    total: value.total,
    daysLeft: value.daysLeft ?? null,
    overdue: value.overdue,
  }
}

function mapBacklogBriefEntry(value: BacklogBriefEntry): BacklogBriefEntryDto {
  return {
    item: mapBacklogItem(requireMessage(value.item, "brief item")),
    reason: textOf(value.reason),
    viaState: textOf(value.viaState),
    detail: textOf(value.detail),
  }
}

function mapBacklogBriefSection(value: BacklogBriefSection | undefined): BacklogBriefSectionDto {
  const section = requireMessage(value, "brief section")
  return { entries: section.entries.map(mapBacklogBriefEntry), more: section.more }
}

export function mapBacklogBrief(value: BacklogBrief): BacklogBriefDto {
  return {
    milestones: value.milestones.map(mapBacklogBriefMilestone),
    mine: mapBacklogBriefSection(value.mine),
    next: mapBacklogBriefSection(value.next),
    attention: mapBacklogBriefSection(value.attention),
    due: mapBacklogBriefSection(value.due),
    orphanCount: value.orphanCount,
    triageCount: value.triageCount,
    overdueCount: value.overdueCount,
  }
}

/** The shared part of every write result: `conflict` text becomes null when there is none. */
function writeFlags(value: { succeeded: boolean; conflict: string }): BacklogWriteFlagsDto {
  return { succeeded: value.succeeded, conflict: value.conflict === "" ? null : value.conflict }
}

export function mapBacklogItemWrite(value: BacklogItemWriteResult): BacklogItemWriteDto {
  return { ...writeFlags(value), item: value.item ? mapBacklogItem(value.item) : null }
}

export function mapBacklogMilestoneWrite(value: BacklogMilestoneWriteResult): BacklogMilestoneWriteDto {
  return { ...writeFlags(value), milestone: value.milestone ? mapBacklogMilestone(value.milestone) : null }
}

export function mapBacklogSettingsWrite(value: BacklogSettingsWriteResult): BacklogSettingsWriteDto {
  return { ...writeFlags(value), settings: value.settings ? mapBacklogSettings(value.settings) : null }
}

export function mapBacklogHandToAgentWrite(value: BacklogHandToAgentWriteResult): BacklogHandToAgentWriteDto {
  return {
    ...writeFlags(value),
    item: value.item ? mapBacklogItem(value.item) : null,
    createdId: textOf(value.createdId),
  }
}

export function mapBacklogClaim(value: BacklogClaimResult): BacklogClaimDto {
  return {
    succeeded: value.succeeded,
    rejection: textOf(value.rejection),
    item: value.item ? mapBacklogItem(value.item) : null,
    owner: mapBacklogResponsible(value.owner),
    tookOverOrphan: value.tookOverOrphan,
  }
}

// ----- CLI input to request -----

/** The message a RPC answers with. An answer without its `result` is a backend fault, reported as such. */
export function requireMessage<T>(value: T | undefined, what: string): T {
  if (value === undefined) {
    throw new CliOperationFailedError(`The backend answered a Backlog call without its ${what}.`)
  }
  return value
}

/** Runs one Backlog RPC and maps its `result` to the DTO. */
export async function backlogResult<T, M>(call: Promise<{ result?: M }>, map: (message: M) => T): Promise<T> {
  const response = await call
  return map(requireMessage(response.result, "result"))
}

/** `null` and `undefined` both mean "not sent" for an optional field. */
const optionalOf = <T>(value: T | null | undefined): T | undefined => value ?? undefined

/** A revision the caller did not read is sent as proto `0`, which the backend reads as none. */
export function backlogRevisionToProto(value: BacklogRevisionInput): number {
  return value ?? 0
}

export function backlogActorToProto(actor: BacklogActorInput): MessageInitShape<typeof BacklogActorSchema> {
  return { kind: actor.kind, id: actor.id, session: optionalOf(actor.session) }
}

function backlogRefToProto(value: BacklogRefInput): MessageInitShape<typeof BacklogRefSchema> {
  return { kind: value.kind, id: value.id }
}

export function backlogResponsibleToProto(value: BacklogResponsibleInput): MessageInitShape<typeof BacklogResponsibleSchema> {
  return {
    kind: value.kind,
    id: value.id,
    via: value.via ? backlogRefToProto(value.via) : undefined,
  }
}

export function backlogRefInputToProto(value: BacklogRefInput | null | undefined): MessageInitShape<typeof BacklogRefSchema> | undefined {
  return value ? backlogRefToProto(value) : undefined
}

/** The owner filter of `ListBacklogItems`: `none` is the proto owner kind `none`, a ref sets both owner fields. */
export function backlogOwnerFilterToProto(owner: BacklogOwnerFilterInput | null | undefined): { ownerKind?: string; ownerId?: string } {
  if (owner === undefined || owner === null) {
    return {}
  }
  return owner === "none" ? { ownerKind: "none" } : { ownerKind: owner.kind, ownerId: owner.id }
}

/** `archive` defaults to `active`, which is what the backend uses for an empty value. */
export function backlogArchiveFilterToProto(archive: BacklogArchiveFilterInput | undefined): string {
  return archive ?? "active"
}

/** Zero asks the backend for its default feed size. */
export function backlogFeedLimitToProto(limit: number | null | undefined): number {
  return limit ?? 0
}

export function backlogItemAcceptanceToProto(acceptance: string[] | undefined): { replaceAcceptance: boolean; acceptance: string[] } {
  return { replaceAcceptance: acceptance !== undefined, acceptance: acceptance ?? [] }
}

export function backlogItemReposToProto(repos: string[] | undefined): { replaceRepos: boolean; repos: string[] } {
  return { replaceRepos: repos !== undefined, repos: repos ?? [] }
}

/** `severity`: a string sets it, null removes it (`unsetSeverity`), undefined leaves it alone. */
export function backlogSeverityToProto(severity: string | null | undefined): { severity?: string; unsetSeverity: boolean } {
  if (severity === null) {
    return { severity: undefined, unsetSeverity: true }
  }
  return { severity: optionalOf(severity), unsetSeverity: false }
}

/** A date field of an update: a string sets it, null removes it (the `unset*` flag), undefined leaves it alone. */
export function backlogDueDateToProto(dueDate: string | null | undefined): { dueDate?: string; unsetDueDate: boolean } {
  if (dueDate === null) {
    return { dueDate: undefined, unsetDueDate: true }
  }
  return { dueDate: optionalOf(dueDate), unsetDueDate: false }
}

export function backlogTargetDateToProto(targetDate: string | null | undefined): { targetDate?: string; unsetTargetDate: boolean } {
  if (targetDate === null) {
    return { targetDate: undefined, unsetTargetDate: true }
  }
  return { targetDate: optionalOf(targetDate), unsetTargetDate: false }
}
