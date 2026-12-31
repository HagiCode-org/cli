import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "hagi-hero-batch-"))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

/** Runs one command with every API call recorded; the call answers `failures` as failed entries. */
async function run(argv: string[], entries: unknown[], failures: number[] = []) {
  const file = path.join(directory, "batch.jsonl")
  await writeFile(file, entries.map((entry) => JSON.stringify(entry)).join("\n"))
  const calls: { method: string; args: unknown[] }[] = []
  const test = createDependencies()
  test.dependencies.api = new Proxy(test.api, {
    get: (_target, method: string) =>
      async (...args: unknown[]) => {
        calls.push({ method, args })
        return (args[0] as unknown[]).map((_, index) =>
          failures.includes(index)
            ? { heroId: "", name: `n-${index}`, success: false, message: "Not Found", errorStatus: "NotFound" }
            : { heroId: `h-${index}`, name: `n-${index}`, success: true, message: "Done" },
        )
      },
  })
  const code = await runCli(["node", "hagi", ...argv, "--batch", file], test.dependencies)
  return { code, calls, test }
}

const create = { name: "a", cliEquipmentId: "c", modelEquipmentId: "m", disabled: false, skillKits: [] }
const update = { skillKits: [], clearSkillKits: false, removeEffort: false }

const commands: [argv: string[], method: string, entries: unknown[], sent: unknown[]][] = [
  [
    ["hero", "create", "--cli", "c", "--model", "m", "--skill-kit", "Front"],
    "createHeroes",
    ["a", { name: "b", model: "other", disabled: true, sortOrder: 2, skillKit: ["default"] }],
    [{ ...create, skillKits: ["Front"] }, { ...create, name: "b", modelEquipmentId: "other", disabled: true, sortOrder: 2, skillKits: ["default"] }],
  ],
  [
    ["hero", "update", "--disable", "--effort", "high"],
    "updateHeroes",
    ["b", { hero: "a", enable: true, clearEffort: true, name: "new", cli: "c2", description: "", skillKit: ["k"] }],
    [
      { ...update, hero: "b", isEnabled: false, effort: "high" },
      { ...update, hero: "a", isEnabled: true, removeEffort: true, name: "new", cliEquipmentId: "c2", description: "", skillKits: ["k"] },
    ],
  ],
  [["hero", "delete", "--yes"], "deleteHeroes", ["b", { hero: "a" }], ["b", "a"]],
  [["hero", "model", "create"], "createHeroModels", [{ agentCliId: "c", name: "one" }, { name: "two" }], [{ agentCliId: "c", name: "one" }, { name: "two" }]],
  [["hero", "model", "update"], "updateHeroModels", [{ id: "m1", agentCliId: "c", name: "n" }], [{ modelId: "m1", body: { agentCliId: "c", name: "n" } }]],
  [["hero", "model", "delete", "--agent-cli-id", "c"], "deleteHeroModels", ["m2", { id: "m1", agentCliId: "d" }], [{ modelId: "m2", agentCliId: "c" }, { modelId: "m1", agentCliId: "d" }]],
]

describe("hagi hero --batch", () => {
  it.each(commands)("%s sends one batch call, in input order, and reads nothing first", async (argv, method, entries, sent) => {
    const { code, calls, test } = await run(argv, entries)

    expect(test.stderr.join("")).toBe("")
    expect(code).toBe(0)
    expect(calls).toHaveLength(1)
    expect(calls[0].method).toBe(method)
    expect(JSON.parse(JSON.stringify(calls[0].args))).toEqual([sent])
  })

  it("prints every result in order and exits non-zero when an entry failed", async () => {
    const { code, test } = await run(["hero", "delete", "--yes", "--json"], ["a", "b", "c"], [1])

    expect(code).toBe(30)
    const printed = JSON.parse(test.stdout.join(""))
    expect(printed).toMatchObject({ count: 3, succeeded: 2, failed: 1 })
    expect(printed.results.map((result: { success: boolean }) => result.success)).toEqual([true, false, true])
  })

  it.each([
    [["hero", "delete"], ["a"], "--yes"],
    [["hero", "delete", "--yes", "--hero", "x"], ["a"], "--hero cannot be used with --batch"],
    [["hero", "update"], [{ hero: "a", nmae: "x" }], 'Item 1: unknown member "nmae"'],
    [["hero", "update"], [{ hero: "a", enable: true, disable: true }], "Item 1: Pass enable or disable"],
    [["hero", "create", "--name", "x"], ["a"], "--name cannot be used with --batch"],
    [["hero", "model", "update", "--id", "m"], [{ id: "m" }], "--id cannot be used with --batch"],
    [["hero", "delete", "--yes"], Array.from({ length: 1001 }, (_, index) => `h${index}`), "1 to 1000"],
  ])("%s is refused before any call", async (argv, entries, message) => {
    const { code, calls, test } = await run(argv, entries)

    expect(code).not.toBe(0)
    expect(test.stderr.join("")).toContain(message)
    expect(calls).toEqual([])
  })
})
