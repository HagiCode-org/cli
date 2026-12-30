import type { HagiApi } from "../hagiApi"
import type { LockClock } from "../lockWait"
import { holderPid, stopHolder } from "./holderMarker"

export type ReleaseOutcome = { leaseId: string; found: boolean; state: string | null }

/**
 * Gives a lease back by its ID. The release call needs the resource keys of the lease, which the holder got from its acquire answer.
 * Another CLI has only the ID, so the keys come from the scheduler snapshot of this machine (design D11). A lease that is not in the
 * snapshot is already gone, which is not an error. After a release, the holder process on this machine is told to end and waited for.
 */
export async function releaseLeaseById(
  api: Pick<HagiApi, "getResourceSchedulerSnapshot" | "releaseResourceLease">,
  leaseId: string,
  local: { env: NodeJS.ProcessEnv; clock: LockClock },
): Promise<ReleaseOutcome> {
  const snapshot = await api.getResourceSchedulerSnapshot()
  const entry = [...snapshot.leases, ...snapshot.queue].find((lease) => lease.leaseId === leaseId)
  if (entry === undefined) {
    return { leaseId, found: false, state: null }
  }

  // Read before the release: the holder removes its record when it ends.
  const pid = holderPid(local.env, leaseId)
  const released = await api.releaseResourceLease({ leaseId, resourceKeys: entry.resourceKeys })
  if (pid !== undefined) await stopHolder(local.env, leaseId, pid, local.clock)
  return { leaseId, found: true, state: released.state }
}
