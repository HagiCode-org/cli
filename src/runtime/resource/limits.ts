import type { ScopeLimits } from "./launcher"

/**
 * The limits of a task scope when the server asks for a memory cap (design D9, MemoryCapFactor). With a factor, MemoryMax is the
 * smaller of the parent's cap and the requested memory times the factor; a parent with no cap (`max`) gets just the product.
 * Without a factor the parent's limits are kept unchanged.
 */
export function capTaskLimits(parent: ScopeLimits, requestedMemoryBytes: number | undefined, memoryCapFactor: number | null | undefined): ScopeLimits {
  if (memoryCapFactor === null || memoryCapFactor === undefined || requestedMemoryBytes === undefined || !(memoryCapFactor > 0)) {
    return { ...parent }
  }

  const product = Math.floor(requestedMemoryBytes * memoryCapFactor)
  const memoryMaxBytes = parent.memoryMaxBytes === undefined ? product : Math.min(parent.memoryMaxBytes, product)
  return { ...parent, memoryMaxBytes }
}
