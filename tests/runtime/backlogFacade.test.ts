import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { create, type Message } from "@bufbuild/protobuf"
import { Code, ConnectError } from "@connectrpc/connect"
import { connectNodeAdapter } from "@connectrpc/connect-node"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test"
import {
  ClaimBacklogItemResponseSchema,
  ListBacklogItemsResponseSchema,
  BacklogClaimResultSchema,
  BacklogItemSchema,
  BacklogItemWriteResultSchema,
  BacklogService,
  UpdateBacklogItemResponseSchema,
  GetBacklogBriefResponseSchema,
  BacklogBriefSchema,
  BacklogBriefSectionSchema,
  BacklogResponsibleSchema,
  BacklogRefSchema,
  CloseBacklogItemResponseSchema,
  ListBacklogFeedResponseSchema,
  BacklogEventSchema,
  BacklogActorSchema,
} from "../../src/generated/grpc/hagicode/project/v1/backlog_pb"
import { configureApiRuntime } from "../../src/runtime/apiRuntime"
import { createGrpcHagiApi, type HagiApi } from "../../src/runtime/hagiApi"

/**
 * Facade check for the Backlog methods. A real gRPC-Web client talks to a local stand-in server that records each request, so the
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
      router.service(BacklogService, {
        getBacklogBrief: (request: unknown): Message => {
          record("getBacklogBrief", request)
          return create(GetBacklogBriefResponseSchema, {
            result: create(BacklogBriefSchema, {
              mine: create(BacklogBriefSectionSchema, { entries: [], more: 0 }),
              next: create(BacklogBriefSectionSchema, { entries: [], more: 0 }),
              attention: create(BacklogBriefSectionSchema, { entries: [], more: 0 }),
              due: create(BacklogBriefSectionSchema, { entries: [], more: 0 }),
              orphanCount: 1,
            }),
          })
        },
        listBacklogItems: (request: unknown): Message => {
          record("listBacklogItems", request)
          return create(ListBacklogItemsResponseSchema, {
            result: [create(BacklogItemSchema, { id: "i1", status: "todo", revision: 3 })],
          })
        },
        claimBacklogItem: (request: unknown): Message => {
          record("claimBacklogItem", request)
          return create(ClaimBacklogItemResponseSchema, {
            result: create(BacklogClaimResultSchema, {
              succeeded: false,
              rejection: "owned",
              owner: create(BacklogResponsibleSchema, {
                kind: "agent",
                id: "agent-3",
                via: create(BacklogRefSchema, { kind: "session", id: "z9" }),
              }),
            }),
          })
        },
        updateBacklogItem: (request: unknown): Message => {
          record("updateBacklogItem", request)
          return create(UpdateBacklogItemResponseSchema, {
            result: create(BacklogItemWriteResultSchema, {
              succeeded: false,
              conflict: "stale",
              item: create(BacklogItemSchema, { id: "i1", revision: 5 }),
            }),
          })
        },
        closeBacklogItem: (request: unknown): Message => {
          record("closeBacklogItem", request)
          if (refuseClose) {
            throw new ConnectError("the item is not in progress", Code.FailedPrecondition)
          }
          return create(CloseBacklogItemResponseSchema, {
            result: create(BacklogItemWriteResultSchema, {
              succeeded: true,
              conflict: "",
              item: create(BacklogItemSchema, { id: "i1", status: "done" }),
            }),
          })
        },
        listBacklogFeed: (request: unknown): Message => {
          record("listBacklogFeed", request)
          return create(ListBacklogFeedResponseSchema, {
            result: [
              create(BacklogEventSchema, {
                action: "item.claim",
                actor: create(BacklogActorSchema, { kind: "agent", id: "agent-7" }),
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

describe("Backlog facade coverage", () => {
  it("has a facade method for every RPC of BacklogService", () => {
    const api = createGrpcHagiApi() as unknown as Record<string, unknown>
    const rpcs = BacklogService.methods.map((method) => method.localName)

    expect(rpcs.length).toBe(28)
    expect(rpcs.filter((name) => typeof api[name] !== "function")).toEqual([])
  })

  it("exposes no delete or remove method for Backlog", () => {
    const api = createGrpcHagiApi() as unknown as Record<string, unknown>
    const backlogNames = Object.keys(api).filter((name) => name.includes("Backlog"))

    expect(backlogNames.length).toBe(28)
    expect(backlogNames.filter((name) => /delete|remove/i.test(name))).toEqual([])
  })
})

describe("Backlog facade calls", () => {
  it("sends the actor and returns the brief with no milestones", async () => {
    const api: HagiApi = createGrpcHagiApi()

    const brief = await api.getBacklogBrief(actor)

    expect(calls).toEqual([
      {
        method: "getBacklogBrief",
        request: expect.objectContaining({
          actor: expect.objectContaining({ kind: "agent", id: "agent-7", session: "a1b2" }),
        }),
      },
    ])
    expect(brief).toMatchObject({ milestones: [], overdueCount: 0, orphanCount: 1, mine: { entries: [], more: 0 } })
  })

  it("lists items with the unowned filter and maps each item", async () => {
    const api = createGrpcHagiApi()

    const items = await api.listBacklogItems({ owner: "none" })

    expect(calls[0]).toMatchObject({
      method: "listBacklogItems",
      request: { ownerKind: "none", archive: "active" },
    })
    expect(items).toEqual([expect.objectContaining({ id: "i1", status: "todo", revision: 3 })])
  })

  it("returns a refused claim as a result with its owner, not as an error", async () => {
    const api = createGrpcHagiApi()

    const claim = await api.claimBacklogItem({ actor, itemId: "i1" })

    expect(calls[0]).toMatchObject({ method: "claimBacklogItem", request: { itemId: "i1" } })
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

    const write = await api.updateBacklogItem({
      actor,
      itemId: "i1",
      expectedRevision: null,
      severity: null,
      acceptance: ["one"],
    })

    expect(calls[0]).toMatchObject({
      method: "updateBacklogItem",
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

    const write = await api.closeBacklogItem({
      actor,
      itemId: "i1",
      expectedRevision: 4,
      outcome: "completed",
      note: "merged",
    })

    expect(calls[0]).toMatchObject({
      method: "closeBacklogItem",
      request: { itemId: "i1", expectedRevision: 4, outcome: "completed", note: "merged" },
    })
    expect(write).toEqual({
      succeeded: true,
      conflict: null,
      item: expect.objectContaining({ id: "i1", status: "done" }),
    })

    await api.closeBacklogItem({ actor, itemId: "i1", expectedRevision: 4, outcome: "completed" })
    expect(calls[1]).toMatchObject({
      method: "closeBacklogItem",
      request: { itemId: "i1", expectedRevision: 4, outcome: "completed", note: "" },
    })
  })

  it("passes a rule refusal through as the error the backend raised", async () => {
    refuseClose = true
    const api = createGrpcHagiApi()

    const failure = await api
      .closeBacklogItem({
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

    const events = await api.listBacklogFeed({ who: "agent" })

    expect(calls[0]).toMatchObject({
      method: "listBacklogFeed",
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
