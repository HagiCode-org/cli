import { mkdtemp, writeFile } from "node:fs/promises"
import { hostname, tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import type { HagiApi } from "../../src/runtime/hagiApi"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createApiError, createDependencies } from "./testHelpers"

const meta = { writer: "cli", correction: false, revision: 0 }
const record = { ts: "2026-12-30T00:00:00Z", project: "mono", task: "publish", key: "post-42", fieldsJson: '{"status":"done"}', meta }
const row = { ts: record.ts, project: "mono", key: "a", fieldsJson: '{"title":"x"}', meta: { ...meta, revision: 2 } }
const state = { ts: record.ts, project: "mono", task: "patrol", revision: 3, stateJson: '{"cursor":7}', meta }

async function run(api: Partial<HagiApi>, args: string[], env: Record<string, string> = { HAGI_PROJECT_ID: "p1" }) {
  const context = createDependencies(api)
  delete context.dependencies.env.HAGI_SESSION_ID
  delete context.dependencies.env.HAGI_PROJECT_ID
  Object.assign(context.dependencies.env, env)
  context.dependencies.now = () => Date.parse("2026-12-30T12:00:00Z")
  const code = await runCli(["node", "hagi", "data", ...args], context.dependencies)
  return { code, api: context.dependencies.api, out: context.stdout.join(""), err: context.stderr.join("") }
}

describe("hagi data", () => {
  it("lists every directory without a project", async () => {
    const list = { vaultId: "hagidata", vaultPath: "/v", projects: [{ directory: "mono", projectName: "Mono", shared: false }], datasets: [{ kind: "ledger", name: "publish", directory: "mono", relativePath: "mono/publish.jsonl", updatedAt: record.ts, sizeBytes: 9 }] }
    const result = await run({ listDataSets: vi.fn().mockResolvedValue(list) }, ["list"])
    expect(result.api.listDataSets).toHaveBeenCalledWith({ shared: false })
    expect(result.out).toContain("mono/publish.jsonl")
  })

  it("appends with fields, writer and machine", async () => {
    const api = { appendDataRecord: vi.fn().mockResolvedValue({ status: "appended", record }) }
    const result = await run(api, ["append", "publish", "--task", "publish", "--key", "post-42", "--data", '{"n":1}', "--field", "status=a=b", "--writer", "cron"])
    expect(result.code).toBe(0)
    expect(api.appendDataRecord).toHaveBeenCalledWith({
      scope: { project: "p1", shared: false },
      name: "publish",
      task: "publish",
      key: "post-42",
      fieldsJson: '{"n":1,"status":"a=b"}',
      correct: false,
      writer: "cron",
      machine: hostname(),
    })
    expect(result.out).toContain("status: appended")

    await run(api, ["append", "publish", "--task", "t", "--key", "k", "--writer", "cron"], { HAGI_PROJECT_ID: "p1", HAGI_SESSION_ID: "s-1" })
    expect(api.appendDataRecord).toHaveBeenLastCalledWith(expect.objectContaining({ writer: "s-1" }))
  })

  it("exits 0 on a duplicate unless --fail-on-duplicate, printing status in both formats", async () => {
    const api = { appendDataRecord: vi.fn().mockResolvedValue({ status: "duplicate", record }) }
    const args = ["append", "publish", "--task", "publish", "--key", "post-42"]
    const plain = await run(api, args)
    expect(plain.code).toBe(0)
    expect(plain.out).toContain("status: duplicate")

    const strict = await run(api, [...args, "--fail-on-duplicate", "--json"])
    expect(strict.code).toBe(EXIT_CODES.DATA_DUPLICATE)
    expect(JSON.parse(strict.out)).toMatchObject({ status: "duplicate", record: { key: "post-42", status: "done" } })
    expect(strict.err).toBe("")
  })

  it("needs a project outside a session, and takes --shared and --vault", async () => {
    const api = { hasDataRecord: vi.fn().mockResolvedValue({ found: true, record }) }
    const missing = await run(api, ["has", "publish", "--key", "k"], {})
    expect(missing.code).toBe(EXIT_CODES.USAGE)
    expect(missing.err).toContain("--project")
    expect(api.hasDataRecord).not.toHaveBeenCalled()

    await run(api, ["has", "publish", "--key", "k", "--shared", "--vault", "v2"], {})
    expect(api.hasDataRecord).toHaveBeenCalledWith({ vaultId: "v2", shared: true }, "publish", "k")
  })

  it("exits 38 on a miss", async () => {
    for (const [api, args] of [
      [{ hasDataRecord: vi.fn().mockResolvedValue({ found: false }) }, ["has", "l", "--key", "k"]],
      [{ getDataState: vi.fn().mockResolvedValue({ found: false }) }, ["state", "get", "patrol"]],
      [{ getDataRow: vi.fn().mockResolvedValue({ found: false }) }, ["table", "get", "t", "--key", "k"]],
    ] as const) {
      const result = await run(api, [...args, "--json"])
      expect(result.code).toBe(EXIT_CODES.DATA_NOT_FOUND)
      expect(JSON.parse(result.out)).toEqual({ found: false })
    }
  })

  it("turns --since into a time and passes filters", async () => {
    const api = {
      countDataRecords: vi.fn().mockResolvedValue({ count: 2, skippedLines: 1 }),
      queryDataRecords: vi.fn().mockResolvedValue({ records: [record], total: 5, skippedLines: 0 }),
    }
    const counted = await run(api, ["count", "publish", "--since", "24h", "--where", "status=done"])
    expect(api.countDataRecords).toHaveBeenCalledWith(expect.objectContaining({ since: "2026-12-29T12:00:00.000Z", where: [{ field: "status", value: "done" }] }))
    expect(counted.out).toBe("2\n")
    expect(counted.err).toContain("Skipped 1")

    const queried = await run(api, ["query", "publish", "--limit", "1", "--all-revisions"])
    expect(api.queryDataRecords).toHaveBeenCalledWith(expect.objectContaining({ limit: 1, offset: 0, allRevisions: true }))
    expect(queried.err).toContain("1 of 5")

    expect((await run(api, ["count", "publish", "--since", "soon"])).code).toBe(EXIT_CODES.USAGE)
  })

  it("reads and writes state, and reports a revision conflict as 29", async () => {
    const api = {
      getDataState: vi.fn().mockResolvedValue({ found: true, state }),
      setDataState: vi.fn().mockResolvedValue(state),
      listDataStateHistory: vi.fn().mockResolvedValue({ items: [state], total: 1 }),
    }
    expect(JSON.parse((await run(api, ["state", "get", "patrol"])).out)).toMatchObject({ revision: 3, state: { cursor: 7 } })

    const set = await run(api, ["state", "set", "patrol", "--data", '{"cursor":7}', "--expect-revision", "0"])
    expect(api.setDataState).toHaveBeenCalledWith(expect.objectContaining({ task: "patrol", stateJson: '{"cursor":7}', expectRevision: 0 }))
    expect(set.out).toContain("revision 3")
    expect((await run(api, ["state", "history", "patrol"])).out).toContain('"revision":3')
    expect((await run(api, ["state", "set", "patrol", "--data", "[]"])).code).toBe(EXIT_CODES.USAGE)

    const conflict = await run({ setDataState: vi.fn().mockRejectedValue(createApiError(409, { error: "Revision is 4." })) }, ["state", "set", "patrol", "--data", "{}", "--expect-revision", "3"])
    expect(conflict.code).toBe(EXIT_CODES.HTTP_CONFLICT)
  })

  it("upserts with --merge, deletes, filters and shows history", async () => {
    const api = {
      upsertDataRow: vi.fn().mockResolvedValue({ created: false, row }),
      deleteDataRow: vi.fn().mockResolvedValue({ deleted: true, row }),
      queryDataRows: vi.fn().mockResolvedValue({ rows: [row], total: 1, skippedLines: 0 }),
      listDataRowHistory: vi.fn().mockResolvedValue({ items: [{ ts: record.ts, op: "delete", key: "a", beforeJson: '{"title":"x"}', meta }], total: 1 }),
    }
    const upsert = await run(api, ["table", "upsert", "articles", "--key", "a", "--data", '{"title":"x"}', "--merge"])
    expect(api.upsertDataRow).toHaveBeenCalledWith(expect.objectContaining({ table: "articles", merge: true, fieldsJson: '{"title":"x"}' }))
    expect(upsert.out).toContain("updated")

    expect((await run(api, ["table", "delete", "articles", "--key", "a"])).out).toBe("deleted\n")
    await run(api, ["table", "query", "articles", "--where", "title=x"])
    expect(api.queryDataRows).toHaveBeenCalledWith(expect.objectContaining({ where: [{ field: "title", value: "x" }] }))
    expect((await run(api, ["table", "history", "articles", "--key", "a"])).out).toContain('"op":"delete"')
  })

  it("keeps the data exit codes unique", () => {
    const codes = Object.values(EXIT_CODES)
    expect(codes.filter((code) => code === 38 || code === 39)).toHaveLength(2)
  })
})

async function batchFile(content: string): Promise<string> {
  const path = join(await mkdtemp(join(tmpdir(), "hagi-batch-")), "items.jsonl")
  await writeFile(path, content)
  return path
}

describe("batches", () => {
  it("appends many records in one call with --task as the default", async () => {
    const api = { appendDataRecords: vi.fn().mockResolvedValue({ items: [{ status: "appended", record }, { status: "duplicate", record }] }) }
    const file = await batchFile('{"key":"a","data":{"n":1}}\n{"key":"b","task":"other","correct":true}\n')
    const result = await run(api, ["append", "publish", "--task", "publish", "--batch", file, "--json", "--fail-on-duplicate"])
    expect(api.appendDataRecords).toHaveBeenCalledTimes(1)
    expect(api.appendDataRecords.mock.calls[0][0].items).toEqual([
      { task: "publish", key: "a", fieldsJson: '{"n":1}', correct: false },
      { task: "other", key: "b", fieldsJson: "{}", correct: true },
    ])
    expect(result.code).toBe(EXIT_CODES.DATA_DUPLICATE)
    expect(JSON.parse(result.out)).toMatchObject({ appended: 1, duplicates: 1 })
  })

  it("refuses a misspelled member and a one-item option next to --batch", async () => {
    const api = { upsertDataRows: vi.fn() }
    expect((await run(api, ["table", "upsert", "t", "--batch", await batchFile('[{"key":"a","fields":{}}]')])).code).toBe(EXIT_CODES.USAGE)
    expect((await run(api, ["table", "upsert", "t", "--key", "a", "--batch", "-"])).code).toBe(EXIT_CODES.USAGE)
    expect(api.upsertDataRows).not.toHaveBeenCalled()
  })

  it("reads a one-line array of keys and exits 38 when one is missing", async () => {
    const api = { getDataRows: vi.fn().mockResolvedValue({ items: [{ found: true, row }, { found: false }] }) }
    const result = await run(api, ["table", "get", "t", "--batch", await batchFile('["a","b"]')])
    expect(api.getDataRows).toHaveBeenCalledWith({ project: "p1", shared: false }, "t", ["a", "b"])
    expect(result.code).toBe(EXIT_CODES.DATA_NOT_FOUND)
  })
})
