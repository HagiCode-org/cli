import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { AcquiredResourceLeaseDto, HagiApi, PriorResourceRunDto, ResourceClaimInput, ResourceGuidanceDto, ResourceLeaseDto, ResourceLeaseViewDto, ResourceScope } from "../hagiApi"
import { CliCommandExitError, CliLockLostError, CliOperationFailedError, CliUsageError, CliWaitTimeoutError, EXIT_CODES, normalizeCliError } from "../errors"
import { requireCallbackSession } from "../lockOwner"
import { sleepUnlessAborted, timerSleep, type LockClock } from "../lockWait"
import { formatLeaseState, estimateText, grantLines, missingFieldsLine, formatSeconds, formatMebibytes } from "../../formatters/resource"
import {
  assertResourceName,
  assertScope,
  candidateResourceKeys,
  directoryResourceKey,
  findBuiltinResource,
  resourceNameOfKey,
  resourceProjectId,
  scopeOfResourceKey,
  type ResourceScopeName,
} from "./definitions"
import { codeStateFingerprint, workingTreeTopLevel } from "./fingerprint"
import { cgroupDirectoryFromProc, readLimitsFromCgroup, readUnitMemoryCurrent, runScopedCommand, SCOPE_UNIT_PREFIX, type ResourceMeasurement, type ScopeExecution, type ScopeLimits, type ScopeOutcome, userScopeAvailable, CGROUP_ROOT, unitCgroupDirectory } from "./launcher"
import { decideOffline, readResourceCache, rememberResolution, resourceCachePath, writeResourceCache, type ResourceCache } from "./offlineCache"
import { outerLeaseEnvironment, parseScopeUnitListing, readOuterLease, residualUnitsForKey, type ScopeUnitListing } from "./nested"
import { capTaskLimits } from "./limits"
import { collectResultFiles, type ResultCollection } from "./files"
import { readScopeVramBytes } from "./vram"
import type { ResultFileInput } from "../hagiApi"

/** The heartbeat interval used until the server names one (design D4): a third of the default 90-second lease. */
export const RUN_HEARTBEAT_MS = 30_000
/** How often the VRAM of the task scope is sampled while it runs. */
export const RUN_VRAM_SAMPLE_MS = 2_000
/** The long-poll wait of a queued run, in seconds; the server caps it. */
export const RUN_POLL_SECONDS = 20
/** The variant a run is recorded under when none is named. */
export const DEFAULT_RUN_VARIANT = "default"

/** A waiting `resource run` that has not polled for this long has gone away, so its queue place is withdrawn (design D6). */
export const RUN_QUEUE_ALIVE_SECONDS = 60

export type ResourceRunApi = Pick<HagiApi, "acquireResourceLease" | "getResourceLease" | "renewResourceLease" | "releaseResourceLease" | "completeResourceRun">

/** Everything `resource run` reads from the outside world. The command builds it from the process; tests build it from fakes. */
export type ResourceRunEnvironment = {
  api: ResourceRunApi
  env: NodeJS.ProcessEnv
  cwd: string
  clock: LockClock
  stderr: (text: string) => void
  cacheFile: string
  /** False: no user scope here, so the command runs directly and only the queue and run times are kept. */
  scopeAvailable: boolean
  runScope: (execution: ScopeExecution) => Promise<ScopeOutcome>
  fingerprint: (topLevelPath: string) => string
  topLevel: (directory: string) => string
  listScopeUnits: () => ScopeUnitListing[]
  memoryCurrent: (unit: string) => number | undefined
  /** The limits the scope copies from the caller's own cgroup (design D3). */
  readCallerLimits: () => ScopeLimits
  /** GPU memory of the task scope in bytes, or null when it cannot be measured (nvidia-smi missing or failing). */
  sampleVram?: (unit: string) => number | null
  /** The directory the measure file is written to. A fresh temporary directory per run when absent. */
  measureRoot?: string
}

export type ResourceRunOptions = {
  name: string
  command: string[]
  /** Seconds to wait in the queue before giving up (exit 31; the command does not run). */
  timeoutSeconds?: number
  /** Do not wait when queued: register a callback, run nothing and exit 33 (design D12). */
  callback?: boolean
  /** More resources granted together with `name` (design D6). */
  with?: string[]
  /** The scope of `name`; absent means the definition's scope. */
  scope?: ResourceScopeName
  /** Amounts typed on the command line, by pool (memory in bytes, cpu as a count). */
  amounts?: Record<string, number>
  /** The variant the run is grouped under; absent means `default`. */
  variant?: string
}

/** The production environment: the process, the user cache file, the user scope, the real clock and the real cgroups. */
export function createResourceRunEnvironment(input: { api: ResourceRunApi; env: NodeJS.ProcessEnv; cwd: string; stderr: (text: string) => void }): ResourceRunEnvironment {
  return {
    api: input.api,
    env: input.env,
    cwd: input.cwd,
    clock: { now: () => Date.now(), sleep: timerSleep },
    stderr: input.stderr,
    cacheFile: resourceCachePath(input.env),
    scopeAvailable: userScopeAvailable(),
    runScope: runScopedCommand,
    fingerprint: codeStateFingerprint,
    topLevel: (directory) => workingTreeTopLevel(directory, (path) => realpathSync(path)),
    listScopeUnits: listUserScopeUnits,
    memoryCurrent: (unit) => readUnitMemoryCurrent(unit),
    readCallerLimits: readOwnCgroupLimits,
    sampleVram: (unit) => readScopeVramBytes(unitCgroupDirectory(unit)),
  }
}

function readOwnCgroupLimits(): ScopeLimits {
  let procCgroup = ""
  try {
    procCgroup = readFileSync("/proc/self/cgroup", "utf8")
  } catch {
    return {}
  }

  const directory = cgroupDirectoryFromProc(procCgroup, CGROUP_ROOT)
  return directory === null ? {} : readLimitsFromCgroup(directory)
}

function listUserScopeUnits(): ScopeUnitListing[] {
  // A failed listing means no residual units are visible, which is the same as none running.
  const result = spawnSync("systemctl", ["--user", "list-units", `${SCOPE_UNIT_PREFIX}*`, "--plain", "--no-legend", "--no-pager"], {
    encoding: "utf8",
    timeout: 10_000,
  })
  return result.status === 0 ? parseScopeUnitListing(result.stdout) : []
}

const seconds = (ms: number) => formatSeconds(ms)
const mebibytes = (bytes: number) => formatMebibytes(bytes)

function describeMemory(measurement: ResourceMeasurement | null): string {
  return measurement?.memoryPeakBytes !== null && measurement !== null ? mebibytes(measurement.memoryPeakBytes) : "unmeasured"
}

function describeOom(measurement: ResourceMeasurement | null): string {
  if (measurement === null || measurement.oomKill === null) return "unmeasured"
  return measurement.oomKill ? "yes" : "no"
}

function isTransportFailure(error: unknown): boolean {
  return normalizeCliError(error).exitCode === EXIT_CODES.TRANSPORT
}

/** The heartbeat interval the server suggests (a third of the lease length), or the default when it names none. */
export function heartbeatIntervalMs(lease: Pick<ResourceLeaseDto, "suggestedHeartbeatIntervalSeconds">): number {
  return lease.suggestedHeartbeatIntervalSeconds > 0 ? lease.suggestedHeartbeatIntervalSeconds * 1000 : RUN_HEARTBEAT_MS
}

/**
 * `resource run` (design D4): queue for the resources, run the command under the lease with a heartbeat, record the run, release.
 * Returns the exit code of the command. Every message goes to stderr so the command's stdout is not polluted.
 */
export async function runResource(options: ResourceRunOptions, environment: ResourceRunEnvironment): Promise<number> {
  assertResourceName(options.name)
  for (const name of options.with ?? []) assertResourceName(name)
  if (options.scope !== undefined) assertScope(options.scope)
  if (options.variant !== undefined) assertResourceName(options.variant)

  if (options.command.length === 0) {
    throw new CliUsageError("resource run needs the command to run after --, for example: resource run domain-test -- npm test.")
  }

  if (options.callback && options.timeoutSeconds !== undefined) {
    throw new CliUsageError("--callback cannot be used with --timeout: the session is woken instead of waiting.")
  }

  const names = [...new Set([options.name, ...(options.with ?? [])])]
  const { api, env, clock, stderr } = environment
  const callbackSession = options.callback ? requireCallbackSession(env) : undefined
  const topLevel = environment.topLevel(environment.cwd)
  const projectId = env.HAGI_PROJECT_ID?.trim() || undefined
  const key = directoryResourceKey(options.name, topLevel, projectId)

  // A nested call reuses the lease of its outer run (design D2). It may use only the resources that outer lease holds.
  const outer = readOuterLease(env)
  if (outer !== null) {
    for (const name of names) {
      const held = candidateResourceKeys(name, topLevel, resourceProjectId(env)).some((candidate) => outer.keys.includes(candidate))
      if (!held) {
        throw new CliOperationFailedError(
          `${name} is not held by the outer run (lease ${outer.leaseId}). A nested run may only use the resources its outer run holds; it cannot add a new one.`,
        )
      }
    }

    stderr(`hagi-resource: ${names.join(", ")} held by the outer run (lease ${outer.leaseId}); running without a new lease.\n`)
    return runUnleased(environment, options, key, { waitForResidual: false })
  }

  const cache = readResourceCache(environment.cacheFile)
  const requestedAt = clock.now()
  // The code state is read before the queue, so the server can name the earlier run of it and the hint prints before the run (design D8).
  // The run records the state it actually ran with, which is read again after the queue.
  const acquireFingerprint = environment.fingerprint(topLevel)
  const variant = options.variant ?? DEFAULT_RUN_VARIANT
  // A scope is sent only when the user typed one; the definition's scope applies otherwise (design D2, D6).
  const claims: ResourceClaimInput[] = names.map((name) => ({
    name,
    ...(name === options.name && options.scope !== undefined ? { scope: options.scope as ResourceScope } : {}),
    workingDirectory: topLevel,
  }))
  let lease: AcquiredResourceLeaseDto
  try {
    lease = await api.acquireResourceLease({
      projectId,
      claims,
      kind: "run",
      sessionId: callbackSession ?? (env.HAGI_SESSION_ID?.trim() || undefined),
      ...(options.callback ? { callback: true } : {}),
      label: `resource run ${names.join("+")}`,
      queueAliveSeconds: RUN_QUEUE_ALIVE_SECONDS,
      queueTimeoutSeconds: options.timeoutSeconds,
      fingerprint: acquireFingerprint,
      variant,
      amounts: options.amounts,
    })
  } catch (error) {
    if (!isTransportFailure(error)) {
      throw error
    }

    const decisions = names.map((name) => {
      const builtin = findBuiltinResource(name) !== undefined
      const scope = name === options.name ? (options.scope ?? cache[name]?.scope ?? "directory") : (cache[name]?.scope ?? "directory")
      return decideOffline({ name, scope, builtin, cache })
    })
    const refusal = decisions.find((decision) => decision.action === "refuse")
    if (refusal?.action === "refuse") {
      throw new CliCommandExitError(refusal.reason, refusal.exitCode)
    }

    for (const decision of decisions) {
      if (decision.action === "run-unrecorded") stderr(`hagi-resource: ${decision.warning}\n`)
    }
    if (options.amounts && Object.keys(options.amounts).length > 0) {
      stderr("hagi-resource: amounts are not sent while the backend is unreachable; the run has no lease.\n")
    }
    return runUnleased(environment, options, key, { waitForResidual: true })
  }

  let nextCache = cache
  for (const leaseKey of lease.resourceKeys) {
    const scope = scopeOfResourceKey(leaseKey)
    if (scope !== undefined) nextCache = rememberResolution(nextCache, resourceNameOfKey(leaseKey), scope, new Date(clock.now()))
  }
  writeCacheBestEffort(environment, nextCache)
  printPriorRun(environment, options.name, lease.priorRun ?? null)
  if (options.callback && lease.state === "Queued") {
    return endQueuedForCallback(environment, lease, key, names.join(", "))
  }

  return runLeased(environment, { ...options, variant, names }, key, lease, requestedAt, { topLevel, fingerprint: acquireFingerprint })
}

/**
 * A queued `--callback` request (design D12): nothing waits and nothing runs. The command ends with exit 33 and the session
 * is woken on its turn, then runs the same command again. A backend that did not register the callback gets the queue entry back.
 */
export async function endQueuedForCallback(
  environment: { api: Pick<HagiApi, "releaseResourceLease">; stderr: (text: string) => void },
  lease: AcquiredResourceLeaseDto,
  key: string,
  label: string,
): Promise<number> {
  if (!lease.callbackRegistered) {
    const released = await environment.api.releaseResourceLease({ leaseId: lease.leaseId, resourceKeys: lease.resourceKeys.length > 0 ? [...lease.resourceKeys] : [key] }).then(
      () => true,
      () => false,
    )
    throw new CliOperationFailedError(
      `The backend did not register the callback (it is older than this CLI). ${released ? "The queue entry was released" : "The queue entry could not be released and will expire on its own"}; run without --callback instead.`,
    )
  }

  const estimate = estimateText(lease.guidance?.estimatedRunP50Ms, lease.guidance?.estimatedRunP90Ms)
  environment.stderr(
    `hagi-resource: ${label} is busy; queued at position ${lease.position} behind ${lease.blockedByLabel ?? "another holder"}${estimate ? `; ${estimate}` : ""}.\n`,
  )
  environment.stderr(
    "hagi-resource: callback registered; nothing ran and nothing is held. End your turn now: the session pauses when this run ends and is woken on its turn. Then run the same command again.\n",
  )
  return EXIT_CODES.CALLBACK_QUEUED
}

/** Names the earlier successful run of this code state, before the run starts (design D8). Nothing is printed when there is none. */
function printPriorRun(environment: ResourceRunEnvironment, name: string, prior: PriorResourceRunDto | null): void {
  if (prior === null) return
  environment.stderr(
    `hagi-resource: an earlier successful run of ${name} with this code state: lease=${prior.leaseId} exit=${prior.exitCode} ran=${seconds(prior.runMs)} completed=${prior.completedAt ?? "unknown"}\n`,
  )
}

type LeasedOptions = ResourceRunOptions & { names: string[]; variant: string }

/** Queue, run under the lease with the heartbeat, record, and release. */
async function runLeased(
  environment: ResourceRunEnvironment,
  options: LeasedOptions,
  key: string,
  initial: AcquiredResourceLeaseDto,
  requestedAt: number,
  context: { topLevel: string; fingerprint: string },
): Promise<number> {
  const { api, env, clock, stderr } = environment
  const leaseId = initial.leaseId
  const resourceKeys = initial.resourceKeys.length > 0 ? [...initial.resourceKeys] : [key]
  const releaseLease = () => api.releaseResourceLease({ leaseId, resourceKeys }).catch(() => undefined)
  const label = options.names.join(", ")

  try {
    let guidance: ResourceGuidanceDto | null = initial.guidance
    let heartbeatMs = heartbeatIntervalMs(initial)
    if (initial.state === "Queued") {
      const estimate = estimateText(guidance?.estimatedRunP50Ms, guidance?.estimatedRunP90Ms)
      stderr(
        `hagi-resource: ${label} is busy; queued at position ${initial.position} behind ${initial.blockedByLabel ?? "another holder"}${estimate ? `; ${estimate}` : ""}.\n`,
      )
      const granted = await waitForGrant(environment, options, leaseId, resourceKeys, initial, releaseLease)
      guidance = granted.guidance ?? guidance
      heartbeatMs = heartbeatIntervalMs(granted)
      stderr(`hagi-resource: ${label} granted after ${seconds(clock.now() - requestedAt)}.\n`)
    }

    for (const line of grantLines({ leaseId, guidance })) stderr(`${line}\n`)
    const queueMs = Math.max(0, clock.now() - requestedAt)
    const limits = capTaskLimits(environment.readCallerLimits(), guidance?.amounts.memory, guidance?.memoryCapFactor)
    const heartbeat = startHeartbeat(environment, leaseId, resourceKeys, heartbeatMs)
    const vram = startVramSampler(environment)
    let outcome: ScopeOutcome
    let runStartedAt: number
    let fingerprint: string
    try {
      await waitForInterruptible(environment, (signal) => waitForResidualUnits(environment, options.names.join("+"), key, signal))
      // The record names the code state the run started with (design D8), read just before the command starts.
      fingerprint = environment.fingerprint(context.topLevel)
      runStartedAt = clock.now()
      outcome = await executeCommand(environment, options, { lease: { leaseId, resourceKeys }, onUnit: (unit) => (heartbeat.setUnit(unit), vram.setUnit(unit)), limits, key })
    } finally {
      await heartbeat.stop()
      await vram.stop()
    }

    const runMs = Math.max(0, clock.now() - runStartedAt)
    const measurement = outcome.measurement
    const vramPeakBytes = vram.peak()
    const collected = collectResults(environment, context.topLevel, guidance, runStartedAt)
    for (const skipped of collected.skipped) stderr(`hagi-resource: result file not sent: ${skipped}\n`)
    let missing: string[] = []
    try {
      const completed = await api.completeResourceRun({
        leaseId,
        projectId: env.HAGI_PROJECT_ID?.trim() || undefined,
        resourceName: options.name,
        variant: options.variant,
        fingerprint,
        queueMs,
        runMs,
        memoryPeakBytes: measurement?.memoryPeakBytes ?? undefined,
        cpuSeconds: measurement?.cpuSeconds ?? undefined,
        vramPeakBytes: vramPeakBytes ?? undefined,
        exitCode: outcome.exitCode,
        oomKilled: measurement?.oomKill === true,
        leaseLost: heartbeat.lost(),
        resultFiles: collected.files,
      })
      missing = completed.missingRequiredFields ?? []
    } catch (error) {
      stderr(`hagi-resource: the run was not recorded: ${normalizeCliError(error).message}\n`)
    }

    const missingLine = missingFieldsLine(missing, leaseId)
    if (missingLine) stderr(`${missingLine}\n`)
    stderr(
      `hagi-resource: ${label} exit=${outcome.exitCode} queued=${seconds(queueMs)} ran=${seconds(runMs)} peak=${describeMemory(measurement)} oom=${describeOom(measurement)} vram=${vramPeakBytes === null ? "unmeasured" : mebibytes(vramPeakBytes)} results=${collected.files.length} lease=${leaseId}${heartbeat.lost() ? " lease-lost" : ""}\n`,
    )
    if (outcome.spawnError !== undefined) {
      stderr(`hagi-resource: could not start ${options.command[0]}: ${outcome.spawnError}\n`)
    }

    return outcome.exitCode
  } finally {
    await releaseLease()
  }
}

function collectResults(environment: ResourceRunEnvironment, root: string, guidance: ResourceGuidanceDto | null, since: number): ResultCollection {
  try {
    return collectResultFiles({ root, parsers: guidance?.parsers ?? [], since })
  } catch {
    // Result files are a bonus: a tree that cannot be read sends none, and the run is unaffected.
    environment.stderr("hagi-resource: result files could not be collected; none are sent.\n")
    return { files: [] as ResultFileInput[], skipped: [] }
  }
}

/**
 * Long-polls until the queued lease is granted and returns the granted view. Ends with exit 31 at the timeout (the entry is released
 * first) and with exit 32 when the entry is dropped. Ctrl-C while waiting releases the entry and runs nothing.
 */
async function waitForGrant(
  environment: ResourceRunEnvironment,
  options: ResourceRunOptions,
  leaseId: string,
  resourceKeys: string[],
  initial: ResourceLeaseViewDto,
  releaseLease: () => Promise<unknown>,
): Promise<ResourceLeaseViewDto> {
  const { api, clock, stderr } = environment
  const deadline = options.timeoutSeconds === undefined ? undefined : clock.now() + options.timeoutSeconds * 1000
  const label = options.name
  const interrupt = new AbortController()
  const onInterrupt = () => interrupt.abort()
  process.once("SIGINT", onInterrupt)
  process.once("SIGTERM", onInterrupt)
  let last = initial

  try {
    while (last.state !== "Held") {
      if (last.state !== "Queued") {
        throw new CliLockLostError(`The queue entry for ${label} was dropped (${last.state}); nothing ran.`, { reported: false })
      }

      if (interrupt.signal.aborted) {
        await releaseLease()
        throw new CliOperationFailedError(`Interrupted while waiting for ${label}; nothing ran.`)
      }

      if (deadline !== undefined && clock.now() >= deadline) {
        await releaseLease()
        throw new CliWaitTimeoutError(`Timed out after ${options.timeoutSeconds}s waiting for ${label}; nothing ran.`)
      }

      const remaining = deadline === undefined ? RUN_POLL_SECONDS : Math.max(1, Math.ceil((deadline - clock.now()) / 1000))
      try {
        const next = await api.getResourceLease({ leaseId, resourceKeys, waitSeconds: Math.min(RUN_POLL_SECONDS, remaining) }, interrupt.signal)
        if (next.state === "Queued" && next.position !== last.position) {
          const estimate = estimateText(next.guidance?.estimatedRunP50Ms, next.guidance?.estimatedRunP90Ms)
          stderr(`hagi-resource: ${label} queue position ${next.position}${estimate ? `; ${estimate}` : ""}.\n`)
        }
        last = next
      } catch (error) {
        if (interrupt.signal.aborted) {
          continue
        }

        if (!isTransportFailure(error)) {
          throw error
        }

        await sleepUnlessAborted(clock, 2_000, interrupt.signal)
      }
    }

    return last
  } finally {
    process.off("SIGINT", onInterrupt)
    process.off("SIGTERM", onInterrupt)
  }
}

type Heartbeat = { setUnit: (unit: string) => void; lost: () => boolean; stop: () => Promise<void> }

/**
 * Renews the lease at the interval the server suggests (design D4), with the task scope's memory reading (design D6). A lost
 * lease is reported once and the command keeps running; the run is marked lost. A transport error is retried at the next tick.
 */
function startHeartbeat(environment: ResourceRunEnvironment, leaseId: string, resourceKeys: string[], initialIntervalMs: number): Heartbeat {
  const { api, clock, stderr } = environment
  const stopper = new AbortController()
  let unit: string | undefined
  let intervalMs = initialIntervalMs
  let lost = false
  const loop = (async () => {
    while (!stopper.signal.aborted) {
      await sleepUnlessAborted(clock, intervalMs, stopper.signal)
      if (stopper.signal.aborted) break
      try {
        const memory = unit === undefined ? undefined : environment.memoryCurrent(unit)
        const renewed = await api.renewResourceLease({ leaseId, resourceKeys, memoryCurrentBytes: memory })
        if (renewed.suggestedHeartbeatIntervalSeconds > 0) {
          intervalMs = heartbeatIntervalMs(renewed)
        }
        if (renewed.state !== "Held" && !lost) {
          lost = true
          stderr(`hagi-resource: the lease ${leaseId} was lost (${renewed.state}); the command keeps running and the run is marked.\n`)
        }
      } catch (error) {
        if (!isTransportFailure(error) && !lost) {
          lost = true
          stderr(`hagi-resource: the lease ${leaseId} was lost (${normalizeCliError(error).message}); the command keeps running and the run is marked.\n`)
        }
      }
    }
  })()

  return {
    setUnit: (value) => {
      unit = value
    },
    lost: () => lost,
    stop: async () => {
      stopper.abort()
      await loop
    },
  }
}

type VramSampler = { setUnit: (unit: string) => void; peak: () => number | null; stop: () => Promise<void> }

/**
 * Samples the GPU memory of the task scope while it runs and keeps the peak (design D6, D8). The peak is null when nothing could be
 * measured: no nvidia-smi, or no scope to read the processes of. Nothing is sampled without a scope.
 */
function startVramSampler(environment: ResourceRunEnvironment): VramSampler {
  const { clock } = environment
  const stopper = new AbortController()
  let unit: string | undefined
  let peak: number | null = null
  const sample = () => {
    if (unit === undefined || environment.sampleVram === undefined) return
    const bytes = environment.sampleVram(unit)
    if (bytes !== null) peak = Math.max(peak ?? 0, bytes)
  }
  const loop = (async () => {
    while (!stopper.signal.aborted) {
      await sleepUnlessAborted(clock, RUN_VRAM_SAMPLE_MS, stopper.signal)
      if (stopper.signal.aborted) break
      sample()
    }
  })()

  return {
    setUnit: (value) => {
      unit = value
      sample()
    },
    peak: () => peak,
    stop: async () => {
      stopper.abort()
      await loop
      sample()
    },
  }
}

/** Waits until no scope of this resource key is still running (design D4). Called while the heartbeat renews the lease. */
async function waitForResidualUnits(environment: ResourceRunEnvironment, name: string, key: string, signal: AbortSignal): Promise<void> {
  let announced = false
  while (true) {
    if (signal.aborted) throw new CliOperationFailedError(`Interrupted while waiting for ${name} to finish; nothing ran.`)
    const units = residualUnitsForKey(environment.listScopeUnits(), key)
    if (units.length === 0) return
    if (!announced) {
      environment.stderr(`hagi-resource: waiting for ${units.join(", ")} to finish before running ${name}.\n`)
      announced = true
    }

    await sleepUnlessAborted(environment.clock, 2_000, signal)
  }
}

/** Runs a wait that Ctrl-C or SIGTERM aborts; the caller's cleanup then releases the lease. */
async function waitForInterruptible<T>(environment: ResourceRunEnvironment, wait: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const interrupt = new AbortController()
  const onInterrupt = () => interrupt.abort()
  process.once("SIGINT", onInterrupt)
  process.once("SIGTERM", onInterrupt)
  try {
    return await wait(interrupt.signal)
  } finally {
    process.off("SIGINT", onInterrupt)
    process.off("SIGTERM", onInterrupt)
  }
}

/** Starts the command under a scope when the platform has one, otherwise directly. */
async function executeCommand(
  environment: ResourceRunEnvironment,
  options: ResourceRunOptions,
  run: { lease?: { leaseId: string; resourceKeys: string[] }; onUnit?: (unit: string) => void; key?: string; limits?: ScopeLimits },
): Promise<ScopeOutcome> {
  // A nested or unrecorded run needs a unit name of its own: the outer scope already owns the lease's name.
  const unit = `${SCOPE_UNIT_PREFIX}${run.lease?.leaseId ?? `local-${randomBytes(6).toString("hex")}`}`
  const measureRoot = environment.measureRoot ?? mkdtempSync(join(tmpdir(), "hagi-resource-"))
  const [command = "", ...args] = options.command
  try {
    return await environment.runScope({
      command,
      args,
      cwd: environment.cwd,
      env: { ...environment.env, ...(run.lease ? outerLeaseEnvironment(run.lease.leaseId, run.lease.resourceKeys) : {}) },
      unit,
      description: `hagi-res ${run.key ?? run.lease?.resourceKeys[0] ?? options.name}`,
      limits: run.limits ?? environment.readCallerLimits(),
      scoped: environment.scopeAvailable,
      measureDirectory: measureRoot,
      onStart: run.onUnit,
    })
  } finally {
    if (environment.measureRoot === undefined) {
      rmSync(measureRoot, { recursive: true, force: true })
    }
  }
}

/**
 * Runs the command without a lease and without a record: an offline built-in resource (warned before), or a nested call whose outer
 * run owns the lease and records the run.
 */
async function runUnleased(environment: ResourceRunEnvironment, options: ResourceRunOptions, key: string, mode: { waitForResidual: boolean }): Promise<number> {
  if (mode.waitForResidual) {
    await waitForInterruptible(environment, (signal) => waitForResidualUnits(environment, options.name, key, signal))
  }

  const outcome = await executeCommand(environment, options, { key })
  if (outcome.spawnError !== undefined) {
    environment.stderr(`hagi-resource: could not start ${options.command[0]}: ${outcome.spawnError}\n`)
  }

  return outcome.exitCode
}

function writeCacheBestEffort(environment: ResourceRunEnvironment, cache: ResourceCache): void {
  try {
    writeResourceCache(environment.cacheFile, cache)
  } catch {
    // A cache that cannot be written only means a later outage refuses more often; the run itself is unaffected.
  }
}
