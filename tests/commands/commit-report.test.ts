import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { repositoryPathInProject } from "../../src/commands/commit/execute"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

/** A monospecs project at `project/` with one repository at `project/repos/demo`, and a loose repository outside it. */
let scratch: string
let project: string
let repo: string
let loose: string

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=Seed", "-c", "user.email=seed@example.com", ...args], { cwd, encoding: "utf8" })
}

function makeRepository(directory: string) {
  mkdirSync(path.join(directory, "src", "auth"), { recursive: true })
  writeFileSync(path.join(directory, "src", "auth", "login.ts"), "export const login = 1\n")
  writeFileSync(path.join(directory, "README.md"), "# demo\n")
  git(directory, "init", "-b", "main")
  git(directory, "add", "-A")
  git(directory, "commit", "-m", "feat(core): seed the repository")
  writeFileSync(path.join(directory, "src", "auth", "login.ts"), "export const login = 2\n")
}

/** The README change the docs commit of a plan needs; the login change alone is what the other plans commit. */
function changeReadme(directory: string) {
  writeFileSync(path.join(directory, "README.md"), "# demo changed\n")
}

function plan(commits: unknown[]): string {
  const file = path.join(scratch, `plan-${Math.random().toString(36).slice(2)}.json`)
  writeFileSync(file, JSON.stringify({ commits }))
  return file
}

const loginCommit = {
  files: ["src/auth/login.ts"],
  type: "feat",
  scope: "auth",
  subject: "add login handler",
  description: "Adds the login handler. It lets the client sign in with a token.",
}

const readmeCommit = {
  files: ["README.md"],
  type: "docs",
  scope: "readme",
  subject: "refresh the readme",
  description: "Updates the readme for the new login flow.",
}

beforeEach(() => {
  scratch = mkdtempSync(path.join(tmpdir(), "hagi-commit-report-"))
  project = path.join(scratch, "project")
  repo = path.join(project, "repos", "demo")
  loose = path.join(scratch, "loose")
  mkdirSync(path.join(project, ".hagicode"), { recursive: true })
  writeFileSync(path.join(project, ".hagicode", "monospecs.yaml"), "version: 1\nrepositories: []\n")
  mkdirSync(repo, { recursive: true })
  makeRepository(repo)
  makeRepository(loose)
})

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true })
})

describe("hagi commit reports the commits it makes", () => {
  it("reports the created commit with its repository relative to the project root and its SHA", async () => {
    const { dependencies, api, stderr } = createDependencies({ reportCommit: vi.fn().mockResolvedValue({ repo: "repos/demo", matchedCount: 0 }) })

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([loginCommit])], dependencies)

    expect(code).toBe(0)
    const head = git(repo, "rev-parse", "HEAD").trim()
    expect(api.reportCommit).toHaveBeenCalledTimes(1)
    expect(api.reportCommit).toHaveBeenCalledWith({ repo: "repos/demo", commitSha: head })
    expect(stderr.join("")).not.toContain("commit.report")
  })

  it("reports every commit of a plan in order", async () => {
    changeReadme(repo)
    const { dependencies, api } = createDependencies({ reportCommit: vi.fn().mockResolvedValue({ repo: "repos/demo", matchedCount: 0 }) })

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([loginCommit, readmeCommit])], dependencies)

    expect(code).toBe(0)
    const [first, second] = git(repo, "rev-list", "--reverse", "HEAD", "-n", "2").trim().split("\n")
    expect(api.reportCommit.mock.calls).toEqual([[{ repo: "repos/demo", commitSha: first }], [{ repo: "repos/demo", commitSha: second }]])
  })

  it("keeps the result and the exit code when the report fails, and only warns", async () => {
    const ok = createDependencies({ reportCommit: vi.fn().mockResolvedValue({ repo: "repos/demo", matchedCount: 0 }) })
    const okCode = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([loginCommit])], ok.dependencies)

    changeReadme(repo)
    const failing = createDependencies({ reportCommit: vi.fn().mockRejectedValue(new Error("server unavailable")) })
    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([readmeCommit])], failing.dependencies)

    expect(okCode).toBe(0)
    expect(code).toBe(0)
    expect(failing.api.reportCommit).toHaveBeenCalledTimes(1)
    expect(failing.stderr.join("")).toContain("Warning [commit.report] Could not report commit")
    expect(failing.stderr.join("")).toContain("server unavailable")
    expect(failing.stdout.join("")).toContain("Commits Created") // the human result block is still printed
    expect(git(repo, "log", "-n", "1", "--format=%s").trim()).toBe("docs(readme): refresh the readme")
  })

  it("does not report a commit made outside any project", async () => {
    const { dependencies, api } = createDependencies({ reportCommit: vi.fn() })

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", loose, "--commits", plan([loginCommit])], dependencies)

    expect(code).toBe(0)
    expect(api.reportCommit).not.toHaveBeenCalled()
  })
})

describe("repositoryPathInProject", () => {
  it("names a repository below the project root with forward slashes, and the root itself as dot", () => {
    expect(repositoryPathInProject(repo)).toBe("repos/demo")
    expect(repositoryPathInProject(project)).toBe(".")
  })

  it("returns undefined outside any project", () => {
    expect(repositoryPathInProject(loose)).toBeUndefined()
  })
})
