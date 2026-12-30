import { describe, expect, it, vi } from "vite-plus/test"
import { QUOTA_PRESET_TEXTS } from "../../src/commands/quota"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import type { QuotaOverview, QuotaSourceWindow } from "../../src/runtime/quotaTypes"
import { createDependencies } from "./testHelpers"

const overview: QuotaOverview = {
  agents: [
    {
      agentType: "ClaudeCodeCli",
      sessionCount: 1,
      policy: { warningPercent: 15, lowAction: "decide", surplusAction: "notify", resetAction: "resume", surplusWithinMinutes: 30, surplusMinRemainingPercent: 30 },
      source: { sourceKey: "claude", dataSource: "tokenMonitor", providerId: "claude", stale: false, remainingPercent: 42, level: "normal", surplus: false, windows: [] },
    },
  ],
  sessions: [
    {
      sessionId: "session-1",
      title: "Translate docs",
      agentType: "ClaudeCodeCli",
      status: "Running",
      override: { lowAction: "suspend" },
      effective: { origin: "override", action: "suspend", reason: "session override" },
    },
  ],
  commands: [{ id: "c1", batchId: "b1", tier: "session", sessionIds: ["session-1"], text: "Slow down", preset: "saveQuota", endRule: "nextReset", state: "live" }],
}

async function run(...args: string[]) {
  const context = createDependencies({
    getQuotaOverview: vi.fn().mockResolvedValue(overview),
    updateQuotaSessionPolicies: vi.fn().mockResolvedValue(overview.sessions),
    sendQuotaCommand: vi.fn().mockResolvedValue({
      batchId: "b1",
      commandIds: ["c1"],
      actual: { immediate: 1, waiting: 0, skipped: 0, targets: [{ sessionId: "session-1", title: "Translate docs", agentType: "ClaudeCodeCli", outcome: "immediate" }] },
    }),
    endQuotaCommands: vi.fn().mockResolvedValue(["c1"]),
    previewQuotaCommand: vi.fn().mockResolvedValue({ immediate: 1, waiting: 0, skipped: 0, targets: [] }),
    updateQuotaAgentPolicy: vi.fn().mockImplementation(async (body) => body.policy),
    listQuotaCommandTemplates: vi.fn().mockResolvedValue([]),
    saveQuotaCommandTemplate: vi.fn().mockImplementation(async (body) => ({ ...body, id: "t1" })),
    deleteQuotaCommandTemplate: vi.fn().mockResolvedValue(false),
    listQuotaDispatchRecords: vi.fn().mockResolvedValue([]),
    listQuotaResourceWaits: vi.fn().mockResolvedValue([{ sessionId: "session-1", resourceNames: ["domain-test"], queuedResourceNames: [] }]),
  })
  const code = await runCli(["node", "hagi", ...args], context.dependencies)
  return { ...context, code, out: context.stdout.join(""), err: context.stderr.join("") }
}

describe("hagi quota", () => {
  it("shows the overview as tables and as JSON", async () => {
    const human = await run("quota", "overview")
    expect(human.code).toBe(0)
    expect(human.api.getQuotaOverview).toHaveBeenCalledWith([])
    expect(human.out).toContain("ClaudeCodeCli")
    expect(human.out).toContain("override:suspend")
    expect(human.out).toContain("lowAction=suspend")
    expect(human.out).toContain("c1")

    const json = await run("quota", "overview", "--sessions", "a,b", "--sessions", "a", "--json")
    expect(json.api.getQuotaOverview).toHaveBeenCalledWith(["a", "b"])
    expect(JSON.parse(json.out).agents[0].source.remainingPercent).toBe(42)
  })

  it("sends a preset command with the preset text and a new request id", async () => {
    const sent = await run("quota", "command", "send", "--sessions", "session-1", "--preset", "saveQuota", "--end-rule", "nextReset")
    expect(sent.code).toBe(0)
    expect(sent.api.sendQuotaCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: "sessions",
        sessionIds: ["session-1"],
        preset: "saveQuota",
        endRule: "nextReset",
        text: QUOTA_PRESET_TEXTS.saveQuota,
        clientRequestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      }),
    )
    expect(sent.out).toContain("Sent c1: 1 immediate")
  })

  it("keeps a given text and request id for an agent type", async () => {
    const sent = await run("quota", "command", "send", "--agent", "CodexCli", "--include-new-sessions", "--text", "Hold on", "--request-id", "r1", "--end-rule", "time", "--ends-at", "2027-01-01T00:00:00Z")
    expect(sent.code).toBe(0)
    expect(sent.api.sendQuotaCommand).toHaveBeenCalledWith(
      expect.objectContaining({ scope: "agent", agentType: "CodexCli", includeNewSessions: true, preset: "custom", text: "Hold on", clientRequestId: "r1", endsAt: "2027-01-01T00:00:00.000Z" }),
    )
  })

  it("refuses an unclear command before calling the backend", async () => {
    for (const args of [
      ["--preset", "saveQuota"],
      ["--all", "--sessions", "s", "--preset", "saveQuota"],
      ["--sessions", "s"],
      ["--sessions", "s", "--preset", "nope"],
      ["--sessions", "s", "--preset", "wrapUp", "--end-rule", "time"],
      ["--sessions", "s", "--preset", "wrapUp", "--include-new-sessions"],
    ]) {
      const refused = await run("quota", "command", "send", ...args)
      expect(refused.code).toBe(EXIT_CODES.USAGE)
      expect(refused.api.sendQuotaCommand).not.toHaveBeenCalled()
    }
  })

  it("ends commands by id only", async () => {
    const ended = await run("quota", "command", "end", "--id", "c1", "--id", "c2")
    expect(ended.code).toBe(0)
    expect(ended.api.endQuotaCommands).toHaveBeenCalledWith(["c1", "c2"])

    const refused = await run("quota", "command", "end")
    expect(refused.code).toBe(EXIT_CODES.USAGE)
    expect(refused.api.endQuotaCommands).not.toHaveBeenCalled()
  })

  it("changes only the given policy fields", async () => {
    const set = await run("quota", "policy", "set", "--sessions", "session-1", "--low-action", "suspend", "--warning-percent", "47")
    expect(set.code).toBe(0)
    expect(JSON.parse(JSON.stringify(set.api.updateQuotaSessionPolicies.mock.calls[0][0]))).toEqual({
      sessionIds: ["session-1"],
      lowAction: { mode: "override", value: "suspend" },
      warningPercent: { mode: "override", value: 47 },
    })

    const restore = await run("quota", "policy", "set", "--sessions", "session-1", "--low-action", "inherit", "--warning-percent", "inherit")
    expect(restore.api.updateQuotaSessionPolicies).toHaveBeenCalledWith(expect.objectContaining({ lowAction: { mode: "inherit" }, warningPercent: { mode: "inherit" } }))

    for (const args of [[], ["--warning-percent", "0"], ["--low-action", "stop"]]) {
      const refused = await run("quota", "policy", "set", "--sessions", "session-1", ...args)
      expect(refused.code).toBe(EXIT_CODES.USAGE)
      expect(refused.api.updateQuotaSessionPolicies).not.toHaveBeenCalled()
    }
  })

  it("previews a command without sending it", async () => {
    const preview = await run("quota", "command", "preview", "--all", "--preset", "wrapUp")
    expect(preview.code).toBe(0)
    expect(preview.api.previewQuotaCommand.mock.calls[0][0]).not.toHaveProperty("clientRequestId")
    expect(preview.api.sendQuotaCommand).not.toHaveBeenCalled()
    expect(preview.out).toContain("Nothing was sent")
  })

  it("keeps the omitted fields of an agent policy and turns the pause line off", async () => {
    const set = await run("quota", "policy", "set-agent", "--agent", "ClaudeCodeCli", "--low-action", "slow", "--pause-percent", "off")
    expect(set.code).toBe(0)
    const body = set.api.updateQuotaAgentPolicy.mock.calls[0][0]
    expect(body.policy).toMatchObject({ warningPercent: 15, lowAction: "slow", resetAction: "resume" })
    expect(body.policy.pausePercent).toBeUndefined()

    for (const args of [["--agent", "ClaudeCodeCli"], ["--agent", "Nope", "--low-action", "slow"], ["--low-action", "slow"]]) {
      const refused = await run("quota", "policy", "set-agent", ...args)
      expect(refused.code).toBe(EXIT_CODES.USAGE)
      expect(refused.api.updateQuotaAgentPolicy).not.toHaveBeenCalled()
    }
  })

  it("lists, saves and deletes saved commands", async () => {
    expect((await run("quota", "command", "template", "list")).out).toContain("No saved commands")

    const saved = await run("quota", "command", "template", "save", "--name", "Wrap", "--preset", "wrapUp")
    expect(saved.api.saveQuotaCommandTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "", name: "Wrap", text: QUOTA_PRESET_TEXTS.wrapUp, endRule: "oneOff" }),
    )
    expect(saved.out).toContain("Saved t1")

    const deleted = await run("quota", "command", "template", "delete", "--id", "t9")
    expect(deleted.api.deleteQuotaCommandTemplate).toHaveBeenCalledWith("t9")
    expect(deleted.out).toContain("No saved command matched")
  })

  it("reads records and resource waits", async () => {
    const records = await run("quota", "records", "--session", "session-1", "--limit", "5")
    expect(records.api.listQuotaDispatchRecords).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "session-1", limit: 5 }))
    expect((await run("quota", "records", "--limit", "501")).code).toBe(EXIT_CODES.USAGE)
    expect((await run("quota", "waits")).out).toContain("domain-test")
  })

  it("shows every account window with its rate in a Windows table after the agent table", async () => {
    const rated = withWindows(overview, [
      { kind: "session", remainingPercent: 52, resetsAt: "2026-12-30T23:50:00Z", rate: { actualPercentPerHour: 24, availablePercentPerHour: 16, verdict: "fast" } },
      { kind: "weekly", remainingPercent: 45, resetsAt: "2027-01-06T04:29:25Z", windowMinutes: 10080, rate: { actualPercentPerHour: 0, availablePercentPerHour: 0.29, verdict: "onPace" } },
      { kind: "premium_interactions", remainingPercent: 0, rate: { verdict: "unknown", reason: "empty" } },
      { kind: "gemini-5h", remainingPercent: 30 },
    ])
    const out = (await runWith(rated, "quota", "overview")).out

    // "Sessions" also ends the agent table's header line, so the section is cut at the blank line before the Sessions heading.
    const windowsSection = out.slice(out.indexOf("Windows\n"), out.indexOf("\n\nSessions\n"))
    const lines = windowsSection.trimEnd().split("\n")
    expect(lines[0]).toBe("Windows")
    expect(lines[1]).toMatch(/^Agent\s+Window\s+Remaining %\s+Resets At\s+Actual %\/h\s+Available %\/h\s+Verdict$/)
    expect(lines[3]).toMatch(/^ClaudeCodeCli\s+session\s+52\s+2026-12-30T23:50:00Z\s+24\.00\s+16\.00\s+fast$/)
    expect(lines[4]).toMatch(/^ClaudeCodeCli\s+weekly\s+45\s+2027-01-06T04:29:25Z\s+0\.00\s+0\.29\s+onPace$/)
    expect(lines[5]).toMatch(/^ClaudeCodeCli\s+premium_interactions\s+0\s+-\s+-\s+-\s+unknown \(empty\)$/)
    expect(lines[6]).toMatch(/^ClaudeCodeCli\s+gemini-5h\s+30\s+-\s+-\s+-\s+-$/)
    expect(lines).toHaveLength(7)
    expect(out.indexOf("Windows\n")).toBeGreaterThan(out.indexOf("Quota by agent\n"))
  })

  it("prints no Windows section, and the same output as before, when no window carries a rate", async () => {
    const withoutRates = withWindows(overview, [
      { kind: "session", remainingPercent: 52, resetsAt: "2026-12-30T23:50:00Z" },
      { kind: "weekly", remainingPercent: 45, windowMinutes: 10080 },
    ])
    const before = (await runWith(overview, "quota", "overview")).out
    const after = (await runWith(withoutRates, "quota", "overview")).out

    expect(after).not.toContain("Windows")
    expect(after).toBe(before)
  })
})

/** The overview with the given account windows on its one agent. */
function withWindows(base: QuotaOverview, windows: QuotaSourceWindow[]): QuotaOverview {
  const [agent] = base.agents
  return { ...base, agents: [{ ...agent, source: { ...agent.source!, windows } }] }
}

async function runWith(custom: QuotaOverview, ...args: string[]) {
  const context = createDependencies({ getQuotaOverview: vi.fn().mockResolvedValue(custom) })
  const code = await runCli(["node", "hagi", ...args], context.dependencies)
  return { code, out: context.stdout.join("") }
}
