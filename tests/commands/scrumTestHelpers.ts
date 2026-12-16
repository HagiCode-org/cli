import type {
  ScrumBriefDto,
  ScrumBriefEntryDto,
  ScrumBriefSectionDto,
  ScrumCheckReportDto,
  ScrumEventDto,
  ScrumItemDetailDto,
  ScrumItemDto,
  ScrumResponsibleDto,
  ScrumMilestoneDto,
} from "../../src/runtime/scrumMapping"

/** A Scrum item in the DTO shape the facade returns; every field is set so tests cannot pass by accident. */
export function createScrumItem(id: string, overrides: Partial<ScrumItemDto> = {}): ScrumItemDto {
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

export function createScrumResponsible(kind: string, id: string, via: { kind: string; id: string } | null = null): ScrumResponsibleDto {
  return { kind, id, via }
}

export function createScrumMilestone(overrides: Partial<ScrumMilestoneDto> = {}): ScrumMilestoneDto {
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

export function createScrumItemDetail(item: ScrumItemDto, overrides: Partial<ScrumItemDetailDto> = {}): ScrumItemDetailDto {
  return { item, viaState: null, orphaned: false, ...overrides }
}

export function createScrumEvent(overrides: Partial<ScrumEventDto> = {}): ScrumEventDto {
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

export function createScrumCheckReport(overrides: Partial<ScrumCheckReportDto> = {}): ScrumCheckReportDto {
  return { ok: true, findings: [], hints: [], ...overrides }
}

function section(entries: ScrumBriefEntryDto[], more = 0): ScrumBriefSectionDto {
  return { entries, more }
}

export function createScrumBrief(overrides: Partial<ScrumBriefDto> = {}): ScrumBriefDto {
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

export function briefEntry(item: ScrumItemDto, reason: string | null = null, viaState: string | null = null, detail: string | null = null): ScrumBriefEntryDto {
  return { item, reason, viaState, detail }
}
