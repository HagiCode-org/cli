import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { ResourceLeaseDto } from "../../../src/runtime/hagiApi"
import { CliLockLostError, CliOperationFailedError, CliUsageError, CliWaitTimeoutError } from "../../../src/runtime/errors"
import { directoryResourceKey } from "../../../src/runtime/resource/definitions"
import { runResource, type ResourceRunApi, type ResourceRunEnvironment } from "../../../src/runtime/resource/run"
import type { ScopeExecution, ScopeOutcome } from "../../../src/runtime/resource/launcher"
import { outerLeaseEnvironment } from "../../../src/runtime/resource/nested"

/** A clock that only moves when the test moves it; sleeps resolve on `advance`. */
class ManualClock {
  private current = 0
  private timers: Array<{ at: number; resolve: () => void }> = []

  now(): number {
    return this.current
  }

  sleep(ms: number): Promise<void> {
    return new Promise<void>((resolve) => {
      this.timers.push({ at: this.current + ms, resolve })
    })
  }

  advance(ms: number): void {
    this.current += ms
    const due = this.timers.filter((timer) => timer.at <= this.current)
    this.timers = this.timers.filter((timer) => timer.at > this.current)
    for (const timer of due) timer.resolve()
  }
}

const LEASE_ID = `res-${"a".repeat(32)}`
const WORKTREE = "/work/tree"
const KEY = directoryResourceKey("domain-test", WORKTREE, undefined)
const roots: string[] = []

async function flush(): Promise<void> {
  for (let index = 0; index < 20; index += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}

function lease(overrides: Partial<ResourceLeaseDto> = {}): ResourceLeaseDto {
  return {
    leaseId: LEASE_ID,
    state: "Held",
    kind: "run",
    resourceKeys: [KEY],
    position: 0,
    grantedAt: "2026-12-25T09:00:00.000Z",
    leaseExpiresAt: "2026-12-25T09:01:30.000Z",
    blockedByKey: null,
    blockedByLabel: null,
    serverTime: "2026-12-25T09:00:00.000Z",
    suggestedHeartbeatIntervalSeconds: 30,
    ...overrides,
  }
}

function transportFailure(): TypeError {
  return new TypeError("fetch failed")
}

function fakeApi(_clock: ManualClock, overrides: Partial<Record<keyof ResourceRunApi, unknown>> = {}) {
  return {
    acquireResourceLease: vi.fn(async () => lease()),
    getResourceLease: vi.fn(async () => lease()),
    renewResourceLease: vi.fn(async () => lease()),
    releaseResourceLease: vi.fn(async () => lease({ state: "Released" })),
    completeResourceRun: vi.fn(async () => ({ priorRun: null })),
    ...overrides,
  } as unknown as ResourceRunApi & Record<keyof ResourceRunApi, ReturnType<typeof vi.fn>>
}

function outcome(exitCode = 0, measurement: ScopeOutcome["measurement"] = { memoryPeakBytes: 64 * 1024 * 1024, cpuSeconds: 1.5, oomKill: false }): ScopeOutcome {
  return { exitCode, signal: null, measurement }
}

function buildEnvironment(
  api: ResourceRunApi,
  clock: ManualClock,
  overrides: Partial<ResourceRunEnvironment> = {},
): { environment: ResourceRunEnvironment; lines: string[]; root: string } {
  const root = mkdtempSync(join(tmpdir(), "hagi-run-test-"))
  roots.push(root)
  const lines: string[] = []
  const environment: ResourceRunEnvironment = {
    api,
    env: { HAGI_SESSION_ID: "sess-1" },
    cwd: WORKTREE,
    clock,
    stderr: (text) => lines.push(text),
    cacheFile: join(root, "cache.json"),
    scopeAvailable: false,
    runScope: vi.fn(async (execution: ScopeExecution) => {
      execution.onStart?.(execution.unit)
      return outcome(0)
    }),
    fingerprint: () => "f".repeat(64),
    topLevel: (directory) => directory,
    listScopeUnits: () => [],
    memoryCurrent: () => 12_345,
    readCallerLimits: () => ({}),
    measureRoot: root,
    ...overrides,
  }
  return { environment, lines, root }
}

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

describe("resource run (P1 flow)", () => {
  let clock: ManualClock

  beforeEach(() => {
    clock = new ManualClock()
  })

  it("queues for nothing when free, runs the command, records the run and releases the lease", async () => {
    const api = fakeApi(clock)
    const { environment, lines } = buildEnvironment(api, clock)

    const code = await runResource({ name: "domain-test", command: ["npm", "test"] }, environment)

    expect(code).toBe(0)
    expect(api.acquireResourceLease).toHaveBeenCalledWith({
      projectId: undefined,
      claims: [{ name: "domain-test", workingDirectory: WORKTREE }],
      kind: "run",
      sessionId: "sess-1",
      label: "resource run domain-test",
      queueAliveSeconds: 60,
      fingerprint: "f".repeat(64),
      variant: "default",
    })
    const execution = (environment.runScope as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as ScopeExecution
    expect(execution.command).toBe("npm")
    expect(execution.args).toEqual(["test"])
    expect(execution.env.HAGI_RESOURCE_LEASE_ID).toBe(LEASE_ID)
    expect(execution.env.HAGI_RESOURCE_KEYS).toBe(KEY)
    expect(api.completeResourceRun).toHaveBeenCalledWith(
      expect.objectContaining({
        leaseId: LEASE_ID,
        resourceName: "domain-test",
        variant: "default",
        fingerprint: "f".repeat(64),
        exitCode: 0,
        memoryPeakBytes: 64 * 1024 * 1024,
        cpuSeconds: 1.5,
        oomKilled: false,
        leaseLost: false,
      }),
    )
    expect(api.releaseResourceLease).toHaveBeenCalledWith({ leaseId: LEASE_ID, resourceKeys: [KEY] })
    expect(lines.join("")).toContain(`hagi-resource: domain-test exit=0`)
    expect(lines.join("")).toContain("peak=64MiB oom=no")
  })

  it("sends --timeout to the backend as the queue timeout so a long queue wait is not dropped at the default", async () => {
    const api = fakeApi(clock)
    const { environment } = buildEnvironment(api, clock)

    await runResource({ name: "domain-test", command: ["npm", "test"], timeoutSeconds: 3600 }, environment)

    expect(api.acquireResourceLease).toHaveBeenCalledWith(expect.objectContaining({ queueTimeoutSeconds: 3600 }))
  })

  it("prints the earlier run of the same code state before the command starts, and not again after it", async () => {
    const earlier = { leaseId: `res-${"0".repeat(32)}`, exitCode: 0, runMs: 42_000, completedAt: "2026-12-25T08:00:00.000Z" }
    const api = fakeApi(clock, {
      acquireResourceLease: vi.fn(async () => ({ ...lease(), priorRun: earlier })),
    })
    let beforeRun = ""
    const { environment, lines } = buildEnvironment(api, clock, {
      runScope: vi.fn(async (execution: ScopeExecution) => {
        beforeRun = lines.join("")
        execution.onStart?.(execution.unit)
        return outcome(0)
      }),
    })

    await runResource({ name: "domain-test", command: ["npm", "test"] }, environment)

    const hint = `hagi-resource: an earlier successful run of domain-test with this code state: lease=${earlier.leaseId} exit=0 ran=42.0s completed=2026-12-25T08:00:00.000Z`
    expect(beforeRun).toContain(hint)
    expect(lines.join("").split(hint)).toHaveLength(2)
  })

  it("prints no earlier-run hint when the server has no earlier run of this code state", async () => {
    const api = fakeApi(clock, { acquireResourceLease: vi.fn(async () => ({ ...lease(), priorRun: null })) })
    const { environment, lines } = buildEnvironment(api, clock)

    await runResource({ name: "domain-test", command: ["npm", "test"] }, environment)

    expect(lines.join("")).not.toContain("earlier successful run")
  })

  it("writes nothing to stdout, so the command's own stdout stays clean", async () => {
    const api = fakeApi(clock)
    const { environment } = buildEnvironment(api, clock)
    const write = vi.spyOn(process.stdout, "write")
    try {
      expect(await runResource({ name: "domain-test", command: ["npm", "test"] }, environment)).toBe(0)
      expect(write).not.toHaveBeenCalled()
    } finally {
      write.mockRestore()
    }
  })

  it("passes the command's exit code through and still records and releases", async () => {
    const api = fakeApi(clock)
    const { environment } = buildEnvironment(api, clock, {
      runScope: vi.fn(async () => outcome(3, null)),
    })

    const code = await runResource({ name: "domain-test", command: ["sh", "-c", "exit 3"] }, environment)

    expect(code).toBe(3)
    expect(api.completeResourceRun).toHaveBeenCalledWith(expect.objectContaining({ exitCode: 3, memoryPeakBytes: undefined, oomKilled: false }))
    expect(api.releaseResourceLease).toHaveBeenCalledTimes(1)
  })

  it("waits in the queue behind the holder, long-polling, and runs once granted", async () => {
    const api = fakeApi(clock, {
      acquireResourceLease: vi.fn(async () => lease({ state: "Queued", position: 2, blockedByLabel: "build-a", blockedByKey: KEY, grantedAt: null })),
      getResourceLease: vi
        .fn()
        .mockResolvedValueOnce(lease({ state: "Queued", position: 1, blockedByLabel: "build-a", blockedByKey: KEY, grantedAt: null }))
        .mockResolvedValueOnce(lease()),
    })
    const { environment, lines } = buildEnvironment(api, clock)

    const code = await runResource({ name: "domain-test", command: ["true"] }, environment)

    expect(code).toBe(0)
    expect(lines.join("")).toContain("queued at position 2 behind build-a")
    expect(lines.join("")).toContain("queue position 1")
    expect(lines.join("")).toContain("granted after")
    expect(api.getResourceLease).toHaveBeenCalledWith({ leaseId: LEASE_ID, resourceKeys: [KEY], waitSeconds: 20 }, expect.anything())
    expect(environment.runScope).toHaveBeenCalledTimes(1)
  })

  it("gives up at --timeout with exit 31, releases the queue entry and never runs the command", async () => {
    const api = fakeApi(clock, {
      acquireResourceLease: vi.fn(async () => lease({ state: "Queued", position: 1, blockedByLabel: "build-a", grantedAt: null })),
      getResourceLease: vi.fn(async () => {
        clock.advance(20_000)
        return lease({ state: "Queued", position: 1, grantedAt: null })
      }),
    })
    const { environment } = buildEnvironment(api, clock)

    await expect(runResource({ name: "domain-test", command: ["true"], timeoutSeconds: 30 }, environment)).rejects.toBeInstanceOf(CliWaitTimeoutError)
    expect(environment.runScope).not.toHaveBeenCalled()
    expect(api.releaseResourceLease).toHaveBeenCalledWith({ leaseId: LEASE_ID, resourceKeys: [KEY] })
  })

  it("stops with exit 32 when the queue entry is dropped while waiting", async () => {
    const api = fakeApi(clock, {
      acquireResourceLease: vi.fn(async () => lease({ state: "Queued", position: 1, grantedAt: null })),
      getResourceLease: vi.fn(async () => lease({ state: "Expired" })),
    })
    const { environment } = buildEnvironment(api, clock)

    await expect(runResource({ name: "domain-test", command: ["true"] }, environment)).rejects.toBeInstanceOf(CliLockLostError)
    expect(environment.runScope).not.toHaveBeenCalled()
  })

  it("keeps running when the backend cannot be reached for a built-in resource, and writes no record", async () => {
    const api = fakeApi(clock, { acquireResourceLease: vi.fn(async () => Promise.reject(transportFailure())) })
    const { environment, lines } = buildEnvironment(api, clock)

    const code = await runResource({ name: "domain-test", command: ["true"] }, environment)

    expect(code).toBe(0)
    expect(environment.runScope).toHaveBeenCalledTimes(1)
    expect(api.completeResourceRun).not.toHaveBeenCalled()
    expect(lines.join("")).toContain("without a lease or a run record")
  })

  it("reuses the outer lease for a nested call that names a resource the outer run holds", async () => {
    const api = fakeApi(clock)
    const { environment } = buildEnvironment(api, clock, {
      env: { HAGI_SESSION_ID: "sess-1", ...outerLeaseEnvironment("res-outer", [KEY]) },
      runScope: vi.fn(async (execution: ScopeExecution) => {
        execution.onStart?.(execution.unit)
        return outcome(7)
      }),
    })

    const code = await runResource({ name: "domain-test", command: ["true"] }, environment)

    expect(code).toBe(7)
    expect(api.acquireResourceLease).not.toHaveBeenCalled()
    expect(api.completeResourceRun).not.toHaveBeenCalled()
  })

  it("refuses a nested call that names a resource the outer run does not hold (exit 30)", async () => {
    const api = fakeApi(clock)
    const { environment } = buildEnvironment(api, clock, {
      env: { ...outerLeaseEnvironment("res-outer", ["local/aaaaaaaaaaaa/other"]) },
    })

    await expect(runResource({ name: "domain-test", command: ["true"] }, environment)).rejects.toBeInstanceOf(CliOperationFailedError)
    expect(environment.runScope).not.toHaveBeenCalled()
    expect(api.acquireResourceLease).not.toHaveBeenCalled()
  })

  it("refuses an invalid resource name before any call", async () => {
    const api = fakeApi(clock)
    const { environment } = buildEnvironment(api, clock)

    await expect(runResource({ name: "Bad Name", command: ["true"] }, environment)).rejects.toBeInstanceOf(CliUsageError)
    expect(api.acquireResourceLease).not.toHaveBeenCalled()
  })

  it("sends a name it does not know to the server, which decides what it means", async () => {
    const api = fakeApi(clock)
    const { environment } = buildEnvironment(api, clock)

    expect(await runResource({ name: "no-such-thing", command: ["true"] }, environment)).toBe(0)
    expect(api.acquireResourceLease).toHaveBeenCalledWith(expect.objectContaining({ claims: [expect.objectContaining({ name: "no-such-thing" })] }))
  })

  it("renews the lease every 30 seconds with the task scope's memory reading", async () => {
    const api = fakeApi(clock)
    let finish: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      finish = resolve
    })
    const { environment } = buildEnvironment(api, clock, {
      runScope: vi.fn(async (execution: ScopeExecution) => {
        execution.onStart?.(execution.unit)
        await gate
        return outcome(0)
      }),
    })

    const running = runResource({ name: "domain-test", command: ["true"] }, environment)
    await flush()
    clock.advance(30_000)
    await flush()
    clock.advance(30_000)
    await flush()

    expect(api.renewResourceLease).toHaveBeenCalledTimes(2)
    expect(api.renewResourceLease).toHaveBeenLastCalledWith({ leaseId: LEASE_ID, resourceKeys: [KEY], memoryCurrentBytes: 12_345 })
    finish()
    expect(await running).toBe(0)
  })

  it("leaves the memory reading out of a renewal when it cannot be read", async () => {
    const api = fakeApi(clock)
    let finish: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      finish = resolve
    })
    const { environment } = buildEnvironment(api, clock, {
      memoryCurrent: () => undefined,
      runScope: vi.fn(async (execution: ScopeExecution) => {
        execution.onStart?.(execution.unit)
        await gate
        return outcome(0)
      }),
    })

    const running = runResource({ name: "domain-test", command: ["true"] }, environment)
    await flush()
    clock.advance(30_000)
    await flush()
    finish()

    expect(await running).toBe(0)
    expect(api.renewResourceLease).toHaveBeenCalledWith({ leaseId: LEASE_ID, resourceKeys: [KEY], memoryCurrentBytes: undefined })
  })

  it("marks the run and keeps running when the heartbeat learns the lease is gone", async () => {
    const api = fakeApi(clock, { renewResourceLease: vi.fn(async () => lease({ state: "Expired" })) })
    let finish: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      finish = resolve
    })
    const { environment, lines } = buildEnvironment(api, clock, {
      runScope: vi.fn(async (execution: ScopeExecution) => {
        execution.onStart?.(execution.unit)
        await gate
        return outcome(0)
      }),
    })

    const running = runResource({ name: "domain-test", command: ["true"] }, environment)
    await flush()
    clock.advance(30_000)
    await flush()
    finish()

    expect(await running).toBe(0)
    expect(lines.join("")).toContain("was lost")
    expect(api.completeResourceRun).toHaveBeenCalledWith(expect.objectContaining({ leaseLost: true }))
  })

  it("waits for a leftover scope of the same resource to finish before running", async () => {
    const api = fakeApi(clock)
    const listScopeUnits = vi
      .fn()
      .mockReturnValueOnce([{ unit: "hagi-res-res-old.scope", description: `hagi-res ${KEY}` }])
      .mockReturnValue([])
    const { environment, lines } = buildEnvironment(api, clock, { listScopeUnits })

    const running = runResource({ name: "domain-test", command: ["true"] }, environment)
    await flush()
    expect(environment.runScope).not.toHaveBeenCalled()
    clock.advance(2_000)
    await flush()

    expect(await running).toBe(0)
    expect(environment.runScope).toHaveBeenCalledTimes(1)
    expect(lines.join("")).toContain("waiting for hagi-res-res-old.scope to finish")
  })
})

describe("resource run --callback", () => {
  let clock: ManualClock

  beforeEach(() => {
    clock = new ManualClock()
  })

  const options = { name: "domain-test", command: ["npm", "test"], callback: true }

  it("executes nothing when queued and returns 33", async () => {
    const api = fakeApi(clock, {
      acquireResourceLease: vi.fn(async () => ({ ...lease({ state: "Queued", position: 1 }), callbackRegistered: true })),
    })
    const { environment } = buildEnvironment(api, clock)

    expect(await runResource(options, environment)).toBe(33)
    expect(environment.runScope).not.toHaveBeenCalled()
    expect(api.getResourceLease).not.toHaveBeenCalled()
    expect(api.releaseResourceLease).not.toHaveBeenCalled()
    expect(api.completeResourceRun).not.toHaveBeenCalled()
  })

  it("takes over the held lease on the re-run, runs the command under it and releases it", async () => {
    const api = fakeApi(clock, { acquireResourceLease: vi.fn(async () => ({ ...lease(), callbackRegistered: true })) })
    const { environment } = buildEnvironment(api, clock, { scopeAvailable: true })

    expect(await runResource(options, environment)).toBe(0)
    expect(environment.runScope).toHaveBeenCalledOnce()
    expect(api.getResourceLease).not.toHaveBeenCalled()
    expect(api.completeResourceRun).toHaveBeenCalledWith(expect.objectContaining({ leaseId: LEASE_ID }))
    expect(api.releaseResourceLease).toHaveBeenCalledWith({ leaseId: LEASE_ID, resourceKeys: [KEY] })
  })

  it("is a usage error before any request without a session or with a timeout", async () => {
    const api = fakeApi(clock)

    await expect(runResource(options, buildEnvironment(api, clock, { env: {} }).environment)).rejects.toThrow(CliUsageError)
    await expect(runResource({ ...options, timeoutSeconds: 5 }, buildEnvironment(api, clock).environment)).rejects.toThrow(CliUsageError)
    expect(api.acquireResourceLease).not.toHaveBeenCalled()
  })
})
