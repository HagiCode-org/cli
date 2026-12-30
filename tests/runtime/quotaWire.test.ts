import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { create, toJson } from "@bufbuild/protobuf"
import { connectNodeAdapter } from "@connectrpc/connect-node"
import { afterEach, describe, expect, it } from "vite-plus/test"
import {
  EndCommandsRequestSchema,
  QuotaDispatchService,
  SendCommandRequestSchema,
  UpdateAgentPolicyRequestSchema,
  PreviewCommandRequestSchema,
  SaveCommandTemplateRequestSchema,
  DeleteCommandTemplateRequestSchema,
  ListDispatchRecordsRequestSchema,
  UpdateSessionPoliciesRequestSchema,
  GetDispatchOverviewRequestSchema,
  GetDispatchOverviewResponseSchema,
} from "../../src/generated/grpc/hagicode/coordination/v1/quota_dispatch_pb"
import { runCli } from "../../src/main"
import { createDefaultDependencies } from "../../src/runtime/commandContext"

const servers: Server[] = []

/**
 * A gRPC-Web stub of QuotaDispatchService under /grpc that records each request in its protobuf JSON form.
 * With `withRates` false it behaves like an older server: the same windows, none carrying `rate`.
 */
async function stubBackend(withRates = true) {
  const requests: unknown[] = []
  const rate = (value: object) => (withRates ? value : undefined)
  const handler = connectNodeAdapter({
    requestPathPrefix: "/grpc",
    routes: (router) => {
      router.service(QuotaDispatchService, {
        getDispatchOverview: (request) => {
          requests.push(toJson(GetDispatchOverviewRequestSchema, request))
          return create(GetDispatchOverviewResponseSchema, {
            result: {
              agents: [
                {
                  agentType: "ClaudeCodeCli",
                  sessionCount: 2,
                  source: {
                    remainingPercent: 0,
                    level: "exhausted",
                    windows: [
                      {
                        kind: "session",
                        remainingPercent: 52,
                        windowMinutes: 300,
                        resetsAt: { seconds: 1800000000n },
                        rate: rate({ actualPercentPerHour: 24, availablePercentPerHour: 16, verdict: "fast", exhaustsAt: { seconds: 1799990000n } }),
                      },
                      // A real zero reading must survive; a weekly window with plenty of room is "spare".
                      {
                        kind: "weekly",
                        remainingPercent: 45,
                        windowMinutes: 10080,
                        resetsAt: { seconds: 1800600000n },
                        rate: rate({ actualPercentPerHour: 0, availablePercentPerHour: 0.29, verdict: "spare" }),
                      },
                      // Unknown carries its reason and no actual rate.
                      { kind: "premium_interactions", remainingPercent: 0, rate: rate({ verdict: "unknown", reason: "empty" }) },
                      // A window without rate is not given a default one.
                      { kind: "gemini-5h", remainingPercent: 30 },
                    ],
                  },
                },
              ],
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
        updateAgentPolicy: (request) => {
          requests.push(toJson(UpdateAgentPolicyRequestSchema, request))
          return { result: request.body?.policy }
        },
        previewCommand: (request) => {
          requests.push(toJson(PreviewCommandRequestSchema, request))
          return { result: { immediate: 2 } }
        },
        listCommandTemplates: () => ({ result: [{ id: "t1", name: "Wrap" }] }),
        saveCommandTemplate: (request) => {
          requests.push(toJson(SaveCommandTemplateRequestSchema, request))
          return { result: { id: "t1", name: "Wrap" } }
        },
        deleteCommandTemplate: (request) => {
          requests.push(toJson(DeleteCommandTemplateRequestSchema, request))
          return { result: true }
        },
        listDispatchRecords: (request) => {
          requests.push(toJson(ListDispatchRecordsRequestSchema, request))
          return { result: [{ id: "r1", sessionId: "s1", kind: "command" }] }
        },
        listResourceWaits: () => ({ result: [{ sessionId: "s1", resourceNames: ["domain-test"] }] }),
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

    requests.length = 0
    expect((await run(url, "quota", "command", "preview", "--all", "--text", "Slow")).immediate).toBe(2)
    expect((await run(url, "quota", "command", "template", "list")).templates[0].id).toBe("t1")
    await run(url, "quota", "command", "template", "save", "--name", "Wrap", "--text", "Stop")
    expect(await run(url, "quota", "command", "template", "delete", "--id", "t1")).toEqual({ deleted: true })
    expect((await run(url, "quota", "records", "--session", "s1", "--limit", "5")).records[0].kind).toBe("command")
    expect((await run(url, "quota", "waits")).waits[0].resourceNames).toEqual(["domain-test"])

    expect(requests).toEqual([
      { body: { scope: "all", text: "Slow", preset: "custom", endRule: "oneOff" } },
      { body: { name: "Wrap", text: "Stop", preset: "custom", endRule: "oneOff" } },
      { id: "t1" },
      { sessionId: "s1", limit: 5 },
    ])
  })

  it("passes each window rate through as the backend sets it", async () => {
    const { url } = await stubBackend()

    const windows = (await run(url, "quota", "overview")).agents[0].source.windows
    expect(windows[0].rate).toEqual({ actualPercentPerHour: 24, availablePercentPerHour: 16, verdict: "fast", exhaustsAt: expect.any(String) })
    // Zero is a real reading and stays; an unset rate is not filled in.
    expect(windows[1].rate).toEqual({ actualPercentPerHour: 0, availablePercentPerHour: 0.29, verdict: "spare" })
    // Unknown has its reason and no actual rate, and no exhaustion time.
    expect(windows[2].rate).toEqual({ verdict: "unknown", reason: "empty" })
    expect(windows[2].rate).not.toHaveProperty("actualPercentPerHour")
    expect(windows[2].rate).not.toHaveProperty("exhaustsAt")
    // A window the backend gave no rate has no rate key at all.
    expect(windows[3]).toEqual({ kind: "gemini-5h", remainingPercent: 30 })
    expect(windows[3]).not.toHaveProperty("rate")
  })

  it("leaves the rate out of every window when the server does not send one", async () => {
    const { url } = await stubBackend(false)

    const windows = (await run(url, "quota", "overview")).agents[0].source.windows
    expect(windows).toHaveLength(4)
    for (const window of windows) {
      expect(window).not.toHaveProperty("rate")
    }
  })
})
