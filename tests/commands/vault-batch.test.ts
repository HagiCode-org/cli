import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "hagi-vault-batch-"))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

describe("vault --batch", () => {
  it.each([
    ["create", "createVaults", ["--type", "folder"], [{ name: "n", physicalPath: "/p" }], [{ name: "n", type: "folder", physicalPath: "/p" }]],
    ["update", "updateVaults", [], [{ id: "a", name: "n" }], [{ id: "a", name: "n" }]],
    ["delete", "deleteVaults", [], ["a", { id: "b", deleteLocalFiles: true }], [{ id: "a", deleteLocalFiles: false }, { id: "b", deleteLocalFiles: true }]],
  ])("%s sends one call and reads nothing", async (verb, method, options, entries, sent) => {
    const file = path.join(directory, "batch.json")
    await writeFile(file, JSON.stringify(entries))
    const calls: { method: string; args: unknown[] }[] = []
    const test = createDependencies()
    test.dependencies.api = new Proxy(test.api, {
      get: (_target, name: string) =>
        async (...args: unknown[]) => {
          calls.push({ method: name, args })
          return (args[0] as unknown[]).map(() => ({ id: "i", name: "n", success: true, message: "" }))
        },
    })

    expect(await runCli(["node", "hagi", "vault", verb, ...options, "--batch", file], test.dependencies)).toBe(0)
    expect(calls).toEqual([{ method, args: [sent] }])
  })
})
