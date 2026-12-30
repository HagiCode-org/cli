import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

const TRAILER = "Co-Authored-By: Hagicode <noreply@hagicode.com>\nSigned-off-by: Alice Dev <alice@example.com>"

let scratch: string
let repo: string

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=Seed", "-c", "user.email=seed@example.com", ...args], { cwd, encoding: "utf8" })
}

function write(file: string, content: string) {
  const absolute = path.join(repo, file)
  mkdirSync(path.dirname(absolute), { recursive: true })
  writeFileSync(absolute, content)
}

function plan(commits: unknown): string {
  const file = path.join(scratch, `plan-${Math.random().toString(36).slice(2)}.json`)
  writeFileSync(file, JSON.stringify({ commits }))
  return file
}

const commit = (overrides: Record<string, unknown> = {}) => ({
  files: ["src/auth/login.ts"],
  type: "feat",
  scope: "auth",
  subject: "add login handler",
  description: "Adds the login handler. It lets the client sign in with a token.",
  ...overrides,
})

beforeEach(() => {
  scratch = mkdtempSync(path.join(tmpdir(), "hagi-commit-"))
  repo = path.join(scratch, "repo")
  mkdirSync(repo)
  git(repo, "init", "-b", "main")
  write("src/auth/login.ts", "export const login = 1\n")
  write("README.md", "# demo\n")
  git(repo, "add", "-A")
  git(repo, "commit", "-m", "feat(core): seed the repository")
  git(repo, "commit", "--allow-empty", "-m", "chore: second seed")
})

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true })
})

describe("hagi commit plan", () => {
  it("reads the changes, groups them by path rules and detects the commit style, without a backend call", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    write("src/auth/login.test.ts", "import './login'\n")
    write("pnpm-lock.yaml", "lockfileVersion: 9\n")
    write("docs/guide.md", "# guide\n")
    const { dependencies, api, stdout } = createDependencies()

    expect(await runCli(["node", "hagi", "commit", "plan", "--repository-path", repo, "--json"], dependencies)).toBe(0)

    const snapshot = JSON.parse(stdout.join(""))
    expect(snapshot.branch).toBe("main")
    expect(snapshot.files.map((file: { path: string }) => file.path)).toEqual(["docs/guide.md", "pnpm-lock.yaml", "src/auth/login.test.ts", "src/auth/login.ts"])
    const lock = snapshot.files.find((file: { path: string }) => file.path === "pnpm-lock.yaml")
    expect(lock.diff).toBeNull()
    expect(lock.kind).toBe("lockfile")
    const login = snapshot.files.find((file: { path: string }) => file.path === "src/auth/login.ts")
    expect(login.diff).toContain("+export const login = 2")
    const grouped = snapshot.groups.find((group: { files: string[] }) => group.files.includes("src/auth/login.ts"))
    expect(grouped.files).toContain("src/auth/login.test.ts")
    expect(snapshot.style).toEqual({ conventional: true, scoped: true, language: "en" })
    expect(snapshot.recentSubjects[0]).toBe("chore: second seed")
    expect(api.resolveCommitIdentity).not.toHaveBeenCalled()
  })

  it("keeps the diff text inside --max-diff-bytes", async () => {
    write("src/a.ts", `${"line\n".repeat(2000)}`)
    const { dependencies, stdout } = createDependencies()

    await runCli(["node", "hagi", "commit", "plan", "--repository-path", repo, "--max-diff-bytes", "1000", "--json"], dependencies)

    const snapshot = JSON.parse(stdout.join(""))
    expect(snapshot.diffBudget.usedBytes).toBeLessThanOrEqual(1000)
    expect(snapshot.files[0].diffTruncated).toBe(true)
  })

  it("rejects a path that is not a Git working tree", async () => {
    const { dependencies, stderr } = createDependencies()
    const code = await runCli(["node", "hagi", "commit", "plan", "--repository-path", scratch], dependencies)
    expect(code).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("not inside a Git working tree")
  })
})

describe("hagi commit apply", () => {
  it("makes one commit per group with the server identity and trailer, and prints the result block without hashes", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    write("docs/guide.md", "# guide\n")
    const { dependencies, api, stdout } = createDependencies()
    const file = plan([commit(), commit({ files: ["docs/guide.md"], type: "docs", scope: undefined, subject: "add the guide", description: "Adds a short guide. It explains the login flow." })])

    expect(await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", file], dependencies)).toBe(0)

    const out = stdout.join("")
    expect(out).toContain("## Commits Created")
    expect(out).toContain("**Commits:** 2")
    expect(out).toContain("1. feat(auth): add login handler")
    expect(out).toContain("2. docs: add the guide")
    expect(out).not.toMatch(/\b[0-9a-f]{40}\b/)
    expect(api.resolveCommitIdentity).toHaveBeenCalledWith(expect.stringContaining("repo"))

    const log = git(repo, "log", "-n", "2", "--format=%an|%ae|%cn|%ce|%s%n%b%x1e")
    expect(log).toContain("Alice Dev|alice@example.com|Alice Dev|alice@example.com|docs: add the guide")
    const body = git(repo, "log", "-n", "1", "--format=%B")
    expect(body.trimEnd().endsWith(TRAILER)).toBe(true)
    expect(git(repo, "status", "--porcelain")).toBe("")
  })

  it("prints the commits with hashes under --json", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies, stdout } = createDependencies()

    await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--json"], dependencies)

    const result = JSON.parse(stdout.join(""))
    expect(result.status).toBe("created")
    expect(result.commits[0].hash).toMatch(/^[0-9a-f]{40}$/)
  })

  it("does not sweep unrelated staged files into a commit", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    write("other.txt", "keep out\n")
    git(repo, "add", "other.txt")
    const { dependencies } = createDependencies()

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--allow-partial"], dependencies)

    expect(code).toBe(0)
    expect(git(repo, "show", "--name-only", "--format=", "HEAD").trim()).toBe("src/auth/login.ts")
    expect(git(repo, "status", "--porcelain").trim()).toBe("A  other.txt")
  })

  it("commits a staged deletion together with an unstaged edit", async () => {
    git(repo, "rm", "README.md")
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies, stdout } = createDependencies()
    const file = plan([commit({ files: ["README.md", "src/auth/login.ts"] })])

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", file, "--json"], dependencies)

    expect(code, stdout.join("")).toBe(0)
    expect(git(repo, "show", "--name-status", "--format=", "HEAD").trim()).toBe("D\tREADME.md\nM\tsrc/auth/login.ts")
    expect(git(repo, "status", "--porcelain")).toBe("")
  })

  it("commits a group containing only a staged deletion without staging other files", async () => {
    git(repo, "rm", "README.md")
    write("src/auth/login.ts", "export const login = 2\n")
    write("other.txt", "keep staged\n")
    git(repo, "add", "other.txt")
    const { dependencies, stdout } = createDependencies()
    const file = plan([commit({ files: ["README.md"] })])

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", file, "--allow-partial", "--json"], dependencies)

    expect(code, stdout.join("")).toBe(0)
    expect(git(repo, "show", "--name-status", "--format=", "HEAD").trim()).toBe("D\tREADME.md")
    expect(git(repo, "status", "--porcelain")).toBe("A  other.txt\n M src/auth/login.ts\n")
  })

  it("commits both paths of a staged rename", async () => {
    git(repo, "mv", "README.md", "GUIDE.md")
    const { dependencies, stdout } = createDependencies()
    const file = plan([commit({ files: ["GUIDE.md"] })])

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", file, "--json"], dependencies)

    expect(code, stdout.join("")).toBe(0)
    expect(git(repo, "show", "--name-status", "--format=", "--find-renames", "HEAD").trim()).toBe("R100\tREADME.md\tGUIDE.md")
    expect(git(repo, "status", "--porcelain")).toBe("")
  })

  it("reports Commits Incomplete and exits 30 when changed files are not in the plan", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    write("left.txt", "left\n")
    const { dependencies, stdout, stderr } = createDependencies()

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()])], dependencies)

    expect(code).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stdout.join("")).toContain("## Commits Incomplete")
    expect(stdout.join("")).toContain("**Uncommitted:** left.txt")
    expect(stderr.join("")).toBe("")
  })

  it("lists every problem of the plan and changes nothing", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const before = git(repo, "rev-parse", "HEAD")
    const { dependencies, stderr } = createDependencies()
    const bad = plan([
      commit({
        files: ["src/auth/login.ts", "missing.ts"],
        type: "feature",
        subject: "adds a login handler that is far too long to fit in the header limit of the project.",
        description: "x".repeat(141),
      }),
      commit({ files: ["src/auth/login.ts"] }),
    ])

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", bad], dependencies)

    expect(code).toBe(EXIT_CODES.USAGE)
    const message = stderr.join("")
    expect(message).toContain("missing.ts is not an uncommitted change")
    expect(message).toContain("commits[0].type must be one of")
    expect(message).toContain("characters; the limit is 72")
    expect(message).toContain("characters; the limit is 140")
    expect(message).toContain("already in commits[0]")
    expect(git(repo, "rev-parse", "HEAD")).toBe(before)
  })

  it("stops before any commit when no Git profile is saved", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const before = git(repo, "rev-parse", "HEAD")
    const { dependencies, api, stderr } = createDependencies()
    vi_mockIdentity(api, { hasProfile: false })

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()])], dependencies)

    expect(code).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain("No Git profile is saved")
    expect(git(repo, "rev-parse", "HEAD")).toBe(before)
  })

  it("adds no trailer paragraph when the server resolved none", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies, api } = createDependencies()
    vi_mockIdentity(api, { trailerBlock: "" })

    expect(await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()])], dependencies)).toBe(0)

    expect(git(repo, "log", "-n", "1", "--format=%B")).not.toMatch(/Co-Authored-By|Signed-off-by/)
  })

  it("creates the branch before the first commit for new-custom", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies } = createDependencies()

    const code = await runCli(
      ["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--target-branch-mode", "new-custom", "--target-branch-name", "feat/login"],
      dependencies,
    )

    expect(code).toBe(0)
    expect(git(repo, "branch", "--show-current").trim()).toBe("feat/login")
    expect(git(repo, "log", "main", "-n", "1", "--format=%s").trim()).toBe("chore: second seed")
  })

  it("validates the branch options as a usage error", async () => {
    const { dependencies, stderr } = createDependencies()
    const file = plan([commit()])
    expect(await runCli(["node", "hagi", "commit", "apply", "--commits", file, "--target-branch-name", "x"], dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "commit", "apply", "--commits", file, "--target-branch-mode", "new-custom"], dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "commit", "apply", "--commits", file, "--target-branch-mode", "ai-generated-new"], dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("ai-generated-new is not available")
  })

  it("changes nothing under --dry-run", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const before = git(repo, "rev-parse", "HEAD")
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--dry-run"], dependencies)).toBe(0)

    expect(stdout.join("")).toContain("Dry run: nothing was changed.")
    expect(git(repo, "rev-parse", "HEAD")).toBe(before)
    expect(git(repo, "status", "--porcelain")).toContain("src/auth/login.ts")
  })

  describe("push", () => {
    let remote: string

    beforeEach(() => {
      remote = path.join(scratch, "remote.git")
      execFileSync("git", ["init", "--bare", "-b", "main", remote])
      git(repo, "remote", "add", "origin", remote)
      git(repo, "push", "-u", "origin", "main")
      write("src/auth/login.ts", "export const login = 2\n")
    })

    it("pushes to origin when it is a fast-forward", async () => {
      const { dependencies, stdout } = createDependencies()

      expect(await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--need-push"], dependencies)).toBe(0)

      expect(stdout.join("")).toContain("**Push:** pushed to origin/main")
      expect(git(remote, "log", "main", "-n", "1", "--format=%s").trim()).toBe("feat(auth): add login handler")
    })

    it("skips the push and reports incomplete when the remote has moved on", async () => {
      const other = path.join(scratch, "other")
      execFileSync("git", ["clone", remote, other])
      writeFileSync(path.join(other, "remote.txt"), "x\n")
      git(other, "add", "-A")
      git(other, "commit", "-m", "chore: remote work")
      git(other, "push", "origin", "main")
      const { dependencies, stdout } = createDependencies()

      const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--need-push"], dependencies)

      expect(code).toBe(EXIT_CODES.OPERATION_FAILED)
      expect(stdout.join("")).toContain("## Commits Incomplete")
      expect(stdout.join("")).toContain("not a fast-forward")
      expect(git(repo, "log", "-n", "1", "--format=%s").trim()).toBe("feat(auth): add login handler")
    })

    it("pulls with rebase first when asked, then pushes", async () => {
      const other = path.join(scratch, "other")
      execFileSync("git", ["clone", remote, other])
      writeFileSync(path.join(other, "remote.txt"), "x\n")
      git(other, "add", "-A")
      git(other, "commit", "-m", "chore: remote work")
      git(other, "push", "origin", "main")
      const { dependencies, stdout } = createDependencies()

      const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--need-push", "--pull-rebase"], dependencies)

      expect(code).toBe(0)
      expect(stdout.join("")).toContain("**Push:** pushed to origin/main")
      expect(git(remote, "log", "main", "-n", "2", "--format=%s")).toContain("chore: remote work")
    })

    function moveRemote(file: string, content: string) {
      const other = path.join(scratch, "other")
      execFileSync("git", ["clone", remote, other])
      writeFileSync(path.join(other, file), content)
      git(other, "add", "-A")
      git(other, "commit", "-m", "chore: remote work")
      git(other, "push", "origin", "main")
    }

    const applyWithRebase = async (commits: unknown, ...extra: string[]) => {
      const captured = createDependencies()
      const args = ["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan(commits), "--need-push", "--pull-rebase", ...extra]
      return { code: await runCli(args, captured.dependencies), out: captured.stdout.join(""), err: captured.stderr.join("") }
    }

    it("pushes with --pull-rebase while other files are uncommitted and the remote has not moved", async () => {
      write("README.md", "# edited by somebody else\n")

      const { code, out } = await applyWithRebase([commit()], "--allow-partial")

      expect(code).toBe(0)
      expect(out).toContain("**Push:** pushed to origin/main")
      expect(git(repo, "status", "--porcelain")).toBe(" M README.md\n")
    })

    it("rebases around uncommitted files and keeps what was staged staged", async () => {
      write("notes.txt", "one\n")
      git(repo, "add", "notes.txt")
      git(repo, "commit", "-m", "chore: add notes")
      git(repo, "push", "origin", "main")
      moveRemote("remote.txt", "x\n")
      write("notes.txt", "staged\n")
      git(repo, "add", "notes.txt")
      write("notes.txt", "staged\nunstaged\n")
      write("README.md", "# unstaged\n")

      const { code, out } = await applyWithRebase([commit()], "--allow-partial")

      expect(code).toBe(0)
      expect(out).toContain("**Push:** pushed to origin/main")
      expect(git(repo, "status", "--porcelain")).toBe(" M README.md\nMM notes.txt\n")
      expect(git(repo, "show", ":notes.txt")).toBe("staged\n")
      expect(git(repo, "stash", "list")).toBe("")
    })

    it("does not rebase when the remote changed a file that has uncommitted edits", async () => {
      moveRemote("README.md", "# remote\n")
      write("README.md", "# local\n")

      const { code, out } = await applyWithRebase([commit()], "--allow-partial")

      expect(code).toBe(EXIT_CODES.OPERATION_FAILED)
      expect(out).toContain("uncommitted changes to files that origin/main also changed: README.md")
      expect(git(repo, "status", "--porcelain")).toBe(" M README.md\n")
      expect(git(repo, "log", "-n", "1", "--format=%s").trim()).toBe("feat(auth): add login handler")
    })

    it("aborts a conflicting rebase and leaves the branch and the uncommitted files as they were", async () => {
      moveRemote("src-conflict.txt", "remote\n")
      write("src-conflict.txt", "local\n")
      write("README.md", "# unstaged\n")

      const { code, out } = await applyWithRebase([commit({ files: ["src-conflict.txt", "src/auth/login.ts"] })], "--allow-partial")

      expect(code).toBe(EXIT_CODES.OPERATION_FAILED)
      expect(out).toContain("skipped (git pull --rebase failed:")
      expect(git(repo, "branch", "--show-current").trim()).toBe("main")
      expect(git(repo, "status", "--porcelain")).toBe(" M README.md\n")
      expect(git(repo, "stash", "list")).toBe("")
    })

    it("pushes earlier commits with an empty plan when the working tree is clean", async () => {
      git(repo, "commit", "-am", "feat: left unpushed")

      const { code, out } = await applyWithRebase([])

      expect(code).toBe(0)
      expect(out).toContain("**Push:** pushed to origin/main")
      expect(git(remote, "log", "main", "-n", "1", "--format=%s").trim()).toBe("feat: left unpushed")
    })

    it("rejects an empty plan while there are uncommitted changes", async () => {
      const { code, err } = await applyWithRebase([])

      expect(code).toBe(EXIT_CODES.USAGE)
      expect(err).toContain("empty commit plan")
    })

    it("lets auto push earlier commits of a clean tree without a model call", async () => {
      git(repo, "commit", "-am", "feat: left unpushed")
      const { dependencies, api, stdout } = createDependencies()

      expect(await runCli(["node", "hagi", "commit", "auto", "--repository-path", repo, "--need-push"], dependencies)).toBe(0)

      expect(stdout.join("")).toContain("**Push:** pushed to origin/main")
      expect(api.generateCommitPlan).not.toHaveBeenCalled()
    })

    it("creates the remote branch for a new custom branch", async () => {
      const { dependencies, stdout } = createDependencies()

      const code = await runCli(
        ["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--need-push", "--target-branch-mode", "new-custom", "--target-branch-name", "feat/login"],
        dependencies,
      )

      expect(code).toBe(0)
      expect(stdout.join("")).toContain("pushed to origin/feat/login (new branch)")
      expect(git(remote, "branch", "--list", "feat/login")).toContain("feat/login")
    })

    it("skips the push when there is no origin", async () => {
      git(repo, "remote", "remove", "origin")
      const { dependencies, stdout } = createDependencies()

      const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--need-push"], dependencies)

      expect(code).toBe(EXIT_CODES.OPERATION_FAILED)
      expect(stdout.join("")).toContain("skipped (no remote named origin)")
    })
  })
})

describe("hagi commit apply with a decided identity", () => {
  const IDENTITY = ["--author-name", "Carol Picker", "--author-email", "carol@example.com"]
  const BLOCK = "Co-Authored-By: Hagicode <noreply@hagicode.com>\nSigned-off-by: Carol Picker <carol@example.com>"

  it("commits as the given identity with the given trailer block, and makes no backend identity call", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies, api, stdout } = createDependencies()

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), ...IDENTITY, "--trailer-block", BLOCK], dependencies)

    expect(code).toBe(0)
    expect(stdout.join("")).toContain("## Commits Created")
    expect(api.resolveCommitIdentity).not.toHaveBeenCalled()
    expect(git(repo, "log", "-n", "1", "--format=%an|%ae|%cn|%ce")).toBe("Carol Picker|carol@example.com|Carol Picker|carol@example.com\n")
    expect(git(repo, "log", "-n", "1", "--format=%B").trimEnd().endsWith(BLOCK)).toBe(true)
  })

  it("adds no trailer under --no-trailers", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies } = createDependencies()

    expect(await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), ...IDENTITY, "--no-trailers"], dependencies)).toBe(0)

    const message = git(repo, "log", "-n", "1", "--format=%B")
    expect(message).not.toContain("Co-Authored-By")
    expect(message).not.toContain("Signed-off-by")
  })

  it("uses the repository's own identity under --repository-identity", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    git(repo, "config", "user.name", "Repo Owner")
    git(repo, "config", "user.email", "owner@example.com")
    const { dependencies, api } = createDependencies()

    expect(await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--repository-identity", "--no-trailers"], dependencies)).toBe(0)

    expect(api.resolveCommitIdentity).not.toHaveBeenCalled()
    expect(git(repo, "log", "-n", "1", "--format=%an|%ae|%cn|%ce")).toBe("Repo Owner|owner@example.com|Repo Owner|owner@example.com\n")
  })

  it.each([
    ["an identity without a trailer decision", [...IDENTITY], "--trailer-block"],
    ["only one half of the identity", ["--author-name", "Carol", "--no-trailers"], "together"],
    ["a trailer block that is not trailers", [...IDENTITY, "--trailer-block", "just some text"], "Token: value"],
    ["a trailer decision without an identity", ["--no-trailers"], "need --author-name"],
    ["a block and --no-trailers together", [...IDENTITY, "--trailer-block", BLOCK, "--no-trailers"], "cannot be used together"],
  ])("refuses %s before anything is committed", async (_name, args, message) => {
    write("src/auth/login.ts", "export const login = 2\n")
    const before = git(repo, "rev-parse", "HEAD")
    const { dependencies, stderr } = createDependencies()

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), ...args], dependencies)

    expect(code).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain(message)
    expect(git(repo, "rev-parse", "HEAD")).toBe(before)
  })
})

describe("hagi commit apply result language", () => {
  it("prints the result block with Chinese headings and labels under --result-language zh-CN", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--result-language", "zh-CN"], dependencies)).toBe(0)

    const out = stdout.join("")
    expect(out).toContain("## 已创建提交")
    expect(out).toContain("**提交数：** 1")
    expect(out).not.toContain("Commits Created")
  })

  it("rejects an unknown result language", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies } = createDependencies()
    expect(await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--result-language", "fr"], dependencies)).toBe(EXIT_CODES.USAGE)
  })
})

describe("hagi commit findings", () => {
  const AWS_KEY = `const key = "${"AKIA"}${"ABCDEFGHIJKLMNOP"}"\n`
  const PRIVATE_KEY = `-----${"BEGIN RSA PRIVATE"} KEY-----\nMIIB\n-----${"END RSA PRIVATE"} KEY-----\n`

  async function planFindings(): Promise<{ id: string; rule: string; severity: string; path: string }[]> {
    const { dependencies, stdout } = createDependencies()
    expect(await runCli(["node", "hagi", "commit", "plan", "--repository-path", repo, "--json"], dependencies)).toBe(0)
    return JSON.parse(stdout.join("")).findings
  }

  it("finds credentials, key blocks, conflict markers and env values by content, and names the id that allows each", async () => {
    write("src/aws.ts", AWS_KEY)
    write("deploy/id_rsa", PRIVATE_KEY)
    write("src/merge.ts", "<<<<<<< HEAD\na\n=======\nb\n>>>>>>> branch\n")
    write(".env", "API_URL=https://example.test\n")
    write(".env.example", "API_URL=\n")
    write("src/clean.ts", "export const ok = 1\n")

    const findings = await planFindings()

    expect(findings.map((finding) => finding.id).sort()).toEqual(["conflict-marker:src/merge.ts", "env-file:.env", "secret-private-key:deploy/id_rsa", "secret-token:src/aws.ts"])
    expect(findings.every((finding) => finding.severity === "block")).toBe(true)
  })

  it("does not flag a placeholder value, an env template or a path that only looks like build output when it is committed code", async () => {
    write("src/config.ts", 'export const sample = { password: "your-password-here", token: "${TOKEN_VALUE_FROM_ENV}" }\n')
    write("src/dist-note.ts", "export const x = 1\n")

    expect(await planFindings()).toEqual([])
  })

  it("warns, and does not block, for a focused test, build output and a machine-local setting", async () => {
    write("src/a.test.ts", `${"it"}.only("x", () => {})\n`)
    write("node_modules/pkg/index.js", "module.exports = 1\n")
    write("settings.local.json", "{}\n")

    const findings = await planFindings()

    expect(findings.map((finding) => finding.rule).sort()).toEqual(["build-output", "debug-leftover", "local-config"])
    expect(findings.every((finding) => finding.severity === "warn")).toBe(true)
  })

  it("flags a directory that is itself a Git repository", async () => {
    mkdirSync(path.join(repo, "vendor/lib"), { recursive: true })
    git(path.join(repo, "vendor/lib"), "init", "-q", "-b", "main")
    write("vendor/lib/a.txt", "a\n")
    git(path.join(repo, "vendor/lib"), "add", "-A")
    git(path.join(repo, "vendor/lib"), "commit", "-q", "-m", "x")

    const findings = await planFindings()

    expect(findings.map((finding) => finding.id)).toEqual(["nested-repository:vendor/lib/"])
  })

  it("refuses a plan that commits a blocked file, names the allow id, and commits nothing", async () => {
    write("src/aws.ts", AWS_KEY)
    const before = git(repo, "rev-parse", "HEAD")
    const { dependencies, stderr } = createDependencies()

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit({ files: ["src/aws.ts"] })])], dependencies)

    expect(code).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("allow id: secret-token:src/aws.ts")
    expect(git(repo, "rev-parse", "HEAD")).toBe(before)
  })

  it("commits a blocked file once the caller allows that one finding, and reports it as allowed", async () => {
    write("src/aws.ts", AWS_KEY)
    const { dependencies, stdout } = createDependencies()

    const code = await runCli(
      ["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit({ files: ["src/aws.ts"] })]), "--allow", "secret-token:src/aws.ts", "--json"],
      dependencies,
    )

    expect(code).toBe(0)
    expect(JSON.parse(stdout.join("")).findings.allowed.map((finding: { id: string }) => finding.id)).toEqual(["secret-token:src/aws.ts"])
    expect(git(repo, "status", "--porcelain")).toBe("")
  })

  it("rejects an --allow id that matches no blocking finding, so a typo is not consent", async () => {
    write("src/aws.ts", AWS_KEY)
    const { dependencies, stderr } = createDependencies()

    const code = await runCli(
      ["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit({ files: ["src/aws.ts"] })]), "--allow", "secret-token:src/other.ts"],
      dependencies,
    )

    expect(code).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("matches no blocking finding")
  })

  it("commits the rest and leaves the blocked file uncommitted under --allow-partial", async () => {
    write("src/aws.ts", AWS_KEY)
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies, stdout } = createDependencies()

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit()]), "--allow-partial"], dependencies)

    expect(code).toBe(0)
    expect(stdout.join("")).toContain("**Uncommitted:** src/aws.ts")
    expect(git(repo, "status", "--porcelain").trim()).toBe("?? src/aws.ts")
  })

  it("prints a warning on stderr and still commits", async () => {
    write("src/a.test.ts", `${"it"}.only("x", () => {})\n`)
    const { dependencies, stderr } = createDependencies()

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit({ files: ["src/a.test.ts"], type: "test" })])], dependencies)

    expect(code).toBe(0)
    expect(stderr.join("")).toContain("Warning [debug-leftover]")
  })

  it("stops `auto` before the backend call when a blocking finding is not allowed", async () => {
    write("src/aws.ts", AWS_KEY)
    const { dependencies, api, stderr } = createDependencies()

    const code = await runCli(["node", "hagi", "commit", "auto", "--repository-path", repo], dependencies)

    expect(code).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain("No plan was generated")
    expect(api.generateCommitPlan).not.toHaveBeenCalled()
  })
})

describe("hagi commit with .hagicode/git.yaml", () => {
  function config(text: string) {
    write(".hagicode/git.yaml", text)
    git(repo, "add", ".hagicode/git.yaml")
    git(repo, "commit", "-q", "-m", "chore: add the commit settings")
  }

  async function snapshot() {
    const { dependencies, stdout, stderr } = createDependencies()
    const code = await runCli(["node", "hagi", "commit", "plan", "--repository-path", repo, "--json"], dependencies)
    return { code, stderr: stderr.join(""), snapshot: code === 0 ? JSON.parse(stdout.join("")) : null }
  }

  it("reports the repository's notes and settings in the plan", async () => {
    config("version: 1\nnotes:\n  - Messages are in Chinese.\ncommit:\n  language: zh\n  scope: none\n  headerMaxLength: 50\n")
    write("src/auth/login.ts", "export const login = 2\n")

    const { snapshot: result } = await snapshot()

    expect(result.config).toMatchObject({ path: ".hagicode/git.yaml", notes: ["Messages are in Chinese."], scope: "none", headerMaxLength: 50 })
    expect(result.style).toMatchObject({ language: "zh", scoped: false })
  })

  it("blocks a path the repository says it never commits, and lets files.allow exempt a fixture from the content rules", async () => {
    config("files:\n  never: ['secrets/**']\n  allow: ['tests/fixtures/**']\n")
    write("secrets/db.txt", "plain\n")
    write("tests/fixtures/key.ts", `const key = "${"AKIA"}${"ABCDEFGHIJKLMNOP"}"\n`)

    const { snapshot: result } = await snapshot()

    expect(result.findings.map((finding: { id: string }) => finding.id)).toEqual(["never-path:secrets/db.txt"])
  })

  it("lets a rule be switched off or raised to block", async () => {
    config("rules:\n  debug-leftover: off\n  local-config: block\n")
    write("src/a.test.ts", `${"it"}.only("x", () => {})\n`)
    write("settings.local.json", "{}\n")

    const { snapshot: result } = await snapshot()

    expect(result.findings).toEqual([expect.objectContaining({ id: "local-config:settings.local.json", severity: "block" })])
  })

  it("applies the repository's commit rules to the plan", async () => {
    config("commit:\n  scope: none\n  types: [feat, fix]\n")
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies, stderr } = createDependencies()

    const code = await runCli(["node", "hagi", "commit", "apply", "--repository-path", repo, "--commits", plan([commit({ type: "docs" })])], dependencies)

    expect(code).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("type must be one of feat, fix")
    expect(stderr.join("")).toContain("scope must be left out")
  })

  it("puts files into the repository's own groups first", async () => {
    config("groups:\n  - id: protos\n    match: ['protos/**', '**/*_pb.ts']\n    type: build\n")
    write("protos/a.proto", "syntax = 'proto3';\n")
    write("src/gen/a_pb.ts", "export {}\n")
    write("src/auth/login.ts", "export const login = 2\n")

    const { snapshot: result } = await snapshot()

    expect(result.groups[0]).toMatchObject({ id: "custom:protos", suggestedType: "build" })
    expect(result.groups[0].files.sort()).toEqual(["protos/a.proto", "src/gen/a_pb.ts"])
  })

  it("refuses a settings file with an unknown key or a bad value, and lists every problem", async () => {
    config("files:\n  nver: ['a']\ncommit:\n  scope: maybe\nrules:\n  secret-tokn: block\n")
    write("src/auth/login.ts", "export const login = 2\n")

    const { code, stderr } = await snapshot()

    expect(code).toBe(EXIT_CODES.USAGE)
    expect(stderr).toContain("files.nver is not a known setting")
    expect(stderr).toContain("commit.scope must be")
    expect(stderr).toContain("rules.secret-tokn is not a known rule")
  })

  it("treats a large file as a warning by the repository's own size limit", async () => {
    config("files:\n  largeFileBytes: 2000\n  hugeFileBytes: 4000\n")
    write("data/big.txt", "x".repeat(3000))
    write("data/huge.txt", "x".repeat(5000))

    const { snapshot: result } = await snapshot()

    expect(result.findings.map((finding: { id: string; severity: string }) => `${finding.severity}:${finding.id}`).sort()).toEqual(["block:huge-file:data/huge.txt", "warn:large-file:data/big.txt"])
  })
})

describe("hagi commit findings across the whole change", () => {
  async function planFindings() {
    const { dependencies, stdout } = createDependencies()
    expect(await runCli(["node", "hagi", "commit", "plan", "--repository-path", repo, "--json"], dependencies)).toBe(0)
    return JSON.parse(stdout.join("")).findings as { id: string; rule: string; severity: string }[]
  }

  it("warns about a tracked file that .gitignore says to ignore", async () => {
    write(".gitignore", "*.out\n")
    write("build/result.out", "1\n")
    git(repo, "add", ".gitignore")
    git(repo, "add", "-f", "build/result.out")
    git(repo, "commit", "-q", "-m", "chore: track a forced file")
    write("build/result.out", "2\n")

    expect(await planFindings()).toEqual([expect.objectContaining({ id: "ignored-tracked:build/result.out", severity: "warn" })])
  })

  it("warns when many files are deleted from one directory, and not for a few", async () => {
    for (let i = 0; i < 25; i += 1) {
      write(`legacy/old/file${i}.ts`, `export const v${i} = ${i}\n`)
    }
    write("src/auth/extra.ts", "export const extra = 1\n")
    git(repo, "add", "-A")
    git(repo, "commit", "-q", "-m", "chore: add legacy files")
    for (let i = 0; i < 25; i += 1) {
      rmSync(path.join(repo, `legacy/old/file${i}.ts`))
    }
    rmSync(path.join(repo, "src/auth/extra.ts"))

    expect(await planFindings()).toEqual([expect.objectContaining({ id: "mass-deletion:legacy/old/", rule: "mass-deletion", severity: "warn" })])
  })

  it("warns when a submodule pointer moves", async () => {
    const upstream = path.join(scratch, "upstream")
    mkdirSync(upstream)
    git(upstream, "init", "-q", "-b", "main")
    writeFileSync(path.join(upstream, "a.txt"), "a\n")
    git(upstream, "add", "-A")
    git(upstream, "commit", "-q", "-m", "one")
    git(repo, "-c", "protocol.file.allow=always", "submodule", "add", "-q", upstream, "vendor/lib")
    git(repo, "commit", "-q", "-m", "chore: add the submodule")
    writeFileSync(path.join(repo, "vendor/lib/b.txt"), "b\n")
    git(path.join(repo, "vendor/lib"), "add", "-A")
    git(path.join(repo, "vendor/lib"), "commit", "-q", "-m", "two")

    expect(await planFindings()).toEqual([expect.objectContaining({ id: "submodule-pointer:vendor/lib", severity: "warn" })])
  })

  it("lets files.massDeleteCount and a rule setting change the check", async () => {
    write(".hagicode/git.yaml", "files:\n  massDeleteCount: 2\nrules:\n  ignored-tracked: off\n")
    write("old/a.ts", "a\n")
    write("old/b.ts", "b\n")
    git(repo, "add", "-A")
    git(repo, "commit", "-q", "-m", "chore: add old files and settings")
    rmSync(path.join(repo, "old/a.ts"))
    rmSync(path.join(repo, "old/b.ts"))

    expect((await planFindings()).map((finding) => finding.id)).toEqual(["mass-deletion:old/"])
  })
})

describe("hagi commit auto", () => {
  const generated = (commits: unknown, tokens = { inputTokens: 900, outputTokens: 120 }) => ({ commitsJson: JSON.stringify({ commits }), ...tokens })

  it("sends the snapshot to the backend, then commits the generated plan with the same checks as apply", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    write("docs/guide.md", "# guide\n")
    const { dependencies, api, stdout, stderr } = createDependencies()
    ;(api.generateCommitPlan as unknown as { mockResolvedValue: (value: unknown) => void }).mockResolvedValue(
      generated([commit(), commit({ files: ["docs/guide.md"], type: "docs", scope: undefined, subject: "add the guide", description: "Adds a short guide. It explains the login flow." })]),
    )

    expect(await runCli(["node", "hagi", "commit", "auto", "--repository-path", repo, "--locale", "en-US"], dependencies)).toBe(0)

    const [snapshotJson, locale] = (api.generateCommitPlan as unknown as { mock: { calls: [string, string][] } }).mock.calls[0]
    expect(locale).toBe("en-US")
    expect(JSON.parse(snapshotJson).files.map((file: { path: string }) => file.path)).toEqual(["docs/guide.md", "src/auth/login.ts"])
    expect(stdout.join("")).toContain("## Commits Created")
    expect(stdout.join("")).toContain("**Commits:** 2")
    expect(stderr.join("")).toContain("Commit plan generated: 900 input and 120 output tokens.")
    expect(git(repo, "log", "-n", "1", "--format=%B").trimEnd().endsWith(TRAILER)).toBe(true)
    expect(git(repo, "status", "--porcelain")).toBe("")
  })

  it("rejects a generated plan that names a file that is not changed, and commits nothing", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const before = git(repo, "rev-parse", "HEAD")
    const { dependencies, api, stderr } = createDependencies()
    ;(api.generateCommitPlan as unknown as { mockResolvedValue: (value: unknown) => void }).mockResolvedValue(generated([commit({ files: ["src/auth/login.ts", "invented.ts"] })]))

    const code = await runCli(["node", "hagi", "commit", "auto", "--repository-path", repo], dependencies)

    expect(code).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("The generated commit plan is not valid")
    expect(stderr.join("")).toContain("invented.ts is not an uncommitted change")
    expect(git(repo, "rev-parse", "HEAD")).toBe(before)
  })

  it("prints the generated plan and the tokens under --dry-run --json, and changes nothing", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const before = git(repo, "rev-parse", "HEAD")
    const { dependencies, api, stdout } = createDependencies()
    ;(api.generateCommitPlan as unknown as { mockResolvedValue: (value: unknown) => void }).mockResolvedValue(generated([commit()]))

    expect(await runCli(["node", "hagi", "commit", "auto", "--repository-path", repo, "--dry-run", "--json"], dependencies)).toBe(0)

    const plan = JSON.parse(stdout.join(""))
    expect(plan.dryRun).toBe(true)
    expect(plan.commits[0].header).toBe("feat(auth): add login handler")
    expect(plan.generation).toEqual({ inputTokens: 900, outputTokens: 120 })
    expect(git(repo, "rev-parse", "HEAD")).toBe(before)
  })

  it("stops without a backend call when the working tree is clean", async () => {
    const { dependencies, api, stderr } = createDependencies()

    const code = await runCli(["node", "hagi", "commit", "auto", "--repository-path", repo], dependencies)

    expect(code).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain("nothing to commit")
    expect(api.generateCommitPlan).not.toHaveBeenCalled()
  })

  it("reports an unreadable generated plan as a failed operation", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies, api, stderr } = createDependencies()
    ;(api.generateCommitPlan as unknown as { mockResolvedValue: (value: unknown) => void }).mockResolvedValue({ commitsJson: "not json", inputTokens: 1, outputTokens: 1 })

    const code = await runCli(["node", "hagi", "commit", "auto", "--repository-path", repo], dependencies)

    expect(code).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain("could not be read")
  })

  it("rejects an unknown --locale before any call", async () => {
    write("src/auth/login.ts", "export const login = 2\n")
    const { dependencies, api } = createDependencies()

    expect(await runCli(["node", "hagi", "commit", "auto", "--repository-path", repo, "--locale", "fr"], dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.generateCommitPlan).not.toHaveBeenCalled()
  })
})

function vi_mockIdentity(api: ReturnType<typeof createDependencies>["api"], overrides: Record<string, unknown>) {
  const base = {
    hasProfile: true,
    profileId: "profile-1",
    name: "Alice Dev",
    email: "alice@example.com",
    signedOffByEnabled: true,
    coAuthoredByMode: "default",
    trailerBlock: TRAILER,
  }
  ;(api.resolveCommitIdentity as unknown as { mockResolvedValue: (value: unknown) => void }).mockResolvedValue({ ...base, ...overrides })
}
