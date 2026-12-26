import { CliUsageError } from "../errors"

/** Pools the CLI knows how to read from a flag. Other pools are sent as plain counts. */
export const MEMORY_POOL = "memory"
export const CPU_POOL = "cpu"

const BINARY_UNITS: Record<string, bigint> = {
  "": 1n,
  b: 1n,
  k: 1024n,
  kb: 1024n,
  kib: 1024n,
  m: 1024n ** 2n,
  mb: 1024n ** 2n,
  mib: 1024n ** 2n,
  g: 1024n ** 3n,
  gb: 1024n ** 3n,
  gib: 1024n ** 3n,
  t: 1024n ** 4n,
  tb: 1024n ** 4n,
  tib: 1024n ** 4n,
}

/** A memory amount in bytes: `8GiB`, `512MiB`, `4G`, or a plain byte count. Every unit is a power of 1024. */
export function parseMemoryBytes(text: string, flag = "--memory"): number {
  const match = /^(\d+)(?:\s*([a-zA-Z]+))?$/.exec(text.trim())
  const unit = match?.[2]?.toLowerCase() ?? ""
  if (!match || BINARY_UNITS[unit] === undefined) {
    throw new CliUsageError(`${flag} must be an amount such as 8GiB, 512MiB or a whole number of bytes (got '${text}').`)
  }

  const bytes = BigInt(match[1]!) * BINARY_UNITS[unit]!
  if (bytes <= 0n) {
    throw new CliUsageError(`${flag} must be greater than zero.`)
  }

  return Number(bytes)
}

/** A count of a pool such as cpu: a positive whole number. */
export function parseCount(text: string, flag: string): number {
  if (!/^\d+$/.test(text.trim()) || Number(text.trim()) < 1) {
    throw new CliUsageError(`${flag} must be a whole number of at least 1 (got '${text}').`)
  }

  return Number(text.trim())
}

/** The amount of one pool as the flag gives it: memory in bytes, every other pool a count. */
export function parsePoolAmount(pool: string, text: string, flag: string): number {
  return pool === MEMORY_POOL ? parseMemoryBytes(text, flag) : parseCount(text, flag)
}

/** Pool amounts that were typed on the command line. Only what the user typed is sent (design D6). */
export function typedAmounts(input: { memory?: string; cpu?: string }): Record<string, number> {
  const amounts: Record<string, number> = {}
  if (input.memory !== undefined) amounts[MEMORY_POOL] = parseMemoryBytes(input.memory)
  if (input.cpu !== undefined) amounts[CPU_POOL] = parseCount(input.cpu, "--cpu")
  return amounts
}
