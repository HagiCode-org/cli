/**
 * The Scrum part of the CLI facade: the DTO types the CLI works with, the mapping from the backend's
 * `hagicode.project.v1.ScrumService` messages to those DTOs, and the mapping from CLI inputs to request messages.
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
  ScrumActorSchema,
  ScrumRefSchema,
  ScrumResponsibleSchema,
  type ScrumActor,
  type ScrumBrief,
  type ScrumBriefEntry,
  type ScrumBriefSection,
  type ScrumBriefMilestone,
  type ScrumCheckFinding,
  type ScrumCheckReport,
  type ScrumClaimResult,
  type ScrumEvent,
  type ScrumHandToAgentWriteResult,
  type ScrumItem,
  type ScrumItemDetail,
  type ScrumItemWriteResult,
  type ScrumLinkView,
  type ScrumMilestone,
  type ScrumMilestoneWriteResult,
  type ScrumReferenceMatch,
  type ScrumRef,
  type ScrumResponsible,
  type ScrumSettings,
  type ScrumSettingsWriteResult,
  type ScrumSource,
} from "../generated/grpc/hagicode/project/v1/scrum_pb"
import { CliOperationFailedError } from "./errors"

// ----- DTO types (the CLI view) -----

export type ScrumActorKind = "human" | "agent"

export type ScrumActorDto = {
  kind: string
  id: string
  /** The session an agent declared it works in, or null. */
  session: string | null
}

export type ScrumRefDto = { kind: string; id: string }

/** The one place responsibility is stored. `via` is set only when an agent holds the item through a session or proposal. */
export type ScrumResponsibleDto = {
  kind: string
  id: string
  via: ScrumRefDto | null
}

/** An entry of `links[]`. `role` is `related`, or `responsible` for the read-only view derived from `responsible.via`. */
export type ScrumLinkDto = {
  kind: string
  id: string
  role: string
  linkedAt: string | null
  linkedBy: ScrumActorDto | null
}

export type ScrumSourceDto = {
  kind: string
  reference: string | null
}

export type ScrumItemDto = {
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
  source: ScrumSourceDto | null
  foundIn: ScrumRefDto | null
  repos: string[]
  acceptance: string[]
  links: ScrumLinkDto[]
  /** `yyyy-MM-dd`, or null when the item has no due date. */
  dueDate: string | null
  responsible: ScrumResponsibleDto | null
  createdBy: ScrumActorDto | null
  createdAt: string | null
  updatedAt: string | null
  closedAt: string | null
  closedBy: ScrumActorDto | null
  archived: boolean
  archivedAt: string | null
  blockedSince: string | null
  revision: number
  /** Derived by the backend: the item is open, has a due date, and the date is before today. */
  overdue: boolean
}

export type ScrumMilestoneDto = {
  id: string
  title: string
  goal: string
  scopeNote: string
  acceptance: string
  priority: string
  status: string
  createdBy: ScrumActorDto | null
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

export type ScrumSettingsDto = {
  /** An open item is "due soon" when its due date is within this many days from today. */
  dueSoonDays: number
  defaultDefinitionOfDone: string
  revision: number
  updatedAt: string | null
}

export type ScrumEventDto = {
  ts: string | null
  actor: ScrumActorDto | null
  action: string
  target: ScrumRefDto | null
  /** The before and after values, as the JSON the event stored. Null when the event carries none. */
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  reason: string | null
}

/** `viaState` is `alive`, `ended`, `missing` or `unknown`, and null when the item has no via. */
export type ScrumItemDetailDto = {
  item: ScrumItemDto
  viaState: string | null
  orphaned: boolean
}

export type ScrumReferenceMatchDto = {
  item: ScrumItemDto
  role: string
}

export type ScrumCheckFindingDto = {
  code: string
  path: string
  message: string
}

export type ScrumCheckReportDto = {
  ok: boolean
  findings: ScrumCheckFindingDto[]
  hints: ScrumCheckFindingDto[]
}

export type ScrumBriefMilestoneDto = {
  id: string
  title: string
  targetDate: string | null
  done: number
  total: number
  daysLeft: number | null
  overdue: boolean
}

export type ScrumBriefEntryDto = {
  item: ScrumItemDto
  reason: string | null
  viaState: string | null
  /** For a blocked attention entry: the reason of the latest event that blocked it. Null when there is none. */
  detail: string | null
}

export type ScrumBriefSectionDto = {
  entries: ScrumBriefEntryDto[]
  /** Items beyond the section limit, counted but not listed. */
  more: number
}

/** The brief an agent reads before it starts. `milestones` lists the active milestones, nearest target date first. */
export type ScrumBriefDto = {
  milestones: ScrumBriefMilestoneDto[]
  mine: ScrumBriefSectionDto
  next: ScrumBriefSectionDto
  attention: ScrumBriefSectionDto
  /** Open items that are overdue or due within the due-soon window, earliest due date first. */
  due: ScrumBriefSectionDto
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
export type ScrumWriteFlagsDto = {
  succeeded: boolean
  conflict: string | null
}

export type ScrumItemWriteDto = ScrumWriteFlagsDto & { item: ScrumItemDto | null }
export type ScrumMilestoneWriteDto = ScrumWriteFlagsDto & { milestone: ScrumMilestoneDto | null }
export type ScrumSettingsWriteDto = ScrumWriteFlagsDto & { settings: ScrumSettingsDto | null }
export type ScrumHandToAgentWriteDto = ScrumItemWriteDto & {
  /** The id of the proposal or session the backend created for the item. */
  createdId: string | null
}

/**
 * A claim. `rejection` is `archived`, `closed` or `owned` when the claim is refused; `owner` names the party that holds the
 * item in that case. `tookOverOrphan` is true when the claim replaced a lost owner.
 */
export type ScrumClaimDto = {
  succeeded: boolean
  rejection: string | null
  item: ScrumItemDto | null
  owner: ScrumResponsibleDto | null
  tookOverOrphan: boolean
}

// ----- Input types (the CLI view of a request) -----

/** The caller. The backend records it as declared; `session` is set when an agent works inside a session. */
export type ScrumActorInput = {
  kind: ScrumActorKind
  id: string
  session?: string | null
}

export type ScrumRefInput = { kind: string; id: string }

export type ScrumResponsibleInput = {
  kind: ScrumActorKind
  id: string
  /** Only an agent may carry a via, and only a session or a proposal. */
  via?: ScrumRefInput | null
}

/** The revision the caller read. `null` sends none, which the backend treats as an unconditional write. */
export type ScrumRevisionInput = number | null

export type ScrumArchiveFilterInput = "active" | "archived" | "all"

/** `'none'` selects items with no responsible party; a ref selects the items that party holds. */
export type ScrumOwnerFilterInput = "none" | ScrumRefInput

export type ScrumItemListInput = {
  milestoneId?: string | null
  status?: string | null
  owner?: ScrumOwnerFilterInput | null
  /** Defaults to `active`. */
  archive?: ScrumArchiveFilterInput
  /** Inclusive `yyyy-MM-dd` bounds on the due date. */
  dueFrom?: string | null
  dueTo?: string | null
  /** Only open items whose due date is before today. */
  overdueOnly?: boolean
}

export type ScrumFeedInput = {
  who: "all" | "agent" | "me"
  /** Required when `who` is `me`. */
  actor?: ScrumActorInput | null
  targetKind?: string | null
  targetId?: string | null
  /** Null or zero means the backend default (50); the maximum is 500. */
  limit?: number | null
}

export type CreateScrumMilestoneInput = {
  actor: ScrumActorInput
  title: string
  goal: string
  scopeNote: string
  acceptance: string
  priority: string
  /** `yyyy-MM-dd`. */
  targetDate?: string | null
  reason?: string | null
}

export type UpdateScrumMilestoneInput = {
  actor: ScrumActorInput
  milestoneId: string
  expectedRevision: ScrumRevisionInput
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

export type SetScrumMilestoneStatusInput = {
  actor: ScrumActorInput
  milestoneId: string
  expectedRevision: ScrumRevisionInput
  status: string
  reason?: string | null
}

/** Used by archive and unarchive of a milestone. */
export type ScrumMilestoneArchiveInput = {
  actor: ScrumActorInput
  milestoneId: string
  expectedRevision: ScrumRevisionInput
  reason?: string | null
}

export type CreateScrumItemInput = {
  actor: ScrumActorInput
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
  foundIn?: ScrumRefInput | null
  reason?: string | null
}

export type UpdateScrumItemInput = {
  actor: ScrumActorInput
  itemId: string
  expectedRevision: ScrumRevisionInput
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

export type RankScrumItemInput = {
  actor: ScrumActorInput
  itemId: string
  expectedRevision: ScrumRevisionInput
  /** Exactly one of `top` and `beforeItemId`. */
  top: boolean
  beforeItemId?: string | null
  reason?: string | null
}

export type SetScrumItemStatusInput = {
  actor: ScrumActorInput
  itemId: string
  expectedRevision: ScrumRevisionInput
  status: string
  reason?: string | null
}

export type AssignScrumItemInput = {
  actor: ScrumActorInput
  itemId: string
  expectedRevision: ScrumRevisionInput
  /** Null clears the responsible party. */
  responsible: ScrumResponsibleInput | null
  reason?: string | null
}

/** A claim carries no revision: the backend makes it atomic and refuses it when another party holds the item. */
export type ClaimScrumItemInput = {
  actor: ScrumActorInput
  itemId: string
}

export type CloseScrumItemInput = {
  actor: ScrumActorInput
  itemId: string
  expectedRevision: ScrumRevisionInput
  outcome: string
  note?: string | null
  /** Why the item is closed, as written. Null or absent: the feed shows the note as the reason when provided. */
  reason?: string | null
}

export type ReopenScrumItemInput = {
  actor: ScrumActorInput
  itemId: string
  expectedRevision: ScrumRevisionInput
  targetStatus?: string | null
  reason?: string | null
}

/** Used by archive and unarchive of an item. */
export type ScrumItemArchiveInput = {
  actor: ScrumActorInput
  itemId: string
  expectedRevision: ScrumRevisionInput
  reason?: string | null
}

/** Used by link and unlink of an item. */
export type ScrumItemLinkInput = {
  actor: ScrumActorInput
  itemId: string
  expectedRevision: ScrumRevisionInput
  kind: string
  id: string
  reason?: string | null
}

/** Adopts a proposal the item system does not know yet. The call carries no revision. */
export type AdoptScrumProposalInput = {
  actor: ScrumActorInput
  proposalId: string
  milestoneId?: string | null
  reason?: string | null
}

export type HandScrumItemToAgentInput = {
  actor: ScrumActorInput
  itemId: string
  expectedRevision: ScrumRevisionInput
  /** `proposal` or `session`: what the backend creates for the agent. */
  target: "proposal" | "session"
  projectId: string
  reason?: string | null
}

export type UpdateScrumSettingsInput = {
  actor: ScrumActorInput
  expectedRevision: ScrumRevisionInput
  dueSoonDays?: number
  defaultDefinitionOfDone?: string
  reason?: string | null
}

// ----- Proto to DTO -----

const timeOf = (value: Timestamp | undefined): string | null => (value ? timestampDate(value).toISOString() : null)

const textOf = (value: string | undefined): string | null => value ?? null

const refOf = (value: ScrumRef | undefined): ScrumRefDto | null => (value ? { kind: value.kind, id: value.id } : null)

export function mapScrumActor(value: ScrumActor): ScrumActorDto {
  return { kind: value.kind, id: value.id, session: textOf(value.session) }
}

const actorOf = (value: ScrumActor | undefined): ScrumActorDto | null => (value ? mapScrumActor(value) : null)

export function mapScrumResponsible(value: ScrumResponsible | undefined): ScrumResponsibleDto | null {
  return value ? { kind: value.kind, id: value.id, via: refOf(value.via) } : null
}

export function mapScrumLink(value: ScrumLinkView): ScrumLinkDto {
  return {
    kind: value.kind,
    id: value.id,
    role: value.role,
    linkedAt: timeOf(value.linkedAt),
    linkedBy: actorOf(value.linkedBy),
  }
}

function mapScrumSource(value: ScrumSource | undefined): ScrumSourceDto | null {
  return value ? { kind: value.kind, reference: textOf(value.reference) } : null
}

export function mapScrumItem(value: ScrumItem): ScrumItemDto {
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
    source: mapScrumSource(value.source),
    foundIn: refOf(value.foundIn),
    repos: [...value.repos],
    acceptance: [...value.acceptance],
    links: value.links.map(mapScrumLink),
    dueDate: textOf(value.dueDate),
    responsible: mapScrumResponsible(value.responsible),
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

export function mapScrumMilestone(value: ScrumMilestone): ScrumMilestoneDto {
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

export function mapScrumSettings(value: ScrumSettings): ScrumSettingsDto {
  return {
    dueSoonDays: value.dueSoonDays,
    defaultDefinitionOfDone: value.defaultDefinitionOfDone,
    revision: value.revision,
    updatedAt: timeOf(value.updatedAt),
  }
}

export function mapScrumEvent(value: ScrumEvent): ScrumEventDto {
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

export function mapScrumItemDetail(value: ScrumItemDetail): ScrumItemDetailDto {
  return {
    item: mapScrumItem(requireMessage(value.item, "item")),
    viaState: textOf(value.viaState),
    orphaned: value.orphaned,
  }
}

export function mapScrumReferenceMatch(value: ScrumReferenceMatch): ScrumReferenceMatchDto {
  return { item: mapScrumItem(requireMessage(value.item, "item")), role: value.role }
}

function mapScrumCheckFinding(value: ScrumCheckFinding): ScrumCheckFindingDto {
  return { code: value.code, path: value.path, message: value.message }
}

export function mapScrumCheckReport(value: ScrumCheckReport): ScrumCheckReportDto {
  return {
    ok: value.ok,
    findings: value.findings.map(mapScrumCheckFinding),
    hints: value.hints.map(mapScrumCheckFinding),
  }
}

function mapScrumBriefMilestone(value: ScrumBriefMilestone): ScrumBriefMilestoneDto {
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

function mapScrumBriefEntry(value: ScrumBriefEntry): ScrumBriefEntryDto {
  return {
    item: mapScrumItem(requireMessage(value.item, "brief item")),
    reason: textOf(value.reason),
    viaState: textOf(value.viaState),
    detail: textOf(value.detail),
  }
}

function mapScrumBriefSection(value: ScrumBriefSection | undefined): ScrumBriefSectionDto {
  const section = requireMessage(value, "brief section")
  return { entries: section.entries.map(mapScrumBriefEntry), more: section.more }
}

export function mapScrumBrief(value: ScrumBrief): ScrumBriefDto {
  return {
    milestones: value.milestones.map(mapScrumBriefMilestone),
    mine: mapScrumBriefSection(value.mine),
    next: mapScrumBriefSection(value.next),
    attention: mapScrumBriefSection(value.attention),
    due: mapScrumBriefSection(value.due),
    orphanCount: value.orphanCount,
    triageCount: value.triageCount,
    overdueCount: value.overdueCount,
  }
}

/** The shared part of every write result: `conflict` text becomes null when there is none. */
function writeFlags(value: { succeeded: boolean; conflict: string }): ScrumWriteFlagsDto {
  return { succeeded: value.succeeded, conflict: value.conflict === "" ? null : value.conflict }
}

export function mapScrumItemWrite(value: ScrumItemWriteResult): ScrumItemWriteDto {
  return { ...writeFlags(value), item: value.item ? mapScrumItem(value.item) : null }
}

export function mapScrumMilestoneWrite(value: ScrumMilestoneWriteResult): ScrumMilestoneWriteDto {
  return { ...writeFlags(value), milestone: value.milestone ? mapScrumMilestone(value.milestone) : null }
}

export function mapScrumSettingsWrite(value: ScrumSettingsWriteResult): ScrumSettingsWriteDto {
  return { ...writeFlags(value), settings: value.settings ? mapScrumSettings(value.settings) : null }
}

export function mapScrumHandToAgentWrite(value: ScrumHandToAgentWriteResult): ScrumHandToAgentWriteDto {
  return {
    ...writeFlags(value),
    item: value.item ? mapScrumItem(value.item) : null,
    createdId: textOf(value.createdId),
  }
}

export function mapScrumClaim(value: ScrumClaimResult): ScrumClaimDto {
  return {
    succeeded: value.succeeded,
    rejection: textOf(value.rejection),
    item: value.item ? mapScrumItem(value.item) : null,
    owner: mapScrumResponsible(value.owner),
    tookOverOrphan: value.tookOverOrphan,
  }
}

// ----- CLI input to request -----

/** The message a RPC answers with. An answer without its `result` is a backend fault, reported as such. */
export function requireMessage<T>(value: T | undefined, what: string): T {
  if (value === undefined) {
    throw new CliOperationFailedError(`The backend answered a Scrum call without its ${what}.`)
  }
  return value
}

/** Runs one Scrum RPC and maps its `result` to the DTO. */
export async function scrumResult<T, M>(call: Promise<{ result?: M }>, map: (message: M) => T): Promise<T> {
  const response = await call
  return map(requireMessage(response.result, "result"))
}

/** `null` and `undefined` both mean "not sent" for an optional field. */
const optionalOf = <T>(value: T | null | undefined): T | undefined => value ?? undefined

/** A revision the caller did not read is sent as proto `0`, which the backend reads as none. */
export function scrumRevisionToProto(value: ScrumRevisionInput): number {
  return value ?? 0
}

export function scrumActorToProto(actor: ScrumActorInput): MessageInitShape<typeof ScrumActorSchema> {
  return { kind: actor.kind, id: actor.id, session: optionalOf(actor.session) }
}

function scrumRefToProto(value: ScrumRefInput): MessageInitShape<typeof ScrumRefSchema> {
  return { kind: value.kind, id: value.id }
}

export function scrumResponsibleToProto(value: ScrumResponsibleInput): MessageInitShape<typeof ScrumResponsibleSchema> {
  return {
    kind: value.kind,
    id: value.id,
    via: value.via ? scrumRefToProto(value.via) : undefined,
  }
}

export function scrumRefInputToProto(value: ScrumRefInput | null | undefined): MessageInitShape<typeof ScrumRefSchema> | undefined {
  return value ? scrumRefToProto(value) : undefined
}

/** The owner filter of `ListScrumItems`: `none` is the proto owner kind `none`, a ref sets both owner fields. */
export function scrumOwnerFilterToProto(owner: ScrumOwnerFilterInput | null | undefined): { ownerKind?: string; ownerId?: string } {
  if (owner === undefined || owner === null) {
    return {}
  }
  return owner === "none" ? { ownerKind: "none" } : { ownerKind: owner.kind, ownerId: owner.id }
}

/** `archive` defaults to `active`, which is what the backend uses for an empty value. */
export function scrumArchiveFilterToProto(archive: ScrumArchiveFilterInput | undefined): string {
  return archive ?? "active"
}

/** Zero asks the backend for its default feed size. */
export function scrumFeedLimitToProto(limit: number | null | undefined): number {
  return limit ?? 0
}

export function scrumItemAcceptanceToProto(acceptance: string[] | undefined): { replaceAcceptance: boolean; acceptance: string[] } {
  return { replaceAcceptance: acceptance !== undefined, acceptance: acceptance ?? [] }
}

export function scrumItemReposToProto(repos: string[] | undefined): { replaceRepos: boolean; repos: string[] } {
  return { replaceRepos: repos !== undefined, repos: repos ?? [] }
}

/** `severity`: a string sets it, null removes it (`unsetSeverity`), undefined leaves it alone. */
export function scrumSeverityToProto(severity: string | null | undefined): { severity?: string; unsetSeverity: boolean } {
  if (severity === null) {
    return { severity: undefined, unsetSeverity: true }
  }
  return { severity: optionalOf(severity), unsetSeverity: false }
}

/** A date field of an update: a string sets it, null removes it (the `unset*` flag), undefined leaves it alone. */
export function scrumDueDateToProto(dueDate: string | null | undefined): { dueDate?: string; unsetDueDate: boolean } {
  if (dueDate === null) {
    return { dueDate: undefined, unsetDueDate: true }
  }
  return { dueDate: optionalOf(dueDate), unsetDueDate: false }
}

export function scrumTargetDateToProto(targetDate: string | null | undefined): { targetDate?: string; unsetTargetDate: boolean } {
  if (targetDate === null) {
    return { targetDate: undefined, unsetTargetDate: true }
  }
  return { targetDate: optionalOf(targetDate), unsetTargetDate: false }
}
