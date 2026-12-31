import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "hagi-community-batch-"))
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
        return (args[0] as unknown[]).map(() => ({ id: "i", success: succeed, message: "m" }))
      },
  })
  const exitCode = await runCli(["node", "hagi", ...command, "--batch", file], test.dependencies)
  return { exitCode, calls }
}

describe("community preset and HagiTask source --batch", () => {
  const byId = ["a", { id: "b" }]

  it.each([
    [["skills", "preset", "enable"], "setCommunityPresetsEnabled", byId, [{ presetId: "a", enabled: true }, { presetId: "b", enabled: true }]],
    [["skills", "preset", "disable"], "setCommunityPresetsEnabled", byId, [{ presetId: "a", enabled: false }, { presetId: "b", enabled: false }]],
    [["skills", "preset", "uninstall"], "uninstallCommunityPresets", byId, ["a", "b"]],
    [["hagitask", "source", "add"], "addHagiTaskSources", [{ path: "/p", name: "n" }, { path: "/q" }], [{ path: "/p", displayName: "n" }, { path: "/q" }]],
    [["hagitask", "source", "enable"], "setHagiTaskSourcesEnabled", byId, [{ sourceId: "a", enabled: true }, { sourceId: "b", enabled: true }]],
    [["hagitask", "source", "disable"], "setHagiTaskSourcesEnabled", byId, [{ sourceId: "a", enabled: false }, { sourceId: "b", enabled: false }]],
    [["hagitask", "source", "remove"], "removeHagiTaskSources", byId, ["a", "b"]],
  ])("%j sends one call and reads nothing", async (command, method, entries, sent) => {
    const { exitCode, calls } = await run(command, entries)

    expect(exitCode).toBe(0)
    expect(calls).toEqual([{ method, args: [sent] }])
  })

  it("exits non-zero when an item failed", async () => {
    const { exitCode, calls } = await run(["hagitask", "source", "remove"], ["a"], false)

    expect(exitCode).not.toBe(0)
    expect(calls).toHaveLength(1)
  })

  it("refuses --id beside --batch and sends nothing", async () => {
    const { exitCode, calls } = await run(["skills", "preset", "uninstall", "--id", "a"], ["b"])

    expect(exitCode).not.toBe(0)
    expect(calls).toEqual([])
  })
})
