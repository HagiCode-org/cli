import { realpathSync } from "node:fs"
import { workingTreeTopLevel } from "../../../runtime/resource/fingerprint"
import { resourceProjectId } from "../../../runtime/resource/definitions"
import { typedAmounts } from "../../../runtime/resource/amounts"
import { CliUsageError } from "../../../runtime/errors"
import type { ResourceScope } from "../../../runtime/hagiApi"

/** Commander collector for a repeatable option: `--with a --with b` gives ['a', 'b']. */
export function collectRepeatable(value: string, previous: string[] = []): string[] {
  return [...previous, value]
}

/** The top-level path of the working tree the command runs in (git top level, or the physical path outside git). */
export function currentWorkingDirectory(): string {
  return workingTreeTopLevel(process.cwd(), (path) => realpathSync(path))
}

/** The project and working directory a read or a registration is made for. */
export function resourceScopeContext(env: NodeJS.ProcessEnv): { projectId: string; workingDirectory: string } {
  return { projectId: resourceProjectId(env), workingDirectory: currentWorkingDirectory() }
}

export type ResourceClaimOptions = { memory?: string; cpu?: string; scope?: string; variant?: string; with?: string[] }

/** The scope, pool amounts and variant the user typed for a claim. Absent options are left out, never defaulted (design D6). */
export function claimFromOptions(options: ResourceClaimOptions): { scope?: "directory" | "project" | "host" | "global"; amounts: Record<string, number>; variant?: string } {
  const scope = options.scope === undefined ? undefined : (options.scope as ResourceScope)
  if (scope !== undefined && !["directory", "project", "host", "global"].includes(scope)) {
    throw new CliUsageError(`Unknown scope '${options.scope}'. Use one of: directory, project, host, global.`)
  }

  return { scope, amounts: typedAmounts({ memory: options.memory, cpu: options.cpu }), variant: options.variant }
}

/** A number option that must be a whole number between `min` and `max`. */
export function parseBoundedInteger(raw: string | undefined, flag: string, min: number, max: number): number | undefined {
  if (raw === undefined) return undefined
  if (!/^\d+$/.test(raw.trim())) throw new CliUsageError(`${flag} must be a whole number from ${min} to ${max}.`)
  const value = Number(raw.trim())
  if (value < min || value > max) throw new CliUsageError(`${flag} must be from ${min} to ${max}.`)
  return value
}
