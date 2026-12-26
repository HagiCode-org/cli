import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"

/**
 * Parses `nvidia-smi --query-compute-apps=pid,used_memory --format=csv,noheader,nounits`: one `pid, MiB` line per GPU process.
 * Lines that do not parse are skipped.
 */
export function parseComputeApps(text: string): Array<{ pid: number; usedBytes: number }> {
  return text
    .split("\n")
    .map((line) => line.trim().split(/\s*,\s*/))
    .filter((parts) => parts.length >= 2 && /^\d+$/.test(parts[0] ?? "") && /^\d+$/.test(parts[1] ?? ""))
    .map(([pid = "0", mib = "0"]) => ({ pid: Number(pid), usedBytes: Number(mib) * 1024 * 1024 }))
}

/** The process IDs of a cgroup directory (`cgroup.procs`). Empty when the file cannot be read. */
export function readCgroupPids(directory: string): Set<number> {
  try {
    return new Set(
      readFileSync(join(directory, "cgroup.procs"), "utf8")
        .split("\n")
        .map((line) => Number(line.trim()))
        .filter((pid) => Number.isInteger(pid) && pid > 0),
    )
  } catch {
    return new Set()
  }
}

/**
 * GPU memory used by the processes of one task scope, in bytes, read with `nvidia-smi` (design D6, D8). It is an approximation:
 * processes in a container may show other PIDs than the scope, and a process that starts and ends between samples is not seen.
 * Returns null when nvidia-smi is not installed or fails, so the run is marked unmeasured.
 */
export function readScopeVramBytes(cgroupDirectory: string | undefined): number | null {
  if (cgroupDirectory === undefined) return null
  const result = spawnSync("nvidia-smi", ["--query-compute-apps=pid,used_memory", "--format=csv,noheader,nounits"], {
    encoding: "utf8",
    timeout: 5_000,
    stdio: ["ignore", "pipe", "ignore"],
  })
  if (result.status !== 0 || typeof result.stdout !== "string") return null

  const pids = readCgroupPids(cgroupDirectory)
  return parseComputeApps(result.stdout)
    .filter((app) => pids.has(app.pid))
    .reduce((total, app) => total + app.usedBytes, 0)
}
