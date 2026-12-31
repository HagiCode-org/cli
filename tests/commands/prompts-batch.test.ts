import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "hagi-prompts-batch-"))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

async function run(argv: string[], entries: unknown[]) {
  const file = path.join(directory, "batch.json")
  await writeFile(file, JSON.stringify(entries))
  const calls: { method: string; args: unknown[] }[] = []
  const test = createDependencies()
  test.dependencies.api = new Proxy(test.api, {
    get: (_target, method: string) =>
      async (...args: unknown[]) => {
        calls.push({ method, args })
        return (args[1] as unknown[]).map((_, index) => ({ id: "", name: `n-${index}`, success: index === 0, message: "" }))
      },
  })
  const code = await runCli(["node", "hagi", ...argv, "--batch", file], test.dependencies)
  return { code, calls }
}

describe("project prompt --batch", () => {
  it("saves in one call and exits 30 when an entry failed", async () => {
    const { code, calls } = await run(["project", "prompt", "save", "--project-id", "p"], [{ file: "a.md", body: " x\n" }, { file: "b.md", expectedHash: "h" }])

    expect(code).toBe(30)
    expect(calls).toEqual([
      { method: "saveProjectPrompts", args: ["p", [{ fileName: "a.md", frontMatter: "", body: " x\n" }, { fileName: "b.md", frontMatter: "", body: "", expectedHash: "h" }]] },
    ])
  })

  it("deletes in one call, and calls nothing when an entry lacks its hash", async () => {
    const sent = await run(["project", "prompt", "delete", "--project-id", "p"], [{ file: "a.md", expectedHash: "h" }])
    expect(sent.code).toBe(0)
    expect(sent.calls).toEqual([{ method: "deleteProjectPrompts", args: ["p", [{ fileName: "a.md", expectedHash: "h" }]] }])

    const refused = await run(["project", "prompt", "delete", "--project-id", "p"], [{ file: "a.md" }])
    expect(refused.code).not.toBe(0)
    expect(refused.calls).toEqual([])
  })
})
