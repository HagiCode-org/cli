import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies, createLockStatus } from "./testHelpers"

const lock = (...args: string[]) => ["node", "hagi", "agent", "lock", ...args]
const withOwner = ["--lock-id", "eu-1/duckov", "--owner", "sess-a"]
const released = { lockId: "eu-1/duckov", ownerId: "sess-a", released: true, previousStatus: "Queued", holderOwnerId: "sess-x" }

const queued = (overrides: Parameters<typeof createLockStatus>[0] = {}) =>
  createLockStatus({ status: "Queued", position: 1, queueLength: 1, holder: { ownerId: "sess-x", label: "deploy" }, ...overrides })

function setup(api: Parameters<typeof createDependencies>[0] = {}, env: Record<string, string> = { HAGI_SESSION_ID: "session-1" }) {
  const made = createDependencies(api)
  made.dependencies.env = { ...made.dependencies.env, ...env }
  return made
}

describe("hagi agent lock acquire --callback", () => {
  it.each([
    ["without HAGI_SESSION_ID", [], { HAGI_SESSION_ID: "" }],
    ["with --wait", ["--wait"], { HAGI_SESSION_ID: "session-1" }],
    ["with --timeout", ["--timeout", "30"], { HAGI_SESSION_ID: "session-1" }],
  ])("is a usage error before any request %s", async (_name, extra, env) => {
    const { dependencies, api } = setup({}, env)

    expect(await runCli(lock("acquire", ...withOwner, "--callback", ...extra), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.acquireLock).not.toHaveBeenCalled()
  })

  it("sends the session and, when queued, exits 0 and tells the agent to end its turn", async () => {
    const { dependencies, api, stdout } = setup({ acquireLock: vi.fn().mockResolvedValue(queued({ callbackState: "pending", callbackRegistered: true })) })

    expect(await runCli(lock("acquire", ...withOwner, "--callback"), dependencies)).toBe(0)
    expect(api.acquireLock).toHaveBeenCalledWith({ lockId: "eu-1/duckov", ownerId: "sess-a", leaseSeconds: undefined, label: undefined, sessionId: "session-1", callback: true })
    expect(api.releaseLock).not.toHaveBeenCalled()
    const text = stdout.join("")
    expect(text).toMatch(/Callback\s+pending/)
    expect(text).toContain("end your turn now")
    expect(text).not.toContain("--wait")
  })

  it("exits 0 with the heartbeat step when the lock is held at once", async () => {
    const { dependencies, api, stdout } = setup({ acquireLock: vi.fn().mockResolvedValue(createLockStatus({ callbackRegistered: true })) })

    expect(await runCli(lock("acquire", ...withOwner, "--callback"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("hagi agent lock heartbeat")
    expect(stdout.join("")).not.toContain("end your turn")
    expect(api.releaseLock).not.toHaveBeenCalled()
  })

  it("releases the queue entry and fails when the backend does not register the callback", async () => {
    const { dependencies, api, stderr } = setup({
      acquireLock: vi.fn().mockResolvedValue(queued()),
      releaseLock: vi.fn().mockResolvedValue(released),
    })

    expect(await runCli(lock("acquire", ...withOwner, "--callback"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(api.releaseLock).toHaveBeenCalledWith({ lockId: "eu-1/duckov", ownerId: "sess-a" })
    expect(stderr.join("")).toContain("did not register the callback")
    expect(stderr.join("")).toContain("The queue entry was released")
  })

  it("says so when that release fails too", async () => {
    const { dependencies, stderr } = setup({
      acquireLock: vi.fn().mockResolvedValue(queued()),
      releaseLock: vi.fn().mockRejectedValue(new TypeError("fetch failed")),
    })

    expect(await runCli(lock("acquire", ...withOwner, "--callback"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain("could not be released")
  })

  it("names the session but asks for no callback without the flag", async () => {
    const { dependencies, api, stdout } = setup({ acquireLock: vi.fn().mockResolvedValue(queued()) })

    expect(await runCli(lock("acquire", ...withOwner, "--json"), dependencies)).toBe(0)
    expect(api.acquireLock).toHaveBeenCalledWith({ lockId: "eu-1/duckov", ownerId: "sess-a", leaseSeconds: undefined, label: undefined, sessionId: "session-1" })
    expect(api.releaseLock).not.toHaveBeenCalled()
    expect(stdout.join("")).not.toContain("callback")
  })

  it("names no session outside a HagiCode session", async () => {
    const { dependencies, api } = setup({ acquireLock: vi.fn().mockResolvedValue(queued()) }, { HAGI_SESSION_ID: " " })

    expect(await runCli(lock("acquire", ...withOwner), dependencies)).toBe(0)
    expect(api.acquireLock).toHaveBeenCalledWith({ lockId: "eu-1/duckov", ownerId: "sess-a", leaseSeconds: undefined, label: undefined })
  })
})

describe("callback state in lock status and lock list", () => {
  it("shows a queued owner's pending callback and why it waits, in text and JSON", async () => {
    const status = queued({ callbackState: "pending", callbackReason: "quotaLow" })
    const text = setup({ getLockStatus: vi.fn().mockResolvedValue(status) })

    expect(await runCli(lock("status", ...withOwner), text.dependencies)).toBe(0)
    expect(text.stdout.join("")).toMatch(/Callback\s+pending \(quotaLow\)/)
    expect(text.stdout.join("")).toContain("end your turn now")

    const asJson = setup({ getLockStatus: vi.fn().mockResolvedValue(status) })
    expect(await runCli(lock("status", ...withOwner, "--json"), asJson.dependencies)).toBe(0)
    expect(JSON.parse(asJson.stdout.join(""))).toMatchObject({ callbackState: "pending", callbackReason: "quotaLow" })
  })

  it("shows how a callback ended when the owner holds nothing", async () => {
    const { dependencies, stdout } = setup({ getLockStatus: vi.fn().mockResolvedValue(createLockStatus({ status: "None", callbackState: "skipped", callbackReason: "userPaused" })) })

    expect(await runCli(lock("status", ...withOwner), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("Callback: skipped (userPaused)")
  })

  const summary = { lockId: "eu-1/duckov", holderOwnerId: "sess-x", holderLabel: null, epoch: 1, leaseExpiresAt: null, holdStartedAt: null, queueLength: 2 }

  it("adds a CALLBACK column to lock list only when a lock has a callback", async () => {
    const withCallbacks = setup({ listLocks: vi.fn().mockResolvedValue([{ ...summary, holderCallbackState: "pending", callbackWaiterCount: 2 }]) })
    expect(await runCli(lock("list"), withCallbacks.dependencies)).toBe(0)
    expect(withCallbacks.stdout.join("")).toContain("CALLBACK")
    expect(withCallbacks.stdout.join("")).toContain("holder pending, 2 waiting")

    const asJson = setup({ listLocks: vi.fn().mockResolvedValue([{ ...summary, callbackWaiterCount: 2 }]) })
    expect(await runCli(lock("list", "--json"), asJson.dependencies)).toBe(0)
    expect(JSON.parse(asJson.stdout.join(""))).toMatchObject({ locks: [{ callbackWaiterCount: 2 }] })

    const plain = setup({ listLocks: vi.fn().mockResolvedValue([summary]) })
    expect(await runCli(lock("list"), plain.dependencies)).toBe(0)
    expect(plain.stdout.join("")).not.toContain("CALLBACK")
  })
})
