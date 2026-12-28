import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { create, toJson } from "@bufbuild/protobuf"
import { connectNodeAdapter } from "@connectrpc/connect-node"
import { afterEach, describe, expect, it } from "vite-plus/test"
import {
  EndCommandsRequestSchema,
  QuotaDispatchService,
  SendCommandRequestSchema,
  UpdateSessionPoliciesRequestSchema,
  GetDispatchOverviewRequestSchema,
  GetDispatchOverviewResponseSchema,
} from "../../src/generated/grpc/hagicode/coordination/v1/quota_dispatch_pb"
import { runCli } from "../../src/main"
import { createDefaultDependencies } from "../../src/runtime/commandContext"

const servers: Server[] = []

/** A gRPC-Web stub of QuotaDispatchService under /grpc that records each request in its protobuf JSON form. */
async function stubBackend() {
  const requests: unknown[] = []
  const handler = connectNodeAdapter({
    requestPathPrefix: "/grpc",
    routes: (router) => {
      router.service(QuotaDispatchService, {
        getDispatchOverview: (request) => {
          requests.push(toJson(GetDispatchOverviewRequestSchema, request))
          return create(GetDispatchOverviewResponseSchema, {
            result: {
              agents: [{ agentType: "ClaudeCodeCli", sessionCount: 2, source: { remainingPercent: 0, level: "exhausted" } }],
              generatedAt: { seconds: 0n },
            },
          })
        },
        updateSessionPolicies: (request) => {
          requests.push(toJson(UpdateSessionPoliciesRequestSchema, request))
          return { result: [{ sessionId: "s1", title: "Docs", override: { lowAction: "suspend" } }] }
        },
        sendCommand: (request) => {
          requests.push(toJson(SendCommandRequestSchema, request))
          return { result: { batchId: "b1", commandIds: ["c1"], actual: { immediate: 1 } } }
        },
        endCommands: (request) => {
          requests.push(toJson(EndCommandsRequestSchema, request))
          return { result: ["c1"] }
        },
      })
    },
  })
  const server = createServer(handler)
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests }
}

async function run(url: string, ...args: string[]) {
  const stdout: string[] = []
  const stderr: string[] = []
  const dependencies = createDefaultDependencies()
  const code = await runCli(["node", "hagi", "--base-url", url, ...args, "--json"], {
    ...dependencies,
    io: { ...dependencies.io, stdout: (value) => stdout.push(value), stderr: (value) => stderr.push(value) },
  })
  expect(stderr.join("")).toBe("")
  expect(code).toBe(0)
  return JSON.parse(stdout.join(""))
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))))
})

describe("hagi quota on the wire", () => {
  it("encodes each request and decodes each result", async () => {
    const { url, requests } = await stubBackend()

    const overview = await run(url, "quota", "overview", "--sessions", "s1")
    // A spent quota is 0, which must not read as "no figure".
    expect(overview.agents[0].source.remainingPercent).toBe(0)
    expect(overview.sessions).toEqual([])
    expect(overview.commands).toEqual([])

    const policy = await run(url, "quota", "policy", "set", "--sessions", "s1", "--low-action", "suspend", "--warning-percent", "inherit")
    expect(policy.sessions[0].override).toEqual({ lowAction: "suspend" })

    const sent = await run(url, "quota", "command", "send", "--all", "--text", "Slow down", "--end-rule", "time", "--ends-at", "2027-01-01T00:00:00Z", "--request-id", "r1")
    expect(sent.commandIds).toEqual(["c1"])

    const ended = await run(url, "quota", "command", "end", "--id", "c1")
    expect(ended).toEqual({ ended: ["c1"] })

    expect(requests).toEqual([
      { sessionIds: ["s1"] },
      { body: { sessionIds: ["s1"], lowAction: { mode: "override", value: "suspend" }, warningPercent: { mode: "inherit" } } },
      { body: { scope: "all", text: "Slow down", preset: "custom", endRule: "time", endsAt: "2027-01-01T00:00:00Z", clientRequestId: "r1" } },
      { body: { commandIds: ["c1"] } },
    ])
  })
})
