import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import type { ListRunsDto, ResourceDefinitionDto } from "../../src/runtime/hagiApi"
import { createDependencies } from "./testHelpers"

const LEASE = `res-${"c".repeat(32)}`

function definition(overrides: Partial<ResourceDefinitionDto> = {}): ResourceDefinitionDto {
  return {
    name: "domain-test",
    type: "exclusive",
    scope: "directory",
    request: { memory: 8 * 1024 ** 3, cpu: 4 },
    pin: false,
    concurrency: 0,
    perHour: 0,
    reportFields: [
      { name: "purpose", description: "what this run is for", required: true },
      { name: "failed-cases", description: "failed cases and why", required: false },
    ],
    parsers: [{ kind: "trx", path: "**/TestResults/*.trx" }],
    sourceFile: "/repo/.hagicode/resources.yaml",
    origin: "project",
    status: "active",
    suggestedMemoryBytes: null,
    sampleCount: 2,
    estimatedRunP50Ms: null,
    estimatedRunP90Ms: null,
    displayName: "",
    description: "",
    tags: [],
    ...overrides,
  }
}

const tempDirs: string[] = []
afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** `process.cwd()` is the working tree the register command writes into; a temporary directory keeps the repository clean. */
function inTemporaryTree(seed?: string): string {
  const root = mkdtempSync(join(tmpdir(), "hagi-register-test-"))
  tempDirs.push(root)
  if (seed !== undefined) {
    mkdirSync(join(root, ".hagicode"), { recursive: true })
    writeFileSync(join(root, ".hagicode", "resources.yaml"), seed)
  }
  vi.spyOn(process, "cwd").mockReturnValue(root)
  return root
}

const resource = (...args: string[]) => ["node", "hagi", "agent", "resource", ...args]

describe("hagi agent resource list and show (task 5.1)", () => {
  it("lists the definitions as JSON with the project and working directory", async () => {
    const { dependencies, api, stdout } = createDependencies({
      listResources: vi.fn().mockResolvedValue({ resources: [definition()], invalidFiles: [], pools: { memory: 64 * 1024 ** 3 }, node: "n1" }),
    })

    expect(await runCli(resource("list", "--json"), dependencies)).toBe(0)
    expect(api.listResources).toHaveBeenCalledWith(expect.objectContaining({ projectId: "local", workingDirectory: expect.any(String) }))
    expect(JSON.parse(stdout.join("")).resources[0].name).toBe("domain-test")
  })

  it("shows the report fields, and leaves the run time out when history has no estimate", async () => {
    const { dependencies, stdout } = createDependencies({ getResource: vi.fn().mockResolvedValue(definition()) })

    expect(await runCli(resource("show", "domain-test"), dependencies)).toBe(0)
    const text = stdout.join("")
    expect(text).toContain("purpose (required): what this run is for")
    expect(text).toContain("failed-cases: failed cases and why")
    expect(text).not.toContain("Run time")
    expect(text).toContain("none yet (2/5 samples)")
  })

  it("shows the run-time estimate when history has one", async () => {
    const { dependencies, stdout } = createDependencies({
      getResource: vi.fn().mockResolvedValue(definition({ estimatedRunP50Ms: 12_300, estimatedRunP90Ms: 40_000, suggestedMemoryBytes: 6 * 1024 ** 3, sampleCount: 9 })),
    })

    expect(await runCli(resource("show", "domain-test"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("estimated run p50 12.3s, p90 40.0s")
  })

  it("marks a pending host registration as not taking part in scheduling", async () => {
    const { dependencies, stdout } = createDependencies({
      getResource: vi.fn().mockResolvedValue(definition({ name: "openai-api", scope: "host", origin: "registered", status: "pending" })),
    })

    expect(await runCli(resource("show", "openai-api"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("pending")
  })
})

describe("hagi agent resource history (task 7.5)", () => {
  it("prints the runs with the suggestion and the estimate", async () => {
    const history: ListRunsDto = {
      runs: [
        {
          leaseId: LEASE,
          resourceName: "domain-test",
          variant: "default",
          node: "n1",
          kind: "run",
          queueMs: 1200,
          runMs: 12_300,
          memoryPeakBytes: 512 * 1024 ** 2,
          cpuSeconds: 3,
          vramPeakBytes: null,
          exitCode: 0,
          oomKilled: false,
          leaseLost: false,
          forcedRelease: false,
          completedAt: "2026-12-25T09:00:00.000Z",
          agentReport: {},
          parsedResultsJson: null,
        },
      ],
      suggestedMemoryBytes: 6 * 1024 ** 3,
      sampleCount: 5,
      estimatedRunP50Ms: 12_300,
      estimatedRunP90Ms: 40_000,
    }
    const { dependencies, stdout } = createDependencies({ listResourceRuns: vi.fn().mockResolvedValue(history) })

    expect(await runCli(resource("history", "domain-test", "--limit", "5"), dependencies)).toBe(0)
    const text = stdout.join("")
    expect(text).toContain("VRAM")
    expect(text).toContain("unmeasured")
    expect(text).toContain("Memory suggestion: 6144MiB from 5 valid samples.")
    expect(text).toContain("Estimated run p50 12.3s, p90 40.0s.")
  })

  it("says there are no runs yet, and no estimate, for a resource with no history", async () => {
    const { dependencies, stdout } = createDependencies({
      listResourceRuns: vi.fn().mockResolvedValue({ runs: [], suggestedMemoryBytes: null, sampleCount: 0, estimatedRunP50Ms: null, estimatedRunP90Ms: null }),
    })

    expect(await runCli(resource("history", "domain-test"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("No runs of domain-test yet.")
    expect(stdout.join("")).not.toContain("estimated run")
  })
})

describe("hagi agent resource report (task 7.5)", () => {
  it("splits each argument on its first '=' and sends the fields", async () => {
    const { dependencies, api, stdout } = createDependencies({
      reportResourceRun: vi.fn().mockResolvedValue({ reportFields: [], missingRequiredFields: [] }),
    })

    expect(await runCli(resource("report", LEASE, "purpose=regression", "failed-cases=a=b, c"), dependencies)).toBe(0)
    expect(api.reportResourceRun).toHaveBeenCalledWith({ leaseId: LEASE, fields: { purpose: "regression", "failed-cases": "a=b, c" } })
    expect(stdout.join("")).toContain(`Reported purpose, failed-cases on lease ${LEASE}.`)
  })

  it("prints the required fields that are still missing without failing", async () => {
    const { dependencies, stdout } = createDependencies({
      reportResourceRun: vi.fn().mockResolvedValue({ reportFields: [], missingRequiredFields: ["purpose"] }),
    })

    expect(await runCli(resource("report", LEASE, "failed-cases=none"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("still missing: purpose")
  })

  it("refuses an argument that is not key=value before any call", async () => {
    const { dependencies, api } = createDependencies({ reportResourceRun: vi.fn() })

    expect(await runCli(resource("report", LEASE, "purpose"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.reportResourceRun).not.toHaveBeenCalled()
  })

  it("surfaces the server's refusal of an undeclared name, with the fields it lists", async () => {
    const { dependencies, stderr } = createDependencies({
      reportResourceRun: vi.fn().mockRejectedValue(new Error("'bogus' is not declared for domain-test. Available fields: purpose, failed-cases")),
    })

    expect(await runCli(resource("report", LEASE, "bogus=1"), dependencies)).not.toBe(0)
    expect(stderr.join("")).toContain("Available fields: purpose, failed-cases")
  })
})

describe("hagi agent resource register (task 5.1)", () => {
  const seed = "# team resources, kept by hand\nversion: 1\nresources:\n  # the build\n  build:\n    type: exclusive\n    scope: directory\n"

  it("writes a project resource into the repository file and keeps its comments", async () => {
    const root = inTemporaryTree(seed)
    const { dependencies, stdout } = createDependencies()

    expect(
      await runCli(
        resource("register", "domain-test", "--request", "memory=8GiB,cpu=4", "--field", "failed-cases=failed cases and why", "--required-field", "purpose=why this run", "--parser", "trx=**/TestResults/*.trx"),
        dependencies,
      ),
    ).toBe(0)
    const text = readFileSync(join(root, ".hagicode", "resources.yaml"), "utf8")
    expect(text).toContain("# team resources, kept by hand")
    expect(text).toContain("# the build")
    expect(text).toContain("domain-test:")
    expect(text).toContain("memory: 8GiB")
    expect(text).toContain("required: true")
    expect(text).toContain("kind: trx")
    expect(stdout.join("")).toContain("applies at once")
  })

  it("refuses a name the file already defines, and writes nothing", async () => {
    const root = inTemporaryTree(seed)
    const { dependencies, stderr } = createDependencies()

    expect(await runCli(resource("register", "build"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("already defined")
    expect(readFileSync(join(root, ".hagicode", "resources.yaml"), "utf8")).toBe(seed)
  })

  it("registers a host or global resource with the server, as pending", async () => {
    inTemporaryTree()
    const { dependencies, api, stdout } = createDependencies({
      registerResource: vi.fn().mockResolvedValue(definition({ name: "openai-api", scope: "host", origin: "registered", status: "pending" })),
    })

    expect(await runCli(resource("register", "openai-api", "--system", "--type", "rate", "--concurrency", "4", "--per-hour", "600"), dependencies)).toBe(0)
    expect(api.registerResource).toHaveBeenCalledWith(expect.objectContaining({ name: "openai-api", type: "rate", scope: "host", concurrency: 4, perHour: 600 }))
    expect(stdout.join("")).toContain("pending")
    expect(stdout.join("")).toContain("confirmed on the web page")
  })

  it("refuses --system with a directory scope, and a project registration with a host scope", async () => {
    inTemporaryTree()
    const { dependencies, api } = createDependencies({ registerResource: vi.fn() })

    expect(await runCli(resource("register", "openai-api", "--system", "--scope", "directory"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(resource("register", "openai-api", "--scope", "host"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.registerResource).not.toHaveBeenCalled()
  })

  it("records the display name, description and tags, and lists by tag", async () => {
    const root = inTemporaryTree(seed)
    const { dependencies, stdout } = createDependencies({
      listResources: vi.fn().mockResolvedValue({
        resources: [definition({ name: "chrome-1", tags: ["Browser"], displayName: "Chrome one" }), definition({ name: "duckov-1", tags: ["game"] })],
        invalidFiles: [],
        pools: {},
        node: "node-a",
      }),
    })

    expect(await runCli(resource("register", "shot", "--display-name", "截图", "--description", "for walkthroughs", "--tag", "browser,ui", "--tag", "UI"), dependencies)).toBe(0)
    const text = readFileSync(join(root, ".hagicode", "resources.yaml"), "utf8")
    expect(text).toContain("displayName: 截图")
    expect(text).toContain("description: for walkthroughs")
    expect(text).toMatch(/tags:\s+- browser\s+- ui\s*$/)

    stdout.length = 0
    expect(await runCli(resource("list", "--tag", "browser"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("Chrome one")
    expect(stdout.join("")).not.toContain("duckov-1")
  })

  it("has no command that confirms a registration", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(resource("confirm", "openai-api"), dependencies)).not.toBe(0)
    expect(await runCli(resource("--help"), dependencies)).toBe(0)
    // The command list names every subcommand; the help text of register may say the CLI cannot confirm, which is fine.
    expect(stdout.join("")).not.toMatch(/^\s+confirm\b/m)
  })
})
