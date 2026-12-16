import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { create, type Message } from "@bufbuild/protobuf"
import { Code, ConnectError } from "@connectrpc/connect"
import { connectNodeAdapter } from "@connectrpc/connect-node"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test"
import {
  ClaimScrumItemResponseSchema,
  ListScrumItemsResponseSchema,
  ScrumClaimResultSchema,
  ScrumItemSchema,
  ScrumItemWriteResultSchema,
  ScrumService,
  UpdateScrumItemResponseSchema,
  GetScrumBriefResponseSchema,
  ScrumBriefSchema,
  ScrumBriefSectionSchema,
  ScrumResponsibleSchema,
  ScrumRefSchema,
  CloseScrumItemResponseSchema,
  ListScrumFeedResponseSchema,
  ScrumEventSchema,
  ScrumActorSchema,
} from "../../src/generated/grpc/hagicode/project/v1/scrum_pb"
import { configureApiRuntime } from "../../src/runtime/apiRuntime"
import { createGrpcHagiApi, type HagiApi } from "../../src/runtime/hagiApi"

/**
 * Facade check for the Scrum methods. A real gRPC-Web client talks to a local stand-in server that records each request, so the
 * test sees the wire payload the facade builds. No backend is involved.
 */

type Recorded = { method: string; request: Record<string, unknown> }

let server: Server
let baseUrl: string
let calls: Recorded[]
let refuseClose: boolean

const record = (method: string, request: unknown): void => {
  calls.push({ method, request: request as Record<string, unknown> })
}

beforeAll(async () => {
  const handler = connectNodeAdapter({
    requestPathPrefix: "/grpc",
    routes: (router) => {
      router.service(ScrumService, {
        getScrumBrief: (request: unknown): Message => {
          record("getScrumBrief", request)
          return create(GetScrumBriefResponseSchema, {
            result: create(ScrumBriefSchema, {
              mine: create(ScrumBriefSectionSchema, { entries: [], more: 0 }),
              next: create(ScrumBriefSectionSchema, { entries: [], more: 0 }),
              attention: create(ScrumBriefSectionSchema, { entries: [], more: 0 }),
              due: create(ScrumBriefSectionSchema, { entries: [], more: 0 }),
              orphanCount: 1,
            }),
          })
        },
        listScrumItems: (request: unknown): Message => {
          record("listScrumItems", request)
          return create(ListScrumItemsResponseSchema, {
            result: [create(ScrumItemSchema, { id: "i1", status: "todo", revision: 3 })],
          })
        },
        claimScrumItem: (request: unknown): Message => {
          record("claimScrumItem", request)
          return create(ClaimScrumItemResponseSchema, {
            result: create(ScrumClaimResultSchema, {
              succeeded: false,
              rejection: "owned",
              owner: create(ScrumResponsibleSchema, {
                kind: "agent",
                id: "agent-3",
                via: create(ScrumRefSchema, { kind: "session", id: "z9" }),
              }),
            }),
          })
        },
        updateScrumItem: (request: unknown): Message => {
          record("updateScrumItem", request)
          return create(UpdateScrumItemResponseSchema, {
            result: create(ScrumItemWriteResultSchema, {
              succeeded: false,
              conflict: "stale",
              item: create(ScrumItemSchema, { id: "i1", revision: 5 }),
            }),
          })
        },
        closeScrumItem: (request: unknown): Message => {
          record("closeScrumItem", request)
          if (refuseClose) {
            throw new ConnectError("the item is not in progress", Code.FailedPrecondition)
          }
          return create(CloseScrumItemResponseSchema, {
            result: create(ScrumItemWriteResultSchema, {
              succeeded: true,
              conflict: "",
              item: create(ScrumItemSchema, { id: "i1", status: "done" }),
            }),
          })
        },
        listScrumFeed: (request: unknown): Message => {
          record("listScrumFeed", request)
          return create(ListScrumFeedResponseSchema, {
            result: [
              create(ScrumEventSchema, {
                action: "item.claim",
                actor: create(ScrumActorSchema, { kind: "agent", id: "agent-7" }),
              }),
            ],
          })
        },
      } as never)
    },
  })
  server = createServer(handler)
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  server.closeAllConnections()
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

beforeEach(() => {
  calls = []
  refuseClose = false
  configureApiRuntime({ baseUrl }, {})
})

const actor = { kind: "agent" as const, id: "agent-7", session: "a1b2" }

describe("Scrum facade coverage", () => {
  it("has a facade method for every RPC of ScrumService", () => {
    const api = createGrpcHagiApi() as unknown as Record<string, unknown>
    const rpcs = ScrumService.methods.map((method) => method.localName)

    expect(rpcs.length).toBe(28)
    expect(rpcs.filter((name) => typeof api[name] !== "function")).toEqual([])
  })

  it("exposes no delete or remove method for Scrum", () => {
    const api = createGrpcHagiApi() as unknown as Record<string, unknown>
    const scrumNames = Object.keys(api).filter((name) => name.includes("Scrum"))

    expect(scrumNames.length).toBe(28)
    expect(scrumNames.filter((name) => /delete|remove/i.test(name))).toEqual([])
  })
})

describe("Scrum facade calls", () => {
  it("sends the actor and returns the brief with no milestones", async () => {
    const api: HagiApi = createGrpcHagiApi()

    const brief = await api.getScrumBrief(actor)

    expect(calls).toEqual([
      {
        method: "getScrumBrief",
        request: expect.objectContaining({
          actor: expect.objectContaining({ kind: "agent", id: "agent-7", session: "a1b2" }),
        }),
      },
    ])
    expect(brief).toMatchObject({ milestones: [], overdueCount: 0, orphanCount: 1, mine: { entries: [], more: 0 } })
  })

  it("lists items with the unowned filter and maps each item", async () => {
    const api = createGrpcHagiApi()

    const items = await api.listScrumItems({ owner: "none" })

    expect(calls[0]).toMatchObject({
      method: "listScrumItems",
      request: { ownerKind: "none", archive: "active" },
    })
    expect(items).toEqual([expect.objectContaining({ id: "i1", status: "todo", revision: 3 })])
  })

  it("returns a refused claim as a result with its owner, not as an error", async () => {
    const api = createGrpcHagiApi()

    const claim = await api.claimScrumItem({ actor, itemId: "i1" })

    expect(calls[0]).toMatchObject({ method: "claimScrumItem", request: { itemId: "i1" } })
    expect(claim).toEqual({
      succeeded: false,
      rejection: "owned",
      item: null,
      owner: { kind: "agent", id: "agent-3", via: { kind: "session", id: "z9" } },
      tookOverOrphan: false,
    })
  })

  it("sends no revision as zero and a removed severity as unset, and returns the stale conflict with the latest item", async () => {
    const api = createGrpcHagiApi()

    const write = await api.updateScrumItem({
      actor,
      itemId: "i1",
      expectedRevision: null,
      severity: null,
      acceptance: ["one"],
    })

    expect(calls[0]).toMatchObject({
      method: "updateScrumItem",
      request: {
        expectedRevision: 0,
        unsetSeverity: true,
        replaceAcceptance: true,
        acceptance: ["one"],
        replaceRepos: false,
      },
    })
    expect(write).toMatchObject({
      succeeded: false,
      conflict: "stale",
      item: { id: "i1", revision: 5 },
    })
  })

  it("sends the revision it read and the close outcome and note", async () => {
    const api = createGrpcHagiApi()

    const write = await api.closeScrumItem({
      actor,
      itemId: "i1",
      expectedRevision: 4,
      outcome: "completed",
      note: "merged",
    })

    expect(calls[0]).toMatchObject({
      method: "closeScrumItem",
      request: { itemId: "i1", expectedRevision: 4, outcome: "completed", note: "merged" },
    })
    expect(write).toEqual({
      succeeded: true,
      conflict: null,
      item: expect.objectContaining({ id: "i1", status: "done" }),
    })

    await api.closeScrumItem({ actor, itemId: "i1", expectedRevision: 4, outcome: "completed" })
    expect(calls[1]).toMatchObject({
      method: "closeScrumItem",
      request: { itemId: "i1", expectedRevision: 4, outcome: "completed", note: "" },
    })
  })

  it("passes a rule refusal through as the error the backend raised", async () => {
    refuseClose = true
    const api = createGrpcHagiApi()

    const failure = await api
      .closeScrumItem({
        actor,
        itemId: "i1",
        expectedRevision: null,
        outcome: "completed",
        note: "",
      })
      .catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(ConnectError)
    expect((failure as ConnectError).code).toBe(Code.FailedPrecondition)
  })

  it("sends the feed filter and maps the events, with the actor of each", async () => {
    const api = createGrpcHagiApi()

    const events = await api.listScrumFeed({ who: "agent" })

    expect(calls[0]).toMatchObject({
      method: "listScrumFeed",
      request: { who: "agent", limit: 0 },
    })
    expect(events).toEqual([
      expect.objectContaining({
        action: "item.claim",
        actor: { kind: "agent", id: "agent-7", session: null },
      }),
    ])
  })
})
