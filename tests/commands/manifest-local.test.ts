import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { loadMonoSpecs } from "../../src/runtime/manifest/monospecs"
import { stringifyYamlFile } from "../../src/runtime/manifest/yamlFile"
import { createDependencies } from "./testHelpers"

const fixture = path.join(__dirname, "..", "fixtures", "manifest", "monospecs.yaml")

describe("hagi monospecs (local file commands)", () => {
  let root: string
  let file: string

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "hagi-monospecs-"))
    mkdirSync(path.join(root, ".hagicode"))
    file = path.join(root, ".hagicode", "monospecs.yaml")
    cpSync(fixture, file)
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  async function hagi(...args: string[]) {
    const { dependencies, stdout, stderr, api } = createDependencies()
    const exitCode = await runCli(["node", "hagi", ...args, "--root", root], dependencies)
    return { exitCode, stdout: stdout.join(""), stderr: stderr.join(""), api }
  }

  const read = () => readFileSync(file, "utf8")

  it("prints the file back unchanged when nothing is edited, comments and trailing commented entries included", () => {
    expect(stringifyYamlFile(loadMonoSpecs(root))).toBe(read())
  })

  it("shows the repositories as JSON and never calls the backend", async () => {
    const { exitCode, stdout, api } = await hagi("monospecs", "show", "--json")
    expect(exitCode).toBe(0)
    const summary = JSON.parse(stdout)
    expect(summary.repositories.map((repository: { path: string }) => repository.path)).toEqual(["repos/web", "repos/core", "repos/docs"])
    expect(summary.repositories[0]).toMatchObject({ workflow: "local-hub-source", collapseToMore: false, tags: ["frontend", "react"] })
    expect(summary.findings).toEqual([])
    expect(Object.values(api).every((method) => !("mock" in (method as object)) || (method as { mock: { calls: unknown[] } }).mock.calls.length === 0)).toBe(true)
  })

  it("changes one field and leaves the rest of the file byte for byte", async () => {
    const before = read()
    const { exitCode } = await hagi("monospecs", "set", "repos/core", "--workflow", "local-hub-source-2way", "--collapse-to-more", "true")
    expect(exitCode).toBe(0)
    const after = read()
    expect(after).toContain('repos/core"')
    expect(after.replace(/  metadata:\n    workflow: "local-hub-source-2way"\n/, "").replace(/  ui:\n    collapseToMore: true\n/, "")).toBe(before)
  })

  it("adds repositories in order, with a blank line between entries, and keeps the trailing comments last", async () => {
    const { exitCode } = await hagi("monospecs", "add", "https://github.com/acme/one.git", "https://github.com/acme/two.git", "--tag", "x")
    expect(exitCode).toBe(0)
    const after = read()
    expect(after).toContain('- path: "repos/one"\n  url: "https://github.com/acme/one.git"\n  displayName: "one"\n  tags: [ x ]\n\n- path: "repos/two"')
    expect(after.endsWith('# - path: "repos/later"\n#   url: "https://github.com/acme/later.git"\n#   ui:\n#     collapseToMore: true\n')).toBe(true)
  })

  it("writes the entry shape the neighbours carry: code, icon, workflow, metadata.github and ui", async () => {
    const { exitCode } = await hagi(
      "monospecs", "add", "https://github.com/acme/new.git", "--code", "07", "--icon", ".hagicode/icons/new.avif", "--workflow", "local-hub-source", "--tag", "cli",
      "--github-visibility", "private", "--github-description", "A new repo.", "--github-topic", "cli", "--github-topic", "tools", "--collapse-to-more", "false",
    )
    expect(exitCode).toBe(0)
    expect(read()).toContain(
      '- path: "repos/new"\n  code: "07"\n  url: "https://github.com/acme/new.git"\n  displayName: "new"\n  icon: ".hagicode/icons/new.avif"\n  tags: [ cli ]\n  metadata:\n    workflow: "local-hub-source"\n    github:\n      public: false\n      visibility: "private"\n      description: "A new repo."\n      homepage: ""\n      topics: [ cli, tools ]\n  ui:\n    collapseToMore: false\n',
    )
    expect((await hagi("monospecs", "set", "repos/new", "--github-visibility", "public", "--github-homepage", "https://example.com")).exitCode).toBe(0)
    const github = JSON.parse((await hagi("monospecs", "show", "--json")).stdout)
    expect(github.findings).toEqual([])
    expect(read()).toContain('      public: true\n      visibility: "public"\n      description: "A new repo."\n      homepage: "https://example.com"\n      topics: [ cli, tools ]')
    expect((await hagi("monospecs", "set", "repos/new", "--github-visibility", "secret")).exitCode).toBe(EXIT_CODES.USAGE)
  })

  it("refuses a LAN or mirror URL, an existing path or URL, and a made-up workflow name, and writes nothing", async () => {
    const before = read()
    expect((await hagi("monospecs", "add", "http://192.168.1.5:3000/acme/x.git")).exitCode).toBe(EXIT_CODES.USAGE)
    expect((await hagi("monospecs", "add", "https://github.com/acme/web.git")).exitCode).toBe(EXIT_CODES.OPERATION_FAILED)
    expect((await hagi("monospecs", "add", "https://github.com/acme/other.git", "--path", "repos/web")).exitCode).toBe(EXIT_CODES.OPERATION_FAILED)
    expect((await hagi("monospecs", "add", "https://github.com/acme/y.git", "--workflow", "invented")).exitCode).toBe(EXIT_CODES.USAGE)
    expect((await hagi("monospecs", "add", "https://github.com/acme/z.git", "--path", "../outside")).exitCode).toBe(EXIT_CODES.USAGE)
    expect((await hagi("monospecs", "set", "repos/missing", "--display-name", "x")).exitCode).toBe(EXIT_CODES.USAGE)
    expect(read()).toBe(before)
  })

  it("removes an entry without touching the checkout", async () => {
    mkdirSync(path.join(root, "repos", "docs"), { recursive: true })
    expect((await hagi("monospecs", "remove", "repos/docs")).exitCode).toBe(0)
    expect(read()).not.toContain("repos/docs")
    expect(existsSync(path.join(root, "repos", "docs"))).toBe(true)
  })

  it("moves the listed repositories to the front and keeps the others in order", async () => {
    expect((await hagi("monospecs", "reorder", "repos/docs", "repos/core")).exitCode).toBe(0)
    const { stdout } = await hagi("monospecs", "show", "--json")
    expect(JSON.parse(stdout).repositories.map((repository: { path: string }) => repository.path)).toEqual(["repos/docs", "repos/core", "repos/web"])
    expect(read().startsWith('version: "1.0"\ncommit_when_archive: true\n\n# Workspace mode is disabled.')).toBe(true)
    expect((await hagi("monospecs", "reorder", "repos/nope")).exitCode).toBe(EXIT_CODES.USAGE)
  })

  it("--dry-run validates and shows the result but writes nothing", async () => {
    const before = read()
    const { exitCode, stdout } = await hagi("monospecs", "set", "repos/web", "--display-name", "Changed", "--dry-run")
    expect(exitCode).toBe(0)
    expect(stdout).toContain("Dry run, nothing written.")
    expect(stdout).toContain("Changed")
    expect(read()).toBe(before)
  })

  it("accepts one url on different branches and refuses it twice on the same branch", async () => {
    const entry = (name: string, branch?: string) =>
      `- path: "repos/${name}"\n  url: "https://github.com/acme/docs.git"\n  displayName: "${name}"\n${branch ? `  branch: "${branch}"\n` : ""}`
    writeFileSync(file, `version: "1.0"\nrepositories:\n${entry("docs")}${entry("v1", "v1")}${entry("v2", "v2")}`)
    expect((await hagi("monospecs", "validate")).exitCode).toBe(0)
    expect((await hagi("monospecs", "reorder", "repos/v2")).exitCode).toBe(0)

    writeFileSync(file, `version: "1.0"\nrepositories:\n${entry("a", "v1")}${entry("b", "v1")}`)
    const bad = await hagi("monospecs", "validate")
    expect(bad.exitCode).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(bad.stdout).toContain('already used by repositories[0] on branch "v1"')
  })

  it("validate exits 30 for an invalid file and reports every error; warnings alone pass", async () => {
    writeFileSync(file, 'version: "1.0"\nrepositories:\n- path: "repos/a"\n  url: "https://github.com/acme/a.git"\n- path: "repos/a"\n  url: "https://github.com/acme/b.git"\n- path: "repos/c"\n')
    const bad = await hagi("monospecs", "validate")
    expect(bad.exitCode).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(bad.stdout).toContain("already used")
    expect(bad.stdout).toContain("url is required")

    writeFileSync(file, 'version: "1.0"\nrepositories:\n- path: "repos/a"\n  url: "http://10.0.0.5:3000/acme/a.git"\n')
    const warned = await hagi("monospecs", "validate", "--json")
    expect(warned.exitCode).toBe(0)
    expect(JSON.parse(warned.stdout).findings.map((finding: { level: string }) => finding.level)).toEqual(["warning", "warning"])
  })

  it("init creates the file once and leaves an existing valid file alone", async () => {
    rmSync(file)
    expect((await hagi("monospecs", "init")).exitCode).toBe(0)
    expect(read()).toBe('version: "1.0"\ncommit_when_archive: false\nrepositories: []\n')
    expect((await hagi("monospecs", "add", "https://github.com/acme/first.git")).exitCode).toBe(0)
    expect(read()).toContain('repositories:\n  - path: "repos/first"')
    const before = read()
    expect((await hagi("monospecs", "init")).exitCode).toBe(0)
    expect(read()).toBe(before)
  })

  it("reports a clone URL from monospecs.local.yaml without ever writing it into monospecs.yaml", async () => {
    writeFileSync(path.join(root, ".hagicode", "monospecs.local.yaml"), 'urlPrefixRewrite:\n  from: "https://github.com/"\n  to: "http://mirror.lan:3000/"\nrepositories:\n  - path: "repos/core"\n    url: "http://mirror.lan:3000/own/core.git"\n')
    const before = read()
    const { stdout } = await hagi("monospecs", "show", "--json")
    const repositories = JSON.parse(stdout).repositories
    expect(repositories[0].effectiveUrl).toBe("http://mirror.lan:3000/acme/web.git")
    expect(repositories[1].effectiveUrl).toBe("http://mirror.lan:3000/own/core.git")
    expect(repositories[0].url).toBe("https://github.com/acme/web.git")
    await hagi("monospecs", "set", "repos/web", "--display-name", "Front")
    expect(read()).not.toContain("mirror.lan")
    expect(read()).not.toBe(before)
  })

  it("activity reads Git state of a cloned repository and marks the others as not cloned", async () => {
    const repository = path.join(root, "repos", "web")
    mkdirSync(repository, { recursive: true })
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repository, stdio: "ignore" })
    git("init", "-q")
    git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "first")
    writeFileSync(path.join(repository, "dirty.txt"), "x")
    const { exitCode, stdout } = await hagi("monospecs", "activity", "--json")
    expect(exitCode).toBe(0)
    const [web, core] = JSON.parse(stdout).repositories
    expect(web).toMatchObject({ path: "repos/web", cloned: true, commitsLast30Days: 1, uncommittedFiles: 1 })
    expect(core).toEqual({ path: "repos/core", cloned: false })
  })
})
