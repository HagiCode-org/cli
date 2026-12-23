import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

const CLI = ["node", "hagi", "prompts", "index"]

const ALPHA = "---\nname: alpha\nversion: 2.0\n---\n\n# Alpha\n\nBody one.\n"
const BETA = "# Beta\n\nNo frontmatter here.\n"

const INDEX = [
  "# Daily prompt index, kept by hand for the header only.",
  "version: 1",
  "updatedAt: '2026-01-01T00:00:00.000+00:00'",
  "prompts:",
  "  alpha.md:",
  "    title: Alpha",
  "    version: 1",
  "    size: 1",
  "    sha256: 0000",
  "    modifiedAt: '2026-01-01T00:00:00.000+00:00'",
  "  beta.md:",
  "    title: Beta",
  "    size: 0",
  "    sha256: 0000",
  "collections:",
  "- id: daily",
  "  prompts:",
  "  - alpha.md",
  "  - beta.md",
  "",
].join("\n")

describe("prompts index", () => {
  let root: string
  let promptsDir: string
  let indexFile: string

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "hagi-prompts-"))
    promptsDir = path.join(root, ".hagicode", "prompts")
    mkdirSync(promptsDir, { recursive: true })
    indexFile = path.join(promptsDir, "index.yaml")
    writeFileSync(path.join(promptsDir, "alpha.md"), ALPHA, "utf8")
    writeFileSync(path.join(promptsDir, "beta.md"), BETA, "utf8")
    writeFileSync(indexFile, INDEX, "utf8")
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it("rebuilds size, sha256 and version from each file, drops the timestamps and keeps every other line", async () => {
    const { dependencies, stdout } = createDependencies()
    const exitCode = await runCli([...CLI, "--root", root], dependencies)

    expect(exitCode).toBe(0)
    const text = readFileSync(indexFile, "utf8")
    expect(text.startsWith("# Daily prompt index, kept by hand for the header only.\n")).toBe(true)
    expect(text).toContain("collections:\n- id: daily\n  prompts:\n  - alpha.md\n  - beta.md\n")
    expect(text).toContain(`    size: ${Buffer.byteLength(ALPHA)}\n`)
    expect(text).toMatch(/    sha256: [0-9a-f]{64}\n/)
    // alpha.md declares version 2.0 in its frontmatter; the value is kept as written.
    expect(text).toContain("    version: 2.0\n")
    // beta.md has no version, so no version key is invented for it.
    const betaEntry = text.slice(text.indexOf("  beta.md:"), text.indexOf("collections:"))
    expect(betaEntry).not.toContain("version:")
    expect(text).not.toMatch(/updatedAt|modifiedAt/)
    expect(stdout.join("")).toContain("2 entries")
  })

  it("passes --check straight after a rebuild", async () => {
    const rebuild = createDependencies()
    expect(await runCli([...CLI, "--root", root], rebuild.dependencies)).toBe(0)

    const check = createDependencies()
    const exitCode = await runCli([...CLI, "--root", root, "--check"], check.dependencies)
    expect(exitCode).toBe(0)
    expect(check.stdout.join("")).toContain("up to date")
  })

  it("fails --check with exit 30 and names the drifted field when a prompt file changes", async () => {
    expect(await runCli([...CLI, "--root", root], createDependencies().dependencies)).toBe(0)
    writeFileSync(path.join(promptsDir, "alpha.md"), `${ALPHA}\nAn extra line.\n`, "utf8")

    const { dependencies, stdout } = createDependencies()
    const exitCode = await runCli([...CLI, "--root", root, "--check"], dependencies)
    expect(exitCode).toBe(EXIT_CODES.OPERATION_FAILED)
    const output = stdout.join("")
    expect(output).toContain("out of date")
    expect(output).toContain("alpha.md: sha256 is")
    expect(output).toContain("size is")
  })

  it("reports a prompt that the index lists but the disk lacks as a missing file in --check", async () => {
    expect(await runCli([...CLI, "--root", root], createDependencies().dependencies)).toBe(0)
    rmSync(path.join(promptsDir, "beta.md"))

    const { dependencies, stdout } = createDependencies()
    const exitCode = await runCli([...CLI, "--root", root, "--check"], dependencies)
    expect(exitCode).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stdout.join("")).toContain("beta.md: the prompt file is missing")
  })

  it("refuses to rebuild when a listed prompt file is missing, and writes nothing", async () => {
    const before = readFileSync(indexFile, "utf8")
    rmSync(path.join(promptsDir, "beta.md"))

    const { dependencies } = createDependencies()
    const exitCode = await runCli([...CLI, "--root", root], dependencies)
    expect(exitCode).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(readFileSync(indexFile, "utf8")).toBe(before)
  })

  it("changes nothing with --dry-run, and says so", async () => {
    const before = readFileSync(indexFile, "utf8")
    const { dependencies, stdout } = createDependencies()
    const exitCode = await runCli([...CLI, "--root", root, "--dry-run"], dependencies)

    expect(exitCode).toBe(0)
    expect(readFileSync(indexFile, "utf8")).toBe(before)
    expect(stdout.join("")).toContain("Dry run, nothing written.")
  })

  it("leaves the file alone when nothing changed", async () => {
    expect(await runCli([...CLI, "--root", root], createDependencies().dependencies)).toBe(0)
    const afterFirst = readFileSync(indexFile, "utf8")

    const { dependencies, stdout } = createDependencies()
    expect(await runCli([...CLI, "--root", root], dependencies)).toBe(0)
    expect(readFileSync(indexFile, "utf8")).toBe(afterFirst)
    expect(stdout.join("")).toContain("already up to date")
  })

  it("writes a file whose only difference is the old updatedAt line", async () => {
    expect(await runCli([...CLI, "--root", root], createDependencies().dependencies)).toBe(0)
    const clean = readFileSync(indexFile, "utf8")
    writeFileSync(indexFile, clean.replace("version: 1\n", "version: 1\nupdatedAt: '2026-01-01T00:00:00.000+00:00'\n"), "utf8")

    expect(await runCli([...CLI, "--root", root], createDependencies().dependencies)).toBe(0)
    expect(readFileSync(indexFile, "utf8")).toBe(clean)
  })

  it("prints the changes as JSON with --json", async () => {
    const { dependencies, stdout } = createDependencies()
    const exitCode = await runCli([...CLI, "--root", root, "--json", "--dry-run"], dependencies)

    expect(exitCode).toBe(0)
    const payload = JSON.parse(stdout.join(""))
    expect(payload.written).toBe(false)
    expect(payload.dryRun).toBe(true)
    expect(payload.entries).toBe(2)
    expect(payload.changes.map((change: { field: string }) => change.field)).toEqual(expect.arrayContaining(["size", "sha256", "version", "modifiedAt"]))
  })

  it("fails with exit 30 when there is no prompt index", async () => {
    const empty = mkdtempSync(path.join(os.tmpdir(), "hagi-prompts-empty-"))
    try {
      const { dependencies } = createDependencies()
      expect(await runCli([...CLI, "--root", empty], dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    } finally {
      rmSync(empty, { recursive: true, force: true })
    }
  })
})
