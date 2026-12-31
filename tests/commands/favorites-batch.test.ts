import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "hagi-favorites-batch-"))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

describe("config favorite --batch", () => {
  it.each([
    ["create", [], [{ catalogId: "c", name: "n", payload: {} }], [{ catalogId: "c", name: "n", payload: {} }]],
    ["update", ["--catalog-id", "c"], [{ id: "a", name: "n" }], [{ id: "a", catalogId: "c", sessionId: undefined, body: { name: "n" } }]],
    ["delete", ["--catalog-id", "c"], ["a", { id: "b", catalogId: "d" }], [{ id: "a", catalogId: "c" }, { id: "b", catalogId: "d" }]],
  ])("%s sends one call", async (verb, options, entries, sent) => {
    const file = path.join(directory, "batch.json")
    await writeFile(file, JSON.stringify(entries))
    const calls: { method: string; args: unknown[] }[] = []
    const test = createDependencies()
    test.dependencies.api = new Proxy(test.api, {
      get: (_target, method: string) =>
        async (...args: unknown[]) => {
          calls.push({ method, args })
          return (args[0] as unknown[]).map(() => ({ id: "i", name: "n", success: true, message: "" }))
        },
    })

    expect(await runCli(["node", "hagi", "config", "favorite", verb, ...options, "--batch", file], test.dependencies)).toBe(0)
    expect(calls).toEqual([{ method: `${verb}Favorites`, args: [sent] }])
  })
})
