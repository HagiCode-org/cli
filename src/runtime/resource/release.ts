import type { HagiApi } from "../hagiApi"

export type ReleaseOutcome = { leaseId: string; found: boolean; state: string | null }

/**
 * Gives a lease back by its ID. The release call needs the resource keys of the lease, which the holder got from its acquire answer.
 * Another CLI has only the ID, so the keys come from the scheduler snapshot of this machine (design D11). A lease that is not in the
 * snapshot is already gone, which is not an error.
 */
export async function releaseLeaseById(api: Pick<HagiApi, "getResourceSchedulerSnapshot" | "releaseResourceLease">, leaseId: string): Promise<ReleaseOutcome> {
  const snapshot = await api.getResourceSchedulerSnapshot()
  const entry = [...snapshot.leases, ...snapshot.queue].find((lease) => lease.leaseId === leaseId)
  if (entry === undefined) {
    return { leaseId, found: false, state: null }
  }

  const released = await api.releaseResourceLease({ leaseId, resourceKeys: entry.resourceKeys })
  return { leaseId, found: true, state: released.state }
}
