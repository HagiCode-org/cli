import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

let tempDir: string

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "hagi-cli-skill-check-"))
})

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true })
})

async function skillFolder(slug: string, skillMd: string | null, extra: Record<string, Buffer | string> = {}): Promise<string> {
  const folder = join(tempDir, slug)
  await mkdir(folder, { recursive: true })
  if (skillMd !== null) {
    await writeFile(join(folder, "SKILL.md"), skillMd)
  }
  for (const [name, content] of Object.entries(extra)) {
    await writeFile(join(folder, name), content)
  }
  return folder
}

const goodSkill = (name: string) => `---\nname: ${name}\ndescription: "Use when checking things. Triggers - check."\n---\n# Body\n`

async function check(folder: string, json = true) {
  const run = createDependencies()
  const code = await runCli(["node", "hagi", "skills", "check", "--path", folder, ...(json ? ["--json"] : [])], run.dependencies)
  return { code, run, payload: json ? JSON.parse(run.stdout.join("")) : undefined }
}

describe("hagi skills check", () => {
  it("passes a valid skill without calling the backend", async () => {
    const { code, run, payload } = await check(await skillFolder("my-skill", goodSkill("my-skill")))
    expect(code).toBe(0)
    expect(payload.name).toBe("my-skill")
    expect(payload.findings).toEqual([])
    expect(run.api.listSkillKits).not.toHaveBeenCalled()
  })

  it("fails when the name differs from the folder, is not kebab-case, or the description is missing", async () => {
    const mismatch = await check(await skillFolder("folder-name", goodSkill("other-name")))
    expect(mismatch.code).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(JSON.stringify(mismatch.run.stderr)).toContain("is invalid")

    const bad = await check(await skillFolder("Bad_Name", goodSkill("Bad_Name")))
    expect(bad.code).toBe(EXIT_CODES.OPERATION_FAILED)

    const noDescription = await check(await skillFolder("no-desc", "---\nname: no-desc\n---\nBody\n"))
    expect(noDescription.code).toBe(EXIT_CODES.OPERATION_FAILED)
  })

  it("fails for a folder without SKILL.md or without front matter", async () => {
    expect((await check(await skillFolder("empty-one", null))).code).toBe(EXIT_CODES.OPERATION_FAILED)
    expect((await check(await skillFolder("no-front", "# Just a heading\n"))).code).toBe(EXIT_CODES.OPERATION_FAILED)
  })

  it("checks the icon size and that its bytes match the extension", async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
    expect((await check(await skillFolder("with-png", goodSkill("with-png"), { "icon.png": png }))).code).toBe(0)
    expect((await check(await skillFolder("fake-png", goodSkill("fake-png"), { "icon.png": "not a png" }))).code).toBe(EXIT_CODES.OPERATION_FAILED)
    const big = Buffer.concat([png, Buffer.alloc(129 * 1024)])
    expect((await check(await skillFolder("big-png", goodSkill("big-png"), { "icon.png": big }))).code).toBe(EXIT_CODES.OPERATION_FAILED)
  })
})
