import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "hagi-project-batch-"))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

describe("project --batch", () => {
  it.each([
    ["create", "createProjects", [{ name: "n", path: "/p" }], [{ name: "n", path: "/p" }]],
    ["update", "updateProjects", [{ id: "a", clearDescription: true }], [{ id: "a", removeDescription: true }]],
    ["delete", "deleteProjects", ["a", { id: "b" }], ["a", "b"]],
  ])("%s sends one call and reads nothing", async (verb, method, entries, sent) => {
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

    expect(await runCli(["node", "hagi", "project", verb, "--batch", file], test.dependencies)).toBe(0)
    expect(calls).toEqual([{ method, args: [sent] }])
  })
})
