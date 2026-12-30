import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import type { LockClock } from "../lockWait"

/**
 * How `resource release` reaches the `resource acquire` process on the same machine. The holder records its process ID; release
 * leaves a marker and waits for that process to end, so a background holder is finished before release returns. Otherwise it
 * ends at its next renewal, often after the agent's turn, and the finished task starts another turn. Every file operation is best
 * effort: without the files the holder still ends at its next renewal.
 */

/** How often a holder looks for the release marker between renewals. */
export const HOLDER_CHECK_MS = 500
/** How long release waits for the holder to end. */
export const HOLDER_EXIT_WAIT_MS = 5_000
/** Time for the shell around the holder (redirections, pipes) to end as well. */
export const HOLDER_SETTLE_MS = 500
const EXIT_POLL_MS = 100

function holderPaths(env: NodeJS.ProcessEnv, leaseId: string): { directory: string; pid: string; released: string } {
  const stateHome = env.XDG_STATE_HOME?.trim() || join(homedir(), ".local", "state")
  const directory = join(stateHome, "hagi", "resource-holders")
  return { directory, pid: join(directory, `${leaseId}.pid`), released: join(directory, `${leaseId}.released`) }
}

export function registerHolder(env: NodeJS.ProcessEnv, leaseId: string): void {
  const paths = holderPaths(env, leaseId)
  try {
    mkdirSync(paths.directory, { recursive: true })
    writeFileSync(paths.pid, String(process.pid))
  } catch {
    // Release then does not wait for this holder.
  }
}

export function removeHolder(env: NodeJS.ProcessEnv, leaseId: string): void {
  const paths = holderPaths(env, leaseId)
  for (const path of [paths.pid, paths.released]) {
    try {
      rmSync(path, { force: true })
    } catch {
      // A leftover file is harmless: lease IDs are not reused.
    }
  }
}

export function releaseRequested(env: NodeJS.ProcessEnv, leaseId: string): boolean {
  return existsSync(holderPaths(env, leaseId).released)
}

/** The process ID of the holder of this lease on this machine, when one is recorded. */
export function holderPid(env: NodeJS.ProcessEnv, leaseId: string): number | undefined {
  try {
    const pid = Number(readFileSync(holderPaths(env, leaseId).pid, "utf8"))
    return Number.isSafeInteger(pid) && pid > 0 ? pid : undefined
  } catch {
    return undefined
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM"
  }
}

/** Call after the backend released the lease: tells the holder to end and waits for it. */
export async function stopHolder(env: NodeJS.ProcessEnv, leaseId: string, pid: number, clock: LockClock): Promise<void> {
  if (!isAlive(pid)) {
    removeHolder(env, leaseId)
    return
  }

  try {
    writeFileSync(holderPaths(env, leaseId).released, "")
  } catch {
    return
  }

  const deadline = clock.now() + HOLDER_EXIT_WAIT_MS
  while (isAlive(pid)) {
    if (clock.now() >= deadline) return
    await clock.sleep(EXIT_POLL_MS)
  }
  await clock.sleep(HOLDER_SETTLE_MS)
}
