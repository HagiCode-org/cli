import { create, fromBinary, toBinary } from "@bufbuild/protobuf"
import type { GenMessage } from "@bufbuild/protobuf/codegenv2"
import { timestampFromDate } from "@bufbuild/protobuf/wkt"
import { describe, expect, it } from "vite-plus/test"
import {
  ClaimScrumItemRequestSchema,
  ScrumActorSchema,
  ScrumBriefSchema,
  ScrumBriefSectionSchema,
  ScrumBriefEntrySchema,
  ScrumCheckReportSchema,
  ScrumClaimResultSchema,
  ScrumEventSchema,
  ScrumItemSchema,
  ScrumItemWriteResultSchema,
  ScrumLinkViewSchema,
  ScrumRefSchema,
  ScrumResponsibleSchema,
  ScrumSourceSchema,
  UpdateScrumItemRequestSchema,
  ListScrumItemsRequestSchema,
  ListScrumFeedRequestSchema,
  ScrumCheckFindingSchema,
  ScrumItemDetailSchema,
  AssignScrumItemRequestSchema,
  ScrumSettingsSchema,
  ScrumSettingsWriteResultSchema,
  ScrumHandToAgentWriteResultSchema,
  ScrumReferenceMatchSchema,
  ScrumMilestoneSchema,
  ScrumMilestoneWriteResultSchema,
  ScrumBriefMilestoneSchema,
} from "../../src/generated/grpc/hagicode/project/v1/scrum_pb"
import {
  mapScrumBrief,
  mapScrumCheckReport,
  mapScrumClaim,
  mapScrumEvent,
  mapScrumHandToAgentWrite,
  mapScrumMilestone,
  mapScrumMilestoneWrite,
  mapScrumItem,
  mapScrumItemDetail,
  mapScrumItemWrite,
  mapScrumReferenceMatch,
  mapScrumSettingsWrite,
  scrumActorToProto,
  scrumDueDateToProto,
  scrumTargetDateToProto,
  scrumArchiveFilterToProto,
  scrumFeedLimitToProto,
  scrumItemAcceptanceToProto,
  scrumItemReposToProto,
  scrumOwnerFilterToProto,
  scrumResponsibleToProto,
  scrumResult,
  scrumRevisionToProto,
  scrumSeverityToProto,
} from "../../src/runtime/scrumMapping"

const at = (iso: string) => timestampFromDate(new Date(iso))

const agent = { kind: "agent", id: "agent-7", session: "a1b2" } as const

/** A round trip through the binary wire form: the request has to be a valid message, not only a plain object. */
function onTheWire<T>(schema: GenMessage<T & object>, value: T): T {
  return fromBinary(schema, toBinary(schema, value as never)) as T
}

describe("mapScrumItem", () => {
  it("maps a claimed item with its via, links and timestamps", () => {
    const message = create(ScrumItemSchema, {
      id: "01J0000000000000000000ITEM",
      type: "bug",
      title: "Alt key voice input",
      description: "",
      milestoneId: "01J0000000000000000000MILE",
      dueDate: "2026-12-20",
      overdue: true,
      rank: "a0",
      status: "in-progress",
      severity: "major",
      source: create(ScrumSourceSchema, { kind: "agent" }),
      foundIn: create(ScrumRefSchema, { kind: "session", id: "b2c3" }),
      repos: ["hagicode-core"],
      acceptance: ["Alt press starts capture"],
      links: [
        create(ScrumLinkViewSchema, {
          kind: "session",
          id: "a1b2",
          role: "responsible",
          linkedAt: at("2026-11-24T10:00:00Z"),
          linkedBy: create(ScrumActorSchema, { kind: "agent", id: "agent-7" }),
        }),
        create(ScrumLinkViewSchema, { kind: "proposal", id: "p9", role: "related" }),
      ],
      responsible: create(ScrumResponsibleSchema, {
        kind: "agent",
        id: "agent-7",
        via: create(ScrumRefSchema, { kind: "session", id: "a1b2" }),
      }),
      createdBy: create(ScrumActorSchema, { kind: "human", id: "local", session: undefined }),
      createdAt: at("2026-11-24T09:00:00Z"),
      updatedAt: at("2026-11-25T09:30:00.500Z"),
      blockedSince: at("2026-11-26T08:00:00Z"),
      revision: 4,
    })

    const item = mapScrumItem(message)

    expect(item).toMatchObject({
      id: "01J0000000000000000000ITEM",
      type: "bug",
      title: "Alt key voice input",
      description: "",
      milestoneId: "01J0000000000000000000MILE",
      dueDate: "2026-12-20",
      overdue: true,
      rank: "a0",
      status: "in-progress",
      closeReason: null,
      closeNote: null,
      resolution: null,
      severity: "major",
      source: { kind: "agent", reference: null },
      foundIn: { kind: "session", id: "b2c3" },
      repos: ["hagicode-core"],
      acceptance: ["Alt press starts capture"],
      responsible: { kind: "agent", id: "agent-7", via: { kind: "session", id: "a1b2" } },
      createdBy: { kind: "human", id: "local", session: null },
      closedAt: null,
      closedBy: null,
      archived: false,
      archivedAt: null,
      blockedSince: "2026-11-26T08:00:00.000Z",
      revision: 4,
    })
    expect(item.createdAt).toBe("2026-11-24T09:00:00.000Z")
    expect(item.updatedAt).toBe("2026-11-25T09:30:00.500Z")
    expect(item.links).toEqual([
      {
        kind: "session",
        id: "a1b2",
        role: "responsible",
        linkedAt: "2026-11-24T10:00:00.000Z",
        linkedBy: { kind: "agent", id: "agent-7", session: null },
      },
      { kind: "proposal", id: "p9", role: "related", linkedAt: null, linkedBy: null },
    ])
  })

  it("maps an unowned item without a milestone or due date with every optional field as null", () => {
    const item = mapScrumItem(
      create(ScrumItemSchema, {
        id: "01J0000000000000000000NONE",
        type: "task",
        title: "Idea",
        status: "todo",
      }),
    )

    expect(item).toMatchObject({
      milestoneId: null,
      dueDate: null,
      overdue: false,
      severity: null,
      source: null,
      foundIn: null,
      responsible: null,
      createdBy: null,
      createdAt: null,
      closedAt: null,
      archivedAt: null,
      blockedSince: null,
      links: [],
      repos: [],
      acceptance: [],
      archived: false,
      revision: 0,
    })
  })

  it("keeps a responsible party without a via as a human-held item", () => {
    const item = mapScrumItem(
      create(ScrumItemSchema, {
        id: "01J0000000000000000000HUMN",
        type: "story",
        status: "ready",
        responsible: create(ScrumResponsibleSchema, { kind: "human", id: "local" }),
      }),
    )

    expect(item.responsible).toEqual({ kind: "human", id: "local", via: null })
  })

  it("maps a closed and archived item, reading the close reason and resolution", () => {
    const item = mapScrumItem(
      create(ScrumItemSchema, {
        id: "01J0000000000000000000DONE",
        type: "bug",
        status: "done",
        closeReason: "completed",
        closeNote: "merged",
        resolution: "fixed",
        closedAt: at("2026-11-27T12:00:00Z"),
        closedBy: create(ScrumActorSchema, { kind: "agent", id: "agent-7", session: "a1b2" }),
        archived: true,
        archivedAt: at("2026-11-28T12:00:00Z"),
      }),
    )

    expect(item).toMatchObject({
      closeReason: "completed",
      closeNote: "merged",
      resolution: "fixed",
      closedAt: "2026-11-27T12:00:00.000Z",
      closedBy: { kind: "agent", id: "agent-7", session: "a1b2" },
      archived: true,
      archivedAt: "2026-11-28T12:00:00.000Z",
    })
  })
})

describe("mapScrumMilestone", () => {
  it("maps a milestone with its target date, progress and archive state", () => {
    const milestone = mapScrumMilestone(
      create(ScrumMilestoneSchema, {
        id: "01J0000000000000000000MILE",
        title: "Scrum",
        goal: "Plan the backlog",
        priority: "high",
        status: "active",
        createdBy: create(ScrumActorSchema, { kind: "human", id: "local" }),
        createdAt: at("2026-11-20T00:00:00Z"),
        archived: false,
        revision: 2,
        targetDate: "2026-12-31",
        total: 6,
        done: 2,
        overdue: false,
        daysLeft: 16,
      }),
    )

    expect(milestone).toEqual({
      id: "01J0000000000000000000MILE",
      title: "Scrum",
      goal: "Plan the backlog",
      scopeNote: "",
      acceptance: "",
      priority: "high",
      status: "active",
      createdBy: { kind: "human", id: "local", session: null },
      createdAt: "2026-11-20T00:00:00.000Z",
      updatedAt: null,
      archived: false,
      archivedAt: null,
      revision: 2,
      targetDate: "2026-12-31",
      total: 6,
      done: 2,
      overdue: false,
      daysLeft: 16,
    })
  })

  it("maps a milestone without a target date to null, and keeps a day count of zero", () => {
    const open = mapScrumMilestone(create(ScrumMilestoneSchema, { id: "m" }))
    const today = mapScrumMilestone(create(ScrumMilestoneSchema, { id: "m", targetDate: "2026-12-15", daysLeft: 0 }))

    expect(open).toMatchObject({ targetDate: null, daysLeft: null, total: 0, done: 0, overdue: false })
    expect(today).toMatchObject({ targetDate: "2026-12-15", daysLeft: 0 })
  })
})

describe("write results", () => {
  it("turns an empty conflict into null and keeps the stored item on success", () => {
    const result = mapScrumItemWrite(
      create(ScrumItemWriteResultSchema, {
        succeeded: true,
        conflict: "",
        item: create(ScrumItemSchema, { id: "i", revision: 2 }),
      }),
    )

    expect(result).toEqual({
      succeeded: true,
      conflict: null,
      item: expect.objectContaining({ id: "i", revision: 2 }),
    })
  })

  it("reports a stale conflict with the latest stored item", () => {
    const result = mapScrumItemWrite(
      create(ScrumItemWriteResultSchema, {
        succeeded: false,
        conflict: "stale",
        item: create(ScrumItemSchema, { id: "i", revision: 7 }),
      }),
    )

    expect(result.succeeded).toBe(false)
    expect(result.conflict).toBe("stale")
    expect(result.item?.revision).toBe(7)
  })

  it("reports a revision-required conflict without an item as null", () => {
    const result = mapScrumItemWrite(create(ScrumItemWriteResultSchema, { succeeded: false, conflict: "revision-required" }))

    expect(result).toEqual({ succeeded: false, conflict: "revision-required", item: null })
  })

  it("maps a milestone and a settings write", () => {
    expect(
      mapScrumMilestoneWrite(
        create(ScrumMilestoneWriteResultSchema, {
          succeeded: true,
          milestone: create(ScrumMilestoneSchema, { id: "n", targetDate: "2026-12-31" }),
        }),
      ).milestone,
    ).toMatchObject({ id: "n", targetDate: "2026-12-31" })
    expect(mapScrumMilestoneWrite(create(ScrumMilestoneWriteResultSchema, { succeeded: false, conflict: "missing" }))).toEqual({
      succeeded: false,
      conflict: "missing",
      milestone: null,
    })
    expect(
      mapScrumSettingsWrite(
        create(ScrumSettingsWriteResultSchema, {
          succeeded: true,
          settings: create(ScrumSettingsSchema, {
            dueSoonDays: 7,
            defaultDefinitionOfDone: "tests pass",
          }),
        }),
      ).settings,
    ).toMatchObject({
      dueSoonDays: 7,
      defaultDefinitionOfDone: "tests pass",
      updatedAt: null,
    })
  })

  it("maps a hand-to-agent result with the created id, and leaves it null when none was created", () => {
    const created = mapScrumHandToAgentWrite(
      create(ScrumHandToAgentWriteResultSchema, {
        succeeded: true,
        item: create(ScrumItemSchema, { id: "i" }),
        createdId: "proposal-1",
      }),
    )
    const refused = mapScrumHandToAgentWrite(create(ScrumHandToAgentWriteResultSchema, { succeeded: false, conflict: "stale" }))

    expect(created.createdId).toBe("proposal-1")
    expect(refused.createdId).toBeNull()
    expect(refused.conflict).toBe("stale")
  })
})

describe("mapScrumClaim", () => {
  it("maps a successful claim, including a taken-over orphan", () => {
    const claim = mapScrumClaim(
      create(ScrumClaimResultSchema, {
        succeeded: true,
        item: create(ScrumItemSchema, { id: "i", status: "in-progress" }),
        tookOverOrphan: true,
      }),
    )

    expect(claim).toEqual({
      succeeded: true,
      rejection: null,
      item: expect.objectContaining({ id: "i", status: "in-progress" }),
      owner: null,
      tookOverOrphan: true,
    })
  })

  it("names the party that holds the item when the claim is refused", () => {
    const claim = mapScrumClaim(
      create(ScrumClaimResultSchema, {
        succeeded: false,
        rejection: "owned",
        owner: create(ScrumResponsibleSchema, {
          kind: "agent",
          id: "agent-3",
          via: create(ScrumRefSchema, { kind: "session", id: "z9" }),
        }),
      }),
    )

    expect(claim).toMatchObject({
      succeeded: false,
      rejection: "owned",
      item: null,
      owner: { kind: "agent", id: "agent-3", via: { kind: "session", id: "z9" } },
      tookOverOrphan: false,
    })
  })
})

describe("reads", () => {
  it("maps an event with its actor, target and the stored before and after values", () => {
    const event = mapScrumEvent(
      create(ScrumEventSchema, {
        ts: at("2026-11-25T10:00:00Z"),
        actor: create(ScrumActorSchema, { kind: "agent", id: "agent-7", session: "a1b2" }),
        action: "item.set-status",
        target: create(ScrumRefSchema, { kind: "item", id: "i" }),
        before: { status: "todo" },
        after: { status: "in-progress" },
      }),
    )

    expect(event).toEqual({
      ts: "2026-11-25T10:00:00.000Z",
      actor: { kind: "agent", id: "agent-7", session: "a1b2" },
      action: "item.set-status",
      target: { kind: "item", id: "i" },
      before: { status: "todo" },
      after: { status: "in-progress" },
      reason: null,
    })
  })

  it("maps an event without a before or after to null", () => {
    const event = mapScrumEvent(create(ScrumEventSchema, { action: "settings.update", reason: "raise length" }))

    expect(event).toMatchObject({
      before: null,
      after: null,
      target: null,
      actor: null,
      reason: "raise length",
    })
  })

  it("maps an item detail with its via state and orphan flag", () => {
    const detail = mapScrumItemDetail(
      create(ScrumItemDetailSchema, {
        item: create(ScrumItemSchema, { id: "i", status: "in-progress" }),
        viaState: "ended",
        orphaned: true,
      }),
    )

    expect(detail).toEqual({
      item: expect.objectContaining({ id: "i" }),
      viaState: "ended",
      orphaned: true,
    })
  })

  it("maps an item detail without a via to a null via state", () => {
    const detail = mapScrumItemDetail(create(ScrumItemDetailSchema, { item: create(ScrumItemSchema, { id: "i" }) }))

    expect(detail.viaState).toBeNull()
    expect(detail.orphaned).toBe(false)
  })

  it("maps the brief: the milestones, the four sections and the counts", () => {
    const brief = mapScrumBrief(
      create(ScrumBriefSchema, {
        milestones: [
          create(ScrumBriefMilestoneSchema, {
            id: "m",
            title: "Voice",
            targetDate: "2026-12-31",
            done: 1,
            total: 6,
            daysLeft: 16,
          }),
          create(ScrumBriefMilestoneSchema, { id: "n", title: "Open", done: 0, total: 0 }),
        ],
        mine: create(ScrumBriefSectionSchema, {
          entries: [
            create(ScrumBriefEntrySchema, {
              item: create(ScrumItemSchema, { id: "m1", status: "in-progress" }),
              viaState: "alive",
            }),
          ],
          more: 4,
        }),
        next: create(ScrumBriefSectionSchema, { entries: [] }),
        attention: create(ScrumBriefSectionSchema, {
          entries: [
            create(ScrumBriefEntrySchema, {
              item: create(ScrumItemSchema, { id: "a1" }),
              reason: "blocked-longest",
            }),
          ],
        }),
        due: create(ScrumBriefSectionSchema, {
          entries: [create(ScrumBriefEntrySchema, { item: create(ScrumItemSchema, { id: "d1", dueDate: "2026-12-10", overdue: true }) })],
          more: 1,
        }),
        orphanCount: 2,
        overdueCount: 3,
      }),
    )

    expect(brief.milestones).toEqual([
      { id: "m", title: "Voice", targetDate: "2026-12-31", done: 1, total: 6, daysLeft: 16, overdue: false },
      { id: "n", title: "Open", targetDate: null, done: 0, total: 0, daysLeft: null, overdue: false },
    ])
    expect(brief.mine.more).toBe(4)
    expect(brief.mine.entries[0]).toMatchObject({ reason: null, viaState: "alive" })
    expect(brief.next).toEqual({ entries: [], more: 0 })
    expect(brief.attention.entries[0]).toMatchObject({ reason: "blocked-longest", viaState: null })
    expect(brief.due.more).toBe(1)
    expect(brief.due.entries[0]?.item).toMatchObject({ id: "d1", dueDate: "2026-12-10", overdue: true })
    expect(brief.orphanCount).toBe(2)
    expect(brief.overdueCount).toBe(3)
  })

  it("maps the block reason of a blocked entry (null when unset) and the triage count", () => {
    const brief = mapScrumBrief(
      create(ScrumBriefSchema, {
        mine: {},
        next: {},
        due: {},
        attention: {
          entries: [
            create(ScrumBriefEntrySchema, {
              item: create(ScrumItemSchema, { id: "b1" }),
              reason: "blocked-longest",
              detail: "waiting on audio driver fix",
            }),
            create(ScrumBriefEntrySchema, {
              item: create(ScrumItemSchema, { id: "b2" }),
              reason: "blocked",
            }),
          ],
        },
        triageCount: 2,
      }),
    )

    expect(brief.attention.entries[0]).toMatchObject({ detail: "waiting on audio driver fix" })
    expect(brief.attention.entries[1]).toMatchObject({ detail: null })
    expect(brief.triageCount).toBe(2)
  })

  it("maps a brief with no milestones to an empty list", () => {
    const brief = mapScrumBrief(create(ScrumBriefSchema, { mine: {}, next: {}, attention: {}, due: {} }))

    expect(brief.milestones).toEqual([])
    expect(brief.overdueCount).toBe(0)
  })

  it("maps a check report with its findings and hints", () => {
    const report = mapScrumCheckReport(
      create(ScrumCheckReportSchema, {
        ok: false,
        findings: [
          create(ScrumCheckFindingSchema, {
            code: "ID_DUPLICATE",
            path: "items/a.yaml",
            message: "duplicate id",
          }),
        ],
        hints: [
          create(ScrumCheckFindingSchema, {
            code: "LINK_MISSING",
            path: "items/b.yaml",
            message: "proposal not found",
          }),
        ],
      }),
    )

    expect(report).toEqual({
      ok: false,
      findings: [{ code: "ID_DUPLICATE", path: "items/a.yaml", message: "duplicate id" }],
      hints: [{ code: "LINK_MISSING", path: "items/b.yaml", message: "proposal not found" }],
    })
  })
})

describe("CLI input to request", () => {
  it("sends no revision as proto 0 and a given revision unchanged", () => {
    expect(scrumRevisionToProto(null)).toBe(0)
    expect(scrumRevisionToProto(undefined)).toBe(0)
    expect(scrumRevisionToProto(3)).toBe(3)
  })

  it("sends an actor with no session without a session field", () => {
    const actor = scrumActorToProto({ kind: "human", id: "local", session: null })

    expect(actor).toEqual({ kind: "human", id: "local", session: undefined })
    expect(scrumActorToProto(agent)).toEqual({ kind: "agent", id: "agent-7", session: "a1b2" })
  })

  it("marks a severity removal as unset, leaves an untouched severity alone and sets a given one", () => {
    expect(scrumSeverityToProto(null)).toEqual({ severity: undefined, unsetSeverity: true })
    expect(scrumSeverityToProto(undefined)).toEqual({ severity: undefined, unsetSeverity: false })
    expect(scrumSeverityToProto("minor")).toEqual({ severity: "minor", unsetSeverity: false })
  })

  it("marks a due date removal as unset, leaves an untouched date alone and sets a given one", () => {
    expect(scrumDueDateToProto(null)).toEqual({ dueDate: undefined, unsetDueDate: true })
    expect(scrumDueDateToProto(undefined)).toEqual({ dueDate: undefined, unsetDueDate: false })
    expect(scrumDueDateToProto("2026-12-24")).toEqual({ dueDate: "2026-12-24", unsetDueDate: false })
  })

  it("marks a target date removal as unset, leaves an untouched date alone and sets a given one", () => {
    expect(scrumTargetDateToProto(null)).toEqual({ targetDate: undefined, unsetTargetDate: true })
    expect(scrumTargetDateToProto(undefined)).toEqual({ targetDate: undefined, unsetTargetDate: false })
    expect(scrumTargetDateToProto("2026-12-31")).toEqual({ targetDate: "2026-12-31", unsetTargetDate: false })
  })

  it("replaces a list only when the caller gives one, and an empty one replaces it with nothing", () => {
    expect(scrumItemAcceptanceToProto(undefined)).toEqual({
      replaceAcceptance: false,
      acceptance: [],
    })
    expect(scrumItemAcceptanceToProto([])).toEqual({ replaceAcceptance: true, acceptance: [] })
    expect(scrumItemReposToProto(["hagicode-core"])).toEqual({
      replaceRepos: true,
      repos: ["hagicode-core"],
    })
  })

  it("turns the owner filter into the owner kind and id, with none for unowned items", () => {
    expect(scrumOwnerFilterToProto("none")).toEqual({ ownerKind: "none" })
    expect(scrumOwnerFilterToProto({ kind: "agent", id: "agent-7" })).toEqual({
      ownerKind: "agent",
      ownerId: "agent-7",
    })
    expect(scrumOwnerFilterToProto(undefined)).toEqual({})
  })

  it("defaults the archive filter to active and the feed limit to the backend default", () => {
    expect(scrumArchiveFilterToProto(undefined)).toBe("active")
    expect(scrumArchiveFilterToProto("all")).toBe("all")
    expect(scrumFeedLimitToProto(null)).toBe(0)
    expect(scrumFeedLimitToProto(20)).toBe(20)
  })

  it("builds a responsible party with its via", () => {
    expect(
      scrumResponsibleToProto({
        kind: "agent",
        id: "agent-7",
        via: { kind: "proposal", id: "p1" },
      }),
    ).toEqual({
      kind: "agent",
      id: "agent-7",
      via: { kind: "proposal", id: "p1" },
    })
    expect(scrumResponsibleToProto({ kind: "human", id: "local" }).via).toBeUndefined()
  })

  it("builds request messages that survive a binary round trip", () => {
    const update = create(UpdateScrumItemRequestSchema, {
      actor: scrumActorToProto(agent),
      itemId: "01J0000000000000000000ITEM",
      expectedRevision: scrumRevisionToProto(null),
      ...scrumItemAcceptanceToProto(["one"]),
      ...scrumItemReposToProto(undefined),
      ...scrumSeverityToProto(null),
      reason: undefined,
    })
    const roundTrip = onTheWire(UpdateScrumItemRequestSchema, update) as typeof update

    expect(roundTrip).toMatchObject({
      expectedRevision: 0,
      replaceAcceptance: true,
      acceptance: ["one"],
      replaceRepos: false,
      unsetSeverity: true,
    })
    expect(roundTrip.actor?.session).toBe("a1b2")

    const due = create(UpdateScrumItemRequestSchema, {
      actor: scrumActorToProto(agent),
      itemId: "i",
      expectedRevision: 2,
      ...scrumDueDateToProto(null),
    })
    expect(onTheWire(UpdateScrumItemRequestSchema, due)).toMatchObject({ expectedRevision: 2, unsetDueDate: true })
  })

  it("builds the list, feed and assign requests that survive a binary round trip", () => {
    const list = create(ListScrumItemsRequestSchema, {
      ...scrumOwnerFilterToProto("none"),
      archive: scrumArchiveFilterToProto(undefined),
      milestoneId: "m",
      dueFrom: "2026-12-01",
      dueTo: "2026-12-31",
      overdueOnly: true,
    })
    expect(onTheWire(ListScrumItemsRequestSchema, list)).toMatchObject({
      archive: "active",
      ownerKind: "none",
      milestoneId: "m",
      dueFrom: "2026-12-01",
      dueTo: "2026-12-31",
      overdueOnly: true,
    })

    const feed = create(ListScrumFeedRequestSchema, {
      who: "me",
      actor: scrumActorToProto(agent),
      limit: scrumFeedLimitToProto(null),
    })
    expect(onTheWire(ListScrumFeedRequestSchema, feed)).toMatchObject({ who: "me", limit: 0 })

    const assign = create(AssignScrumItemRequestSchema, {
      actor: scrumActorToProto(agent),
      itemId: "i",
      expectedRevision: 1,
      responsible: scrumResponsibleToProto({ kind: "agent", id: "agent-7" }),
    })
    expect(onTheWire(AssignScrumItemRequestSchema, assign)).toMatchObject({
      responsible: { kind: "agent", id: "agent-7" },
    })

    const claim = create(ClaimScrumItemRequestSchema, {
      actor: scrumActorToProto(agent),
      itemId: "i",
    })
    expect(onTheWire(ClaimScrumItemRequestSchema, claim)).toMatchObject({ itemId: "i" })
  })
})

describe("scrumResult", () => {
  it("maps the result of a response", async () => {
    const value = await scrumResult(Promise.resolve({ result: create(ScrumRefSchema, { kind: "item", id: "x" }) }), (ref) => ref.id)

    expect(value).toBe("x")
  })

  it("throws a CLI error when the backend answered without a result", async () => {
    await expect(scrumResult(Promise.resolve({ result: undefined }), () => "never")).rejects.toThrow("The backend answered a Scrum call without its result.")
  })

  it("passes a rejected call through unchanged", async () => {
    const failure = new Error("NotFound")

    await expect(scrumResult(Promise.reject(failure), () => "never")).rejects.toBe(failure)
  })
})

describe("mapScrumReferenceMatch", () => {
  it("maps the item and the role it has with the proposal or session", () => {
    const match = mapScrumReferenceMatch(
      create(ScrumReferenceMatchSchema, {
        item: create(ScrumItemSchema, { id: "i", status: "in-review" }),
        role: "responsible",
      }),
    )

    expect(match).toEqual({
      item: expect.objectContaining({ id: "i", status: "in-review" }),
      role: "responsible",
    })
  })
})
