import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { EXIT_CODES } from "../errors"
import type { ResourceScopeName } from "./definitions"

/** `local` resources live on this machine; `remote` ones are held by a host or global service, which an offline CLI cannot reach. */
export type ResourceLocality = "local" | "remote"

export type ResourceCacheEntry = { scope: ResourceScopeName; locality: ResourceLocality; updatedAt: string }
export type ResourceCache = Record<string, ResourceCacheEntry>

/** `$XDG_STATE_HOME/hagi/resource-cache.json`, else `~/.local/state/hagi/resource-cache.json` (design D10). */
export function resourceCachePath(env: NodeJS.ProcessEnv): string {
  const stateHome = env.XDG_STATE_HOME?.trim() ? env.XDG_STATE_HOME.trim() : join(homedir(), ".local", "state")
  return join(stateHome, "hagi", "resource-cache.json")
}

/** Reads the cache. A missing or unreadable file is an empty cache, so the offline rule falls through to refusal. */
export function readResourceCache(path: string): ResourceCache {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"))
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as ResourceCache) : {}
  } catch {
    return {}
  }
}

/** Writes the cache through a temporary file, so a crash never leaves a half-written file. */
export function writeResourceCache(path: string, cache: ResourceCache): void {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  writeFileSync(temporary, `${JSON.stringify(cache, null, 2)}\n`, "utf8")
  renameSync(temporary, path)
}

/** The cache after a successful resolution. Host and global resources are remote; directory resources are local. */
export function rememberResolution(cache: ResourceCache, name: string, scope: ResourceScopeName, now: Date): ResourceCache {
  const locality: ResourceLocality = scope === "host" || scope === "global" ? "remote" : "local"
  return { ...cache, [name]: { scope, locality, updatedAt: now.toISOString() } }
}

export type OfflineDecision =
  | { action: "refuse"; exitCode: number; reason: string }
  | { action: "run-unrecorded"; warning: string }

/**
 * What to do when the first acquire cannot reach the backend (design D10). Host and global scopes are refused. A built-in or a
 * cached local resource runs with a warning and writes no record. Anything else, including an unknown name, is refused.
 */
export function decideOffline(input: { name: string; scope: ResourceScopeName; builtin: boolean; cache: ResourceCache }): OfflineDecision {
  const cached = input.cache[input.name]
  if (input.scope === "host" || input.scope === "global" || cached?.locality === "remote") {
    return {
      action: "refuse",
      exitCode: EXIT_CODES.TRANSPORT,
      reason: `The backend cannot be reached, and resource ${input.name} is held by a host or global service.`,
    }
  }

  if (input.builtin || cached?.locality === "local") {
    return {
      action: "run-unrecorded",
      warning: `The backend cannot be reached: running ${input.name} without a lease or a run record.`,
    }
  }

  return {
    action: "refuse",
    exitCode: EXIT_CODES.TRANSPORT,
    reason: `The backend cannot be reached, and resource ${input.name} is not known on this machine.`,
  }
}
