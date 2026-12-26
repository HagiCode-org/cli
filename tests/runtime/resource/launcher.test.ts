import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it } from "vite-plus/test"
import {
  buildScopeArguments,
  cgroupDirectoryFromProc,
  MEASURE_FILE_ENV,
  parseCpuMax,
  parseMeasurement,
  readLimitsFromCgroup,
  runScopedCommand,
  scopeProperties,
  userScopeAvailable,
  WRAPPER_SCRIPT,
} from "../../../src/runtime/resource/launcher"

const roots: string[] = []
function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "hagi-launcher-test-"))
  roots.push(root)
  return root
}

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

describe("launcher arguments and parsing", () => {
  it("copies the caller's limits as scope properties and keeps OOMPolicy=continue", () => {
    const args = buildScopeArguments({
      unit: "hagi-res-res-abc",
      description: "hagi-res local/3d1e782e55ff/domain-test",
      limits: { memoryMaxBytes: 17179869184, memoryHighBytes: 14602469376, memorySwapMaxBytes: 0, cpuQuotaPercent: 50 },
      command: ["npm", "test"],
    })

    expect(args.slice(0, 6)).toEqual(["--user", "--scope", "--quiet", "--unit=hagi-res-res-abc", "--description=hagi-res local/3d1e782e55ff/domain-test", "-p"])
    expect(args).toContain("OOMPolicy=continue")
    expect(args).toContain("MemoryMax=17179869184")
    expect(args).toContain("MemoryHigh=14602469376")
    expect(args).toContain("MemorySwapMax=0")
    expect(args).toContain("CPUQuota=50%")
    expect(args.slice(-2)).toEqual(["npm", "test"])
    expect(args[args.indexOf("--") + 1]).toBe("sh")
  })

  it("sets no property for a limit that is max", () => {
    expect(scopeProperties({})).toEqual([])
    expect(readLimitsFromCgroup("/cg", (file) => (file.endsWith("memory.max") ? "max\n" : file.endsWith("cpu.max") ? "max 100000\n" : undefined))).toEqual({})
  })

  it("reads limits from cgroup files and skips the ones that are missing", () => {
    const files: Record<string, string> = {
      "/cg/memory.max": "17179869184\n",
      "/cg/memory.high": "max\n",
      "/cg/cpu.max": "50000 100000\n",
    }
    expect(readLimitsFromCgroup("/cg", (file) => files[file])).toEqual({ memoryMaxBytes: 17179869184, cpuQuotaPercent: 50 })
  })

  it("parses cpu.max and the cgroup path of the process", () => {
    expect(parseCpuMax("max 100000")).toBeUndefined()
    expect(parseCpuMax("200000 100000")).toBe(200)
    expect(cgroupDirectoryFromProc("0::/user.slice/app.slice/run.scope\n", "/sys/fs/cgroup")).toBe("/sys/fs/cgroup/user.slice/app.slice/run.scope")
    expect(cgroupDirectoryFromProc("1:name=systemd:/x\n", "/sys/fs/cgroup")).toBeNull()
  })

  it("parses the measure file and keeps missing values null", () => {
    expect(parseMeasurement(undefined)).toBeNull()
    expect(parseMeasurement("memory_peak=1048576\ncpu_usec=2500000\noom_kill=0\n")).toEqual({ memoryPeakBytes: 1048576, cpuSeconds: 2.5, oomKill: false })
    expect(parseMeasurement("memory_peak=\ncpu_usec=\noom_kill=2\n")).toEqual({ memoryPeakBytes: null, cpuSeconds: null, oomKill: true })
    expect(parseMeasurement("oom_kill=\n")).toEqual({ memoryPeakBytes: null, cpuSeconds: null, oomKill: null })
  })

  it("writes the measurements to the file named by the environment, then exits with the command's code", () => {
    expect(WRAPPER_SCRIPT).toContain(`> "$${MEASURE_FILE_ENV}"`)
    expect(WRAPPER_SCRIPT).toContain("exit $rc")
    expect(WRAPPER_SCRIPT).toContain("memory.peak")
  })
})

describe.skipIf(process.platform === "win32")("unscoped stop reaches grandchildren", () => {
  it("aborting stops the shell's background child too, not only the shell", async () => {
    const root = tempRoot()
    const controller = new AbortController()
    const marker = `6077.${Date.now() % 100000}`
    const started = Date.now()
    setTimeout(() => controller.abort(), 300)
    const outcome = await runScopedCommand({
      command: "sh",
      args: ["-c", `sleep ${marker} & wait`],
      cwd: root,
      env: { ...process.env },
      unit: "hagi-res-test-unit",
      description: "test",
      limits: {},
      scoped: false,
      measureDirectory: root,
      signal: controller.signal,
      graceMs: 500,
    } as ScopeExecution)
    expect(Date.now() - started).toBeLessThan(15_000)
    expect(outcome.exitCode).not.toBe(0)
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(spawnSync("pgrep", ["-f", `sleep ${marker}`]).status).toBe(1)
  })
})

describe.skipIf(!userScopeAvailable())("launcher under a real user scope (Linux with systemd --user)", () => {
  it("passes the exit code through and measures a non-zero memory peak", async () => {
    const measureDirectory = tempRoot()
    const outcome = await runScopedCommand({
      command: process.execPath,
      args: ["-e", "const b = Buffer.alloc(40 * 1024 * 1024, 1); process.exit(3)"],
      cwd: measureDirectory,
      env: { ...process.env },
      unit: `hagi-res-test-${Date.now()}`,
      description: "hagi-res test/passthrough",
      limits: {},
      scoped: true,
      measureDirectory,
    })

    expect(outcome.exitCode).toBe(3)
    expect(outcome.measurement?.memoryPeakBytes ?? 0).toBeGreaterThan(20 * 1024 * 1024)
    expect(outcome.measurement?.oomKill).toBe(false)
  }, 60_000)

  it("runs the command in a scope with the caller's memory limit, and records oom_kill when the kernel kills it", async () => {
    const measureDirectory = tempRoot()
    const limitBytes = 64 * 1024 * 1024
    const checkLimit = [
      "const fs = require('node:fs');",
      "const cg = fs.readFileSync('/proc/self/cgroup', 'utf8').split('\\n').find((l) => l.startsWith('0::')).slice(3);",
      "const limit = fs.readFileSync('/sys/fs/cgroup' + cg + '/memory.max', 'utf8').trim();",
      `process.exit(limit === '${limitBytes}' ? 0 : 9);`,
    ].join(" ")

    const sameLimit = await runScopedCommand({
      command: process.execPath,
      args: ["-e", checkLimit],
      cwd: measureDirectory,
      env: { ...process.env },
      unit: `hagi-res-test-limit-${Date.now()}`,
      description: "hagi-res test/limit",
      limits: { memoryMaxBytes: limitBytes },
      scoped: true,
      measureDirectory,
    })
    expect(sameLimit.exitCode).toBe(0)

    const killed = await runScopedCommand({
      command: process.execPath,
      args: ["-e", "const b = Buffer.alloc(256 * 1024 * 1024, 1); console.log(b.length)"],
      cwd: measureDirectory,
      env: { ...process.env },
      unit: `hagi-res-test-oom-${Date.now()}`,
      description: "hagi-res test/oom",
      limits: { memoryMaxBytes: limitBytes, memorySwapMaxBytes: 0 },
      scoped: true,
      measureDirectory,
    })
    expect(killed.exitCode).not.toBe(0)
    expect(killed.measurement?.oomKill).toBe(true)
  }, 120_000)

  it("runs a command directly, with no measurement, when the scope is off", async () => {
    const measureDirectory = tempRoot()
    const outcome = await runScopedCommand({
      command: process.execPath,
      args: ["-e", "process.exit(5)"],
      cwd: measureDirectory,
      env: { ...process.env },
      unit: "hagi-res-test-direct",
      description: "hagi-res test/direct",
      limits: {},
      scoped: false,
      measureDirectory,
    })
    expect(outcome.exitCode).toBe(5)
    expect(outcome.measurement).toBeNull()
  })
})
