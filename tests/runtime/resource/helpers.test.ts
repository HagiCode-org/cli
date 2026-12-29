import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it } from "vite-plus/test"
import { CliUsageError } from "../../../src/runtime/errors"
import { parseMemoryBytes, parseCount, typedAmounts } from "../../../src/runtime/resource/amounts"
import { candidateResourceKeys, directoryResourceKey, resourceNameOfKey, scopedResourceKey, scopeOfResourceKey, assertResourceName } from "../../../src/runtime/resource/definitions"
import { capTaskLimits } from "../../../src/runtime/resource/limits"
import { collectResultFiles, globToRegExp, MAX_RESULT_FILE_BYTES } from "../../../src/runtime/resource/files"
import { parseComputeApps, readScopeVramBytes } from "../../../src/runtime/resource/vram"
import { addProjectResource, projectResourceFile, validateProjectResource } from "../../../src/runtime/resource/register"
import { heartbeatIntervalMs } from "../../../src/runtime/resource/run"
import { estimateText, formatResourceDefinition } from "../../../src/formatters/resource"

const roots: string[] = []
function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "hagi-helpers-test-"))
  roots.push(root)
  return root
}

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

describe("amounts (design D6, D7)", () => {
  it("reads memory with binary units and plain bytes", () => {
    expect(parseMemoryBytes("8GiB")).toBe(8 * 1024 ** 3)
    expect(parseMemoryBytes("512MiB")).toBe(512 * 1024 ** 2)
    expect(parseMemoryBytes("4G")).toBe(4 * 1024 ** 3)
    expect(parseMemoryBytes("1024")).toBe(1024)
  })

  it("refuses memory that is not an amount, and zero", () => {
    expect(() => parseMemoryBytes("banana")).toThrow(CliUsageError)
    expect(() => parseMemoryBytes("8 parsecs")).toThrow(CliUsageError)
    expect(() => parseMemoryBytes("0GiB")).toThrow(CliUsageError)
  })

  it("reads a cpu count as a whole number of at least 1", () => {
    expect(parseCount("4", "--cpu")).toBe(4)
    expect(() => parseCount("0", "--cpu")).toThrow(CliUsageError)
    expect(() => parseCount("1.5", "--cpu")).toThrow(CliUsageError)
  })

  it("sends only the amounts the user typed", () => {
    expect(typedAmounts({})).toEqual({})
    expect(typedAmounts({ cpu: "2" })).toEqual({ cpu: 2 })
    expect(typedAmounts({ memory: "1GiB", cpu: "2" })).toEqual({ memory: 1024 ** 3, cpu: 2 })
  })
})

describe("memory cap (task 7.4, CLI side)", () => {
  const eight = 8 * 1024 ** 3
  const parent = { memoryMaxBytes: 16 * 1024 ** 3, cpuQuotaPercent: 400 }

  it("keeps the parent's limits when the factor is off", () => {
    expect(capTaskLimits(parent, eight, null)).toEqual(parent)
    expect(capTaskLimits(parent, eight, undefined)).toEqual(parent)
  })

  it("takes the smaller of the parent's cap and the requested memory times the factor", () => {
    expect(capTaskLimits(parent, eight, 1.5).memoryMaxBytes).toBe(12 * 1024 ** 3)
    expect(capTaskLimits(parent, eight, 3).memoryMaxBytes).toBe(16 * 1024 ** 3)
  })

  it("uses just the product when the parent has no cap, and keeps the other limits", () => {
    const uncapped = capTaskLimits({ cpuQuotaPercent: 200 }, eight, 2)
    expect(uncapped).toEqual({ cpuQuotaPercent: 200, memoryMaxBytes: 16 * 1024 ** 3 })
    expect(capTaskLimits(parent, eight, 1.5).cpuQuotaPercent).toBe(400)
  })
})

describe("heartbeat (task 5.2, server suggestion)", () => {
  it("uses the server's suggested interval and falls back to 30 seconds", () => {
    expect(heartbeatIntervalMs({ suggestedHeartbeatIntervalSeconds: 20 })).toBe(20_000)
    expect(heartbeatIntervalMs({ suggestedHeartbeatIntervalSeconds: 0 })).toBe(30_000)
  })
})

describe("resource keys (design D2)", () => {
  it("maps scopes to keys and back", () => {
    expect(scopedResourceKey("openai-api", "host", "p1")).toBe("host/openai-api")
    expect(scopedResourceKey("openai-api", "global", "p1")).toBe("global/openai-api")
    expect(scopedResourceKey("build", "project", "p1")).toBe("p1/build")
    expect(scopeOfResourceKey("host/x")).toBe("host")
    expect(scopeOfResourceKey("global/x")).toBe("global")
    expect(scopeOfResourceKey("p1/x")).toBe("project")
    expect(scopeOfResourceKey(directoryResourceKey("build", "/w", "p1"))).toBe("directory")
    expect(resourceNameOfKey(directoryResourceKey("build", "/w", "p1"))).toBe("build")
  })

  it("lists every key a name can take in this working tree", () => {
    const keys = candidateResourceKeys("test", "/work/tree", "p1")
    expect(keys).toContain(directoryResourceKey("test", "/work/tree", "p1"))
    expect(keys).toContain("host/test")
    expect(keys).toHaveLength(4)
  })

  it("checks names against the lock grammar", () => {
    expect(() => assertResourceName("domain-test")).not.toThrow()
    expect(() => assertResourceName("Domain Test")).toThrow(CliUsageError)
    expect(() => assertResourceName("-leading")).toThrow(CliUsageError)
    expect(() => assertResourceName("a".repeat(65))).toThrow(CliUsageError)
  })
})

describe("result file globs and collection (design D8)", () => {
  it("matches ** as any number of directories, including none", () => {
    const pattern = globToRegExp("**/TestResults/*.trx")
    expect(pattern.test("TestResults/a.trx")).toBe(true)
    expect(pattern.test("src/app/TestResults/a.trx")).toBe(true)
    expect(pattern.test("TestResults/a.txt")).toBe(false)
    expect(pattern.test("TestResults/sub/a.trx")).toBe(false)
  })

  it("collects at most 5 files, skips oversize and old files and node_modules, newest first", () => {
    const root = tempRoot()
    const now = Date.now()
    const since = now - 60_000
    const write = (relative: string, size: number, ageSeconds: number) => {
      const full = join(root, relative)
      mkdirSync(join(full, ".."), { recursive: true })
      writeFileSync(full, Buffer.alloc(size, 65))
      const when = new Date(now - ageSeconds * 1000)
      utimesSync(full, when, when)
    }

    for (let index = 0; index < 6; index += 1) write(`run/TestResults/r${index}.trx`, 100, index)
    write("run/TestResults/big.trx", MAX_RESULT_FILE_BYTES + 1, 0)
    write("run/TestResults/old.trx", 100, 3600)
    write("node_modules/pkg/TestResults/x.trx", 100, 0)
    write("run/TestResults/other.txt", 100, 0)

    const collected = collectResultFiles({ root, parsers: [{ kind: "trx", path: "**/TestResults/*.trx" }], since })
    expect(collected.files).toHaveLength(5)
    expect(collected.files.every((file) => file.kind === "trx")).toBe(true)
    expect(collected.files[0]!.name).toBe("run/TestResults/r0.trx")
    expect(collected.skipped).toEqual(expect.arrayContaining([expect.stringContaining("larger than 2 MiB"), expect.stringContaining("more than 5 files")]))
    expect(collected.files.map((file) => file.name)).not.toContain("run/TestResults/old.trx")
  })

  it("collects nothing without parsers", () => {
    expect(collectResultFiles({ root: tempRoot(), parsers: [], since: 0 })).toEqual({ files: [], skipped: [] })
  })
})

describe("VRAM sampling (design D8)", () => {
  it("parses compute apps and ignores lines that do not parse", () => {
    expect(parseComputeApps("1234, 512\n5678, 1024\nnot a line\n")).toEqual([
      { pid: 1234, usedBytes: 512 * 1024 ** 2 },
      { pid: 5678, usedBytes: 1024 * 1024 ** 2 },
    ])
  })

  it("is unmeasured without a scope to read", () => {
    expect(readScopeVramBytes(undefined)).toBeNull()
  })
})

describe("project definition file (design D7, task 5.1)", () => {
  const exclusive = { name: "domain-test", type: "exclusive" as const, scope: "directory" as const, request: { memory: "8GiB", cpu: "4" }, pin: false }

  it("creates the file with version 1 and the entry", () => {
    const file = projectResourceFile(tempRoot())
    expect(addProjectResource(file, exclusive)).toEqual({ created: true })
    const text = readFileSync(file, "utf8")
    expect(text).toMatch(/^version: 1/m)
    expect(text).toContain("domain-test:")
    expect(text).toContain("scope: directory")
    expect(text).toContain("memory: 8GiB")
  })

  it("keeps the comments and the other entries when it adds one", () => {
    const root = tempRoot()
    const file = projectResourceFile(root)
    mkdirSync(join(root, ".hagicode"), { recursive: true })
    writeFileSync(file, "# team resources, edited by hand\nversion: 1\nresources:\n  # the regression run\n  build:\n    type: exclusive\n    scope: directory\n")
    addProjectResource(file, { ...exclusive, report: undefined } as never)
    const text = readFileSync(file, "utf8")
    expect(text).toContain("# team resources, edited by hand")
    expect(text).toContain("# the regression run")
    expect(text).toContain("build:")
    expect(text).toContain("domain-test:")
  })

  it("refuses a name the file already defines", () => {
    const file = projectResourceFile(tempRoot())
    addProjectResource(file, exclusive)
    expect(() => addProjectResource(file, exclusive)).toThrow(/already defined/)
  })

  it("refuses host and global scopes, unknown types and bad amounts before writing", () => {
    const file = projectResourceFile(tempRoot())
    expect(() => validateProjectResource({ ...exclusive, scope: "host" as never })).toThrow(CliUsageError)
    expect(() => addProjectResource(file, { ...exclusive, request: { memory: "lots" } })).toThrow(CliUsageError)
    expect(existsSync(file)).toBe(false)
  })

  it("writes the report and the rate fields when they are given", () => {
    const file = projectResourceFile(tempRoot())
    addProjectResource(file, {
      name: "openai-api",
      type: "rate",
      scope: "directory",
      request: {},
      pin: true,
      concurrency: 4,
      perHour: 600,
      reportAgent: [{ name: "purpose", description: "why this call", required: true }],
      parsers: [{ kind: "trx", path: "**/TestResults/*.trx" }],
    })
    const text = readFileSync(file, "utf8")
    expect(text).toContain("concurrency: 4")
    expect(text).toContain("perHour: 600")
    expect(text).toContain("required: true")
    expect(text).toContain("kind: trx")
  })
})

describe("estimate text (task 7.5)", () => {
  it("is empty without an estimate, and shows both percentiles with one", () => {
    expect(estimateText(null, null)).toBe("")
    expect(estimateText(12_300, 40_000)).toBe("estimated run p50 12.3s, p90 40.0s")
    expect(estimateText(12_300, null)).toBe("estimated run p50 12.3s")
  })

  it("leaves the run-time row out of show when there is no estimate", () => {
    const text = formatResourceDefinition({
      name: "domain-test",
      type: "exclusive",
      scope: "directory",
      request: {},
      pin: false,
      concurrency: 0,
      perHour: 0,
      reportFields: [],
      parsers: [],
      sourceFile: "",
      origin: "project",
      status: "active",
      suggestedMemoryBytes: null,
      displayName: "",
      description: "",
      tags: [],
      sampleCount: 2,
      estimatedRunP50Ms: null,
      estimatedRunP90Ms: null,
    })
    expect(text).not.toContain("Run time")
    expect(text).toContain("none yet (2/5 samples)")
  })
})
