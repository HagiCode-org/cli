import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

let directory: string

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "hagi-skills-batch-"))
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

/** Runs one command with every API call recorded; the call answers `failures` as failed entries. */
async function run(argv: string[], entries: unknown[], failures: number[] = []) {
  const file = path.join(directory, "batch.json")
  await writeFile(file, JSON.stringify(entries))
  const calls: { method: string; args: unknown[] }[] = []
  const test = createDependencies()
  test.dependencies.api = new Proxy(test.api, {
    get: (_target, method: string) =>
      async (...args: unknown[]) => {
        calls.push({ method, args })
        return (args[0] as unknown[]).map((_, index) =>
          failures.includes(index)
            ? { id: "", name: `n-${index}`, success: false, message: "Not Found", errorStatus: "NotFound" }
            : { id: `i-${index}`, name: `n-${index}`, success: true, message: "Done" },
        )
      },
  })
  const code = await runCli(["node", "hagi", ...argv, "--batch", file], test.dependencies)
  return { code, calls, test }
}

const hi = new Uint8Array(Buffer.from('{\n  "schemaVersion": 1,\n  "description": "hi"\n}\n'))

const commands: [argv: string[], method: string, entries: unknown[], sent: unknown[]][] = [
  [["skills", "local", "enable"], "setSkillAvailabilities", ["a", { skillName: "b", skillKit: "K" }], [{ slug: "a", enabled: true, skillKit: "" }, { slug: "b", enabled: true, skillKit: "K" }]],
  [["skills", "local", "disable"], "setSkillAvailabilities", ["a"], [{ slug: "a", enabled: false, skillKit: "" }]],
  [["skills", "base", "enable", "--base-id", "x"], "setUserSkillsEnabled", ["a", { baseId: "y", skillSlug: "b" }], [{ baseId: "x", skillSlug: "a", enabled: true }, { baseId: "y", skillSlug: "b", enabled: true }]],
  [["skills", "base", "disable"], "setUserSkillsEnabled", [{ baseId: "y", skillSlug: "b" }], [{ baseId: "y", skillSlug: "b", enabled: false }]],
  [["skills", "base", "add"], "addUserSkillBases", ["/a", { path: "/b", label: "B" }], [{ path: "/a" }, { path: "/b", label: "B" }]],
  [["skills", "base", "remove"], "removeUserSkillBases", ["a", { baseId: "b" }], ["a", "b"]],
  [["skills", "base", "rescan"], "rescanUserSkillBases", ["a"], ["a"]],
  [["skills", "base", "exclude", "--folder", "d"], "setUserSkillBasesExcludedFolders", ["a", { baseId: "b", folder: [] }], [{ baseId: "a", folders: ["d"] }, { baseId: "b", folders: [] }]],
  [["skills", "base", "rules"], "setUserSkillBasesRoutingRules", [{ baseId: "a", rules: [{ kitIds: ["k"] }] }], [{ baseId: "a", rules: [{ kitIds: ["k"], exclusive: false }] }]],
  [["skills", "kit", "create"], "createSkillKits", ["a", { name: "b" }], [{ name: "a" }, { name: "b" }]],
  [["skills", "kit", "rename"], "renameSkillKits", [{ kit: "a", name: "b" }], [{ kit: "a", name: "b" }]],
  [["skills", "kit", "delete", "--yes"], "deleteSkillKits", ["a", { kit: "b", confirmedBoundHeroes: 2 }], [{ kit: "a" }, { kit: "b", confirmedBoundHeroCount: 2 }]],
  [
    ["skills", "kit", "base-skills", "set"],
    "setSkillKitsBaseSkills",
    [{ kit: "a", builtIn: ["s"] }, { kit: "b", clear: true }, { kit: "c", baseSkills: [{ source: "installed", key: "x/y" }] }],
    [
      { kit: "a", mode: "set", baseSkills: [{ source: "builtIn", key: "s", name: "s" }] },
      { kit: "b", mode: "set", baseSkills: [] },
      { kit: "c", mode: "set", baseSkills: [{ source: "installed", key: "x/y", name: "x/y" }] },
    ],
  ],
  [["skills", "kit", "base-skills", "add", "--built-in", "s"], "setSkillKitsBaseSkills", [{ kit: "a" }], [{ kit: "a", mode: "add", baseSkills: [{ source: "builtIn", key: "s", name: "s" }] }]],
  [["skills", "kit", "base-skills", "remove"], "setSkillKitsBaseSkills", [{ kit: "a", installed: ["x/y"] }], [{ kit: "a", mode: "remove", baseSkills: [{ source: "installed", key: "x/y", name: "x/y" }] }]],
  [["skills", "kit", "loads-for-every-hero", "--enable"], "setSkillKitsLoadForEveryHero", ["a", { kit: "b", disable: true }], [{ kit: "a", loadsForEveryHero: true }, { kit: "b", loadsForEveryHero: false }]],
  [["skills", "kit", "files", "set", "--name", "kit.json"], "putSkillKitFiles", [{ kit: "a", description: "hi" }], [{ kit: "a", name: "kit.json", content: hi }]],
  [["skills", "kit", "files", "remove", "--yes"], "deleteSkillKitFiles", [{ kit: "a", name: "README.md" }], [{ kit: "a", name: "README.md" }]],
  [["hero", "skills", "train", "--skill", "s"], "trainHeroesSkills", ["a"], [{ hero: "a", changes: [{ slug: "s", state: "enabled" }], resetAll: false }]],
  [["hero", "skills", "untrain"], "trainHeroesSkills", [{ hero: "a", skill: ["s", "s"] }], [{ hero: "a", changes: [{ slug: "s", state: "disabled" }], resetAll: false }]],
  [
    ["hero", "skills", "reset", "--all", "--yes"],
    "trainHeroesSkills",
    ["a", { hero: "b", skill: ["s"] }],
    [{ hero: "a", changes: [], resetAll: true }, { hero: "b", changes: [{ slug: "s", state: "inherit" }], resetAll: false }],
  ],
]

describe("skill --batch", () => {
  it.each(commands)("%j sends one batch call and nothing else", async (argv, method, entries, sent) => {
    const { code, calls, test } = await run(argv, entries)

    expect(test.stderr.join("")).toBe("")
    expect(code).toBe(0)
    expect(calls).toEqual([{ method, args: [sent] }])
  })

  it("prints every result in order and exits 30 when an entry failed", async () => {
    const { code, test } = await run(["skills", "kit", "create"], ["a", "b", "c"], [1])

    expect(code).toBe(30)
    expect(test.stdout.join("")).toBe("Created 2 of 3.\nn-0\ti-0\tok\tDone\nn-1\t-\tfailed NotFound\tNot Found\nn-2\ti-2\tok\tDone\n")
  })

  it.each([
    [["skills", "kit", "delete"], ["a"]],
    [["skills", "kit", "files", "remove"], [{ kit: "a", name: "README.md" }]],
    [["skills", "kit", "create", "--name", "x"], ["a"]],
    [["skills", "base", "add"], [{ paht: "/a" }]],
    [["hero", "skills", "train"], [{ hero: "a" }]],
  ])("%j refuses before any call", async (argv, entries) => {
    const { code, calls } = await run(argv, entries)

    expect(code).toBe(2)
    expect(calls).toEqual([])
  })
})
