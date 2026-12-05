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
  ScrumSprintCloseWriteResultSchema,
  ScrumSprintDetailSchema,
  ScrumSprintSchema,
  ScrumSprintHistoryEntrySchema,
  ScrumSourceSchema,
  UpdateScrumItemRequestSchema,
  UpdateScrumSprintRequestSchema,
  ListScrumItemsRequestSchema,
  ListScrumFeedRequestSchema,
  ScrumCloseSummarySchema,
  ScrumCheckFindingSchema,
  ScrumItemDetailSchema,
  GetScrumSprintRequestSchema,
  AssignScrumItemRequestSchema,
  ScrumSettingsSchema,
  ScrumSettingsWriteResultSchema,
  ScrumHandToAgentWriteResultSchema,
  ScrumReferenceMatchSchema,
  ScrumInitiativeSchema,
  ScrumInitiativeWriteResultSchema,
  ScrumBriefSprintSchema,
  ScrumSprintWriteResultSchema,
} from "../../src/generated/grpc/hagicode/project/v1/scrum_pb"
import {
  mapScrumBrief,
  mapScrumCheckReport,
  mapScrumClaim,
  mapScrumEvent,
  mapScrumHandToAgentWrite,
  mapScrumInitiative,
  mapScrumInitiativeWrite,
  mapScrumItem,
  mapScrumItemDetail,
  mapScrumItemWrite,
  mapScrumReferenceMatch,
  mapScrumSettingsWrite,
  mapScrumSprintCloseWrite,
  mapScrumSprintDetail,
  mapScrumSprintWrite,
  scrumActorToProto,
  scrumArchiveFilterToProto,
  scrumFeedLimitToProto,
  scrumItemAcceptanceToProto,
  scrumItemReposToProto,
  scrumOwnerFilterToProto,
  scrumResponsibleToProto,
  scrumResult,
  scrumRevisionToProto,
  scrumSeverityToProto,
  scrumWipLimitToProto,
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
      initiativeId: "01J0000000000000000000INIT",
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
      sprintHistory: [
        create(ScrumSprintHistoryEntrySchema, {
          sprintId: "01J0000000000000000000SPR2",
          number: 2,
          outcome: "done",
        }),
      ],
      sprintId: "01J0000000000000000000SPR3",
      planned: true,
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
      initiativeId: "01J0000000000000000000INIT",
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
      sprintId: "01J0000000000000000000SPR3",
      planned: true,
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
    expect(item.sprintHistory).toEqual([{ sprintId: "01J0000000000000000000SPR2", number: 2, outcome: "done" }])
  })

  it("maps an unowned, unsprinted item with every optional field as null", () => {
    const item = mapScrumItem(
      create(ScrumItemSchema, {
        id: "01J0000000000000000000NONE",
        type: "task",
        title: "Idea",
        status: "todo",
      }),
    )

    expect(item).toMatchObject({
      initiativeId: null,
      severity: null,
      source: null,
      foundIn: null,
      sprintId: null,
      responsible: null,
      createdBy: null,
      createdAt: null,
      closedAt: null,
      archivedAt: null,
      blockedSince: null,
      links: [],
      sprintHistory: [],
      repos: [],
      acceptance: [],
      planned: false,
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

describe("mapScrumInitiative and mapScrumSprintDetail", () => {
  it("maps an initiative with its archive state", () => {
    const initiative = mapScrumInitiative(
      create(ScrumInitiativeSchema, {
        id: "01J0000000000000000000INIT",
        title: "Scrum",
        goal: "Plan the backlog",
        priority: "high",
        status: "active",
        createdBy: create(ScrumActorSchema, { kind: "human", id: "local" }),
        createdAt: at("2026-11-20T00:00:00Z"),
        archived: false,
        revision: 2,
      }),
    )

    expect(initiative).toEqual({
      id: "01J0000000000000000000INIT",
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
    })
  })

  it("maps a sprint detail with its counts and items, and a sprint without a WIP limit as null", () => {
    const detail = mapScrumSprintDetail(
      create(ScrumSprintDetailSchema, {
        sprint: create(ScrumSprintSchema, {
          id: "01J0000000000000000000SPR3",
          number: 3,
          goal: "voice input works",
          start: "2026-11-24",
          end: "2026-11-30",
          status: "active",
          committed: ["01J0000000000000000000ITEM"],
          startedAt: at("2026-11-24T00:00:00Z"),
          revision: 5,
        }),
        done: 1,
        total: 6,
        offPlan: 1,
        inProgress: 1,
        wipExceeded: false,
        overdue: false,
        daysLeft: 0,
        items: [create(ScrumItemSchema, { id: "01J0000000000000000000ITEM", status: "in-progress" })],
      }),
    )

    expect(detail.sprint).toMatchObject({
      number: 3,
      start: "2026-11-24",
      end: "2026-11-30",
      wipLimit: null,
      committed: ["01J0000000000000000000ITEM"],
      reportPath: null,
      startedAt: "2026-11-24T00:00:00.000Z",
      closedAt: null,
      revision: 5,
    })
    expect(detail).toMatchObject({ done: 1, total: 6, offPlan: 1, inProgress: 1, daysLeft: 0 })
    expect(detail.items.map((item) => item.status)).toEqual(["in-progress"])
  })

  it("keeps a WIP limit of zero and reads a set one", () => {
    const detail = mapScrumSprintDetail(
      create(ScrumSprintDetailSchema, {
        sprint: create(ScrumSprintSchema, { id: "s", number: 1, wipLimit: 0 }),
      }),
    )

    expect(detail.sprint.wipLimit).toBe(0)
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

  it("maps an initiative and a settings write", () => {
    expect(
      mapScrumInitiativeWrite(
        create(ScrumInitiativeWriteResultSchema, {
          succeeded: true,
          initiative: create(ScrumInitiativeSchema, { id: "n" }),
        }),
      ).initiative?.id,
    ).toBe("n")
    expect(
      mapScrumSettingsWrite(
        create(ScrumSettingsWriteResultSchema, {
          succeeded: true,
          settings: create(ScrumSettingsSchema, {
            sprintLengthDays: 14,
            defaultDefinitionOfDone: "tests pass",
          }),
        }),
      ).settings,
    ).toMatchObject({
      sprintLengthDays: 14,
      defaultDefinitionOfDone: "tests pass",
      updatedAt: null,
    })
  })

  it("maps a sprint close with its summary and the number it carried into", () => {
    // Backend numbers: closedOther 2 includes the 2 won't-do items, so the CLI's closedOther is 0.
    // Backend invariant: done + closedOther + carried = total (2 + 2 + 2 = 6).
    const result = mapScrumSprintCloseWrite(
      create(ScrumSprintCloseWriteResultSchema, {
        succeeded: true,
        sprint: create(ScrumSprintSchema, { id: "s", number: 3, status: "closed" }),
        summary: create(ScrumCloseSummarySchema, {
          total: 6,
          done: 2,
          closedOther: 2,
          notDone: 2,
          carried: 2,
          offPlan: 1,
          carriedIntoSprintNumber: 4,
        }),
      }),
    )

    expect(result.sprint?.status).toBe("closed")
    expect(result.summary).toEqual({
      total: 6,
      done: 2,
      closedOther: 0,
      notDone: 2,
      carried: 2,
      offPlan: 1,
      carriedIntoSprintNumber: 4,
    })
  })

  it("subtracts the won't-do items from the backend closedOther, so the CLI buckets do not overlap", () => {
    // Backend: closedOther 5 includes 2 won't-do items, so 3 were closed for another reason. Invariant: 1 + 5 + 2 = 8.
    const summary = mapScrumSprintCloseWrite(
      create(ScrumSprintCloseWriteResultSchema, {
        succeeded: true,
        summary: create(ScrumCloseSummarySchema, {
          total: 8,
          done: 1,
          closedOther: 5,
          notDone: 2,
          carried: 2,
          offPlan: 0,
        }),
      }),
    ).summary

    expect(summary?.closedOther).toBe(3)
    expect(summary?.notDone).toBe(2)
  })

  it("clamps the CLI closedOther at 0 when the backend reports fewer closedOther than notDone", () => {
    // Not a state the backend produces (notDone is a subset of closedOther); the clamp keeps the CLI count from going negative.
    const summary = mapScrumSprintCloseWrite(
      create(ScrumSprintCloseWriteResultSchema, {
        succeeded: true,
        summary: create(ScrumCloseSummarySchema, {
          total: 3,
          done: 1,
          closedOther: 1,
          notDone: 2,
          carried: 0,
          offPlan: 0,
        }),
      }),
    ).summary

    expect(summary?.closedOther).toBe(0)
  })

  it("maps a close summary without a carried sprint as null for that number", () => {
    const result = mapScrumSprintCloseWrite(
      create(ScrumSprintCloseWriteResultSchema, {
        succeeded: true,
        summary: create(ScrumCloseSummarySchema, { total: 1 }),
      }),
    )

    expect(result.summary?.carriedIntoSprintNumber).toBeNull()
  })

  it("maps a sprint write whose sprint is absent to null", () => {
    expect(mapScrumSprintWrite(create(ScrumSprintWriteResultSchema, { succeeded: false, conflict: "missing" }))).toEqual({
      succeeded: false,
      conflict: "missing",
      sprint: null,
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

  it("maps the brief: the sprint, the three sections and the orphan count", () => {
    const brief = mapScrumBrief(
      create(ScrumBriefSchema, {
        sprint: create(ScrumBriefSprintSchema, {
          id: "s",
          number: 3,
          goal: "voice",
          start: "2026-11-24",
          end: "2026-11-30",
          done: 1,
          total: 6,
        }),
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
        orphanCount: 2,
      }),
    )

    expect(brief.sprint).toEqual({
      id: "s",
      number: 3,
      goal: "voice",
      start: "2026-11-24",
      end: "2026-11-30",
      done: 1,
      total: 6,
    })
    expect(brief.mine.more).toBe(4)
    expect(brief.mine.entries[0]).toMatchObject({ reason: null, viaState: "alive" })
    expect(brief.next).toEqual({ entries: [], more: 0 })
    expect(brief.attention.entries[0]).toMatchObject({ reason: "blocked-longest", viaState: null })
    expect(brief.orphanCount).toBe(2)
  })

  it("maps the block reason of a blocked entry (null when unset) and the triage count", () => {
    const brief = mapScrumBrief(
      create(ScrumBriefSchema, {
        mine: {},
        next: {},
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

  it("maps the report text of a closed sprint, and null when the sprint has none", () => {
    const withReport = mapScrumSprintDetail(
      create(ScrumSprintDetailSchema, {
        sprint: create(ScrumSprintSchema, { id: "s", number: 3, status: "closed" }),
        reportMarkdown: "# Report\n",
      }),
    )
    const without = mapScrumSprintDetail(
      create(ScrumSprintDetailSchema, {
        sprint: create(ScrumSprintSchema, { id: "s", number: 3 }),
      }),
    )

    expect(withReport.reportMarkdown).toBe("# Report\n")
    expect(without.reportMarkdown).toBeNull()
  })

  it("maps a brief with no active sprint to a null sprint", () => {
    const brief = mapScrumBrief(create(ScrumBriefSchema, { mine: {}, next: {}, attention: {} }))

    expect(brief.sprint).toBeNull()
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

  it("marks a WIP limit removal as unset, and sets a zero or a given limit", () => {
    expect(scrumWipLimitToProto(null)).toEqual({ wipLimit: undefined, unsetWipLimit: true })
    expect(scrumWipLimitToProto(undefined)).toEqual({ wipLimit: undefined, unsetWipLimit: false })
    expect(scrumWipLimitToProto(0)).toEqual({ wipLimit: 0, unsetWipLimit: false })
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

    const sprint = create(UpdateScrumSprintRequestSchema, {
      actor: scrumActorToProto(agent),
      sprintId: "01J0000000000000000000SPR3",
      expectedRevision: 2,
      ...scrumWipLimitToProto(3),
    })
    expect(onTheWire(UpdateScrumSprintRequestSchema, sprint)).toMatchObject({
      expectedRevision: 2,
      wipLimit: 3,
      unsetWipLimit: false,
    })
  })

  it("builds the list, feed and assign requests that survive a binary round trip", () => {
    const list = create(ListScrumItemsRequestSchema, {
      ...scrumOwnerFilterToProto("none"),
      archive: scrumArchiveFilterToProto(undefined),
    })
    expect(onTheWire(ListScrumItemsRequestSchema, list)).toMatchObject({
      archive: "active",
      ownerKind: "none",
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

    const sprintRead = create(GetScrumSprintRequestSchema, {})
    expect(sprintRead.sprintId).toBeUndefined()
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
