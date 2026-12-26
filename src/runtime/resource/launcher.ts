import { spawn, spawnSync } from "node:child_process"
import { constants as osConstants } from "node:os"
import { existsSync, readFileSync, unlinkSync } from "node:fs"
import { join } from "node:path"

/** The unit name of a `resource run` scope is `hagi-res-<leaseId>`, so a leftover scope is found by its prefix (design D4). */
export const SCOPE_UNIT_PREFIX = "hagi-res-"
/** Where the wrapper writes the measurements of the command it ran. The launcher sets it per run. */
export const MEASURE_FILE_ENV = "HAGI_RESOURCE_MEASURE_FILE"
export const CGROUP_ROOT = "/sys/fs/cgroup"

/** Limits copied from the calling process's own cgroup (design D3). An absent field means the limit is `max`, so it is not set. */
export type ScopeLimits = {
  memoryMaxBytes?: number
  memoryHighBytes?: number
  memorySwapMaxBytes?: number
  cpuQuotaPercent?: number
}

/** What the wrapper measured. A null field was not measured (the platform does not expose it, or the wrapper did not finish). */
export type ResourceMeasurement = {
  memoryPeakBytes: number | null
  cpuSeconds: number | null
  oomKill: boolean | null
}

/**
 * Runs the command, then writes the scope's peak memory, CPU time and OOM-kill count to the measure file and exits with the
 * command's exit code. `OOMPolicy=continue` keeps this shell alive when the kernel kills the command, so the file is still written.
 */
export const WRAPPER_SCRIPT = [
  '"$@"',
  "rc=$?",
  'cg=$(sed -n "s/^0:://p" /proc/self/cgroup 2>/dev/null)',
  'd="/sys/fs/cgroup$cg"',
  "{",
  '  echo "memory_peak=$(cat "$d/memory.peak" 2>/dev/null)"',
  '  echo "cpu_usec=$(awk \'$1=="usage_usec"{print $2}\' "$d/cpu.stat" 2>/dev/null)"',
  '  echo "oom_kill=$(awk \'$1=="oom_kill"{print $2}\' "$d/memory.events" 2>/dev/null)"',
  `} > "$${MEASURE_FILE_ENV}" 2>/dev/null`,
  "exit $rc",
].join("\n")

/** The cgroup directory of the process whose `/proc/<pid>/cgroup` text is given (cgroup v2 `0::` line). */
export function cgroupDirectoryFromProc(procCgroup: string, root: string = CGROUP_ROOT): string | null {
  const line = procCgroup.split("\n").find((entry) => entry.startsWith("0::"))
  if (line === undefined) {
    return null
  }

  const path = line.slice(3).trim()
  return join(root, path)
}

/** A byte count from a cgroup file; `max` and unreadable values give undefined. */
function parseBytes(text: string | undefined): number | undefined {
  const trimmed = text?.trim()
  if (!trimmed || trimmed === "max" || !/^\d+$/.test(trimmed)) {
    return undefined
  }

  return Number(trimmed)
}

/** `cpu.max` reads `<quota> <period>` in microseconds, or `max <period>` when there is no quota. */
export function parseCpuMax(text: string | undefined): number | undefined {
  const [quota, period] = (text ?? "").trim().split(/\s+/)
  if (!quota || quota === "max" || !period || !/^\d+$/.test(quota) || !/^\d+$/.test(period) || Number(period) === 0) {
    return undefined
  }

  return Math.round((Number(quota) / Number(period)) * 100)
}

function readOptional(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8")
  } catch {
    return undefined
  }
}

/** Reads the limits of a cgroup directory. Missing files leave the limit unset. */
export function readLimitsFromCgroup(directory: string, read: (file: string) => string | undefined = readOptional): ScopeLimits {
  const limits: ScopeLimits = {}
  const memoryMax = parseBytes(read(join(directory, "memory.max")))
  const memoryHigh = parseBytes(read(join(directory, "memory.high")))
  const swapMax = parseBytes(read(join(directory, "memory.swap.max")))
  const cpu = parseCpuMax(read(join(directory, "cpu.max")))
  if (memoryMax !== undefined) limits.memoryMaxBytes = memoryMax
  if (memoryHigh !== undefined) limits.memoryHighBytes = memoryHigh
  if (swapMax !== undefined) limits.memorySwapMaxBytes = swapMax
  if (cpu !== undefined) limits.cpuQuotaPercent = cpu
  return limits
}

/** The `-p Name=value` properties of the limits. Unset limits contribute nothing. */
export function scopeProperties(limits: ScopeLimits): string[] {
  const properties: string[] = []
  if (limits.memoryMaxBytes !== undefined) properties.push(`MemoryMax=${limits.memoryMaxBytes}`)
  if (limits.memoryHighBytes !== undefined) properties.push(`MemoryHigh=${limits.memoryHighBytes}`)
  if (limits.memorySwapMaxBytes !== undefined) properties.push(`MemorySwapMax=${limits.memorySwapMaxBytes}`)
  if (limits.cpuQuotaPercent !== undefined) properties.push(`CPUQuota=${limits.cpuQuotaPercent}%`)
  return properties
}

/** The `systemd-run` argument vector that runs the wrapped command in a user scope (design D3). */
export function buildScopeArguments(input: { unit: string; description: string; limits: ScopeLimits; command: string[] }): string[] {
  const properties = scopeProperties(input.limits).flatMap((property) => ["-p", property])
  return [
    "--user",
    "--scope",
    "--quiet",
    `--unit=${input.unit}`,
    `--description=${input.description}`,
    "-p",
    "OOMPolicy=continue",
    ...properties,
    "--",
    "sh",
    "-c",
    WRAPPER_SCRIPT,
    "hagi-resource",
    ...input.command,
  ]
}

/** Parses the measure file. Returns null when the file is missing, so nothing was measured. */
export function parseMeasurement(text: string | undefined): ResourceMeasurement | null {
  if (text === undefined) {
    return null
  }

  const values = new Map<string, string>()
  for (const line of text.split("\n")) {
    const index = line.indexOf("=")
    if (index > 0) {
      values.set(line.slice(0, index), line.slice(index + 1).trim())
    }
  }

  const peak = values.get("memory_peak") ?? ""
  const usec = values.get("cpu_usec") ?? ""
  const oom = values.get("oom_kill") ?? ""
  return {
    memoryPeakBytes: /^\d+$/.test(peak) ? Number(peak) : null,
    cpuSeconds: /^\d+$/.test(usec) ? Number(usec) / 1_000_000 : null,
    oomKill: /^\d+$/.test(oom) ? Number(oom) > 0 : null,
  }
}

/** True when this machine can run commands in a user scope (Linux with a user systemd). */
export function userScopeAvailable(platform: NodeJS.Platform = process.platform): boolean {
  if (platform !== "linux") {
    return false
  }

  const probe = spawnSync("systemd-run", ["--user", "--scope", "--quiet", "--", "true"], { stdio: "ignore", timeout: 10_000 })
  return probe.status === 0
}

/** The cgroup directory of an active unit, read from `systemctl --user show`. Undefined when the unit is unknown. */
export function unitCgroupDirectory(unit: string, root: string = CGROUP_ROOT): string | undefined {
  const result = spawnSync("systemctl", ["--user", "show", "-p", "ControlGroup", "--value", unit], { encoding: "utf8", timeout: 5_000 })
  const path = result.stdout?.trim()
  return result.status === 0 && path ? join(root, path) : undefined
}

/** The task scope's `memory.current` in bytes, for the heartbeat (design D4). Undefined when it cannot be read. */
export function readUnitMemoryCurrent(unit: string, root: string = CGROUP_ROOT): number | undefined {
  const directory = unitCgroupDirectory(unit, root)
  return directory === undefined ? undefined : parseBytes(readOptional(join(directory, "memory.current")))
}

export type ScopeExecution = {
  command: string
  args: string[]
  cwd: string
  env: NodeJS.ProcessEnv
  unit: string
  description: string
  limits: ScopeLimits
  /** False runs the command directly: no scope, no measurements (Windows, macOS, no user systemd). */
  scoped: boolean
  /** Directory for the measure file of this run. */
  measureDirectory: string
  /** Aborting it forwards SIGTERM to the command and stops the unit after the grace period. */
  signal?: AbortSignal
  graceMs?: number
  /** Called once the command is started, with the unit name the scope runs under. */
  onStart?: (unit: string) => void
}

export type ScopeOutcome = {
  exitCode: number
  signal: NodeJS.Signals | null
  measurement: ResourceMeasurement | null
  /** Set when the command could not be started at all (for example the program is not found). */
  spawnError?: string
}

function exitCodeOf(code: number | null, signal: NodeJS.Signals | null): number {
  if (code !== null) return code
  if (signal !== null) return 128 + (osConstants.signals[signal] ?? 0)
  return 1
}

/** Runs the command under the launcher and returns its exit code, its signal, and what the wrapper measured. */
export function runScopedCommand(execution: ScopeExecution): Promise<ScopeOutcome> {
  const measureFile = join(execution.measureDirectory, `${execution.unit}.measure`)
  const env = { ...execution.env, [MEASURE_FILE_ENV]: measureFile }
  const spawnTarget = execution.scoped ? "systemd-run" : execution.command
  const spawnArgs = execution.scoped
    ? buildScopeArguments({ unit: execution.unit, description: execution.description, limits: execution.limits, command: [execution.command, ...execution.args] })
    : execution.args

  return new Promise<ScopeOutcome>((resolve) => {
    let child
    try {
      // Without a scope the command gets its own process group on POSIX, so a stop reaches the grandchildren it started too.
      child = spawn(spawnTarget, spawnArgs, { cwd: execution.cwd, env, stdio: "inherit", detached: !execution.scoped && process.platform !== "win32" })
    } catch (error) {
      resolve({ exitCode: 127, signal: null, measurement: null, spawnError: error instanceof Error ? error.message : String(error) })
      return
    }

    execution.onStart?.(execution.unit)
    let stopTimer: NodeJS.Timeout | undefined
    const signalTree = (signal: NodeJS.Signals) => {
      if (!execution.scoped && process.platform !== "win32" && child.pid !== undefined) {
        try {
          process.kill(-child.pid, signal)
          return
        } catch {
          // The group is already gone; fall through to the direct child.
        }
      }
      child.kill(signal)
    }
    const forward = (signal: NodeJS.Signals) => {
      signalTree(signal)
      stopTimer ??= setTimeout(() => {
        if (execution.scoped) {
          spawnSync("systemctl", ["--user", "stop", execution.unit], { stdio: "ignore", timeout: 10_000 })
        } else {
          signalTree("SIGKILL")
        }
      }, execution.graceMs ?? 5_000)
    }
    const onInterrupt = () => forward("SIGINT")
    const onTerminate = () => forward("SIGTERM")
    const onAbort = () => forward("SIGTERM")
    process.on("SIGINT", onInterrupt)
    process.on("SIGTERM", onTerminate)
    execution.signal?.addEventListener("abort", onAbort, { once: true })

    const finish = (code: number | null, signal: NodeJS.Signals | null, spawnError?: string) => {
      process.off("SIGINT", onInterrupt)
      process.off("SIGTERM", onTerminate)
      execution.signal?.removeEventListener("abort", onAbort)
      if (stopTimer) clearTimeout(stopTimer)
      const measurement = execution.scoped ? readAndRemoveMeasurement(measureFile) : null
      resolve({ exitCode: exitCodeOf(code, signal), signal, measurement, spawnError })
    }

    child.on("error", (error) => finish(127, null, error.message))
    child.on("close", (code, signal) => finish(code, signal))
  })
}

function readAndRemoveMeasurement(file: string): ResourceMeasurement | null {
  if (!existsSync(file)) {
    return null
  }

  const measurement = parseMeasurement(readFileSync(file, "utf8"))
  try {
    unlinkSync(file)
  } catch {
    // The measure file lives in the run's own temporary directory; a leftover file is harmless.
  }

  return measurement
}
