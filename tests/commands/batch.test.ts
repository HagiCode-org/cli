import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

async function run(content: string, args: string[] = []) {
  const file = join(await mkdtemp(join(tmpdir(), "hagi-batch-")), "commands.jsonl")
  await writeFile(file, content)
  const list = { vaultId: "hagidata", vaultPath: "/v", projects: [], datasets: [] }
  const listDataSets = vi.fn().mockResolvedValue(list)
  const context = createDependencies({ listDataSets })
  const code = await runCli(["node", "hagi", "batch", file, ...args], context.dependencies)
  return { code, listDataSets, out: context.stdout.join("") }
}

const good = '["data","list","--json"]'
const bad = '["data","list","--nope"]'

describe("hagi batch", () => {
  it("runs every command and reports each one", async () => {
    const result = await run(`${good}\n${bad}\n${good}\n`, ["--json"])
    expect(result.code).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(result.listDataSets).toHaveBeenCalledTimes(2)
    const report = JSON.parse(result.out)
    expect(report).toMatchObject({ failed: 1, notRun: 0 })
    expect(report.results.map((entry: { exitCode: number }) => entry.exitCode)).toEqual([0, EXIT_CODES.USAGE, 0])
  })

  it("stops at the first failure with --stop-on-error and takes a single command line", async () => {
    const stopped = await run(`${bad}\n${good}\n`, ["--stop-on-error"])
    expect(stopped.listDataSets).not.toHaveBeenCalled()
    expect(stopped.out).toContain("0 succeeded, 1 failed, 1 not run.")

    const single = await run('["hagi","data","list"]')
    expect(single.code).toBe(0)
    expect(single.listDataSets).toHaveBeenCalledTimes(1)
  })

  it("checks every line before running any, and refuses a nested batch", async () => {
    const result = await run(`${good}\n["batch","x"]\n`)
    expect(result.code).toBe(EXIT_CODES.USAGE)
    expect(result.listDataSets).not.toHaveBeenCalled()
  })
})
