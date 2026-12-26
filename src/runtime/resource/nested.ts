import { SCOPE_UNIT_PREFIX } from "./launcher"

/** Set for the command of an outer `resource run`: its lease ID and the resource keys that lease holds (design D2, D4). */
export const OUTER_LEASE_ENV = "HAGI_RESOURCE_LEASE_ID"
export const OUTER_KEYS_ENV = "HAGI_RESOURCE_KEYS"

export type OuterLease = { leaseId: string; keys: string[] }

/** The outer lease of this process, when a `resource run` above it started it. */
export function readOuterLease(env: NodeJS.ProcessEnv): OuterLease | null {
  const leaseId = env[OUTER_LEASE_ENV]?.trim()
  if (!leaseId) {
    return null
  }

  const keys = (env[OUTER_KEYS_ENV] ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter((key) => key.length > 0)
  return { leaseId, keys }
}

/** The environment a command gets when a `resource run` starts it: the lease and its keys, for nested calls. */
export function outerLeaseEnvironment(leaseId: string, keys: readonly string[]): Record<string, string> {
  return { [OUTER_LEASE_ENV]: leaseId, [OUTER_KEYS_ENV]: keys.join(",") }
}

export type ScopeUnitListing = { unit: string; description: string }

/**
 * Parses `systemctl --user list-units 'hagi-res-*' --plain --no-legend`: the unit name, then the state columns, then the
 * description, which is `hagi-res <key>` for a run.
 */
export function parseScopeUnitListing(text: string): ScopeUnitListing[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith(SCOPE_UNIT_PREFIX))
    .map((line) => {
      const [unit = "", , , , ...description] = line.split(/\s+/)
      return { unit, description: description.join(" ") }
    })
}

/** The units still running for a resource key. A run waits for them before it starts (design D4). */
export function residualUnitsForKey(units: readonly ScopeUnitListing[], key: string): string[] {
  return units.filter((unit) => unit.description === `hagi-res ${key}`).map((unit) => unit.unit)
}
