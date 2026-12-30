import type { AcquiredResourceLeaseDto, HagiApi, ResourceClaimInput, ResourceGuidanceDto, ResourceLeaseViewDto, ResourceScope } from "../hagiApi"
import { CliUsageError, normalizeCliError } from "../errors"
import { requireCallbackSession } from "../lockOwner"
import { sleepUnlessAborted, type LockClock } from "../lockWait"
import { estimateText, grantLines, formatSeconds } from "../../formatters/resource"
import { assertResourceName, assertScope, directoryResourceKey, resourceProjectId, type ResourceScopeName } from "./definitions"
import { HOLDER_CHECK_MS, registerHolder, releaseRequested, removeHolder } from "./holderMarker"
import { endQueuedForCallback, heartbeatIntervalMs, RUN_POLL_SECONDS, RUN_QUEUE_ALIVE_SECONDS, DEFAULT_RUN_VARIANT } from "./run"

/** The exit code of an acquire holder whose lease was lost (design D4; the same code as the lock lost rule). */
export const ACQUIRE_LOST_EXIT = 32
/** The exit code of an acquire holder that was stopped by a signal. The lease is not released; it expires unless renewed. */
export const ACQUIRE_INTERRUPTED_EXIT = 130
/** The exit code of an acquire whose queue wait ran out (the queue entry is released first). */
export const ACQUIRE_TIMEOUT_EXIT = 31
/** How long acquire waits in the queue without `--timeout` (design D6). The wait is sent to the backend, which ends the entry then too. */
export const ACQUIRE_DEFAULT_TIMEOUT_SECONDS = 900
/** The longest wait the backend accepts: a day, the longest a lease may be held. */
export const ACQUIRE_MAX_TIMEOUT_SECONDS = 24 * 60 * 60

export type AcquireOptions = {
  name: string
  with?: string[]
  scope?: ResourceScopeName
  amounts?: Record<string, number>
  variant?: string
  timeoutSeconds?: number
  /** Do not wait when queued: register a callback and exit 33 (design D12). */
  callback?: boolean
  json?: boolean
}

export type AcquireEnvironment = {
  api: Pick<HagiApi, "acquireResourceLease" | "getResourceLease" | "renewResourceLease" | "releaseResourceLease">
  env: NodeJS.ProcessEnv
  cwd: string
  clock: LockClock
  stdout: (text: string) => void
  stderr: (text: string) => void
  topLevel: (directory: string) => string
  /** Registers a handler for SIGINT and SIGTERM; returns the function that removes it. */
  onInterrupt: (handler: () => void) => () => void
}

/** The outcome of a holder: it ends with a code, and the message is already printed. */
export type AcquireResult = { exitCode: number; message?: string }

/**
 * `resource acquire` (design D4, task 5.2): asks for the resources and holds them until `resource release <leaseId>` ends the lease
 * (exit 0), the lease is lost (exit 32), the queue wait times out (exit 31), or the process is stopped by a signal (exit 130). A signal
 * never releases the lease: it expires unless it is renewed, and `release` gives it back at once.
 */
export async function acquireResource(options: AcquireOptions, environment: AcquireEnvironment): Promise<AcquireResult> {
  assertResourceName(options.name)
  for (const name of options.with ?? []) assertResourceName(name)
  if (options.scope !== undefined) assertScope(options.scope)
  if (options.variant !== undefined) assertResourceName(options.variant)
  if (options.callback && options.timeoutSeconds !== undefined) {
    throw new CliUsageError("--callback cannot be used with --timeout: the session is woken instead of waiting.")
  }
  const names = [...new Set([options.name, ...(options.with ?? [])])]

  const { api, env, clock, stdout, stderr } = environment
  const callbackSession = options.callback ? requireCallbackSession(env) : undefined
  const topLevel = environment.topLevel(environment.cwd)
  const projectId = env.HAGI_PROJECT_ID?.trim() || undefined
  const claims: ResourceClaimInput[] = names.map((name) => ({
    name,
    ...(name === options.name && options.scope !== undefined ? { scope: options.scope as ResourceScope } : {}),
    workingDirectory: topLevel,
  }))
  const timeoutSeconds = options.timeoutSeconds ?? ACQUIRE_DEFAULT_TIMEOUT_SECONDS
  const requestedAt = clock.now()
  const initial: AcquiredResourceLeaseDto = await api.acquireResourceLease({
    projectId,
    claims,
    kind: "manual",
    sessionId: callbackSession ?? (env.HAGI_SESSION_ID?.trim() || undefined),
    ...(options.callback ? { callback: true } : {}),
    label: `resource acquire ${names.join("+")}`,
    queueAliveSeconds: RUN_QUEUE_ALIVE_SECONDS,
    queueTimeoutSeconds: timeoutSeconds,
    variant: options.variant ?? DEFAULT_RUN_VARIANT,
    amounts: options.amounts,
  })

  const leaseId = initial.leaseId
  const resourceKeys = initial.resourceKeys.length > 0 ? [...initial.resourceKeys] : [directoryResourceKey(options.name, topLevel, resourceProjectId(env))]
  if (options.callback && initial.state === "Queued") {
    return { exitCode: await endQueuedForCallback(environment, initial, resourceKeys[0]!, names.join(", ")) }
  }

  const interrupt = new AbortController()
  const removeInterrupt = environment.onInterrupt(() => interrupt.abort())
  try {
    let view: ResourceLeaseViewDto = initial
    if (initial.state === "Queued") {
      const estimate = estimateText(initial.guidance?.estimatedRunP50Ms, initial.guidance?.estimatedRunP90Ms)
      stderr(`hagi-resource: ${names.join(", ")} is busy; queued at position ${initial.position} behind ${initial.blockedByLabel ?? "another holder"}${estimate ? `; ${estimate}` : ""}.\n`)
      const waited = await waitForAcquireGrant(environment, { leaseId, resourceKeys, deadline: requestedAt + timeoutSeconds * 1000, label: names.join(", ") }, initial, interrupt.signal)
      if (waited.kind === "timeout") {
        return { exitCode: ACQUIRE_TIMEOUT_EXIT, message: `Timed out after ${timeoutSeconds}s waiting for ${names.join(", ")}; the queue entry was released.` }
      }
      if (waited.kind === "interrupted") {
        return interruptedResult(leaseId, false)
      }
      if (waited.kind === "lost") {
        return { exitCode: ACQUIRE_LOST_EXIT, message: waited.message }
      }
      view = waited.view
      stderr(`hagi-resource: ${names.join(", ")} granted after ${formatSeconds(clock.now() - requestedAt)}.\n`)
    }

    registerHolder(env, leaseId)
    for (const line of grantLines({ leaseId, guidance: view.guidance })) stderr(`${line}\n`)
    stderr(
      `hagi-resource: lease=${leaseId} held; renewed every ${formatSeconds(heartbeatIntervalMs(view))}. Give it back with: hagi agent resource release ${leaseId}\n`,
    )
    if (options.json) {
      stdout(`${JSON.stringify({ lease: { ...view, guidance: undefined }, guidance: view.guidance }, null, 2)}\n`)
    }

    const outcome = await holdLease(environment, { leaseId, resourceKeys, initialIntervalMs: heartbeatIntervalMs(view), guidance: view.guidance }, interrupt.signal)
    if (outcome.kind === "interrupted") {
      return interruptedResult(leaseId, true)
    }
    if (outcome.kind === "lost") {
      return { exitCode: ACQUIRE_LOST_EXIT, message: outcome.message }
    }
    stderr(`hagi-resource: lease=${leaseId} released (${outcome.reason}).\n`)
    return { exitCode: 0 }
  } finally {
    removeHolder(env, leaseId)
    removeInterrupt()
  }
}

function interruptedResult(leaseId: string, held: boolean): AcquireResult {
  const tail = held
    ? `The lease ${leaseId} was not released: it expires unless renewed. Release it now with: hagi agent resource release ${leaseId}`
    : "The queue entry was not released; it expires on its own."
  return { exitCode: ACQUIRE_INTERRUPTED_EXIT, message: `Stopped by a signal. ${tail}` }
}

type WaitOutcome = { kind: "granted"; view: ResourceLeaseViewDto } | { kind: "timeout" } | { kind: "interrupted" } | { kind: "lost"; message: string }

/** Long-polls the queued lease until it is held. A timeout releases the entry first; an interrupt does not release it. */
async function waitForAcquireGrant(
  environment: AcquireEnvironment,
  target: { leaseId: string; resourceKeys: string[]; deadline: number; label: string },
  initial: ResourceLeaseViewDto,
  signal: AbortSignal,
): Promise<WaitOutcome> {
  const { api, clock, stderr } = environment
  let last = initial
  while (last.state !== "Held") {
    if (last.state !== "Queued") {
      // The backend can end the entry at the deadline before this side looks at the clock: that is the same timeout.
      if (clock.now() >= target.deadline) return { kind: "timeout" }
      return { kind: "lost", message: `The queue entry for ${target.label} was dropped (${last.state}).` }
    }

    if (signal.aborted) return { kind: "interrupted" }
    if (clock.now() >= target.deadline) {
      await api.releaseResourceLease({ leaseId: target.leaseId, resourceKeys: target.resourceKeys }).catch(() => undefined)
      return { kind: "timeout" }
    }

    const remaining = Math.max(1, Math.ceil((target.deadline - clock.now()) / 1000))
    try {
      const next = await api.getResourceLease({ leaseId: target.leaseId, resourceKeys: target.resourceKeys, waitSeconds: Math.min(RUN_POLL_SECONDS, remaining) }, signal)
      if (next.state === "Queued" && next.position !== last.position) {
        stderr(`hagi-resource: ${target.label} queue position ${next.position}.\n`)
      }
      last = next
    } catch (error) {
      if (signal.aborted) continue
      if (normalizeCliError(error).exitCode !== 60) throw error
      await sleepUnlessAborted(clock, 2_000, signal)
    }
  }

  return { kind: "granted", view: last }
}

type HoldOutcome = { kind: "released"; reason: string } | { kind: "lost"; message: string } | { kind: "interrupted" }

/**
 * Renews the held lease at the server's interval until it ends. A release marker left by `resource release` on this machine ends the
 * hold at once (see holderMarker). A renewal that says Released ends the hold with exit 0. Any other
 * non-held answer is checked with a read: a read that says Released means it was released elsewhere (exit 0), anything else is a
 * lost lease (exit 32). A transport error is retried at the next tick.
 */
async function holdLease(
  environment: AcquireEnvironment,
  target: { leaseId: string; resourceKeys: string[]; initialIntervalMs: number; guidance: ResourceGuidanceDto | null },
  signal: AbortSignal,
): Promise<HoldOutcome> {
  const { api, clock, env } = environment
  let intervalMs = target.initialIntervalMs
  while (true) {
    for (let remaining = intervalMs; remaining > 0; remaining -= HOLDER_CHECK_MS) {
      await sleepUnlessAborted(clock, Math.min(HOLDER_CHECK_MS, remaining), signal)
      if (signal.aborted) return { kind: "interrupted" }
      if (releaseRequested(env, target.leaseId)) return { kind: "released", reason: "released" }
    }

    let renewed: Awaited<ReturnType<HagiApi["renewResourceLease"]>>
    try {
      renewed = await api.renewResourceLease({ leaseId: target.leaseId, resourceKeys: target.resourceKeys })
    } catch (error) {
      if (normalizeCliError(error).exitCode !== 60) throw error
      continue
    }

    if (renewed.suggestedHeartbeatIntervalSeconds > 0) intervalMs = heartbeatIntervalMs(renewed)
    if (renewed.state === "Held") continue
    if (renewed.state === "Released") return { kind: "released", reason: "released" }

    // The server answers a renewal of a lease it no longer knows with Expired; a read says Released for that case.
    const read = await api.getResourceLease({ leaseId: target.leaseId, resourceKeys: target.resourceKeys }).catch(() => undefined)
    if (read?.state === "Released") return { kind: "released", reason: "released elsewhere" }
    if (read?.state === "Held") continue
    return { kind: "lost", message: `The lease ${target.leaseId} was lost (${renewed.state}). Nothing is held any more.` }
  }
}
