import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Readable } from "node:stream"
import { Code, ConnectError } from "@connectrpc/connect"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES, normalizeCliError } from "../../src/runtime/errors"
import { skillKitCall } from "../../src/runtime/hagiApi"
import {
  createApiError,
  createDependencies,
  createLocalSkillInventory,
  createSelfEvolutionAvailabilityResult,
  createSelfEvolutionInventoryItem,
  createSkillKit,
  createEvolutionSettings,
} from "./testHelpers"

let tempDir: string
let restoreStdin: (() => void) | undefined

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "hagi-cli-skill-kit-"))
})

afterEach(async () => {
  restoreStdin?.()
  restoreStdin = undefined
  await rm(tempDir, { recursive: true, force: true })
})

function withStdin(content: string): void {
  const original = Object.getOwnPropertyDescriptor(process, "stdin")
  Object.defineProperty(process, "stdin", { value: Readable.from([content]), configurable: true })
  restoreStdin = () => {
    if (original) {
      Object.defineProperty(process, "stdin", original)
    }
  }
}

describe("hagi skills kit", () => {
  it("lists Skill Kits in human-readable form and JSON", async () => {
    const human = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "list"], human.dependencies)).toBe(0)
    const output = human.stdout.join("")
    expect(output).toContain("Skill Kits (2)")
    expect(output).toContain("default")
    expect(output).toContain("Global Skill Kit")
    expect(output).toContain("Backend Team")

    const json = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "list", "--json"], json.dependencies)).toBe(0)
    const payload = JSON.parse(json.stdout.join(""))
    expect(payload.kits).toHaveLength(2)
    expect(payload.kits[0].id).toBe("default")
    expect(payload.kits[1].name).toBe("Backend Team")
  })

  it("gets a Skill Kit by case-insensitive name, including skipped rule members and rules", async () => {
    const kit = createSkillKit({
      skippedRuleMembers: [{ key: "base-1/hagi", name: "Hagi", conflictingName: "Hagi" }],
    })
    const created = createDependencies({
      listSkillKits: vi.fn().mockResolvedValue([createSkillKit({ id: "default", name: "Global Skill Kit", baseSkills: [] }), kit]),
    })

    expect(await runCli(["node", "hagi", "skills", "kit", "get", "--kit", "backend team"], created.dependencies)).toBe(0)
    const output = created.stdout.join("")
    expect(output).toContain("Backend Team")
    expect(output).toContain("Team Skills/backend")
    expect(output).toContain("Skipped rule members (1)")
    expect(output).toContain("base-1/hagi")
  })

  it("finds a scan Kit by the qualified name its repository reports, and shows the name", async () => {
    const scan = createSkillKit({ id: "scan-b1.aaaaaaaa", name: "pas-global", kind: "scan", readOnly: true, qualifiedName: "newbe:pas-global" })
    const listed = createDependencies({
      listSkillKits: vi.fn().mockResolvedValue([createSkillKit({ id: "default", name: "Global Skill Kit", baseSkills: [] }), scan]),
    })

    expect(await runCli(["node", "hagi", "skills", "kit", "get", "--kit", "NEWBE:Pas-Global"], listed.dependencies)).toBe(0)
    const output = listed.stdout.join("")
    expect(output).toContain("scan-b1.aaaaaaaa")
    expect(output).toContain("qualifiedName")
    expect(output).toContain("newbe:pas-global")

    expect(await runCli(["node", "hagi", "skills", "kit", "list"], listed.dependencies)).toBe(0)
    expect(listed.stdout.join("")).toContain("Qualified name")
  })

  it("returns exit 24 for an unknown Skill Kit name and exit 2 for a blank reference", async () => {
    const missing = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "get", "--kit", "missing"], missing.dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
    expect(missing.stderr.join("")).toContain('No Skill Kit matches "missing"')

    const blank = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "get", "--kit", "   "], blank.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(blank.api.listSkillKits).not.toHaveBeenCalled()
  })

  it("creates and renames a custom Skill Kit", async () => {
    const created = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "create", "--name", "  Security  ", "--json"], created.dependencies)).toBe(0)
    expect(created.api.createSkillKit).toHaveBeenCalledWith("Security")
    expect(JSON.parse(created.stdout.join("")).kit.name).toBe("Security")

    const renamed = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "rename", "--kit", "Backend Team", "--name", "Platform", "--json"], renamed.dependencies)).toBe(0)
    expect(renamed.api.renameSkillKit).toHaveBeenCalledWith("kit-1", "Platform")
    expect(JSON.parse(renamed.stdout.join("")).kit.name).toBe("Platform")
  })

  describe("kit files", () => {
    const scanKit = () =>
      createSkillKit({ id: "scan-base1", name: "Team Skills", kind: "scan", description: "Our skills", files: [{ name: "kit.json", sizeBytes: "40" }], baseSkills: [] })
    const withScanKit = (overrides = {}) =>
      createDependencies({
        listSkillKits: vi.fn().mockResolvedValue([createSkillKit({ id: "default", name: "Global Skill Kit", baseSkills: [] }), scanKit()]),
        ...overrides,
      })
    const avif = () => Uint8Array.from([0, 0, 0, 28, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0, 0, 0, 0])

    it("lists the kit files and the description of a scan Kit", async () => {
      const run = withScanKit()
      expect(await runCli(["node", "hagi", "skills", "kit", "files", "list", "--kit", "scan-base1"], run.dependencies)).toBe(0)
      const output = run.stdout.join("")
      expect(output).toContain("Description: Our skills")
      expect(output).toContain("Kit files (1)")
      expect(output).toContain("kit.json")
    })

    it("refuses a Kit that is not a scan Kit", async () => {
      const run = createDependencies()
      expect(await runCli(["node", "hagi", "skills", "kit", "files", "list", "--kit", "Backend Team"], run.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(run.stderr.join("")).toContain("not a scan Kit")
    })

    it("writes kit.json from --description with the schema version", async () => {
      const run = withScanKit()
      expect(await runCli(["node", "hagi", "skills", "kit", "files", "set", "--kit", "scan-base1", "--name", "kit.json", "--description", " Our skills ", "--json"], run.dependencies)).toBe(0)
      const [kitId, name, content] = run.api.putSkillKitFile.mock.calls[0]
      expect(kitId).toBe("scan-base1")
      expect(name).toBe("kit.json")
      expect(JSON.parse(new TextDecoder().decode(content))).toEqual({ schemaVersion: 1, description: "Our skills" })
    })

    it("writes icon.avif from a file and refuses a file that is not AVIF or is too large", async () => {
      const good = join(tempDir, "icon.avif")
      await writeFile(good, avif())
      const run = withScanKit()
      expect(await runCli(["node", "hagi", "skills", "kit", "files", "set", "--kit", "scan-base1", "--name", "icon.avif", "--file", good], run.dependencies)).toBe(0)
      expect(run.api.putSkillKitFile).toHaveBeenCalledTimes(1)

      const bad = join(tempDir, "bad.avif")
      await writeFile(bad, "not an image at all")
      const notAvif = withScanKit()
      expect(await runCli(["node", "hagi", "skills", "kit", "files", "set", "--kit", "scan-base1", "--name", "icon.avif", "--file", bad], notAvif.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(notAvif.stderr.join("")).toContain("valid AVIF")
      expect(notAvif.api.putSkillKitFile).not.toHaveBeenCalled()

      const big = join(tempDir, "big.avif")
      await writeFile(big, Buffer.concat([Buffer.from(avif()), Buffer.alloc(31 * 1024)]))
      const tooBig = withScanKit()
      expect(await runCli(["node", "hagi", "skills", "kit", "files", "set", "--kit", "scan-base1", "--name", "icon.avif", "--file", big], tooBig.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(tooBig.stderr.join("")).toContain("limit is 30720 bytes")
    })

    it("refuses an unknown file name, a missing source and a --description for another file", async () => {
      for (const args of [
        ["--name", "other.txt", "--description", "x"],
        ["--name", "kit.json"],
        ["--name", "README.md", "--description", "x"],
      ]) {
        const run = withScanKit()
        expect(await runCli(["node", "hagi", "skills", "kit", "files", "set", "--kit", "scan-base1", ...args], run.dependencies)).toBe(EXIT_CODES.USAGE)
        expect(run.api.putSkillKitFile).not.toHaveBeenCalled()
      }
    })

    it("refuses a kit.json whose description is over 500 characters", async () => {
      const run = withScanKit()
      expect(await runCli(["node", "hagi", "skills", "kit", "files", "set", "--kit", "scan-base1", "--name", "kit.json", "--description", "x".repeat(501)], run.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(run.api.putSkillKitFile).not.toHaveBeenCalled()
    })

    it("reads a text file to stdout, saves icon.avif only with --out, and deletes only with --yes", async () => {
      const read = withScanKit()
      expect(await runCli(["node", "hagi", "skills", "kit", "files", "get", "--kit", "scan-base1", "--name", "README.md"], read.dependencies)).toBe(0)
      expect(read.stdout.join("")).toContain("# Team Skills")

      const icon = withScanKit()
      expect(await runCli(["node", "hagi", "skills", "kit", "files", "get", "--kit", "scan-base1", "--name", "icon.avif"], icon.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(icon.api.getSkillKitFile).not.toHaveBeenCalled()

      const refused = withScanKit()
      expect(await runCli(["node", "hagi", "skills", "kit", "files", "remove", "--kit", "scan-base1", "--name", "README.md"], refused.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(refused.api.deleteSkillKitFile).not.toHaveBeenCalled()

      const removed = withScanKit()
      expect(await runCli(["node", "hagi", "skills", "kit", "files", "remove", "--kit", "scan-base1", "--name", "README.md", "--yes"], removed.dependencies)).toBe(0)
      expect(removed.api.deleteSkillKitFile).toHaveBeenCalledWith("scan-base1", "README.md")
    })
  })

  it("refuses create or rename with a blank --name before any API call", async () => {
    const created = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "create", "--name", "   "], created.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(created.api.createSkillKit).not.toHaveBeenCalled()

    expect(await runCli(["node", "hagi", "skills", "kit", "rename", "--kit", "kit-1", "--name", " "], created.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(created.api.renameSkillKit).not.toHaveBeenCalled()
  })

  it("requires --yes to delete a Skill Kit and forwards --confirmed-bound-heroes", async () => {
    const unconfirmed = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "delete", "--kit", "Backend Team"], unconfirmed.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(unconfirmed.stderr.join("")).toContain("Refusing to delete Skill Kit Backend Team (kit-1) without --yes.")
    expect(unconfirmed.api.deleteSkillKit).not.toHaveBeenCalled()

    const badCount = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "delete", "--kit", "kit-1", "--confirmed-bound-heroes", "-1", "--yes"], badCount.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(badCount.api.listSkillKits).not.toHaveBeenCalled()

    const deleted = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "delete", "--kit", "Backend Team", "--confirmed-bound-heroes", "2", "--yes", "--json"], deleted.dependencies)).toBe(0)
    expect(deleted.api.deleteSkillKit).toHaveBeenCalledWith("kit-1", 2)
    expect(JSON.parse(deleted.stdout.join(""))).toEqual({ deleted: { id: "kit-1", name: "Backend Team" } })
  })

  it("surfaces backend ConfirmationRequired refusal on delete", async () => {
    const created = createDependencies({
      deleteSkillKit: vi.fn().mockRejectedValue(
        createApiError(409, {
          error: "2 Heroes use this Skill Kit. They will use the Global Skill Kit after the deletion; confirm with 2.",
          code: "PCode.SkillKit.ConfirmationRequired",
          boundHeroCount: 2,
        }),
      ),
    })

    expect(await runCli(["node", "hagi", "skills", "kit", "delete", "--kit", "kit-1", "--yes"], created.dependencies)).toBe(EXIT_CODES.HTTP_CONFLICT)
    expect(created.stderr.join("")).toContain("confirm with 2")
  })
})

describe("hagi skills kit base-skills", () => {
  it("lists base skills in JSON", async () => {
    const created = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "base-skills", "list", "--kit", "kit-1", "--json"], created.dependencies)).toBe(0)
    const payload = JSON.parse(created.stdout.join(""))
    expect(payload.kitId).toBe("kit-1")
    expect(payload.baseSkills).toHaveLength(2)
  })

  it("replaces manual base skills with flags or --clear", async () => {
    const created = createDependencies()
    expect(
      await runCli(
        [
          "node",
          "hagi",
          "skills",
          "kit",
          "base-skills",
          "set",
          "--kit",
          "Backend Team",
          "--built-in",
          "hagi",
          "--installed",
          "base-1/review",
          "--exclusive-installed",
          "base-1/secret",
          "--json",
        ],
        created.dependencies,
      ),
    ).toBe(0)

    expect(created.api.setSkillKitBaseSkills).toHaveBeenCalledWith("kit-1", [
      { source: "builtIn", key: "hagi", name: "hagi" },
      { source: "installed", key: "base-1/review", name: "base-1/review" },
      { source: "installed", key: "base-1/secret", name: "base-1/secret", exclusive: true },
    ])

    const cleared = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "base-skills", "set", "--kit", "kit-1", "--clear"], cleared.dependencies)).toBe(0)
    expect(cleared.api.setSkillKitBaseSkills).toHaveBeenCalledWith("kit-1", [])
  })

  it("loads base skills from --input file and --input - (stdin)", async () => {
    const inputPath = join(tempDir, "base-skills.json")
    await writeFile(inputPath, JSON.stringify({ baseSkills: [{ source: "builtIn", key: "humanizer", name: "Humanizer" }] }), "utf8")

    const fileRun = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "base-skills", "set", "--kit", "kit-1", "--input", inputPath], fileRun.dependencies)).toBe(0)
    expect(fileRun.api.setSkillKitBaseSkills).toHaveBeenCalledWith("kit-1", [{ source: "builtIn", key: "humanizer", name: "Humanizer" }])

    withStdin(JSON.stringify([{ source: "installed", key: "base-1/a", exclusive: true }]))
    const stdinRun = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "base-skills", "set", "--kit", "kit-1", "--input", "-"], stdinRun.dependencies)).toBe(0)
    expect(stdinRun.api.setSkillKitBaseSkills).toHaveBeenCalledWith("kit-1", [{ source: "installed", key: "base-1/a", name: "base-1/a", exclusive: true }])
  })

  it("validates conflicting flags and invalid --input JSON locally", async () => {
    const created = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "base-skills", "set", "--kit", "kit-1"], created.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "skills", "kit", "base-skills", "set", "--kit", "kit-1", "--clear", "--built-in", "hagi"], created.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "skills", "kit", "base-skills", "set", "--kit", "kit-1", "--input", "x.json", "--built-in", "hagi"], created.dependencies)).toBe(
      EXIT_CODES.USAGE,
    )

    const badJsonPath = join(tempDir, "bad.json")
    await writeFile(badJsonPath, JSON.stringify([{ source: "builtIn", key: "hagi", exclusive: true }]), "utf8")
    expect(await runCli(["node", "hagi", "skills", "kit", "base-skills", "set", "--kit", "kit-1", "--input", badJsonPath], created.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(created.api.setSkillKitBaseSkills).not.toHaveBeenCalled()
  })

  it("adds manual base skills while keeping existing manual members and skipping rule-only members", async () => {
    const created = createDependencies()
    expect(
      await runCli(
        ["node", "hagi", "skills", "kit", "base-skills", "add", "--kit", "Backend Team", "--exclusive-installed", "base-1/deploy"],
        created.dependencies,
      ),
    ).toBe(0)

    expect(created.api.setSkillKitBaseSkills).toHaveBeenCalledWith("kit-1", [
      { source: "builtIn", key: "hagi", name: "Hagi" },
      { source: "installed", key: "base-1/deploy", name: "base-1/deploy", exclusive: true },
    ])
  })

  it("removes manual base skills and reports missing removals without calling set", async () => {
    const created = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "base-skills", "remove", "--kit", "kit-1", "--built-in", "hagi"], created.dependencies)).toBe(0)
    expect(created.api.setSkillKitBaseSkills).toHaveBeenCalledWith("kit-1", [])

    const missing = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "base-skills", "remove", "--kit", "kit-1", "--built-in", "nope"], missing.dependencies)).toBe(
      EXIT_CODES.HTTP_NOT_FOUND,
    )
    expect(missing.api.setSkillKitBaseSkills).not.toHaveBeenCalled()

    const defaultKit = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "base-skills", "add", "--kit", "default", "--built-in", "hagi"], defaultKit.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(defaultKit.api.setSkillKitBaseSkills).not.toHaveBeenCalled()
  })
})

describe("hagi skills kit skills", () => {
  it("lists the Global Skill Kit skills when no --kit is given", async () => {
    const run = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "skills"], run.dependencies)).toBe(0)
    expect(run.api.listSkillKitSkills).toHaveBeenCalledWith([])
    const output = run.stdout.join("")
    expect(output).toContain("Global Skill Kit (default): 2 skills")
    expect(output).toContain("builtIn:hagi")
    expect(output).toContain("installed (Team Skills)")
  })

  it("resolves names, keeps request order, drops repeats and emits JSON", async () => {
    const run = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "skills", "--kit", "Backend Team", "--kit", "default", "--kit", "kit-1", "--json"], run.dependencies)).toBe(0)
    expect(run.api.listSkillKitSkills).toHaveBeenCalledWith(["kit-1", "default"])
    const payload = JSON.parse(run.stdout.join(""))
    expect(payload.kits.map((section: { kitId: string }) => section.kitId)).toEqual(["kit-1", "default"])
    expect(payload.kits[0].rows[0].memberKey).toBe("builtIn:hagi")
  })

  it("refuses a blank --kit and an unknown kit before listing", async () => {
    const run = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "skills", "--kit", "  "], run.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "skills", "kit", "skills", "--kit", "No Such Kit"], run.dependencies)).not.toBe(0)
    expect(run.api.listSkillKitSkills).not.toHaveBeenCalled()
  })
})

describe("hagi skills kit evolution", () => {
  it("reads the single set of evolution settings", async () => {
    const read = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "evolution", "get", "--json"], read.dependencies)).toBe(0)
    expect(read.api.getEvolutionSettings).toHaveBeenCalledTimes(1)
    expect(JSON.parse(read.stdout.join(""))).toEqual({
      kit: { id: "default", name: "Global Skill Kit" },
      mode: "Global",
      effective: { windowDays: 7, maxSessions: 50, dryRun: false },
    })

    const human = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "evolution", "get", "--kit", "default"], human.dependencies)).toBe(0)
    expect(human.stdout.join("")).toContain("windowDays")
  })

  it("refuses a custom kit because per-kit overrides were retired", async () => {
    const run = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "evolution", "get", "--kit", "Backend Team"], run.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "skills", "kit", "evolution", "set", "--kit", "kit-1", "--window-days", "30"], run.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(run.api.getEvolutionSettings).not.toHaveBeenCalled()
    expect(run.api.setEvolutionSettings).not.toHaveBeenCalled()
  })

  it("merges changed evolution settings and validates ranges locally", async () => {
    const created = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "evolution", "set", "--window-days", "30", "--dry-run", "--json"], created.dependencies)).toBe(0)
    expect(created.api.setEvolutionSettings).toHaveBeenCalledWith({ windowDays: 30, maxSessions: 50, dryRun: true })
    expect(JSON.parse(created.stdout.join("")).effective).toEqual({ windowDays: 30, maxSessions: 50, dryRun: true })

    const noDryRun = createDependencies({
      getEvolutionSettings: vi.fn().mockResolvedValue(createEvolutionSettings({ dryRun: true })),
    })
    expect(await runCli(["node", "hagi", "skills", "kit", "evolution", "set", "--no-dry-run"], noDryRun.dependencies)).toBe(0)
    expect(noDryRun.api.setEvolutionSettings).toHaveBeenCalledWith({ windowDays: 7, maxSessions: 50, dryRun: false })

    const invalid = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "evolution", "set"], invalid.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "skills", "kit", "evolution", "set", "--window-days", "91"], invalid.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "skills", "kit", "evolution", "set", "--max-sessions", "0"], invalid.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(invalid.api.setEvolutionSettings).not.toHaveBeenCalled()
  })

  it("no longer has a reset command", async () => {
    const run = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "kit", "evolution", "reset", "--kit", "Backend Team"], run.dependencies)).not.toBe(0)
  })
})

describe("hagi skills local --skill-kit", () => {
  it("scopes list and enable/disable to a custom Skill Kit when --skill-kit is passed", async () => {
    const kitRow = { ...createSelfEvolutionInventoryItem({ name: "kit-evolved" }), skillKitId: "kit-1", scopeKind: "skill-kit" }
    const base = createLocalSkillInventory()
    const listRun = createDependencies({
      listLocalSkills: vi.fn().mockResolvedValue({ ...base, items: [...base.items, kitRow] }),
    })

    expect(await runCli(["node", "hagi", "skills", "local", "list", "--skill-kit", "Backend Team"], listRun.dependencies)).toBe(0)
    expect(listRun.api.listLocalSkills).toHaveBeenCalledWith({ skillKitId: "kit-1" })
    expect(listRun.stdout.join("")).toContain("self-evolution (kit: kit-1)")

    const toggleRun = createDependencies({
      setSelfEvolutionSkillAvailability: vi.fn().mockResolvedValue(createSelfEvolutionAvailabilityResult("kit-evolved", false)),
    })
    expect(await runCli(["node", "hagi", "skills", "local", "disable", "--skill-name", "kit-evolved", "--skill-kit", "kit-1"], toggleRun.dependencies)).toBe(0)
    expect(toggleRun.api.setSelfEvolutionSkillAvailability).toHaveBeenCalledExactlyOnceWith({
      slug: "kit-evolved",
      enabled: false,
      skillKitId: "kit-1",
    })
    expect(toggleRun.api.setBuiltInSkillAvailability).not.toHaveBeenCalled()
  })

  it("rejects a blank --skill-kit before any API call", async () => {
    const created = createDependencies()
    expect(await runCli(["node", "hagi", "skills", "local", "list", "--skill-kit", "  "], created.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(created.api.listLocalSkills).not.toHaveBeenCalled()
  })
})

describe("skillKitCall", () => {
  it("turns UNIMPLEMENTED into an upgrade message with exit code 30", async () => {
    const failure = skillKitCall(() => Promise.reject(new ConnectError("unknown method", Code.Unimplemented)))
    await expect(failure).rejects.toThrow("The backend is too old for Skill Kit management")
    try {
      await failure
    } catch (error) {
      expect(normalizeCliError(error).exitCode).toBe(EXIT_CODES.OPERATION_FAILED)
    }
  })
})
