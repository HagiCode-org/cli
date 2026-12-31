import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "hagi-session-batch-"))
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
            ? { sessionId: `s-${index}`, success: false, message: "Not Found", errorStatus: "NotFound" }
            : { sessionId: `s-${index}`, success: true, message: "Done" },
        )
      },
  })
  const code = await runCli(["node", "hagi", ...argv, "--batch", file], test.dependencies)
  return { code, calls, test }
}

const commands: [argv: string[], method: string, entries: unknown[], sent: unknown[]][] = [
  [["chat", "delete"], "deleteSessions", ["b", { sessionId: "a" }], [{ sessionId: "b", deleteFiles: false }, { sessionId: "a", deleteFiles: false }]],
  [["hagitask", "delete", "--delete-files"], "deleteSessions", ["b", { sessionId: "a", deleteFiles: false }], [{ sessionId: "b", deleteFiles: true }, { sessionId: "a", deleteFiles: false }]],
  [["chat", "archive"], "archiveChats", ["b", { sessionId: "a" }], ["b", "a"]],
  [["session", "read"], "markSessionsRead", ["b", "a"], ["b", "a"]],
  [["session", "portrait", "--visibility", "hide"], "setSessionPortraitVisibilities", ["b", { sessionId: "a", visibility: "auto" }], [{ sessionId: "b", visibility: "hide" }, { sessionId: "a", visibility: undefined }]],
  [["chat", "queue", "cancel-pending", "--session-id", "s"], "cancelPendingMessages", [{ index: 0 }, { sessionId: "t", index: 2 }], [{ sessionId: "s", queueIndex: 0 }, { sessionId: "t", queueIndex: 2 }]],
  [["proposal", "queue", "cancel-scheduled", "--session-id", "s"], "cancelScheduledMessages", ["m-2", { sessionId: "t", messageId: "m-1" }], [{ sessionId: "s", scheduledMessageId: "m-2" }, { sessionId: "t", scheduledMessageId: "m-1" }]],
]

describe("hagi session cleanup --batch", () => {
  it.each(commands)("%s sends one batch call, in input order, and reads nothing first", async (argv, method, entries, sent) => {
    const { code, calls, test } = await run(argv, entries)

    expect(test.stderr.join("")).toBe("")
    expect(code).toBe(0)
    expect(calls).toEqual([{ method, args: [sent] }])
  })

  it("prints every result in order and exits non-zero when an entry failed", async () => {
    const { code, test } = await run(["chat", "archive"], ["a", "b", "c"], [1])

    expect(code).not.toBe(0)
    expect(test.stdout.join("")).toBe("Archived 2 of 3.\ns-0\tok\tDone\ns-1\tfailed NotFound\tNot Found\ns-2\tok\tDone\n")
    expect(test.stderr.join("")).toContain("1 of 3 items failed")
  })

  it("prints the results and counts as JSON with --json", async () => {
    const { test } = await run(["session", "read", "--json"], ["a", "b"], [0])

    expect(JSON.parse(test.stdout.join(""))).toMatchObject({ count: 2, succeeded: 1, failed: 1, results: [{ sessionId: "s-0", success: false }, { sessionId: "s-1", success: true }] })
  })

  it.each([
    [["chat", "delete"], ["a", { sessionId: "b", deleteFiles: true }], 'Item 2: unknown member "deleteFiles"'],
    [["chat", "archive"], [{}], 'Item 1: "sessionId" is required.'],
    [["session", "portrait"], ["a"], 'Item 1: "visibility" is required.'],
    [["session", "portrait"], [{ sessionId: "a", visibility: "no" }], 'Item 1: "visibility" must be one of'],
    [["chat", "queue", "cancel-pending"], [{ index: 0 }], 'Item 1: "sessionId" is required.'],
    [["chat", "queue", "cancel-pending", "--session-id", "s"], [{ index: -1 }], 'Item 1: "index" must be a non-negative whole number.'],
    [["chat", "queue", "cancel-pending", "--index", "1"], [{ index: 0 }], "--index cannot be used with --batch"],
    [["chat", "archive", "--session-id", "a"], ["b"], "--session-id cannot be used with --batch"],
    [["session", "read"], [], "A batch takes 1 to 1000 items"],
    [["session", "read"], Array.from({ length: 1001 }, () => "a"), "A batch takes 1 to 1000 items"],
  ])("%s refuses a bad batch before any call", async (argv, entries, message) => {
    const { code, calls, test } = await run(argv as string[], entries as unknown[])

    expect(code).not.toBe(0)
    expect(calls).toEqual([])
    expect(test.stderr.join("")).toContain(message as string)
  })
})
