import type {
  BacklogBriefDto,
  BacklogBriefEntryDto,
  BacklogBriefSectionDto,
  BacklogCheckReportDto,
  BacklogEventDto,
  BacklogItemDetailDto,
  BacklogItemDto,
  BacklogResponsibleDto,
  BacklogMilestoneDto,
} from "../../src/runtime/backlogMapping"

/** A Backlog item in the DTO shape the facade returns; every field is set so tests cannot pass by accident. */
export function createBacklogItem(id: string, overrides: Partial<BacklogItemDto> = {}): BacklogItemDto {
  return {
    id,
    type: "story",
    title: `Item ${id}`,
    description: "",
    milestoneId: null,
    rank: "a1",
    status: "todo",
    closeReason: null,
    closeNote: null,
    resolution: null,
    severity: null,
    source: null,
    foundIn: null,
    repos: [],
    acceptance: [],
    links: [],
    dueDate: null,
    responsible: null,
    createdBy: null,
    createdAt: null,
    updatedAt: null,
    closedAt: null,
    closedBy: null,
    archived: false,
    archivedAt: null,
    blockedSince: null,
    revision: 1,
    overdue: false,
    ...overrides,
  }
}

export function createBacklogResponsible(kind: string, id: string, via: { kind: string; id: string } | null = null): BacklogResponsibleDto {
  return { kind, id, via }
}

export function createBacklogMilestone(overrides: Partial<BacklogMilestoneDto> = {}): BacklogMilestoneDto {
  return {
    id: "01HMILESTONE00000000000001",
    title: "Voice input beta",
    goal: "voice input works",
    scopeNote: "",
    acceptance: "",
    priority: "p1",
    status: "active",
    createdBy: null,
    createdAt: "2026-11-24T08:00:00Z",
    updatedAt: "2026-11-24T08:00:00Z",
    archived: false,
    archivedAt: null,
    revision: 2,
    targetDate: "2026-12-31",
    total: 6,
    done: 1,
    overdue: false,
    daysLeft: 16,
    ...overrides,
  }
}

export function createBacklogItemDetail(item: BacklogItemDto, overrides: Partial<BacklogItemDetailDto> = {}): BacklogItemDetailDto {
  return { item, viaState: null, orphaned: false, ...overrides }
}

export function createBacklogEvent(overrides: Partial<BacklogEventDto> = {}): BacklogEventDto {
  return {
    ts: "2026-11-30T09:00:00Z",
    actor: { kind: "agent", id: "claude", session: "s-8f2c" },
    action: "item.claim",
    target: { kind: "item", id: "01HITEM00000000000000000001" },
    before: null,
    after: null,
    reason: null,
    ...overrides,
  }
}

export function createBacklogCheckReport(overrides: Partial<BacklogCheckReportDto> = {}): BacklogCheckReportDto {
  return { ok: true, findings: [], hints: [], ...overrides }
}

function section(entries: BacklogBriefEntryDto[], more = 0): BacklogBriefSectionDto {
  return { entries, more }
}

export function createBacklogBrief(overrides: Partial<BacklogBriefDto> = {}): BacklogBriefDto {
  return {
    milestones: [],
    mine: section([]),
    next: section([]),
    attention: section([]),
    due: section([]),
    orphanCount: 0,
    triageCount: 0,
    overdueCount: 0,
    ...overrides,
  }
}

export function briefEntry(item: BacklogItemDto, reason: string | null = null, viaState: string | null = null, detail: string | null = null): BacklogBriefEntryDto {
  return { item, reason, viaState, detail }
}
