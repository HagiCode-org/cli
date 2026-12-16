import { create, fromBinary, toBinary } from "@bufbuild/protobuf"
import type { GenMessage } from "@bufbuild/protobuf/codegenv2"
import { timestampFromDate } from "@bufbuild/protobuf/wkt"
import { describe, expect, it } from "vite-plus/test"
import {
  ClaimBacklogItemRequestSchema,
  BacklogActorSchema,
  BacklogBriefSchema,
  BacklogBriefSectionSchema,
  BacklogBriefEntrySchema,
  BacklogCheckReportSchema,
  BacklogClaimResultSchema,
  BacklogEventSchema,
  BacklogItemSchema,
  BacklogItemWriteResultSchema,
  BacklogLinkViewSchema,
  BacklogRefSchema,
  BacklogResponsibleSchema,
  BacklogSourceSchema,
  UpdateBacklogItemRequestSchema,
  ListBacklogItemsRequestSchema,
  ListBacklogFeedRequestSchema,
  BacklogCheckFindingSchema,
  BacklogItemDetailSchema,
  AssignBacklogItemRequestSchema,
  BacklogSettingsSchema,
  BacklogSettingsWriteResultSchema,
  BacklogHandToAgentWriteResultSchema,
  BacklogReferenceMatchSchema,
  BacklogMilestoneSchema,
  BacklogMilestoneWriteResultSchema,
  BacklogBriefMilestoneSchema,
} from "../../src/generated/grpc/hagicode/project/v1/backlog_pb"
import {
  mapBacklogBrief,
  mapBacklogCheckReport,
  mapBacklogClaim,
  mapBacklogEvent,
  mapBacklogHandToAgentWrite,
  mapBacklogMilestone,
  mapBacklogMilestoneWrite,
  mapBacklogItem,
  mapBacklogItemDetail,
  mapBacklogItemWrite,
  mapBacklogReferenceMatch,
  mapBacklogSettingsWrite,
  backlogActorToProto,
  backlogDueDateToProto,
  backlogTargetDateToProto,
  backlogArchiveFilterToProto,
  backlogFeedLimitToProto,
  backlogItemAcceptanceToProto,
  backlogItemReposToProto,
  backlogOwnerFilterToProto,
  backlogResponsibleToProto,
  backlogResult,
  backlogRevisionToProto,
  backlogSeverityToProto,
} from "../../src/runtime/backlogMapping"

const at = (iso: string) => timestampFromDate(new Date(iso))

const agent = { kind: "agent", id: "agent-7", session: "a1b2" } as const

/** A round trip through the binary wire form: the request has to be a valid message, not only a plain object. */
function onTheWire<T>(schema: GenMessage<T & object>, value: T): T {
  return fromBinary(schema, toBinary(schema, value as never)) as T
}

describe("mapBacklogItem", () => {
  it("maps a claimed item with its via, links and timestamps", () => {
    const message = create(BacklogItemSchema, {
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
      source: create(BacklogSourceSchema, { kind: "agent" }),
      foundIn: create(BacklogRefSchema, { kind: "session", id: "b2c3" }),
      repos: ["hagicode-core"],
      acceptance: ["Alt press starts capture"],
      links: [
        create(BacklogLinkViewSchema, {
          kind: "session",
          id: "a1b2",
          role: "responsible",
          linkedAt: at("2026-11-24T10:00:00Z"),
          linkedBy: create(BacklogActorSchema, { kind: "agent", id: "agent-7" }),
        }),
        create(BacklogLinkViewSchema, { kind: "proposal", id: "p9", role: "related" }),
      ],
      responsible: create(BacklogResponsibleSchema, {
        kind: "agent",
        id: "agent-7",
        via: create(BacklogRefSchema, { kind: "session", id: "a1b2" }),
      }),
      createdBy: create(BacklogActorSchema, { kind: "human", id: "local", session: undefined }),
      createdAt: at("2026-11-24T09:00:00Z"),
      updatedAt: at("2026-11-25T09:30:00.500Z"),
      blockedSince: at("2026-11-26T08:00:00Z"),
      revision: 4,
    })

    const item = mapBacklogItem(message)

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
    const item = mapBacklogItem(
      create(BacklogItemSchema, {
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
    const item = mapBacklogItem(
      create(BacklogItemSchema, {
        id: "01J0000000000000000000HUMN",
        type: "story",
        status: "ready",
        responsible: create(BacklogResponsibleSchema, { kind: "human", id: "local" }),
      }),
    )

    expect(item.responsible).toEqual({ kind: "human", id: "local", via: null })
  })

  it("maps a closed and archived item, reading the close reason and resolution", () => {
    const item = mapBacklogItem(
      create(BacklogItemSchema, {
        id: "01J0000000000000000000DONE",
        type: "bug",
        status: "done",
        closeReason: "completed",
        closeNote: "merged",
        resolution: "fixed",
        closedAt: at("2026-11-27T12:00:00Z"),
        closedBy: create(BacklogActorSchema, { kind: "agent", id: "agent-7", session: "a1b2" }),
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

describe("mapBacklogMilestone", () => {
  it("maps a milestone with its target date, progress and archive state", () => {
    const milestone = mapBacklogMilestone(
      create(BacklogMilestoneSchema, {
        id: "01J0000000000000000000MILE",
        title: "Backlog",
        goal: "Plan the backlog",
        priority: "high",
        status: "active",
        createdBy: create(BacklogActorSchema, { kind: "human", id: "local" }),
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
      title: "Backlog",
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
    const open = mapBacklogMilestone(create(BacklogMilestoneSchema, { id: "m" }))
    const today = mapBacklogMilestone(create(BacklogMilestoneSchema, { id: "m", targetDate: "2026-12-15", daysLeft: 0 }))

    expect(open).toMatchObject({ targetDate: null, daysLeft: null, total: 0, done: 0, overdue: false })
    expect(today).toMatchObject({ targetDate: "2026-12-15", daysLeft: 0 })
  })
})

describe("write results", () => {
  it("turns an empty conflict into null and keeps the stored item on success", () => {
    const result = mapBacklogItemWrite(
      create(BacklogItemWriteResultSchema, {
        succeeded: true,
        conflict: "",
        item: create(BacklogItemSchema, { id: "i", revision: 2 }),
      }),
    )

    expect(result).toEqual({
      succeeded: true,
      conflict: null,
      item: expect.objectContaining({ id: "i", revision: 2 }),
    })
  })

  it("reports a stale conflict with the latest stored item", () => {
    const result = mapBacklogItemWrite(
      create(BacklogItemWriteResultSchema, {
        succeeded: false,
        conflict: "stale",
        item: create(BacklogItemSchema, { id: "i", revision: 7 }),
      }),
    )

    expect(result.succeeded).toBe(false)
    expect(result.conflict).toBe("stale")
    expect(result.item?.revision).toBe(7)
  })

  it("reports a revision-required conflict without an item as null", () => {
    const result = mapBacklogItemWrite(create(BacklogItemWriteResultSchema, { succeeded: false, conflict: "revision-required" }))

    expect(result).toEqual({ succeeded: false, conflict: "revision-required", item: null })
  })

  it("maps a milestone and a settings write", () => {
    expect(
      mapBacklogMilestoneWrite(
        create(BacklogMilestoneWriteResultSchema, {
          succeeded: true,
          milestone: create(BacklogMilestoneSchema, { id: "n", targetDate: "2026-12-31" }),
        }),
      ).milestone,
    ).toMatchObject({ id: "n", targetDate: "2026-12-31" })
    expect(mapBacklogMilestoneWrite(create(BacklogMilestoneWriteResultSchema, { succeeded: false, conflict: "missing" }))).toEqual({
      succeeded: false,
      conflict: "missing",
      milestone: null,
    })
    expect(
      mapBacklogSettingsWrite(
        create(BacklogSettingsWriteResultSchema, {
          succeeded: true,
          settings: create(BacklogSettingsSchema, {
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
    const created = mapBacklogHandToAgentWrite(
      create(BacklogHandToAgentWriteResultSchema, {
        succeeded: true,
        item: create(BacklogItemSchema, { id: "i" }),
        createdId: "proposal-1",
      }),
    )
    const refused = mapBacklogHandToAgentWrite(create(BacklogHandToAgentWriteResultSchema, { succeeded: false, conflict: "stale" }))

    expect(created.createdId).toBe("proposal-1")
    expect(refused.createdId).toBeNull()
    expect(refused.conflict).toBe("stale")
  })
})

describe("mapBacklogClaim", () => {
  it("maps a successful claim, including a taken-over orphan", () => {
    const claim = mapBacklogClaim(
      create(BacklogClaimResultSchema, {
        succeeded: true,
        item: create(BacklogItemSchema, { id: "i", status: "in-progress" }),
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
    const claim = mapBacklogClaim(
      create(BacklogClaimResultSchema, {
        succeeded: false,
        rejection: "owned",
        owner: create(BacklogResponsibleSchema, {
          kind: "agent",
          id: "agent-3",
          via: create(BacklogRefSchema, { kind: "session", id: "z9" }),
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
    const event = mapBacklogEvent(
      create(BacklogEventSchema, {
        ts: at("2026-11-25T10:00:00Z"),
        actor: create(BacklogActorSchema, { kind: "agent", id: "agent-7", session: "a1b2" }),
        action: "item.set-status",
        target: create(BacklogRefSchema, { kind: "item", id: "i" }),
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
    const event = mapBacklogEvent(create(BacklogEventSchema, { action: "settings.update", reason: "raise length" }))

    expect(event).toMatchObject({
      before: null,
      after: null,
      target: null,
      actor: null,
      reason: "raise length",
    })
  })

  it("maps an item detail with its via state and orphan flag", () => {
    const detail = mapBacklogItemDetail(
      create(BacklogItemDetailSchema, {
        item: create(BacklogItemSchema, { id: "i", status: "in-progress" }),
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
    const detail = mapBacklogItemDetail(create(BacklogItemDetailSchema, { item: create(BacklogItemSchema, { id: "i" }) }))

    expect(detail.viaState).toBeNull()
    expect(detail.orphaned).toBe(false)
  })

  it("maps the brief: the milestones, the four sections and the counts", () => {
    const brief = mapBacklogBrief(
      create(BacklogBriefSchema, {
        milestones: [
          create(BacklogBriefMilestoneSchema, {
            id: "m",
            title: "Voice",
            targetDate: "2026-12-31",
            done: 1,
            total: 6,
            daysLeft: 16,
          }),
          create(BacklogBriefMilestoneSchema, { id: "n", title: "Open", done: 0, total: 0 }),
        ],
        mine: create(BacklogBriefSectionSchema, {
          entries: [
            create(BacklogBriefEntrySchema, {
              item: create(BacklogItemSchema, { id: "m1", status: "in-progress" }),
              viaState: "alive",
            }),
          ],
          more: 4,
        }),
        next: create(BacklogBriefSectionSchema, { entries: [] }),
        attention: create(BacklogBriefSectionSchema, {
          entries: [
            create(BacklogBriefEntrySchema, {
              item: create(BacklogItemSchema, { id: "a1" }),
              reason: "blocked-longest",
            }),
          ],
        }),
        due: create(BacklogBriefSectionSchema, {
          entries: [create(BacklogBriefEntrySchema, { item: create(BacklogItemSchema, { id: "d1", dueDate: "2026-12-10", overdue: true }) })],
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
    const brief = mapBacklogBrief(
      create(BacklogBriefSchema, {
        mine: {},
        next: {},
        due: {},
        attention: {
          entries: [
            create(BacklogBriefEntrySchema, {
              item: create(BacklogItemSchema, { id: "b1" }),
              reason: "blocked-longest",
              detail: "waiting on audio driver fix",
            }),
            create(BacklogBriefEntrySchema, {
              item: create(BacklogItemSchema, { id: "b2" }),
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
    const brief = mapBacklogBrief(create(BacklogBriefSchema, { mine: {}, next: {}, attention: {}, due: {} }))

    expect(brief.milestones).toEqual([])
    expect(brief.overdueCount).toBe(0)
  })

  it("maps a check report with its findings and hints", () => {
    const report = mapBacklogCheckReport(
      create(BacklogCheckReportSchema, {
        ok: false,
        findings: [
          create(BacklogCheckFindingSchema, {
            code: "ID_DUPLICATE",
            path: "items/a.yaml",
            message: "duplicate id",
          }),
        ],
        hints: [
          create(BacklogCheckFindingSchema, {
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
    expect(backlogRevisionToProto(null)).toBe(0)
    expect(backlogRevisionToProto(undefined)).toBe(0)
    expect(backlogRevisionToProto(3)).toBe(3)
  })

  it("sends an actor with no session without a session field", () => {
    const actor = backlogActorToProto({ kind: "human", id: "local", session: null })

    expect(actor).toEqual({ kind: "human", id: "local", session: undefined })
    expect(backlogActorToProto(agent)).toEqual({ kind: "agent", id: "agent-7", session: "a1b2" })
  })

  it("marks a severity removal as unset, leaves an untouched severity alone and sets a given one", () => {
    expect(backlogSeverityToProto(null)).toEqual({ severity: undefined, unsetSeverity: true })
    expect(backlogSeverityToProto(undefined)).toEqual({ severity: undefined, unsetSeverity: false })
    expect(backlogSeverityToProto("minor")).toEqual({ severity: "minor", unsetSeverity: false })
  })

  it("marks a due date removal as unset, leaves an untouched date alone and sets a given one", () => {
    expect(backlogDueDateToProto(null)).toEqual({ dueDate: undefined, unsetDueDate: true })
    expect(backlogDueDateToProto(undefined)).toEqual({ dueDate: undefined, unsetDueDate: false })
    expect(backlogDueDateToProto("2026-12-24")).toEqual({ dueDate: "2026-12-24", unsetDueDate: false })
  })

  it("marks a target date removal as unset, leaves an untouched date alone and sets a given one", () => {
    expect(backlogTargetDateToProto(null)).toEqual({ targetDate: undefined, unsetTargetDate: true })
    expect(backlogTargetDateToProto(undefined)).toEqual({ targetDate: undefined, unsetTargetDate: false })
    expect(backlogTargetDateToProto("2026-12-31")).toEqual({ targetDate: "2026-12-31", unsetTargetDate: false })
  })

  it("replaces a list only when the caller gives one, and an empty one replaces it with nothing", () => {
    expect(backlogItemAcceptanceToProto(undefined)).toEqual({
      replaceAcceptance: false,
      acceptance: [],
    })
    expect(backlogItemAcceptanceToProto([])).toEqual({ replaceAcceptance: true, acceptance: [] })
    expect(backlogItemReposToProto(["hagicode-core"])).toEqual({
      replaceRepos: true,
      repos: ["hagicode-core"],
    })
  })

  it("turns the owner filter into the owner kind and id, with none for unowned items", () => {
    expect(backlogOwnerFilterToProto("none")).toEqual({ ownerKind: "none" })
    expect(backlogOwnerFilterToProto({ kind: "agent", id: "agent-7" })).toEqual({
      ownerKind: "agent",
      ownerId: "agent-7",
    })
    expect(backlogOwnerFilterToProto(undefined)).toEqual({})
  })

  it("defaults the archive filter to active and the feed limit to the backend default", () => {
    expect(backlogArchiveFilterToProto(undefined)).toBe("active")
    expect(backlogArchiveFilterToProto("all")).toBe("all")
    expect(backlogFeedLimitToProto(null)).toBe(0)
    expect(backlogFeedLimitToProto(20)).toBe(20)
  })

  it("builds a responsible party with its via", () => {
    expect(
      backlogResponsibleToProto({
        kind: "agent",
        id: "agent-7",
        via: { kind: "proposal", id: "p1" },
      }),
    ).toEqual({
      kind: "agent",
      id: "agent-7",
      via: { kind: "proposal", id: "p1" },
    })
    expect(backlogResponsibleToProto({ kind: "human", id: "local" }).via).toBeUndefined()
  })

  it("builds request messages that survive a binary round trip", () => {
    const update = create(UpdateBacklogItemRequestSchema, {
      actor: backlogActorToProto(agent),
      itemId: "01J0000000000000000000ITEM",
      expectedRevision: backlogRevisionToProto(null),
      ...backlogItemAcceptanceToProto(["one"]),
      ...backlogItemReposToProto(undefined),
      ...backlogSeverityToProto(null),
      reason: undefined,
    })
    const roundTrip = onTheWire(UpdateBacklogItemRequestSchema, update) as typeof update

    expect(roundTrip).toMatchObject({
      expectedRevision: 0,
      replaceAcceptance: true,
      acceptance: ["one"],
      replaceRepos: false,
      unsetSeverity: true,
    })
    expect(roundTrip.actor?.session).toBe("a1b2")

    const due = create(UpdateBacklogItemRequestSchema, {
      actor: backlogActorToProto(agent),
      itemId: "i",
      expectedRevision: 2,
      ...backlogDueDateToProto(null),
    })
    expect(onTheWire(UpdateBacklogItemRequestSchema, due)).toMatchObject({ expectedRevision: 2, unsetDueDate: true })
  })

  it("builds the list, feed and assign requests that survive a binary round trip", () => {
    const list = create(ListBacklogItemsRequestSchema, {
      ...backlogOwnerFilterToProto("none"),
      archive: backlogArchiveFilterToProto(undefined),
      milestoneId: "m",
      dueFrom: "2026-12-01",
      dueTo: "2026-12-31",
      overdueOnly: true,
    })
    expect(onTheWire(ListBacklogItemsRequestSchema, list)).toMatchObject({
      archive: "active",
      ownerKind: "none",
      milestoneId: "m",
      dueFrom: "2026-12-01",
      dueTo: "2026-12-31",
      overdueOnly: true,
    })

    const feed = create(ListBacklogFeedRequestSchema, {
      who: "me",
      actor: backlogActorToProto(agent),
      limit: backlogFeedLimitToProto(null),
    })
    expect(onTheWire(ListBacklogFeedRequestSchema, feed)).toMatchObject({ who: "me", limit: 0 })

    const assign = create(AssignBacklogItemRequestSchema, {
      actor: backlogActorToProto(agent),
      itemId: "i",
      expectedRevision: 1,
      responsible: backlogResponsibleToProto({ kind: "agent", id: "agent-7" }),
    })
    expect(onTheWire(AssignBacklogItemRequestSchema, assign)).toMatchObject({
      responsible: { kind: "agent", id: "agent-7" },
    })

    const claim = create(ClaimBacklogItemRequestSchema, {
      actor: backlogActorToProto(agent),
      itemId: "i",
    })
    expect(onTheWire(ClaimBacklogItemRequestSchema, claim)).toMatchObject({ itemId: "i" })
  })
})

describe("backlogResult", () => {
  it("maps the result of a response", async () => {
    const value = await backlogResult(Promise.resolve({ result: create(BacklogRefSchema, { kind: "item", id: "x" }) }), (ref) => ref.id)

    expect(value).toBe("x")
  })

  it("throws a CLI error when the backend answered without a result", async () => {
    await expect(backlogResult(Promise.resolve({ result: undefined }), () => "never")).rejects.toThrow("The backend answered a Backlog call without its result.")
  })

  it("passes a rejected call through unchanged", async () => {
    const failure = new Error("NotFound")

    await expect(backlogResult(Promise.reject(failure), () => "never")).rejects.toBe(failure)
  })
})

describe("mapBacklogReferenceMatch", () => {
  it("maps the item and the role it has with the proposal or session", () => {
    const match = mapBacklogReferenceMatch(
      create(BacklogReferenceMatchSchema, {
        item: create(BacklogItemSchema, { id: "i", status: "in-review" }),
        role: "responsible",
      }),
    )

    expect(match).toEqual({
      item: expect.objectContaining({ id: "i", status: "in-review" }),
      role: "responsible",
    })
  })
})
