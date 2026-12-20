import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { SessionTelemetryEndStatus } from "../../src/generated/grpc/hagicode/session/v1/session_telemetry_pb"
import { runCli } from "../../src/main"
import type { SessionTelemetryRecordDto } from "../../src/runtime/hagiApi"
import { createDependencies } from "./testHelpers"

const session = (...args: string[]) => ["node", "hagi", "session", "telemetry", ...args]
const ENABLED = "SESSION_TELEMETRY_COLLECTION_STATUS_ENABLED"
const DISABLED = "SESSION_TELEMETRY_COLLECTION_STATUS_DISABLED"
const RANGE = ["--from", "2026-12-01T00:00:00Z", "--to", "2026-12-08T00:00:00Z"]

function createRecord(overrides: Partial<SessionTelemetryRecordDto> = {}): SessionTelemetryRecordDto {
  return {
    sessionId: "session-1",
    versions: { schemaVersion: 2, collectorVersion: "1.4.0" },
    startedAt: "2026-12-02T10:00:00Z",
    lastEventAt: "2026-12-02T10:30:00Z",
    endStatus: "SESSION_TELEMETRY_END_STATUS_COMPLETED",
    startup: { hero: "Coder", agentCli: "ClaudeCodeCli", model: "sonnet", scenarioKey: "", phase: "" },
    loadedSkills: [
      { name: "repo-workflow", source: "dynamic", kit: "hagicode-extend" },
      { name: "dotnet-idioms", source: "dynamic", kit: "dotnet" },
      { name: "init", source: "claude-code", kit: "" },
    ],
    skillInvocations: [{ name: "repo-workflow", phase: "", count: 3 }],
    tools: [{ tool: "Edit", toolkit: "", callCount: 5, successCount: 4, failureCount: 1 }],
    editedFiles: [{ extension: ".cs", domain: "dotnet", count: 2 }],
    models: [],
    volume: { messageCount: 12, streamingIncrementCount: 40, totalBytes: 2048 },
    process: { turnCount: 4, elapsedMs: 90000, userCorrections: 0 },
    extensions: [
      { extensionNamespace: "dynamic-kit", key: "state", counter: null, label: "loaded" },
      { extensionNamespace: "dynamic-kit", key: "c/dotnet/score", counter: 730, label: null },
    ],
    completeness: [{ metricGroup: "SESSION_TELEMETRY_METRIC_GROUP_TOOL_CALLS", state: "SESSION_TELEMETRY_COLLECTION_STATE_COLLECTED" }],
    ...overrides,
  }
}

let tempDir: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "hagi-cli-telemetry-"))
})

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true })
})

describe("hagi session telemetry get", () => {
  it("reads one record with the trimmed session id and prints the collection status and record as JSON", async () => {
    const response = { collectionStatus: ENABLED, record: createRecord() }
    const made = createDependencies({ getSessionTelemetry: vi.fn().mockResolvedValue(response) })

    expect(await runCli(session("get", "--session-id", " session-1 ", "--json"), made.dependencies)).toBe(0)
    expect(made.api.getSessionTelemetry).toHaveBeenCalledExactlyOnceWith("session-1")
    expect(JSON.parse(made.stdout.join(""))).toEqual(response)
    for (const [name, method] of Object.entries(made.api)) {
      if (name !== "getSessionTelemetry") expect(method).not.toHaveBeenCalled()
    }
  })

  it("prints the dynamic Skill Kit selection and the loaded skill counts in human form", async () => {
    const made = createDependencies({ getSessionTelemetry: vi.fn().mockResolvedValue({ collectionStatus: ENABLED, record: createRecord() }) })

    expect(await runCli(session("get", "--session-id", "session-1"), made.dependencies)).toBe(0)
    const output = made.stdout.join("")
    expect(output).toContain("Session telemetry (session-1)")
    expect(output).toContain("Dynamic Skill Kits")
    expect(output).toContain("hagicode-extend, dotnet")
    expect(output).toContain("c/dotnet/score")
    expect(output).toContain("Loaded skills")
    expect(output).toContain("Tool calls")
    expect(output).toContain("5 (succeeded 4, failed 1)")
  })

  it("says that collection is off instead of printing zero statistics", async () => {
    const made = createDependencies({ getSessionTelemetry: vi.fn().mockResolvedValue({ collectionStatus: DISABLED, record: null }) })

    expect(await runCli(session("get", "--session-id", "session-1"), made.dependencies)).toBe(0)
    expect(made.stdout.join("")).toContain("collection is switched off")
    expect(made.stdout.join("")).not.toContain("Loaded skills")
  })

  it("fails with a usage error and calls nothing when the session id is missing", async () => {
    const made = createDependencies()

    expect(await runCli(session("get"), made.dependencies)).toBe(2)
    expect(made.api.getSessionTelemetry).not.toHaveBeenCalled()
  })
})

describe("hagi session telemetry list", () => {
  it("sends the range as exact timestamps, the end status as an enum and the page options", async () => {
    const made = createDependencies()

    expect(
      await runCli(
        session("list", ...RANGE, "--end-status", "Failed", "--agent-cli", "ClaudeCodeCli", "--page-size", "20", "--continuation-token", "token-1", "--json"),
        made.dependencies,
      ),
    ).toBe(0)
    expect(made.api.listSessionTelemetry).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        from: "2026-12-01T00:00:00.000Z",
        to: "2026-12-08T00:00:00.000Z",
        endStatus: SessionTelemetryEndStatus.FAILED,
        agentCli: "ClaudeCodeCli",
        pageSize: 20,
        continuationToken: "token-1",
      }),
    )
  })

  it("prints a human table and the token of the next page", async () => {
    const summary = { sessionId: "session-1", startedAt: "2026-12-02T10:00:00Z", endStatus: "SESSION_TELEMETRY_END_STATUS_COMPLETED", completeness: [], startup: { hero: "Coder", agentCli: "ClaudeCodeCli", model: "sonnet", scenarioKey: "", phase: "" } }
    const made = createDependencies({
      listSessionTelemetry: vi.fn().mockResolvedValue({ collectionStatus: ENABLED, items: [summary], continuationToken: "next-1" }),
    })

    expect(await runCli(session("list", ...RANGE), made.dependencies)).toBe(0)
    const output = made.stdout.join("")
    expect(output).toContain("Session telemetry (1)")
    expect(output).toContain("session-1")
    expect(output).toContain("completed")
    expect(output).toContain("--continuation-token next-1")
  })

  it.each([
    ["missing --to", ["--from", "2026-12-01T00:00:00Z"]],
    ["an unparsable --from", ["--from", "not-a-date", "--to", "2026-12-08T00:00:00Z"]],
    ["--from not before --to", ["--from", "2026-12-08T00:00:00Z", "--to", "2026-12-01T00:00:00Z"]],
    ["an unknown --end-status", [...RANGE, "--end-status", "paused"]],
    ["a non-positive --page-size", [...RANGE, "--page-size", "0"]],
  ])("refuses %s before any network call", async (_label, args) => {
    const made = createDependencies()

    expect(await runCli(session("list", ...args), made.dependencies)).toBe(2)
    expect(made.api.listSessionTelemetry).not.toHaveBeenCalled()
  })
})

describe("hagi session telemetry export", () => {
  it("writes the full records of the range to the file given by --output", async () => {
    const path = join(tempDir, "telemetry.json")
    const records = [createRecord(), createRecord({ sessionId: "session-2" })]
    const made = createDependencies({
      exportSessionTelemetry: vi.fn().mockResolvedValue({ collectionStatus: ENABLED, records }),
    })

    expect(await runCli(session("export", ...RANGE, "--output", path), made.dependencies)).toBe(0)
    expect(made.api.exportSessionTelemetry).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ from: "2026-12-01T00:00:00.000Z" }))
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual({ collectionStatus: ENABLED, records })
    expect(made.stdout.join("")).toContain("Exported 2 session telemetry records")
  })

  it("prints the JSON of the export to stdout when no --output is given", async () => {
    const made = createDependencies({
      exportSessionTelemetry: vi.fn().mockResolvedValue({ collectionStatus: ENABLED, records: [createRecord()] }),
    })

    expect(await runCli(session("export", ...RANGE, "--json"), made.dependencies)).toBe(0)
    expect(JSON.parse(made.stdout.join("")).records).toHaveLength(1)
  })

  it("reports that collection is off and writes an empty export rather than failing", async () => {
    const path = join(tempDir, "off.json")
    const made = createDependencies({ exportSessionTelemetry: vi.fn().mockResolvedValue({ collectionStatus: DISABLED, records: [] }) })

    expect(await runCli(session("export", ...RANGE, "--output", path), made.dependencies)).toBe(0)
    expect(made.stdout.join("")).toContain("collection is switched off")
    expect(JSON.parse(await readFile(path, "utf8")).records).toEqual([])
  })
})
