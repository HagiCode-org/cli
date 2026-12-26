import { createHash } from "node:crypto"
import { CliUsageError } from "../errors"

export type ResourceScopeName = "directory" | "project" | "host" | "global"
export const RESOURCE_SCOPES: readonly ResourceScopeName[] = ["directory", "project", "host", "global"]

/** A resource name as the lock IDs spell it: lower case, starts with a letter or digit, at most 64 characters (design D2). */
export const RESOURCE_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

/** A resource the CLI knows without asking the server. It is used only when the backend cannot be reached (design D10). */
export type BuiltinResource = { name: string; scope: "directory" }

const BUILTIN_RESOURCES: readonly BuiltinResource[] = [
  { name: "domain-test", scope: "directory" },
  { name: "test", scope: "directory" },
  { name: "build", scope: "directory" },
]

export function findBuiltinResource(name: string): BuiltinResource | undefined {
  return BUILTIN_RESOURCES.find((resource) => resource.name === name)
}

export function builtinResourceNames(): string[] {
  return BUILTIN_RESOURCES.map((resource) => resource.name)
}

/** Rejects a name the server would not accept, before any call. The server still decides what the name means. */
export function assertResourceName(name: string): void {
  if (!RESOURCE_NAME_PATTERN.test(name)) {
    throw new CliUsageError(
      `Invalid resource name '${name}'. Use 1 to 64 lower-case letters, digits, '.', '_' or '-', starting with a letter or digit.`,
    )
  }
}

export function assertScope(scope: string): asserts scope is ResourceScopeName {
  if (!(RESOURCE_SCOPES as readonly string[]).includes(scope)) {
    throw new CliUsageError(`Unknown scope '${scope}'. Use one of: ${RESOURCE_SCOPES.join(", ")}.`)
  }
}

/** The project that owns the resources: `HAGI_PROJECT_ID`, else `local` (design D2). */
export function resourceProjectId(env: NodeJS.ProcessEnv): string {
  return env.HAGI_PROJECT_ID?.trim() ? env.HAGI_PROJECT_ID.trim() : "local"
}

/**
 * The resource key of a directory resource, computed the way the server does (design D2): `<project>/<hash>/<name>`, where the
 * hash is the first 12 hex characters of the SHA-256 of the top-level path, and the project is `local` when none is given.
 */
export function directoryResourceKey(name: string, topLevelPath: string, projectId: string | undefined): string {
  const project = projectId?.trim() ? projectId.trim() : "local"
  const hash = createHash("sha256").update(topLevelPath, "utf8").digest("hex").slice(0, 12)
  return `${project}/${hash}/${name}`
}

/** The resource key of a project, host or global resource (design D2). */
export function scopedResourceKey(name: string, scope: ResourceScopeName, projectId: string | undefined): string {
  if (scope === "host") return `host/${name}`
  if (scope === "global") return `global/${name}`
  if (scope === "project") return `${projectId?.trim() ? projectId.trim() : "local"}/${name}`
  throw new Error("directory keys need the working tree: use directoryResourceKey")
}

/** Every key a name can take in this working tree. A nested run checks whether its outer lease holds one of them. */
export function candidateResourceKeys(name: string, topLevelPath: string, projectId: string | undefined): string[] {
  return [
    directoryResourceKey(name, topLevelPath, projectId),
    scopedResourceKey(name, "project", projectId),
    scopedResourceKey(name, "host", projectId),
    scopedResourceKey(name, "global", projectId),
  ]
}

/** The scope a resource key belongs to. Keys are `host/<name>`, `global/<name>`, `<project>/<name>` or `<project>/<hash>/<name>`. */
export function scopeOfResourceKey(key: string): ResourceScopeName | undefined {
  if (key.startsWith("host/")) return "host"
  if (key.startsWith("global/")) return "global"
  const parts = key.split("/")
  if (parts.length === 2) return "project"
  if (parts.length === 3) return "directory"
  return undefined
}

/** The name of a resource key: its last segment. */
export function resourceNameOfKey(key: string): string {
  return key.slice(key.lastIndexOf("/") + 1)
}
