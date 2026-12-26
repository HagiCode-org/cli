import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { create, toJson } from "@bufbuild/protobuf"
import { connectNodeAdapter } from "@connectrpc/connect-node"
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test"
import {
  ActivityLedgerService,
  ListActivitiesRequestSchema,
  ListActivitiesResponseSchema,
  type ListActivitiesRequest,
} from "../../src/generated/grpc/hagicode/platform/v1/activity_pb"
import { configureApiRuntime } from "../../src/runtime/apiRuntime"
import { createGrpcHagiApi } from "../../src/runtime/hagiApi"

/** A real gRPC-Web client against a local server: what `listActivities` sends and what it returns. */

let server: Server
let requests: ListActivitiesRequest[] = []

beforeAll(async () => {
  const handler = connectNodeAdapter({
    requestPathPrefix: "/grpc",
    routes: (router) => {
      router.service(ActivityLedgerService, {
        listActivities: (request) => {
          requests.push(request)
          return create(ListActivitiesResponseSchema, {
            agentEntries: [
              {
                seq: 3n,
                at: { seconds: 1798192800n, nanos: 0 },
                actor: "agent",
                via: "cli",
                actorSessionId: "session-agent",
                action: "session.send",
                count: 2,
                data: { source: "message" },
              },
            ],
          })
        },
      })
    },
  })
  server = createServer(handler)
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  configureApiRuntime({ baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }, {})
})

afterAll(async () => {
  server.closeAllConnections()
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

describe("listActivities facade method", () => {
  it("sends the filters and returns both lists as plain entries", async () => {
    const lists = await createGrpcHagiApi().listActivities({
      actor: "agent",
      action: "session.*",
      sessionId: "session-agent",
      since: "2026-12-25T10:00:00.000Z",
      limit: 20,
    })

    expect(toJson(ListActivitiesRequestSchema, requests[0]!)).toEqual({
      actor: "agent",
      action: "session.*",
      sessionId: "session-agent",
      since: "2026-12-25T10:00:00Z",
      limit: 20,
    })
    expect(lists).toEqual({
      user: [],
      agent: [
        {
          seq: 3,
          at: "2026-12-25T10:00:00Z",
          actor: "agent",
          via: "cli",
          actorSessionId: "session-agent",
          action: "session.send",
          count: 2,
          data: { source: "message" },
        },
      ],
    })
  })
})
