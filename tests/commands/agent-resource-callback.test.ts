import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it, vi } from "vite-plus/test"
import { currentWorkingDirectory } from "../../src/commands/agent/resource/shared"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import type { AcquiredResourceLeaseDto } from "../../src/runtime/hagiApi"
import { directoryResourceKey } from "../../src/runtime/resource/definitions"
import { createDependencies, fakeWaitClock } from "./testHelpers"

const LEASE = `res-${"c".repeat(32)}`
const KEY = directoryResourceKey("domain-test", currentWorkingDirectory(), undefined)

function lease(overrides: Partial<AcquiredResourceLeaseDto> = {}): AcquiredResourceLeaseDto {
  return {
    leaseId: LEASE,
    state: "Held",
    kind: "manual",
    resourceKeys: [KEY],
    position: 0,
    grantedAt: "2026-12-25T09:00:00.000Z",
    leaseExpiresAt: "2026-12-25T09:01:30.000Z",
    blockedByKey: null,
    blockedByLabel: null,
    serverTime: "2026-12-25T09:00:00.000Z",
    suggestedHeartbeatIntervalSeconds: 30,
    leaseSeconds: 90,
    guidance: null,
    priorRun: null,
    ...overrides,
  }
}

const queued = (registered: boolean) => lease({ state: "Queued", position: 2, blockedByLabel: "resource run domain-test", ...(registered ? { callbackRegistered: true } : {}) })

function setup(api: Parameters<typeof createDependencies>[0] = {}, sessionId = "session-1") {
  const made = createDependencies(api)
  made.dependencies.env = { ...made.dependencies.env, HAGI_SESSION_ID: sessionId, XDG_STATE_HOME: mkdtempSync(join(tmpdir(), "hagi-holder-")) }
  const clock = fakeWaitClock()
  made.dependencies.now = clock.now
  made.dependencies.sleep = clock.sleep
  made.dependencies.onInterrupt = () => () => {}
  return made
}

const run = (...args: string[]) => ["node", "hagi", "agent", "resource", "run", "domain-test", ...args, "--", "npm", "test"]
const acquire = (...args: string[]) => ["node", "hagi", "agent", "resource", "acquire", "domain-test", ...args]

describe.each([
  ["resource run", run],
  ["resource acquire", acquire],
])("hagi agent %s --callback", (_name, command) => {
  it("is a usage error before any request without HAGI_SESSION_ID or with --timeout", async () => {
    const withoutSession = setup({ acquireResourceLease: vi.fn() }, "")
    expect(await runCli(command("--callback"), withoutSession.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(withoutSession.api.acquireResourceLease).not.toHaveBeenCalled()

    const withTimeout = setup({ acquireResourceLease: vi.fn() })
    expect(await runCli(command("--callback", "--timeout", "30"), withTimeout.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(withTimeout.api.acquireResourceLease).not.toHaveBeenCalled()
  })

  it("exits 33 when queued, with the end-turn text, and neither waits, runs nor releases", async () => {
    const { dependencies, api, stderr } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue(queued(true)),
      getResourceLease: vi.fn(),
      renewResourceLease: vi.fn(),
      releaseResourceLease: vi.fn(),
      completeResourceRun: vi.fn(),
    })

    expect(await runCli(command("--callback"), dependencies)).toBe(EXIT_CODES.CALLBACK_QUEUED)
    expect(EXIT_CODES.CALLBACK_QUEUED).toBe(33)
    expect(api.acquireResourceLease).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "session-1", callback: true }))
    for (const call of [api.getResourceLease, api.renewResourceLease, api.releaseResourceLease, api.completeResourceRun]) {
      expect(call).not.toHaveBeenCalled()
    }
    expect(stderr.join("")).toContain("queued at position 2")
    expect(stderr.join("")).toContain("End your turn now")
  })

  it("releases the queue entry and fails when the backend does not register the callback", async () => {
    const { dependencies, api, stderr } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue(queued(false)),
      releaseResourceLease: vi.fn().mockResolvedValue(lease({ state: "Cancelled" })),
    })

    expect(await runCli(command("--callback"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(api.releaseResourceLease).toHaveBeenCalledWith({ leaseId: LEASE, resourceKeys: [KEY] })
    expect(stderr.join("")).toContain("did not register the callback")
  })

  it("sends no callback without the flag", async () => {
    const { dependencies, api } = setup({
      acquireResourceLease: vi.fn().mockRejectedValue(new Error("stop here")),
    })

    await runCli(command(), dependencies)
    expect(api.acquireResourceLease).toHaveBeenCalledWith(expect.not.objectContaining({ callback: true }))
  })
})

describe("running the same command after being woken", () => {
  it("resource acquire takes over the held lease and keeps renewing it", async () => {
    const { dependencies, api, stderr } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue(lease({ callbackRegistered: true })),
      renewResourceLease: vi.fn().mockResolvedValueOnce(lease({ state: "Released" })),
      getResourceLease: vi.fn(),
    })

    expect(await runCli(acquire("--callback"), dependencies)).toBe(0)
    expect(api.getResourceLease).not.toHaveBeenCalled()
    expect(api.renewResourceLease).toHaveBeenCalledWith({ leaseId: LEASE, resourceKeys: [KEY] })
    expect(stderr.join("")).toContain(`lease=${LEASE} held`)
  })
})
