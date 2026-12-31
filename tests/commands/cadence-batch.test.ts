import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "hagi-cadence-batch-"))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

async function batchFile(entries: unknown[]): Promise<string> {
  const file = path.join(directory, "batch.jsonl")
  await writeFile(file, entries.map((entry) => JSON.stringify(entry)).join("\n"))
  return file
}

/** Runs one Cadence command with every API call recorded. */
async function run(argv: string[], entries: unknown[]) {
  const calls: { method: string; args: unknown[] }[] = []
  const test = createDependencies()
  test.dependencies.api = new Proxy(test.api, {
    get: (_target, method: string) =>
      async (...args: unknown[]) => {
        calls.push({ method, args })
        return (args[1] as unknown[]).map((_, index) =>
          method.startsWith("delete")
            ? `id-${index}`
            : method.endsWith("CadenceTasks") && !method.includes("bind")
              ? { definition: { id: `ht-${index}`, name: "n" }, warnings: [] }
              : { id: `trg-${index}`, name: "n", enabled: true, bindings: [] },
        )
      },
  })
  const code = await runCli(["node", "hagi", "cadence", ...argv, "--project-id", "p", "--batch", await batchFile(entries)], test.dependencies)
  return { code, calls, test }
}

const document = { name: "Night", wake: { type: "daily" } }

const commands: [argv: string[], method: string, entries: unknown[], sent: unknown[]][] = [
  [["task", "create"], "createCadenceTasks", [document, { name: "b" }], [[document, { name: "b" }]]],
  [["task", "update"], "updateCadenceTasks", [{ id: "ht-a", name: "a" }], [[{ id: "ht-a", body: { id: "ht-a", name: "a" } }]]],
  [["task", "delete"], "deleteCadenceTasks", ["ht-b", { id: "ht-a" }], [["ht-b", "ht-a"]]],
  [["trigger", "create"], "createCadenceTriggers", [document, { name: "b" }], [[document, { name: "b" }]]],
  [["trigger", "update"], "updateCadenceTriggers", [{ id: "trg-a", name: "a" }], [[{ id: "trg-a", body: { id: "trg-a", name: "a" } }]]],
  [["trigger", "delete"], "deleteCadenceTriggers", ["trg-b", "trg-a"], [["trg-b", "trg-a"]]],
  [["trigger", "enable"], "setCadenceTriggersEnabled", ["trg-b", "trg-a"], [["trg-b", "trg-a"], true]],
  [["trigger", "disable"], "setCadenceTriggersEnabled", [{ id: "trg-a" }], [["trg-a"], false]],
  [["trigger", "bind", "--id", "trg-a"], "bindCadenceTasks", [{ taskId: "ht-a" }, { id: "trg-b", taskId: "ht-b", disabled: true }], [[{ id: "trg-a", hagiTaskId: "ht-a" }, { id: "trg-b", hagiTaskId: "ht-b", enabled: false }]]],
  [["trigger", "unbind", "--task-id", "ht-a"], "unbindCadenceTasks", ["trg-a", "trg-b"], [[{ id: "trg-a", hagiTaskId: "ht-a" }, { id: "trg-b", hagiTaskId: "ht-a" }]]],
]

describe("hagi cadence --batch", () => {
  it.each(commands)("%s sends one batch call, in input order, and reads nothing first", async (argv, method, entries, sent) => {
    const { code, calls, test } = await run(argv, entries)

    expect(test.stderr.join("")).toBe("")
    expect(code).toBe(0)
    expect(calls.map((call) => call.method)).toEqual([method])
    expect(calls[0].args).toEqual(["p", ...sent])
  })

  it.each([
    [["trigger", "create"], [document, "x"], "Item 2: must be a JSON object."],
    [["task", "update"], [{ name: "a" }], 'Item 1: "id" is required.'],
    [["trigger", "delete"], [{ id: "a", nope: 1 }], 'Item 1: unknown member "nope"'],
    [["trigger", "bind"], [{ taskId: "ht-a" }], 'Item 1: "id" is required.'],
    [["trigger", "enable"], [], "A batch takes 1 to 1000 items"],
    [["task", "delete"], Array.from({ length: 1001 }, () => "ht-a"), "A batch takes 1 to 1000 items"],
    [["trigger", "enable", "--id", "a"], ["b"], "--id cannot be used with --batch"],
    [["task", "create", "--input", "{}"], [document], "--input cannot be used with --batch"],
  ])("%s refuses a bad batch before any call", async (argv, entries, message) => {
    const { code, calls, test } = await run(argv as string[], entries as unknown[])

    expect(code).not.toBe(0)
    expect(calls).toEqual([])
    expect(test.stderr.join("")).toContain(message as string)
  })
})
