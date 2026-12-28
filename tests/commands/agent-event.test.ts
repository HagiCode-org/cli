import { Command } from "commander"
import { describe, expect, it, vi } from "vite-plus/test"
import { registerAgentEventCommands, parseEventParams, parseTtlSeconds } from "../../src/commands/agent/event"
import { agentCapabilityRegistrars } from "../../src/commands/agent"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import type { SessionEventDelivery, SessionEventSubscribeResult, SessionEventSubscription, SessionEventType } from "../../src/runtime/sessionEventTypes"
import { createDependencies } from "./testHelpers"

const catalog: SessionEventType[] = [
  {
    type: "quota.threshold",
    category: "state",
    nameZh: "额度低于阈值",
    nameEn: "Quota below a threshold",
    descriptionZh: "额度剩余低于阈值时触发。",
    descriptionEn: "Fires when the remaining quota drops below the threshold.",
    repeatable: true,
    params: [
      { name: "remaining", required: true, multiple: false, valueType: "number", descriptionZh: "剩余百分比", descriptionEn: "Remaining percent", allowedValues: [] },
      { name: "agentType", required: false, multiple: false, valueType: "string", descriptionZh: "", descriptionEn: "Agent type", allowedValues: [] },
    ],
  },
  {
    type: "session.state",
    category: "state",
    nameZh: "会话状态",
    nameEn: "Session state",
    descriptionZh: "会话进入指定状态时触发。",
    descriptionEn: "Fires when a session reaches a state.",
    repeatable: false,
    params: [
      { name: "session", required: true, multiple: true, valueType: "string", descriptionZh: "", descriptionEn: "Session IDs", allowedValues: [] },
      { name: "state", required: true, multiple: false, valueType: "string", descriptionZh: "", descriptionEn: "State", allowedValues: ["completed", "failed", "cancelled", "waiting"] },
    ],
  },
]

const subscribeResult: SessionEventSubscribeResult = {
  subscriptionId: "sub-1",
  type: "session.state",
  deliveryMode: "wake",
  deliveryNote: "The target is idle; a message wakes it.",
  conditionMet: false,
  expiresAt: "2027-01-02T00:00:00Z",
}

const subscription: SessionEventSubscription = {
  id: "sub-1",
  type: "session.state",
  subscriberSessionId: "session-1",
  targetSessionId: "session-1",
  params: [
    { name: "session", values: ["a", "b"] },
    { name: "state", values: ["completed"] },
  ],
  wake: true,
  repeat: false,
  state: "active",
  createdAt: "2026-12-28T00:00:00Z",
  expiresAt: "2026-12-29T00:00:00Z",
  note: "wait for both",
  recentDeliveries: [{ id: "d-1", subscriptionId: "sub-1", type: "session.state", state: "skipped", reason: "userPaused", objectIds: ["a"], occurrences: 1 }],
}

const delivery: SessionEventDelivery = {
  id: "d-9",
  subscriptionId: "sub-1",
  type: "signal.received",
  state: "delivered",
  objectIds: ["session-2"],
  occurredAt: "2026-12-28T01:00:00Z",
  deliveredAt: "2026-12-28T01:00:02Z",
  data: "line one\n  line two",
  occurrences: 1,
}

const SESSION = { HAGI_SESSION_ID: "session-1" }

function setup(api: Parameters<typeof createDependencies>[0] = {}, env: Record<string, string> = SESSION) {
  const made = createDependencies(api)
  made.dependencies.env = { ...made.dependencies.env, ...env }
  return made
}

describe("registerAgentEventCommands", () => {
  it("is registered as an agent capability and lists every subcommand with a description", () => {
    expect(agentCapabilityRegistrars).toContain(registerAgentEventCommands)

    const agent = new Command("agent")
    registerAgentEventCommands(agent, createDependencies().dependencies)
    const event = agent.commands.find((command) => command.name() === "event")

    expect(event?.commands.map((command) => command.name()).sort()).toEqual(["emit", "list", "show", "subscribe", "types", "unsubscribe"])
    for (const sub of event?.commands ?? []) {
      expect(sub.description().length).toBeGreaterThan(0)
    }
  })
})

describe("parseEventParams", () => {
  it("groups repeated names into one parameter with its values in order", () => {
    expect(parseEventParams(["session=a", "state=completed", "session=b"])).toEqual([
      { name: "session", values: ["a", "b"] },
      { name: "state", values: ["completed"] },
    ])
  })

  it("keeps everything after the first '=' as the value", () => {
    expect(parseEventParams(["paths=a=b"])).toEqual([{ name: "paths", values: ["a=b"] }])
  })

  it("rejects an entry without a name before '='", () => {
    expect(() => parseEventParams(["novalue"])).toThrow(/not name=value/)
    expect(() => parseEventParams(["=value"])).toThrow(/not name=value/)
  })
})

describe("parseTtlSeconds", () => {
  it("reads seconds, or a number with a unit", () => {
    expect(parseTtlSeconds(undefined)).toBeUndefined()
    expect(parseTtlSeconds("90")).toBe(90)
    expect(parseTtlSeconds("90m")).toBe(5400)
    expect(parseTtlSeconds("2h")).toBe(7200)
    expect(parseTtlSeconds("7d")).toBe(604800)
  })

  it.each(["", "2w", "1.5h", "-1", "0"])("rejects %s", (value) => {
    expect(() => parseTtlSeconds(value)).toThrow()
  })
})

describe("hagi agent event types", () => {
  it("renders the server catalog in English by default and in Chinese for a Chinese runtime language", async () => {
    const english = setup({ listSessionEventTypes: vi.fn().mockResolvedValue(catalog) })
    expect(await runCli(["node", "hagi", "agent", "event", "types"], english.dependencies)).toBe(0)
    const text = english.stdout.join("")
    expect(text).toContain("quota.threshold  [state, repeatable]")
    expect(text).toContain("Quota below a threshold")
    expect(text).toContain("remaining (required, number) - Remaining percent")
    expect(text).toContain("agentType (optional, string) - Agent type")
    expect(text).toContain("state (required, string, one of completed|failed|cancelled|waiting)")
    expect(text).toContain("session (required, string, repeat --param for each value)")
    expect(text).toContain("[state, fires once]")

    const chinese = setup({ listSessionEventTypes: vi.fn().mockResolvedValue(catalog) }, { ...SESSION, HAGI_API_LANG: "zh-CN" })
    expect(await runCli(["node", "hagi", "agent", "event", "types"], chinese.dependencies)).toBe(0)
    expect(chinese.stdout.join("")).toContain("额度低于阈值")
  })

  it("shows an unknown type and its parameters exactly as the server returned them", async () => {
    const future: SessionEventType = {
      type: "future.thing",
      category: "activity",
      nameZh: "未来事件",
      nameEn: "A future event",
      descriptionZh: "",
      descriptionEn: "Only the server knows this type.",
      repeatable: false,
      params: [{ name: "mystery", required: false, multiple: false, valueType: "string", descriptionZh: "", descriptionEn: "", allowedValues: [] }],
    }
    const made = setup({ listSessionEventTypes: vi.fn().mockResolvedValue([future]) })

    expect(await runCli(["node", "hagi", "agent", "event", "types"], made.dependencies)).toBe(0)
    const text = made.stdout.join("")
    expect(text).toContain("future.thing  [activity, fires once]")
    expect(text).toContain("A future event - Only the server knows this type.")
    expect(text).toContain("mystery (optional, string)")
  })

  it("prints the catalog as JSON under types", async () => {
    const made = setup({ listSessionEventTypes: vi.fn().mockResolvedValue(catalog) })

    expect(await runCli(["node", "hagi", "agent", "event", "types", "--json"], made.dependencies)).toBe(0)
    expect(JSON.parse(made.stdout.join("")).types.map((item: SessionEventType) => item.type)).toEqual(["quota.threshold", "session.state"])
  })
})

describe("hagi agent event subscribe", () => {
  it("sends the subscriber's type, repeated --param values, and the common options", async () => {
    const made = setup({ subscribeSessionEvent: vi.fn().mockResolvedValue(subscribeResult) })

    const code = await runCli(
      [
        "node",
        "hagi",
        "agent",
        "event",
        "subscribe",
        "session.state",
        "--param",
        "session=a",
        "--param",
        "state=completed",
        "--param",
        "session=b",
        "--wake",
        "--repeat",
        "--ttl",
        "2h",
        "--note",
        "wait for both",
        "--target",
        "session-9",
      ],
      made.dependencies,
    )

    expect(code).toBe(0)
    expect(made.api.subscribeSessionEvent).toHaveBeenCalledWith({
      type: "session.state",
      params: [
        { name: "session", values: ["a", "b"] },
        { name: "state", values: ["completed"] },
      ],
      wake: true,
      repeat: true,
      ttlSeconds: 7200,
      note: "wait for both",
      targetSessionId: "session-9",
    })
  })

  it("sends no optional fields when none are given", async () => {
    const made = setup({ subscribeSessionEvent: vi.fn().mockResolvedValue(subscribeResult) })

    expect(await runCli(["node", "hagi", "agent", "event", "subscribe", "quota.threshold", "--param", "remaining=20"], made.dependencies)).toBe(0)
    expect(made.api.subscribeSessionEvent).toHaveBeenCalledWith({
      type: "quota.threshold",
      params: [{ name: "remaining", values: ["20"] }],
      wake: false,
      repeat: false,
      ttlSeconds: undefined,
      note: undefined,
      targetSessionId: undefined,
    })
  })

  it("stops with a usage error and makes no request when HAGI_SESSION_ID is missing", async () => {
    const made = setup({ subscribeSessionEvent: vi.fn() }, { HAGI_SESSION_ID: "" })

    expect(await runCli(["node", "hagi", "agent", "event", "subscribe", "quota.threshold"], made.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(made.stderr.join("") + made.stdout.join("")).toContain("HAGI_SESSION_ID")
    expect(made.api.subscribeSessionEvent).not.toHaveBeenCalled()
  })

  it("rejects a malformed --param and a blank type before any request", async () => {
    const made = setup({ subscribeSessionEvent: vi.fn() })

    expect(await runCli(["node", "hagi", "agent", "event", "subscribe", "quota.threshold", "--param", "remaining"], made.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "agent", "event", "subscribe", "   ", "--param", "remaining=1"], made.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(made.api.subscribeSessionEvent).not.toHaveBeenCalled()
  })

  it("passes a type the CLI does not know to the server unchanged", async () => {
    const made = setup({ subscribeSessionEvent: vi.fn().mockResolvedValue({ ...subscribeResult, type: "future.thing" }) })

    expect(await runCli(["node", "hagi", "agent", "event", "subscribe", "future.thing", "--param", "mystery=x"], made.dependencies)).toBe(0)
    expect(made.api.subscribeSessionEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "future.thing", params: [{ name: "mystery", values: ["x"] }] }))
    expect(made.stdout.join("")).toContain("future.thing")
  })

  it("prints the subscription in human form, with the webhook secret shown once", async () => {
    const made = setup({
      subscribeSessionEvent: vi.fn().mockResolvedValue({ ...subscribeResult, type: "webhook.received", webhookSecret: "s3cret-value", webhookPath: "/api/session-events/webhooks/sub-1" }),
    })

    expect(await runCli(["node", "hagi", "agent", "event", "subscribe", "webhook.received", "--param", "key=ci-main"], made.dependencies)).toBe(0)
    const text = made.stdout.join("")
    expect(text).toMatch(/Subscription\s+sub-1/)
    expect(text).toMatch(/Condition met now\s+no/)
    expect(text).toContain("Expires")
    expect(text).toMatch(/Webhook path\s+\/api\/session-events\/webhooks\/sub-1/)
    expect(text).toContain("s3cret-value")
    expect(text).toContain("shown once")
  })

  it("reports condition_met as Condition met now and the conditionMet JSON key", async () => {
    const met = setup({ subscribeSessionEvent: vi.fn().mockResolvedValue({ ...subscribeResult, conditionMet: true }) })
    expect(await runCli(["node", "hagi", "agent", "event", "subscribe", "system.restarting"], met.dependencies)).toBe(0)
    expect(met.stdout.join("")).toMatch(/Condition met now\s+yes/)

    const json = setup({ subscribeSessionEvent: vi.fn().mockResolvedValue({ ...subscribeResult, conditionMet: true }) })
    expect(await runCli(["node", "hagi", "agent", "event", "subscribe", "system.restarting", "--json"], json.dependencies)).toBe(0)
    const parsed = JSON.parse(json.stdout.join(""))
    expect(parsed.conditionMet).toBe(true)
    expect(parsed).not.toHaveProperty("deliveredImmediately")
  })

  it("prints the server result as JSON with --json", async () => {
    const made = setup({ subscribeSessionEvent: vi.fn().mockResolvedValue(subscribeResult) })

    expect(await runCli(["node", "hagi", "agent", "event", "subscribe", "session.state", "--json"], made.dependencies)).toBe(0)
    expect(JSON.parse(made.stdout.join(""))).toEqual(subscribeResult)
  })
})

describe("hagi agent event list", () => {
  it("requires a session and lists the subscriptions with their parameters and last delivery", async () => {
    const made = setup({ listSessionEventSubscriptions: vi.fn().mockResolvedValue([subscription]) })

    expect(await runCli(["node", "hagi", "agent", "event", "list"], made.dependencies)).toBe(0)
    const text = made.stdout.join("")
    expect(text).toContain("sub-1")
    expect(text).toContain("session=a,b state=completed")
    expect(text).toContain("wait for both")
    expect(text).toContain("skipped (userPaused)")
  })

  it("stops with a usage error when there is no session", async () => {
    const made = setup({ listSessionEventSubscriptions: vi.fn() }, {})

    expect(await runCli(["node", "hagi", "agent", "event", "list"], made.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(made.api.listSessionEventSubscriptions).not.toHaveBeenCalled()
  })

  it("prints subscriptions as JSON and says so when there are none", async () => {
    const json = setup({ listSessionEventSubscriptions: vi.fn().mockResolvedValue([subscription]) })
    expect(await runCli(["node", "hagi", "agent", "event", "list", "--json"], json.dependencies)).toBe(0)
    expect(JSON.parse(json.stdout.join("")).subscriptions[0].id).toBe("sub-1")

    const empty = setup({ listSessionEventSubscriptions: vi.fn().mockResolvedValue([]) })
    expect(await runCli(["node", "hagi", "agent", "event", "list"], empty.dependencies)).toBe(0)
    expect(empty.stdout.join("")).toBe("No subscriptions.\n")
  })
})

describe("hagi agent event unsubscribe", () => {
  it("cancels the subscription by ID and reports its state", async () => {
    const made = setup({ unsubscribeSessionEvent: vi.fn().mockResolvedValue({ ...subscription, state: "cancelled" }) })

    expect(await runCli(["node", "hagi", "agent", "event", "unsubscribe", "sub-1"], made.dependencies)).toBe(0)
    expect(made.api.unsubscribeSessionEvent).toHaveBeenCalledWith("sub-1")
    expect(made.stdout.join("")).toBe("Unsubscribed sub-1 (session.state). State: cancelled.\n")
  })

  it("prints the subscription as JSON with --json", async () => {
    const made = setup({ unsubscribeSessionEvent: vi.fn().mockResolvedValue({ ...subscription, state: "cancelled" }) })

    expect(await runCli(["node", "hagi", "agent", "event", "unsubscribe", "sub-1", "--json"], made.dependencies)).toBe(0)
    expect(JSON.parse(made.stdout.join("")).state).toBe("cancelled")
  })
})

describe("hagi agent event emit", () => {
  it("stops with a usage error and makes no request when HAGI_SESSION_ID is missing", async () => {
    const made = setup({ emitSessionSignal: vi.fn() }, { HAGI_SESSION_ID: "" })

    expect(await runCli(["node", "hagi", "agent", "event", "emit", "build.done"], made.dependencies)).toBe(2)
    expect(made.api.emitSessionSignal).not.toHaveBeenCalled()
    expect(made.stderr.join("") + made.stdout.join("")).toContain("HAGI_SESSION_ID")
  })

  it("sends the signal name and the data when given", async () => {
    const made = setup({ emitSessionSignal: vi.fn().mockResolvedValue({ name: "build.done", matchedCount: 2 }) })

    expect(await runCli(["node", "hagi", "agent", "event", "emit", "build.done", "--data", "ok 42"], made.dependencies)).toBe(0)
    expect(made.api.emitSessionSignal).toHaveBeenCalledWith({ name: "build.done", data: "ok 42" })
    expect(made.stdout.join("")).toBe("Signal build.done emitted: matched 2 subscription(s).\n")
  })

  it("sends no data when --data is absent and prints JSON with --json", async () => {
    const made = setup({ emitSessionSignal: vi.fn().mockResolvedValue({ name: "build.done", matchedCount: 0 }) })

    expect(await runCli(["node", "hagi", "agent", "event", "emit", "build.done", "--json"], made.dependencies)).toBe(0)
    expect(made.api.emitSessionSignal).toHaveBeenCalledWith({ name: "build.done", data: undefined })
    expect(JSON.parse(made.stdout.join(""))).toEqual({ name: "build.done", matchedCount: 0 })
  })
})

describe("hagi agent event show", () => {
  it("prints the delivery and its signal data as sent", async () => {
    const made = setup({ getSessionEventDelivery: vi.fn().mockResolvedValue(delivery) })

    expect(await runCli(["node", "hagi", "agent", "event", "show", "d-9"], made.dependencies)).toBe(0)
    expect(made.api.getSessionEventDelivery).toHaveBeenCalledWith("d-9")
    const text = made.stdout.join("")
    expect(text).toMatch(/Delivery\s+d-9/)
    expect(text).toMatch(/Objects\s+session-2/)
    expect(text).toContain("Data:\nline one\n  line two\n")
  })

  it("prints the delivery as JSON with --json", async () => {
    const made = setup({ getSessionEventDelivery: vi.fn().mockResolvedValue(delivery) })

    expect(await runCli(["node", "hagi", "agent", "event", "show", "d-9", "--json"], made.dependencies)).toBe(0)
    expect(JSON.parse(made.stdout.join("")).data).toBe("line one\n  line two")
  })
})
