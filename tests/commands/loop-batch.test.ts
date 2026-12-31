import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "hagi-loop-batch-"))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

async function run(command: string[], entries: unknown[], succeed = true) {
  const file = path.join(directory, "batch.json")
  await writeFile(file, JSON.stringify(entries))
  const calls: { method: string; args: unknown[] }[] = []
  const test = createDependencies()
  test.dependencies.api = new Proxy(test.api, {
    get: (_target, name: string) =>
      async (...args: unknown[]) => {
        calls.push({ method: name, args })
        return (args[0] as unknown[]).map((_, index) => ({ id: `loop-${index}`, name: "n", success: succeed, message: "m" }))
      },
  })
  const exitCode = await runCli(["node", "hagi", ...command, "--batch", file], test.dependencies)
  return { exitCode, calls, out: test.stdout.join(""), err: test.stderr.join("") }
}

describe("hagi loop --batch", () => {
  const byId = ["a", { id: "b" }]

  it.each([
    [["enable"], "setLoopsEnabled", byId, [{ loopId: "a", enabled: true }, { loopId: "b", enabled: true }]],
    [["disable"], "setLoopsEnabled", byId, [{ loopId: "a", enabled: false }, { loopId: "b", enabled: false }]],
    [["run"], "runLoopsNow", byId, ["a", "b"]],
    [["sleep"], "sleepLoops", byId, ["a", "b"]],
    [["archive"], "archiveLoops", byId, ["a", "b"]],
    [["wake", "--note", "all"], "wakeLoops", ["a", { id: "b", note: "own" }], [{ loopId: "a", note: "all" }, { loopId: "b", note: "own" }]],
    [
      ["resolve-decision"],
      "resolveLoopDecisions",
      [{ id: "a", decisionId: "1", answer: "yes" }, { id: "a", decisionId: "2", ignore: true }],
      [{ loopId: "a", decisionId: "1", answer: "yes", ignore: false }, { loopId: "a", decisionId: "2", ignore: true }],
    ],
  ])("%j sends one call and reads nothing", async (command, method, entries, sent) => {
    const { exitCode, calls } = await run(["loop", ...command], entries)

    expect(exitCode).toBe(0)
    expect(calls.map((call) => call.method)).toEqual([method])
    expect(JSON.parse(JSON.stringify(calls[0].args))).toEqual([sent])
  })

  it("creates many in one call, with the command line as the default of the entries", async () => {
    const { exitCode, calls } = await run(
      ["loop", "create", "--project-id", "p", "--hero-id", "h", "--repository", "repos/web"],
      [
        { goal: "one", acceptance: "a" },
        { projectId: "q", heroId: "i", goal: "two", acceptance: "b", repository: ["repos/cli"], maxRoundsPerDay: 3, maxCostUsdPerDay: 2.5 },
      ],
    )

    expect(exitCode).toBe(0)
    expect(calls.map((call) => call.method)).toEqual(["createLoops"])
    expect(JSON.parse(JSON.stringify(calls[0].args))).toEqual([
      [
        { projectId: "p", heroId: "h", goal: "one", acceptanceCriteria: "a", writableRepositories: ["repos/web"] },
        { projectId: "q", heroId: "i", goal: "two", acceptanceCriteria: "b", writableRepositories: ["repos/cli"], maxRoundsPerDay: 3, maxCostUsdPerDay: 2.5 },
      ],
    ])
  })

  it("prints every result and exits non-zero when an item failed", async () => {
    const { exitCode, calls, out } = await run(["loop", "sleep"], ["a", "b"], false)

    expect(exitCode).not.toBe(0)
    expect(calls).toHaveLength(1)
    expect(out).toContain("0 of 2")
    expect(out).toContain("loop-1")
  })

  it.each([
    [["loop", "disable", "--id", "a"], ["b"]],
    [["loop", "resolve-decision", "--answer", "x"], [{ id: "a", decisionId: "1", ignore: true }]],
    [["loop", "resolve-decision"], [{ id: "a", decisionId: "1" }]],
    [["loop", "resolve-decision"], [{ id: "a", decisionId: "1", answer: "x", ignore: true }]],
    [["loop", "create"], [{ projectId: "p", heroId: "h", goal: "g" }]],
    [["loop", "archive"], [{ id: "a", force: true }]],
    [["loop", "run"], Array.from({ length: 1001 }, () => "a")],
  ])("%j is refused and sends nothing", async (command, entries) => {
    const { exitCode, calls } = await run(command, entries)

    expect(exitCode).toBe(EXIT_CODES.USAGE)
    expect(calls).toEqual([])
  })

  it("still requires the single options without --batch", async () => {
    for (const command of [["loop", "enable"], ["loop", "resolve-decision", "--id", "a", "--ignore"], ["loop", "create", "--goal", "g", "--acceptance", "a"]]) {
      const test = createDependencies()
      expect(await runCli(["node", "hagi", ...command], test.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(test.api.setLoopEnabled).not.toHaveBeenCalled()
      expect(test.api.resolveLoopDecision).not.toHaveBeenCalled()
      expect(test.api.createLoop).not.toHaveBeenCalled()
    }
  })
})
