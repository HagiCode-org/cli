import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it, vi } from "vite-plus/test"
import type { ResourceGuidanceDto, ResourceLeaseViewDto, ResourceRunApi, CompleteResourceRunDto } from "../../../src/runtime/hagiApi"
import { directoryResourceKey } from "../../../src/runtime/resource/definitions"
import { runResource, type ResourceRunEnvironment } from "../../../src/runtime/resource/run"
import type { ScopeExecution, ScopeLimits, ScopeOutcome } from "../../../src/runtime/resource/launcher"

/** A clock that moves only when a wait is released by `advance`. */
class ManualClock {
  private current = 0
  private timers: Array<{ at: number; resolve: () => void }> = []
  now(): number {
    return this.current
  }
  sleep(ms: number): Promise<void> {
    return new Promise<void>((resolve) => this.timers.push({ at: this.current + ms, resolve }))
  }
  advance(ms: number): void {
    this.current += ms
    const due = this.timers.filter((timer) => timer.at <= this.current)
    this.timers = this.timers.filter((timer) => timer.at > this.current)
    for (const timer of due) timer.resolve()
  }
}

const LEASE_ID = `res-${"d".repeat(32)}`
const TOP = "/work/tree"
const KEY = directoryResourceKey("domain-test", TOP, undefined)
const GIB = 1024 ** 3
const roots: string[] = []

async function flush(): Promise<void> {
  for (let index = 0; index < 20; index += 1) await new Promise<void>((resolve) => setImmediate(resolve))
}

function guidance(overrides: Partial<ResourceGuidanceDto> = {}): ResourceGuidanceDto {
  return { reportFields: [], parsers: [], estimatedRunP50Ms: null, estimatedRunP90Ms: null, amounts: {}, memoryCapFactor: null, ...overrides }
}

function lease(overrides: Partial<ResourceLeaseViewDto> = {}): ResourceLeaseViewDto {
  return {
    leaseId: LEASE_ID,
    state: "Held",
    kind: "run",
    resourceKeys: [KEY],
    position: 0,
    grantedAt: null,
    leaseExpiresAt: null,
    blockedByKey: null,
    blockedByLabel: null,
    serverTime: null,
    suggestedHeartbeatIntervalSeconds: 30,
    leaseSeconds: 90,
    guidance: guidance(),
    ...overrides,
  }
}

function api(overrides: Partial<Record<keyof ResourceRunApi, unknown>> = {}) {
  return {
    acquireResourceLease: vi.fn(async () => ({ ...lease(), priorRun: null })),
    getResourceLease: vi.fn(async () => lease()),
    renewResourceLease: vi.fn(async () => lease()),
    releaseResourceLease: vi.fn(async () => lease({ state: "Released" })),
    completeResourceRun: vi.fn(async (): Promise<CompleteResourceRunDto> => ({ priorRun: null, missingRequiredFields: [] })),
    ...overrides,
  } as unknown as ResourceRunApi & Record<keyof ResourceRunApi, ReturnType<typeof vi.fn>>
}

function environment(runApi: ResourceRunApi, clock: ManualClock, overrides: Partial<ResourceRunEnvironment> = {}) {
  const root = mkdtempSync(join(tmpdir(), "hagi-guidance-test-"))
  roots.push(root)
  const lines: string[] = []
  const runScope = vi.fn(async (execution: ScopeExecution): Promise<ScopeOutcome> => {
    execution.onStart?.(execution.unit)
    return { exitCode: 0, signal: null, measurement: { memoryPeakBytes: 1024, cpuSeconds: 1, oomKill: false } }
  })
  const env: ResourceRunEnvironment = {
    api: runApi,
    env: { HAGI_SESSION_ID: "sess-guidance" },
    cwd: TOP,
    clock,
    stderr: (text) => lines.push(text),
    cacheFile: join(root, "cache.json"),
    scopeAvailable: true,
    runScope,
    fingerprint: () => "e".repeat(64),
    topLevel: (directory) => directory,
    listScopeUnits: () => [],
    memoryCurrent: () => 1,
    readCallerLimits: (): ScopeLimits => ({ memoryMaxBytes: 16 * GIB }),
    measureRoot: root,
    ...overrides,
  }
  return { env, lines, runScope, root }
}

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

describe("resource run uses the server's guidance (tasks 7.4, 7.5, 5.2)", () => {
  it("caps MemoryMax at the requested memory times the factor when the server asks for it", async () => {
    const clock = new ManualClock()
    const runApi = api({
      acquireResourceLease: vi.fn(async () => ({ ...lease({ guidance: guidance({ amounts: { memory: 8 * GIB }, memoryCapFactor: 1.5 }) }), priorRun: null })),
    })
    const { env, runScope } = environment(runApi, clock)

    expect(await runResource({ name: "domain-test", command: ["true"] }, env)).toBe(0)
    const limits = runScope.mock.calls[0]![0].limits as ScopeLimits
    expect(limits.memoryMaxBytes).toBe(12 * GIB)
  })

  it("keeps the parent's limits when the server sends no cap factor", async () => {
    const clock = new ManualClock()
    const runApi = api({ acquireResourceLease: vi.fn(async () => ({ ...lease({ guidance: guidance({ amounts: { memory: 8 * GIB } }) }), priorRun: null })) })
    const { env, runScope } = environment(runApi, clock)

    await runResource({ name: "domain-test", command: ["true"] }, env)
    expect((runScope.mock.calls[0]![0].limits as ScopeLimits).memoryMaxBytes).toBe(16 * GIB)
  })

  it("marks vram unmeasured and sends no VRAM peak when nvidia-smi cannot be read", async () => {
    const clock = new ManualClock()
    const runApi = api()
    const { env, lines } = environment(runApi, clock)

    await runResource({ name: "domain-test", command: ["true"] }, env)
    const record = runApi.completeResourceRun.mock.calls[0]![0] as Record<string, unknown>
    // An absent measurement is left undefined, so the wire message carries no value for it.
    expect(record.vramPeakBytes).toBeUndefined()
    expect(lines.join("")).toContain("vram=unmeasured")
  })

  it("keeps the peak of the GPU memory the task scope used", async () => {
    const clock = new ManualClock()
    const runApi = api()
    let reading = 2 * GIB
    const { env, lines } = environment(runApi, clock, {
      sampleVram: () => {
        const current = reading
        reading = 1 * GIB
        return current
      },
    })

    await runResource({ name: "domain-test", command: ["true"] }, env)
    expect((runApi.completeResourceRun.mock.calls[0]![0] as { vramPeakBytes: number }).vramPeakBytes).toBe(2 * GIB)
    expect(lines.join("")).toContain("vram=2048MiB")
  })

  it("sends the result files that match the parsers, changed since the run started", async () => {
    const root = mkdtempSync(join(tmpdir(), "hagi-results-test-"))
    roots.push(root)
    mkdirSync(join(root, "TestResults"), { recursive: true })
    const file = join(root, "TestResults", "run.trx")
    writeFileSync(file, "<TestRun />")
    const future = new Date(Date.now() + 60_000)
    utimesSync(file, future, future)
    const clock = new ManualClock()
    const runApi = api({ acquireResourceLease: vi.fn(async () => ({ ...lease({ guidance: guidance({ parsers: [{ kind: "trx", path: "**/TestResults/*.trx" }] }) }), priorRun: null })) })
    const { env, lines } = environment(runApi, clock, { topLevel: () => root })

    await runResource({ name: "domain-test", command: ["true"] }, env)
    const sent = (runApi.completeResourceRun.mock.calls[0]![0] as { resultFiles: Array<{ kind: string; name: string }> }).resultFiles
    expect(sent.map((item) => [item.kind, item.name])).toEqual([["trx", "TestResults/run.trx"]])
    expect(lines.join("")).toContain("results=1")
  })

  it("prints the required fields the server says are missing, and still returns the command's exit code", async () => {
    const clock = new ManualClock()
    const runApi = api({
      completeResourceRun: vi.fn(async () => ({ priorRun: null, missingRequiredFields: ["purpose"] })),
    })
    const { env, lines } = environment(runApi, clock)

    expect(await runResource({ name: "domain-test", command: ["true"] }, env)).toBe(0)
    expect(lines.join("")).toContain("still missing: purpose")
  })

  it("prints the queue estimate only when history has one", async () => {
    const withEstimate = async (guidanceValue: ResourceGuidanceDto) => {
      const clock = new ManualClock()
      const runApi = api({
        acquireResourceLease: vi.fn(async () => ({ ...lease({ state: "Queued", position: 1, blockedByLabel: "other", guidance: guidanceValue }), priorRun: null })),
        getResourceLease: vi.fn(async () => lease({ state: "Held", guidance: guidanceValue })),
      })
      const { env, lines } = environment(runApi, clock)
      const running = runResource({ name: "domain-test", command: ["true"] }, env)
      await flush()
      await flush()
      clock.advance(0)
      await running
      return lines.join("")
    }

    expect(await withEstimate(guidance({ estimatedRunP50Ms: 12_000, estimatedRunP90Ms: 40_000 }))).toContain("estimated run p50 12.0s, p90 40.0s")
    expect(await withEstimate(guidance())).not.toContain("estimated run")
  })

  it("renews at the interval the server suggests, a third of the lease", async () => {
    const clock = new ManualClock()
    const runApi = api({ acquireResourceLease: vi.fn(async () => ({ ...lease({ suggestedHeartbeatIntervalSeconds: 20, leaseSeconds: 60 }), priorRun: null })) })
    let finish: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      finish = resolve
    })
    const { env } = environment(runApi, clock, {
      runScope: vi.fn(async (execution: ScopeExecution) => {
        execution.onStart?.(execution.unit)
        await gate
        return { exitCode: 0, signal: null, measurement: null }
      }),
    })

    const running = runResource({ name: "domain-test", command: ["true"] }, env)
    await flush()
    clock.advance(19_999)
    await flush()
    expect(runApi.renewResourceLease).not.toHaveBeenCalled()
    clock.advance(1)
    await flush()
    expect(runApi.renewResourceLease).toHaveBeenCalledTimes(1)
    finish()
    await running
  })
})
