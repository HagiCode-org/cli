import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { runCli } from "../../src/main"
import { createBacklogItem, createBacklogMilestone } from "./backlogTestHelpers"
import { createDependencies } from "./testHelpers"

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "hagi-backlog-batch-"))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

async function batchFile(entries: unknown[]): Promise<string> {
  const file = path.join(directory, "batch.jsonl")
  await writeFile(file, entries.map((entry) => JSON.stringify(entry)).join("\n"))
  return file
}

/** Runs one command with every API call recorded; batch methods answer one stored object per entry. */
async function run(argv: string[], entries: unknown[]) {
  const calls: { method: string; args: unknown[] }[] = []
  const test = createDependencies()
  test.dependencies.api = new Proxy(test.api, {
    get: (_target, method: string) =>
      async (...args: unknown[]) => {
        calls.push({ method, args })
        return (args[0] as unknown[]).map((_, index) =>
          method.includes("Milestone")
            ? { succeeded: true, conflict: null, milestone: createBacklogMilestone({ id: `M${index}` }) }
            : { succeeded: true, conflict: null, item: createBacklogItem(`I${index}`) },
        )
      },
  })
  const code = await runCli(["node", "hagi", ...argv, "--batch", await batchFile(entries)], test.dependencies)
  return { code, calls, test }
}

const commands: [argv: string[], method: string, entries: Record<string, unknown>[]][] = [
  [["item", "create", "--type", "task"], "createBacklogItems", [{ title: "a" }, { title: "b", type: "bug", severity: "minor" }]],
  [["item", "update"], "updateBacklogItems", [{ itemId: "i1", title: "x" }, { itemId: "i2", clearDue: true, revision: 3 }]],
  [["item", "rank"], "rankBacklogItems", [{ itemId: "i1", top: true }, { itemId: "i2", before: "i1" }]],
  [["item", "set-status", "--status", "todo"], "setBacklogItemStatuses", [{ itemId: "i1" }, { itemId: "i2", status: "ready" }]],
  [["item", "assign"], "assignBacklogItems", [{ itemId: "i1", to: "human:me" }, { itemId: "i2", clear: true }]],
  [["item", "claim"], "claimBacklogItems", [{ itemId: "i1" }, { itemId: "i2" }]],
  [["item", "close", "--outcome", "done"], "closeBacklogItems", [{ itemId: "i1" }, { itemId: "i2", outcome: "wont-do" }]],
  [["item", "reopen"], "reopenBacklogItems", [{ itemId: "i1" }, { itemId: "i2" }]],
  [["item", "archive"], "archiveBacklogItems", [{ itemId: "i1" }, { itemId: "i2" }]],
  [["item", "unarchive"], "unarchiveBacklogItems", [{ itemId: "i1" }, { itemId: "i2" }]],
  [["item", "link", "--kind", "saga"], "linkBacklogItems", [{ itemId: "i1", id: "s" }, { itemId: "i2", id: "t" }]],
  [["item", "unlink"], "unlinkBacklogItems", [{ itemId: "i1", kind: "saga", id: "s" }]],
  [["milestone", "create", "--priority", "p2"], "createBacklogMilestones", [{ title: "a" }, { title: "b" }]],
  [["milestone", "update"], "updateBacklogMilestones", [{ milestoneId: "m1", goal: "" }]],
  [["milestone", "set-status", "--status", "done"], "setBacklogMilestoneStatuses", [{ milestoneId: "m1" }]],
  [["milestone", "archive"], "archiveBacklogMilestones", [{ milestoneId: "m1" }]],
  [["milestone", "unarchive"], "unarchiveBacklogMilestones", [{ milestoneId: "m1" }]],
]

describe("hagi backlog --batch", () => {
  it.each(commands)("%s sends one batch call and reads nothing first", async (argv, method, entries) => {
    const { code, calls, test } = await run(["backlog", ...argv], entries)

    expect(test.stderr.join("")).toBe("")
    expect(code).toBe(0)
    expect(calls.map((call) => call.method)).toEqual([method])
    expect(calls[0].args[0]).toHaveLength(entries.length)
  })

  it("keeps the input order, fills options in as defaults and leaves revisions to the server", async () => {
    const { calls } = await run(["backlog", "item", "close", "--outcome", "done", "--note", "n"], ["i1", { itemId: "i2", outcome: "wont-do", revision: 4 }])

    expect(calls[0].args[0]).toMatchObject([
      { itemId: "i1", outcome: "done", note: "n", expectedRevision: null, actor: { kind: "human" } },
      { itemId: "i2", outcome: "wont-do", note: "n", expectedRevision: 4 },
    ])
  })

  it.each([
    [["item", "create", "--type", "task"], [{ title: "a" }, { title: " " }], "Item 2: --title is required."],
    [["item", "close", "--outcome", "done"], [{ itemId: "i1", nope: 1 }], 'Item 1: unknown member "nope"'],
    [["item", "archive"], [], "A batch takes 1 to 1000 items"],
    [["item", "archive"], Array.from({ length: 1001 }, () => "i"), "A batch takes 1 to 1000 items"],
    [["item", "archive", "i1"], ["i2"], "not both"],
    [["item", "archive", "--revision", "2"], ["i2"], "--revision cannot be used with --batch"],
  ])("%s refuses a bad batch before any call", async (argv, entries, message) => {
    const { code, calls, test } = await run(["backlog", ...(argv as string[])], entries as unknown[])

    expect(code).not.toBe(0)
    expect(calls).toEqual([])
    expect(test.stderr.join("")).toContain(message as string)
  })
})
