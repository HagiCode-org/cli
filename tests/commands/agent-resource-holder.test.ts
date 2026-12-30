import { spawn } from "node:child_process"
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { directoryResourceKey } from "../../src/runtime/resource/definitions"
import { createDependencies, fakeWaitClock } from "./testHelpers"
import { currentWorkingDirectory } from "../../src/commands/agent/resource/shared"
import type { ResourceLeaseViewDto } from "../../src/runtime/hagiApi"

const LEASE = `res-${"b".repeat(32)}`
const KEY = directoryResourceKey("domain-test", currentWorkingDirectory(), undefined)
const GUIDANCE = {
  reportFields: [{ name: "purpose", description: "why this run", required: false }],
  parsers: [],
  estimatedRunP50Ms: null,
  estimatedRunP90Ms: null,
  amounts: {},
  memoryCapFactor: null,
}

function lease(overrides: Partial<ResourceLeaseViewDto> = {}): ResourceLeaseViewDto {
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
    guidance: GUIDANCE,
    ...overrides,
  }
}

/** A fake clock for the holder: waits advance time, and an interrupt can be fired from inside a wait. */
function setup(api: Parameters<typeof createDependencies>[0] = {}, options: { interruptOnSleep?: boolean } = {}) {
  const made = createDependencies(api)
  const clock = fakeWaitClock()
  const stateHome = mkdtempSync(join(tmpdir(), "hagi-holder-"))
  made.dependencies.env = { ...made.dependencies.env, XDG_STATE_HOME: stateHome }
  let interrupt: (() => void) | undefined
  made.dependencies.now = clock.now
  made.dependencies.onInterrupt = (handler) => {
    interrupt = handler
    return () => {
      interrupt = undefined
    }
  }
  made.dependencies.sleep = vi.fn(async (ms: number) => {
    await clock.sleep(ms)
    if (options.interruptOnSleep) interrupt?.()
  })
  return { ...made, clock, holders: join(stateHome, "hagi", "resource-holders"), interrupt: () => interrupt?.() }
}

const acquire = (...args: string[]) => ["node", "hagi", "agent", "resource", "acquire", "domain-test", ...args]
const release = (...args: string[]) => ["node", "hagi", "agent", "resource", "release", ...args]

describe("hagi agent resource acquire (task 5.2)", () => {
  it("prints the lease ID on stderr, renews, and exits 0 when the lease is released elsewhere", async () => {
    const { dependencies, api, stderr } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue({ ...lease(), priorRun: null }),
      renewResourceLease: vi.fn().mockResolvedValueOnce(lease()).mockResolvedValueOnce(lease({ state: "Released" })),
      releaseResourceLease: vi.fn(),
    })

    expect(await runCli(acquire(), dependencies)).toBe(0)
    expect(stderr.join("")).toContain(`lease=${LEASE}`)
    expect(stderr.join("")).toContain("report fields")
    expect(api.renewResourceLease).toHaveBeenCalledTimes(2)
    expect(api.renewResourceLease).toHaveBeenCalledWith({ leaseId: LEASE, resourceKeys: [KEY] })
    expect(api.releaseResourceLease).not.toHaveBeenCalled()
  })

  it("renews at the interval the server suggests", async () => {
    const { dependencies, clock, api } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue({ ...lease({ suggestedHeartbeatIntervalSeconds: 20 }), priorRun: null }),
      renewResourceLease: vi.fn().mockResolvedValueOnce(lease({ suggestedHeartbeatIntervalSeconds: 20 })).mockResolvedValueOnce(lease({ state: "Released" })),
    })

    expect(await runCli(acquire(), dependencies)).toBe(0)
    expect(clock.now()).toBe(40_000)
    expect(api.renewResourceLease).toHaveBeenCalledTimes(2)
  })

  it("ends without waiting for a renewal when release left its marker, and cleans up", async () => {
    const { dependencies, api, clock, holders } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue({ ...lease(), priorRun: null }),
      renewResourceLease: vi.fn(),
    })
    mkdirSync(holders, { recursive: true })
    writeFileSync(join(holders, `${LEASE}.released`), "")

    expect(await runCli(acquire(), dependencies)).toBe(0)
    expect(clock.now()).toBe(500)
    expect(api.renewResourceLease).not.toHaveBeenCalled()
    expect(existsSync(join(holders, `${LEASE}.released`))).toBe(false)
    expect(existsSync(join(holders, `${LEASE}.pid`))).toBe(false)
  })

  it("exits 0 when the renewal says Expired but a read says Released (released and forgotten)", async () => {
    const { dependencies, api } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue({ ...lease(), priorRun: null }),
      renewResourceLease: vi.fn().mockResolvedValue(lease({ state: "Expired" })),
      getResourceLease: vi.fn().mockResolvedValue(lease({ state: "Released" })),
    })

    expect(await runCli(acquire(), dependencies)).toBe(0)
    expect(api.getResourceLease).toHaveBeenCalled()
  })

  it("exits 32 when the lease is lost", async () => {
    const { dependencies, stderr } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue({ ...lease(), priorRun: null }),
      renewResourceLease: vi.fn().mockResolvedValue(lease({ state: "Revoked" })),
      getResourceLease: vi.fn().mockResolvedValue(lease({ state: "Revoked" })),
    })

    expect(await runCli(acquire(), dependencies)).toBe(EXIT_CODES.LOCK_LOST)
    expect(stderr.join("")).toMatch(/lost \(Revoked\)/)
  })

  it("retries a renewal that failed on the transport and still exits 0 on release", async () => {
    const transport = Object.assign(new TypeError("fetch failed"), { code: "ECONNREFUSED" })
    const { dependencies, api } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue({ ...lease(), priorRun: null }),
      renewResourceLease: vi.fn().mockRejectedValueOnce(transport).mockResolvedValueOnce(lease()).mockResolvedValueOnce(lease({ state: "Released" })),
    })

    expect(await runCli(acquire(), dependencies)).toBe(0)
    expect(api.renewResourceLease).toHaveBeenCalledTimes(3)
  })

  it("does not release the held lease on SIGTERM", async () => {
    const { dependencies, api } = setup(
      {
        acquireResourceLease: vi.fn().mockResolvedValue({ ...lease(), priorRun: null }),
        renewResourceLease: vi.fn().mockResolvedValue(lease()),
        releaseResourceLease: vi.fn(),
      },
      { interruptOnSleep: true },
    )

    expect(await runCli(acquire(), dependencies)).toBe(130)
    expect(api.releaseResourceLease).not.toHaveBeenCalled()
  })

  it("does not release a queue entry on SIGTERM either", async () => {
    const { dependencies, api } = setup(
      {
        acquireResourceLease: vi.fn().mockResolvedValue({ ...lease({ state: "Queued", position: 2, blockedByLabel: "other run" }), priorRun: null }),
        releaseResourceLease: vi.fn(),
      },
      { interruptOnSleep: true },
    )
    // The long poll waits on the injected clock, as the real one does, so the signal arrives during the wait.
    api.getResourceLease = vi.fn(async (input: { waitSeconds?: number }) => {
      await (dependencies.sleep as (ms: number) => Promise<void>)((input.waitSeconds ?? 0) * 1000)
      return lease({ state: "Queued", position: 2 })
    })

    expect(await runCli(acquire(), dependencies)).toBe(130)
    expect(api.releaseResourceLease).not.toHaveBeenCalled()
  })

  it("waits in the queue, says where it stands, and holds once granted", async () => {
    const { dependencies, stderr, api } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue({ ...lease({ state: "Queued", position: 2, blockedByLabel: "other run" }), priorRun: null }),
      getResourceLease: vi.fn().mockResolvedValueOnce(lease({ state: "Queued", position: 1 })).mockResolvedValueOnce(lease()),
      renewResourceLease: vi.fn().mockResolvedValue(lease({ state: "Released" })),
    })

    expect(await runCli(acquire(), dependencies)).toBe(0)
    const text = stderr.join("")
    expect(text).toContain("queued at position 2 behind other run")
    expect(text).toContain("granted after")
    expect(api.getResourceLease).toHaveBeenCalledWith(expect.objectContaining({ leaseId: LEASE, waitSeconds: 20 }), expect.anything())
  })

  it("gives up at --timeout with exit 31 and releases the queue entry", async () => {
    const { dependencies, api } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue({ ...lease({ state: "Queued", position: 1 }), priorRun: null }),
      getResourceLease: vi.fn().mockImplementation(async () => lease({ state: "Queued", position: 1 })),
      releaseResourceLease: vi.fn().mockResolvedValue(lease({ state: "Released" })),
    })
    // The fake long poll advances the clock by its wait, so the timeout is reached without real time passing.
    ;(api.getResourceLease as ReturnType<typeof vi.fn>).mockImplementation(async (input: { waitSeconds?: number }) => {
      await (dependencies.sleep as (ms: number) => Promise<void>)((input.waitSeconds ?? 0) * 1000)
      return lease({ state: "Queued", position: 1 })
    })

    expect(await runCli(acquire("--timeout", "5"), dependencies)).toBe(31)
    expect(api.releaseResourceLease).toHaveBeenCalledWith({ leaseId: LEASE, resourceKeys: [KEY] })
  })

  it("sends the queue wait to the backend, and refuses more than a day", async () => {
    const { dependencies, api } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue({ ...lease(), priorRun: null }),
      renewResourceLease: vi.fn().mockResolvedValue(lease({ state: "Released" })),
    })

    expect(await runCli(acquire("--timeout", "3600"), dependencies)).toBe(0)
    expect(api.acquireResourceLease).toHaveBeenLastCalledWith(expect.objectContaining({ queueTimeoutSeconds: 3600 }))
    expect(await runCli(acquire(), dependencies)).toBe(0)
    expect(api.acquireResourceLease).toHaveBeenLastCalledWith(expect.objectContaining({ queueTimeoutSeconds: 900 }))
    expect(await runCli(acquire("--timeout", "86401"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.acquireResourceLease).toHaveBeenCalledTimes(2)
  })

  it("gives up after 900 seconds without --timeout, also when the backend already dropped the entry", async () => {
    const queued = lease({ state: "Queued", position: 1, grantedAt: null, leaseExpiresAt: null })
    const { dependencies, clock, stderr } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue({ ...queued, priorRun: null }),
      getResourceLease: vi.fn(async () => {
        await clock.sleep(900_000)
        return lease({ state: "Released", grantedAt: null, leaseExpiresAt: null })
      }),
      releaseResourceLease: vi.fn().mockResolvedValue(queued),
    })

    expect(await runCli(acquire(), dependencies)).toBe(31)
    expect(stderr.join("")).toContain("Timed out after 900s")
  })

  it("prints the lease and its guidance as JSON on stdout when --json is given", async () => {
    const { dependencies, stdout } = setup({
      acquireResourceLease: vi.fn().mockResolvedValue({ ...lease(), priorRun: null }),
      renewResourceLease: vi.fn().mockResolvedValue(lease({ state: "Released" })),
    })

    expect(await runCli(acquire("--json"), dependencies)).toBe(0)
    const printed = JSON.parse(stdout.join(""))
    expect(printed.lease.leaseId).toBe(LEASE)
    expect(printed.guidance.reportFields[0].name).toBe("purpose")
  })
})

describe("hagi agent resource release (task 5.2)", () => {
  it("finds the keys of the lease in the scheduler snapshot and releases it", async () => {
    const { dependencies, api, stdout } = setup({
      getResourceSchedulerSnapshot: vi.fn().mockResolvedValue({
        node: "n1",
        revision: 1,
        pools: [],
        leases: [
          {
            leaseId: LEASE,
            kind: "manual",
            resourceNames: ["domain-test"],
            resourceKeys: [KEY],
            sessionId: null,
            label: null,
            projectId: null,
            amounts: {},
            grantedAt: null,
            leaseExpiresAt: null,
            enqueuedAt: null,
            position: 0,
            memoryCurrentBytes: null,
            blockedByKey: null,
            blockedByLabel: null,
          },
        ],
        queue: [],
        serverTime: null,
      }),
      releaseResourceLease: vi.fn().mockResolvedValue(lease({ state: "Released" })),
    })

    expect(await runCli(release(LEASE), dependencies)).toBe(0)
    expect(api.releaseResourceLease).toHaveBeenCalledWith({ leaseId: LEASE, resourceKeys: [KEY] })
    expect(stdout.join("")).toContain(`lease=${LEASE} released`)
  })

  it("waits for the holder process on this machine to end", async () => {
    const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"])
    const ended = new Promise((resolve) => child.once("exit", resolve))
    const { dependencies, holders } = setup({
      getResourceSchedulerSnapshot: vi.fn().mockResolvedValue({ node: "n1", revision: 1, pools: [], leases: [{ leaseId: LEASE, resourceKeys: [KEY] }], queue: [], serverTime: null }),
      releaseResourceLease: vi.fn().mockResolvedValue(lease({ state: "Released" })),
    })
    mkdirSync(holders, { recursive: true })
    writeFileSync(join(holders, `${LEASE}.pid`), String(child.pid))
    let sleeps = 0
    dependencies.now = () => 0
    dependencies.sleep = async () => {
      // The holder sees the marker and ends.
      if (existsSync(join(holders, `${LEASE}.released`))) child.kill()
      sleeps += 1
      await ended
    }

    expect(await runCli(release(LEASE), dependencies)).toBe(0)
    expect(sleeps).toBeGreaterThan(0)
    expect(child.exitCode !== null || child.signalCode !== null).toBe(true)
  })

  it("treats a lease that is already gone as nothing to release, not an error", async () => {
    const { dependencies, api, stdout } = setup({
      getResourceSchedulerSnapshot: vi.fn().mockResolvedValue({ node: "n1", revision: 1, pools: [], leases: [], queue: [], serverTime: null }),
      releaseResourceLease: vi.fn(),
    })

    expect(await runCli(release(LEASE), dependencies)).toBe(0)
    expect(api.releaseResourceLease).not.toHaveBeenCalled()
    expect(stdout.join("")).toContain("nothing to release")
  })

  it("refuses something that is not a lease ID", async () => {
    const { dependencies, api } = setup({ getResourceSchedulerSnapshot: vi.fn(), releaseResourceLease: vi.fn() })
    expect(await runCli(release("not-a-lease"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.releaseResourceLease).not.toHaveBeenCalled()
  })
})
