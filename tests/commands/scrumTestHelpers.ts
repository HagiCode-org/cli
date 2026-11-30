import type {
  ScrumBriefDto,
  ScrumBriefEntryDto,
  ScrumBriefSectionDto,
  ScrumCheckReportDto,
  ScrumEventDto,
  ScrumItemDetailDto,
  ScrumItemDto,
  ScrumResponsibleDto,
  ScrumSprintDetailDto,
  ScrumSprintDto,
} from '../../src/runtime/scrumMapping';

/** A Scrum item in the DTO shape the facade returns; every field is set so tests cannot pass by accident. */
export function createScrumItem(id: string, overrides: Partial<ScrumItemDto> = {}): ScrumItemDto {
  return {
    id,
    type: 'story',
    title: `Item ${id}`,
    description: '',
    initiativeId: null,
    rank: 'a1',
    status: 'todo',
    closeReason: null,
    closeNote: null,
    resolution: null,
    severity: null,
    source: null,
    foundIn: null,
    repos: [],
    acceptance: [],
    links: [],
    sprintHistory: [],
    sprintId: null,
    planned: false,
    carriedOver: false,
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
    ...overrides,
  };
}

export function createScrumResponsible(kind: string, id: string, via: { kind: string; id: string } | null = null): ScrumResponsibleDto {
  return { kind, id, via };
}

export function createScrumSprint(overrides: Partial<ScrumSprintDto> = {}): ScrumSprintDto {
  return {
    id: '01HSPRINT000000000000000003',
    number: 3,
    goal: 'voice input works',
    start: '2026-11-24',
    end: '2026-11-30',
    status: 'active',
    wipLimit: null,
    committed: [],
    reportPath: null,
    startedAt: '2026-11-24T08:00:00Z',
    closedAt: null,
    archived: false,
    archivedAt: null,
    revision: 2,
    ...overrides,
  };
}

export function createScrumSprintDetail(overrides: Partial<ScrumSprintDetailDto> = {}): ScrumSprintDetailDto {
  return {
    sprint: createScrumSprint(),
    done: 1,
    total: 6,
    offPlan: 0,
    inProgress: 2,
    wipExceeded: false,
    overdue: false,
    daysLeft: 4,
    items: [],
    closeSummary: null,
    reportMarkdown: null,
    ...overrides,
  };
}

export function createScrumItemDetail(item: ScrumItemDto, overrides: Partial<ScrumItemDetailDto> = {}): ScrumItemDetailDto {
  return { item, viaState: null, orphaned: false, ...overrides };
}

export function createScrumEvent(overrides: Partial<ScrumEventDto> = {}): ScrumEventDto {
  return {
    ts: '2026-11-30T09:00:00Z',
    actor: { kind: 'agent', id: 'claude', session: 's-8f2c' },
    action: 'item.claim',
    target: { kind: 'item', id: '01HITEM00000000000000000001' },
    before: null,
    after: null,
    reason: null,
    ...overrides,
  };
}

export function createScrumCheckReport(overrides: Partial<ScrumCheckReportDto> = {}): ScrumCheckReportDto {
  return { ok: true, findings: [], hints: [], ...overrides };
}

function section(entries: ScrumBriefEntryDto[], more = 0): ScrumBriefSectionDto {
  return { entries, more };
}

export function createScrumBrief(overrides: Partial<ScrumBriefDto> = {}): ScrumBriefDto {
  return {
    sprint: null,
    mine: section([]),
    next: section([]),
    attention: section([]),
    orphanCount: 0,
    triageCount: 0,
    ...overrides,
  };
}

export function briefEntry(
  item: ScrumItemDto,
  reason: string | null = null,
  viaState: string | null = null,
  detail: string | null = null,
): ScrumBriefEntryDto {
  return { item, reason, viaState, detail };
}
