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
import type { MessageInitShape } from '@bufbuild/protobuf';
import { timestampDate, type Timestamp } from '@bufbuild/protobuf/wkt';
import {
  ScrumActorSchema,
  ScrumRefSchema,
  ScrumResponsibleSchema,
  type ScrumActor,
  type ScrumBrief,
  type ScrumBriefEntry,
  type ScrumBriefSection,
  type ScrumBriefSprint,
  type ScrumCheckFinding,
  type ScrumCheckReport,
  type ScrumClaimResult,
  type ScrumCloseSummary,
  type ScrumEvent,
  type ScrumHandToAgentWriteResult,
  type ScrumInitiative,
  type ScrumInitiativeWriteResult,
  type ScrumItem,
  type ScrumItemDetail,
  type ScrumItemWriteResult,
  type ScrumLinkView,
  type ScrumReferenceMatch,
  type ScrumRef,
  type ScrumResponsible,
  type ScrumSettings,
  type ScrumSettingsWriteResult,
  type ScrumSource,
  type ScrumSprint,
  type ScrumSprintCloseWriteResult,
  type ScrumSprintDetail,
  type ScrumSprintHistoryEntry,
  type ScrumSprintWriteResult,
} from '../generated/grpc/hagicode/project/v1/scrum_pb';
import { CliOperationFailedError } from './errors';

// ----- DTO types (the CLI view) -----

export type ScrumActorKind = 'human' | 'agent';

export type ScrumActorDto = {
  kind: string;
  id: string;
  /** The session an agent declared it works in, or null. */
  session: string | null;
};

export type ScrumRefDto = { kind: string; id: string };

/** The one place responsibility is stored. `via` is set only when an agent holds the item through a session or proposal. */
export type ScrumResponsibleDto = {
  kind: string;
  id: string;
  via: ScrumRefDto | null;
};

/** An entry of `links[]`. `role` is `related`, or `responsible` for the read-only view derived from `responsible.via`. */
export type ScrumLinkDto = {
  kind: string;
  id: string;
  role: string;
  linkedAt: string | null;
  linkedBy: ScrumActorDto | null;
};

export type ScrumSourceDto = {
  kind: string;
  reference: string | null;
};

export type ScrumSprintHistoryEntryDto = {
  sprintId: string;
  number: number;
  outcome: string;
};

export type ScrumItemDto = {
  id: string;
  type: string;
  title: string;
  description: string;
  initiativeId: string | null;
  rank: string;
  status: string;
  closeReason: string | null;
  closeNote: string | null;
  resolution: string | null;
  severity: string | null;
  source: ScrumSourceDto | null;
  foundIn: ScrumRefDto | null;
  repos: string[];
  acceptance: string[];
  links: ScrumLinkDto[];
  sprintHistory: ScrumSprintHistoryEntryDto[];
  sprintId: string | null;
  /** True when the item joined an active sprint after it started. */
  planned: boolean;
  /** The derived "上轮未完成" marker (goal.md section 4): open, in no sprint, last sprint outcome carried. Read-only. */
  carriedOver: boolean;
  responsible: ScrumResponsibleDto | null;
  createdBy: ScrumActorDto | null;
  createdAt: string | null;
  updatedAt: string | null;
  closedAt: string | null;
  closedBy: ScrumActorDto | null;
  archived: boolean;
  archivedAt: string | null;
  blockedSince: string | null;
  revision: number;
};

export type ScrumInitiativeDto = {
  id: string;
  title: string;
  goal: string;
  scopeNote: string;
  acceptance: string;
  priority: string;
  status: string;
  createdBy: ScrumActorDto | null;
  createdAt: string | null;
  updatedAt: string | null;
  archived: boolean;
  archivedAt: string | null;
  revision: number;
};

/** Dates are `yyyy-MM-dd`, inclusive. */
export type ScrumSprintDto = {
  id: string;
  number: number;
  goal: string;
  start: string;
  end: string;
  status: string;
  wipLimit: number | null;
  committed: string[];
  reportPath: string | null;
  startedAt: string | null;
  closedAt: string | null;
  archived: boolean;
  archivedAt: string | null;
  revision: number;
};

/** Disjoint buckets: done + closedOther + notDone + carried = total. closedOther excludes the won't-do items (see mapScrumCloseSummary). */
export type ScrumCloseSummaryDto = {
  total: number;
  done: number;
  closedOther: number;
  notDone: number;
  carried: number;
  offPlan: number;
  carriedIntoSprintNumber: number | null;
};

export type ScrumSprintDetailDto = {
  sprint: ScrumSprintDto;
  done: number;
  total: number;
  offPlan: number;
  inProgress: number;
  wipExceeded: boolean;
  overdue: boolean;
  daysLeft: number;
  items: ScrumItemDto[];
  /** The close summary of a closed sprint (its settled buckets); null while the sprint is open. */
  closeSummary: ScrumCloseSummaryDto | null;
  /** The report text of a closed sprint; null for an open sprint or when the report file is missing. */
  reportMarkdown: string | null;
};

export type ScrumSettingsDto = {
  sprintLengthDays: number;
  defaultDefinitionOfDone: string;
  revision: number;
  updatedAt: string | null;
};

export type ScrumEventDto = {
  ts: string | null;
  actor: ScrumActorDto | null;
  action: string;
  target: ScrumRefDto | null;
  /** The before and after values, as the JSON the event stored. Null when the event carries none. */
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
};

/** `viaState` is `alive`, `ended`, `missing` or `unknown`, and null when the item has no via. */
export type ScrumItemDetailDto = {
  item: ScrumItemDto;
  viaState: string | null;
  orphaned: boolean;
};

export type ScrumReferenceMatchDto = {
  item: ScrumItemDto;
  role: string;
};

export type ScrumCheckFindingDto = {
  code: string;
  path: string;
  message: string;
};

export type ScrumCheckReportDto = {
  ok: boolean;
  findings: ScrumCheckFindingDto[];
  hints: ScrumCheckFindingDto[];
};

export type ScrumBriefSprintDto = {
  id: string;
  number: number;
  goal: string;
  start: string;
  end: string;
  done: number;
  total: number;
};

export type ScrumBriefEntryDto = {
  item: ScrumItemDto;
  reason: string | null;
  viaState: string | null;
  /** For a blocked attention entry: the reason of the latest event that blocked it. Null when there is none. */
  detail: string | null;
};

export type ScrumBriefSectionDto = {
  entries: ScrumBriefEntryDto[];
  /** Items beyond the section limit, counted but not listed. */
  more: number;
};

/** The brief an agent reads before it starts. `sprint` is null when there is no active sprint. */
export type ScrumBriefDto = {
  sprint: ScrumBriefSprintDto | null;
  mine: ScrumBriefSectionDto;
  next: ScrumBriefSectionDto;
  attention: ScrumBriefSectionDto;
  orphanCount: number;
  /** Active bugs in draft: the owner's triage queue. The brief text shows it only when it is above zero. */
  triageCount: number;
};

/**
 * The outcome of a write. `conflict` is null on success; otherwise it is `revision-required`, `stale` or `missing`, and
 * `item`, `initiative`, `sprint` or `settings` is the latest stored object.
 */
export type ScrumWriteFlagsDto = {
  succeeded: boolean;
  conflict: string | null;
};

export type ScrumItemWriteDto = ScrumWriteFlagsDto & { item: ScrumItemDto | null };
export type ScrumInitiativeWriteDto = ScrumWriteFlagsDto & { initiative: ScrumInitiativeDto | null };
export type ScrumSprintWriteDto = ScrumWriteFlagsDto & { sprint: ScrumSprintDto | null };
export type ScrumSprintCloseWriteDto = ScrumSprintWriteDto & { summary: ScrumCloseSummaryDto | null };
export type ScrumSettingsWriteDto = ScrumWriteFlagsDto & { settings: ScrumSettingsDto | null };
export type ScrumHandToAgentWriteDto = ScrumItemWriteDto & {
  /** The id of the proposal or session the backend created for the item. */
  createdId: string | null;
};

/**
 * A claim. `rejection` is `archived`, `closed` or `owned` when the claim is refused; `owner` names the party that holds the
 * item in that case. `tookOverOrphan` is true when the claim replaced a lost owner.
 */
export type ScrumClaimDto = {
  succeeded: boolean;
  rejection: string | null;
  item: ScrumItemDto | null;
  owner: ScrumResponsibleDto | null;
  tookOverOrphan: boolean;
};

// ----- Input types (the CLI view of a request) -----

/** The caller. The backend records it as declared; `session` is set when an agent works inside a session. */
export type ScrumActorInput = {
  kind: ScrumActorKind;
  id: string;
  session?: string | null;
};

export type ScrumRefInput = { kind: string; id: string };

export type ScrumResponsibleInput = {
  kind: ScrumActorKind;
  id: string;
  /** Only an agent may carry a via, and only a session or a proposal. */
  via?: ScrumRefInput | null;
};

/** The revision the caller read. `null` sends none, which the backend treats as an unconditional write. */
export type ScrumRevisionInput = number | null;

export type ScrumArchiveFilterInput = 'active' | 'archived' | 'all';

/** `'none'` selects items with no responsible party; a ref selects the items that party holds. */
export type ScrumOwnerFilterInput = 'none' | ScrumRefInput;

export type ScrumItemListInput = {
  initiativeId?: string | null;
  status?: string | null;
  owner?: ScrumOwnerFilterInput | null;
  /** Defaults to `active`. */
  archive?: ScrumArchiveFilterInput;
};

export type ScrumFeedInput = {
  who: 'all' | 'agent' | 'me';
  /** Required when `who` is `me`. */
  actor?: ScrumActorInput | null;
  targetKind?: string | null;
  targetId?: string | null;
  /** Null or zero means the backend default (50); the maximum is 500. */
  limit?: number | null;
};

export type CreateScrumInitiativeInput = {
  actor: ScrumActorInput;
  title: string;
  goal: string;
  scopeNote: string;
  acceptance: string;
  priority: string;
  reason?: string | null;
};

export type UpdateScrumInitiativeInput = {
  actor: ScrumActorInput;
  initiativeId: string;
  expectedRevision: ScrumRevisionInput;
  /** A field left out is kept; a field given replaces the stored value. */
  title?: string;
  goal?: string;
  scopeNote?: string;
  acceptance?: string;
  priority?: string;
  reason?: string | null;
};

export type SetScrumInitiativeStatusInput = {
  actor: ScrumActorInput;
  initiativeId: string;
  expectedRevision: ScrumRevisionInput;
  status: string;
  reason?: string | null;
};

/** Used by archive and unarchive of an initiative. */
export type ScrumInitiativeArchiveInput = {
  actor: ScrumActorInput;
  initiativeId: string;
  expectedRevision: ScrumRevisionInput;
  reason?: string | null;
};

export type CreateScrumItemInput = {
  actor: ScrumActorInput;
  type: string;
  title: string;
  description: string;
  initiativeId?: string | null;
  status?: string | null;
  repos: string[];
  acceptance: string[];
  severity?: string | null;
  sourceKind?: string | null;
  sourceReference?: string | null;
  foundIn?: ScrumRefInput | null;
  reason?: string | null;
};

export type UpdateScrumItemInput = {
  actor: ScrumActorInput;
  itemId: string;
  expectedRevision: ScrumRevisionInput;
  title?: string;
  description?: string;
  /** Given (even empty) replaces the stored list; left out keeps it. */
  acceptance?: string[];
  /** Given (even empty) replaces the stored list; left out keeps it. */
  repos?: string[];
  /** A string sets the severity; null removes it; left out keeps it. */
  severity?: string | null;
  /** Moves the item into this initiative (B8). Left out keeps it. */
  initiativeId?: string;
  /** Clears the initiative, so the item goes to "unassigned initiative". Used with no `initiativeId`. */
  unsetInitiative?: boolean;
  reason?: string | null;
};

export type RankScrumItemInput = {
  actor: ScrumActorInput;
  itemId: string;
  expectedRevision: ScrumRevisionInput;
  /** Exactly one of `top` and `beforeItemId`. */
  top: boolean;
  beforeItemId?: string | null;
  reason?: string | null;
};

export type SetScrumItemStatusInput = {
  actor: ScrumActorInput;
  itemId: string;
  expectedRevision: ScrumRevisionInput;
  status: string;
  reason?: string | null;
};

export type AssignScrumItemInput = {
  actor: ScrumActorInput;
  itemId: string;
  expectedRevision: ScrumRevisionInput;
  /** Null clears the responsible party. */
  responsible: ScrumResponsibleInput | null;
  reason?: string | null;
};

/** A claim carries no revision: the backend makes it atomic and refuses it when another party holds the item. */
export type ClaimScrumItemInput = {
  actor: ScrumActorInput;
  itemId: string;
};

export type CloseScrumItemInput = {
  actor: ScrumActorInput;
  itemId: string;
  expectedRevision: ScrumRevisionInput;
  outcome: string;
  note?: string | null;
  /** Why the item is closed, as written. Null or absent: the feed shows the note as the reason when provided. */
  reason?: string | null;
};

export type ReopenScrumItemInput = {
  actor: ScrumActorInput;
  itemId: string;
  expectedRevision: ScrumRevisionInput;
  targetStatus?: string | null;
  reason?: string | null;
};

/** Used by archive and unarchive of an item. */
export type ScrumItemArchiveInput = {
  actor: ScrumActorInput;
  itemId: string;
  expectedRevision: ScrumRevisionInput;
  reason?: string | null;
};

/** Used by link and unlink of an item. */
export type ScrumItemLinkInput = {
  actor: ScrumActorInput;
  itemId: string;
  expectedRevision: ScrumRevisionInput;
  kind: string;
  id: string;
  reason?: string | null;
};

/** Adopts a proposal the item system does not know yet. The call carries no revision. */
export type AdoptScrumProposalInput = {
  actor: ScrumActorInput;
  proposalId: string;
  initiativeId?: string | null;
  reason?: string | null;
};

export type HandScrumItemToAgentInput = {
  actor: ScrumActorInput;
  itemId: string;
  expectedRevision: ScrumRevisionInput;
  /** `proposal` or `session`: what the backend creates for the agent. */
  target: 'proposal' | 'session';
  projectId: string;
  reason?: string | null;
};

export type PlanScrumSprintInput = {
  actor: ScrumActorInput;
  goal?: string | null;
  start?: string | null;
  end?: string | null;
  reason?: string | null;
};

export type UpdateScrumSprintInput = {
  actor: ScrumActorInput;
  sprintId: string;
  expectedRevision: ScrumRevisionInput;
  goal?: string;
  start?: string;
  end?: string;
  /** A number sets the WIP limit; null removes it; left out keeps it. */
  wipLimit?: number | null;
  reason?: string | null;
};

/** Used by add and unplan of a sprint item. */
export type ScrumSprintItemInput = {
  actor: ScrumActorInput;
  sprintId: string;
  itemId: string;
  expectedRevision: ScrumRevisionInput;
  reason?: string | null;
};

export type StartScrumSprintInput = {
  actor: ScrumActorInput;
  sprintId: string;
  expectedRevision: ScrumRevisionInput;
  start?: string | null;
  end?: string | null;
  goal?: string | null;
  reason?: string | null;
};

/** Used by close, archive and unarchive of a sprint. */
export type ScrumSprintLifecycleInput = {
  actor: ScrumActorInput;
  sprintId: string;
  expectedRevision: ScrumRevisionInput;
  reason?: string | null;
};

export type UpdateScrumSettingsInput = {
  actor: ScrumActorInput;
  expectedRevision: ScrumRevisionInput;
  sprintLengthDays?: number;
  defaultDefinitionOfDone?: string;
  reason?: string | null;
};

// ----- Proto to DTO -----

const timeOf = (value: Timestamp | undefined): string | null => (value ? timestampDate(value).toISOString() : null);

const textOf = (value: string | undefined): string | null => value ?? null;

const refOf = (value: ScrumRef | undefined): ScrumRefDto | null => (value ? { kind: value.kind, id: value.id } : null);

export function mapScrumActor(value: ScrumActor): ScrumActorDto {
  return { kind: value.kind, id: value.id, session: textOf(value.session) };
}

const actorOf = (value: ScrumActor | undefined): ScrumActorDto | null => (value ? mapScrumActor(value) : null);

export function mapScrumResponsible(value: ScrumResponsible | undefined): ScrumResponsibleDto | null {
  return value ? { kind: value.kind, id: value.id, via: refOf(value.via) } : null;
}

export function mapScrumLink(value: ScrumLinkView): ScrumLinkDto {
  return {
    kind: value.kind,
    id: value.id,
    role: value.role,
    linkedAt: timeOf(value.linkedAt),
    linkedBy: actorOf(value.linkedBy),
  };
}

function mapScrumSource(value: ScrumSource | undefined): ScrumSourceDto | null {
  return value ? { kind: value.kind, reference: textOf(value.reference) } : null;
}

export function mapScrumSprintHistoryEntry(value: ScrumSprintHistoryEntry): ScrumSprintHistoryEntryDto {
  return { sprintId: value.sprintId, number: value.number, outcome: value.outcome };
}

export function mapScrumItem(value: ScrumItem): ScrumItemDto {
  return {
    id: value.id,
    type: value.type,
    title: value.title,
    description: value.description,
    initiativeId: textOf(value.initiativeId),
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
    sprintHistory: value.sprintHistory.map(mapScrumSprintHistoryEntry),
    sprintId: textOf(value.sprintId),
    planned: value.planned,
    carriedOver: value.carriedOver,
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
  };
}

export function mapScrumInitiative(value: ScrumInitiative): ScrumInitiativeDto {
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
  };
}

export function mapScrumSprint(value: ScrumSprint): ScrumSprintDto {
  return {
    id: value.id,
    number: value.number,
    goal: value.goal,
    start: value.start,
    end: value.end,
    status: value.status,
    wipLimit: value.wipLimit ?? null,
    committed: [...value.committed],
    reportPath: textOf(value.reportPath),
    startedAt: timeOf(value.startedAt),
    closedAt: timeOf(value.closedAt),
    archived: value.archived,
    archivedAt: timeOf(value.archivedAt),
    revision: value.revision,
  };
}

export function mapScrumCloseSummary(value: ScrumCloseSummary | undefined): ScrumCloseSummaryDto | null {
  if (!value) {
    return null;
  }
  return {
    total: value.total,
    done: value.done,
    // The backend's closedOther includes the won't-do items (its report prints closedOther - notDone), so the CLI reports the
    // disjoint bucket: done + closedOther + notDone + carried = total. Clamped so a malformed count cannot go negative.
    closedOther: Math.max(0, value.closedOther - value.notDone),
    notDone: value.notDone,
    carried: value.carried,
    offPlan: value.offPlan,
    carriedIntoSprintNumber: value.carriedIntoSprintNumber ?? null,
  };
}

export function mapScrumSprintDetail(value: ScrumSprintDetail): ScrumSprintDetailDto {
  return {
    sprint: mapScrumSprint(requireMessage(value.sprint, 'sprint')),
    done: value.done,
    total: value.total,
    offPlan: value.offPlan,
    inProgress: value.inProgress,
    wipExceeded: value.wipExceeded,
    overdue: value.overdue,
    daysLeft: value.daysLeft,
    items: value.items.map(mapScrumItem),
    closeSummary: mapScrumCloseSummary(value.summary),
    reportMarkdown: textOf(value.reportMarkdown),
  };
}

export function mapScrumSettings(value: ScrumSettings): ScrumSettingsDto {
  return {
    sprintLengthDays: value.sprintLengthDays,
    defaultDefinitionOfDone: value.defaultDefinitionOfDone,
    revision: value.revision,
    updatedAt: timeOf(value.updatedAt),
  };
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
  };
}

export function mapScrumItemDetail(value: ScrumItemDetail): ScrumItemDetailDto {
  return {
    item: mapScrumItem(requireMessage(value.item, 'item')),
    viaState: textOf(value.viaState),
    orphaned: value.orphaned,
  };
}

export function mapScrumReferenceMatch(value: ScrumReferenceMatch): ScrumReferenceMatchDto {
  return { item: mapScrumItem(requireMessage(value.item, 'item')), role: value.role };
}

function mapScrumCheckFinding(value: ScrumCheckFinding): ScrumCheckFindingDto {
  return { code: value.code, path: value.path, message: value.message };
}

export function mapScrumCheckReport(value: ScrumCheckReport): ScrumCheckReportDto {
  return {
    ok: value.ok,
    findings: value.findings.map(mapScrumCheckFinding),
    hints: value.hints.map(mapScrumCheckFinding),
  };
}

function mapScrumBriefSprint(value: ScrumBriefSprint): ScrumBriefSprintDto {
  return {
    id: value.id,
    number: value.number,
    goal: value.goal,
    start: value.start,
    end: value.end,
    done: value.done,
    total: value.total,
  };
}

function mapScrumBriefEntry(value: ScrumBriefEntry): ScrumBriefEntryDto {
  return {
    item: mapScrumItem(requireMessage(value.item, 'brief item')),
    reason: textOf(value.reason),
    viaState: textOf(value.viaState),
    detail: textOf(value.detail),
  };
}

function mapScrumBriefSection(value: ScrumBriefSection | undefined): ScrumBriefSectionDto {
  const section = requireMessage(value, 'brief section');
  return { entries: section.entries.map(mapScrumBriefEntry), more: section.more };
}

export function mapScrumBrief(value: ScrumBrief): ScrumBriefDto {
  return {
    sprint: value.sprint ? mapScrumBriefSprint(value.sprint) : null,
    mine: mapScrumBriefSection(value.mine),
    next: mapScrumBriefSection(value.next),
    attention: mapScrumBriefSection(value.attention),
    orphanCount: value.orphanCount,
    triageCount: value.triageCount,
  };
}

/** The shared part of every write result: `conflict` text becomes null when there is none. */
function writeFlags(value: { succeeded: boolean; conflict: string }): ScrumWriteFlagsDto {
  return { succeeded: value.succeeded, conflict: value.conflict === '' ? null : value.conflict };
}

export function mapScrumItemWrite(value: ScrumItemWriteResult): ScrumItemWriteDto {
  return { ...writeFlags(value), item: value.item ? mapScrumItem(value.item) : null };
}

export function mapScrumInitiativeWrite(value: ScrumInitiativeWriteResult): ScrumInitiativeWriteDto {
  return { ...writeFlags(value), initiative: value.initiative ? mapScrumInitiative(value.initiative) : null };
}

export function mapScrumSprintWrite(value: ScrumSprintWriteResult): ScrumSprintWriteDto {
  return { ...writeFlags(value), sprint: value.sprint ? mapScrumSprint(value.sprint) : null };
}

export function mapScrumSprintCloseWrite(value: ScrumSprintCloseWriteResult): ScrumSprintCloseWriteDto {
  return {
    ...writeFlags(value),
    sprint: value.sprint ? mapScrumSprint(value.sprint) : null,
    summary: mapScrumCloseSummary(value.summary),
  };
}

export function mapScrumSettingsWrite(value: ScrumSettingsWriteResult): ScrumSettingsWriteDto {
  return { ...writeFlags(value), settings: value.settings ? mapScrumSettings(value.settings) : null };
}

export function mapScrumHandToAgentWrite(value: ScrumHandToAgentWriteResult): ScrumHandToAgentWriteDto {
  return {
    ...writeFlags(value),
    item: value.item ? mapScrumItem(value.item) : null,
    createdId: textOf(value.createdId),
  };
}

export function mapScrumClaim(value: ScrumClaimResult): ScrumClaimDto {
  return {
    succeeded: value.succeeded,
    rejection: textOf(value.rejection),
    item: value.item ? mapScrumItem(value.item) : null,
    owner: mapScrumResponsible(value.owner),
    tookOverOrphan: value.tookOverOrphan,
  };
}

// ----- CLI input to request -----

/** The message a RPC answers with. An answer without its `result` is a backend fault, reported as such. */
export function requireMessage<T>(value: T | undefined, what: string): T {
  if (value === undefined) {
    throw new CliOperationFailedError(`The backend answered a Scrum call without its ${what}.`);
  }
  return value;
}

/** Runs one Scrum RPC and maps its `result` to the DTO. */
export async function scrumResult<T, M>(call: Promise<{ result?: M }>, map: (message: M) => T): Promise<T> {
  const response = await call;
  return map(requireMessage(response.result, 'result'));
}

/** `null` and `undefined` both mean "not sent" for an optional field. */
const optionalOf = <T>(value: T | null | undefined): T | undefined => value ?? undefined;

/** A revision the caller did not read is sent as proto `0`, which the backend reads as none. */
export function scrumRevisionToProto(value: ScrumRevisionInput): number {
  return value ?? 0;
}

export function scrumActorToProto(actor: ScrumActorInput): MessageInitShape<typeof ScrumActorSchema> {
  return { kind: actor.kind, id: actor.id, session: optionalOf(actor.session) };
}

function scrumRefToProto(value: ScrumRefInput): MessageInitShape<typeof ScrumRefSchema> {
  return { kind: value.kind, id: value.id };
}

export function scrumResponsibleToProto(value: ScrumResponsibleInput): MessageInitShape<typeof ScrumResponsibleSchema> {
  return {
    kind: value.kind,
    id: value.id,
    via: value.via ? scrumRefToProto(value.via) : undefined,
  };
}

export function scrumRefInputToProto(value: ScrumRefInput | null | undefined): MessageInitShape<typeof ScrumRefSchema> | undefined {
  return value ? scrumRefToProto(value) : undefined;
}

/** The owner filter of `ListScrumItems`: `none` is the proto owner kind `none`, a ref sets both owner fields. */
export function scrumOwnerFilterToProto(owner: ScrumOwnerFilterInput | null | undefined): { ownerKind?: string; ownerId?: string } {
  if (owner === undefined || owner === null) {
    return {};
  }
  return owner === 'none' ? { ownerKind: 'none' } : { ownerKind: owner.kind, ownerId: owner.id };
}

/** `archive` defaults to `active`, which is what the backend uses for an empty value. */
export function scrumArchiveFilterToProto(archive: ScrumArchiveFilterInput | undefined): string {
  return archive ?? 'active';
}

/** Zero asks the backend for its default feed size. */
export function scrumFeedLimitToProto(limit: number | null | undefined): number {
  return limit ?? 0;
}

export function scrumItemAcceptanceToProto(acceptance: string[] | undefined): { replaceAcceptance: boolean; acceptance: string[] } {
  return { replaceAcceptance: acceptance !== undefined, acceptance: acceptance ?? [] };
}

export function scrumItemReposToProto(repos: string[] | undefined): { replaceRepos: boolean; repos: string[] } {
  return { replaceRepos: repos !== undefined, repos: repos ?? [] };
}

/** `severity`: a string sets it, null removes it (`unsetSeverity`), undefined leaves it alone. */
export function scrumSeverityToProto(severity: string | null | undefined): { severity?: string; unsetSeverity: boolean } {
  if (severity === null) {
    return { severity: undefined, unsetSeverity: true };
  }
  return { severity: optionalOf(severity), unsetSeverity: false };
}

/** `wipLimit`: a number sets it, null removes it (`unsetWipLimit`), undefined leaves it alone. */
export function scrumWipLimitToProto(wipLimit: number | null | undefined): { wipLimit?: number; unsetWipLimit: boolean } {
  if (wipLimit === null) {
    return { wipLimit: undefined, unsetWipLimit: true };
  }
  return { wipLimit: optionalOf(wipLimit), unsetWipLimit: false };
}
