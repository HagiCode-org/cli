import { execFile } from "node:child_process"
import path from "node:path"
import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"

export type GitResult = { code: number; stdout: string; stderr: string }

/** Runs `git` in `cwd` with an argument array, never through a shell. A non-zero exit is a result, not an exception. */
export function runGit(cwd: string, args: readonly string[]): Promise<GitResult> {
  return new Promise((resolve) => {
    execFile("git", ["-c", "core.quotepath=off", ...args], { cwd, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" } }, (error, stdout, stderr) => {
      const code = error ? (typeof (error as NodeJS.ErrnoException & { code?: unknown }).code === "number" ? (error as { code: number }).code : 1) : 0
      resolve({ code, stdout: String(stdout), stderr: String(stderr) })
    })
  })
}

/** Runs `git` and throws a failed-operation error with git's own message when it exits non-zero. */
export async function mustGit(cwd: string, args: readonly string[], what: string): Promise<string> {
  const result = await runGit(cwd, args)
  if (result.code !== 0) {
    throw new CliOperationFailedError(`${what} failed: ${(result.stderr || result.stdout).trim() || `git exited with ${result.code}`}`)
  }
  return result.stdout
}

/** The top level of the working tree that holds `repositoryPath`, or a usage error when it is not inside one. */
export async function resolveRepositoryRoot(repositoryPath: string | undefined): Promise<string> {
  const start = path.resolve(repositoryPath ?? process.cwd())
  const result = await runGit(start, ["rev-parse", "--show-toplevel"])
  if (result.code !== 0) {
    throw new CliUsageError(`${start} is not inside a Git working tree.`)
  }
  return result.stdout.trim()
}

export type ChangeStatus = "added" | "modified" | "deleted" | "renamed" | "copied" | "untracked" | "typechange" | "conflicted"

export type ChangedFile = {
  path: string
  /** The old path of a rename or copy. */
  origPath?: string
  status: ChangeStatus
  /** True when the index already holds a change for this file. */
  staged: boolean
}

function statusOf(index: string, worktree: string): ChangeStatus {
  if (index === "?" && worktree === "?") {
    return "untracked"
  }
  if (index === "U" || worktree === "U" || (index === "A" && worktree === "A") || (index === "D" && worktree === "D")) {
    return "conflicted"
  }
  const code = index !== " " ? index : worktree
  switch (code) {
    case "A":
      return "added"
    case "D":
      return "deleted"
    case "R":
      return "renamed"
    case "C":
      return "copied"
    case "T":
      return "typechange"
    default:
      return "modified"
  }
}

/** Every uncommitted change: staged, unstaged and untracked (each untracked file listed, not its directory). */
export async function readChangedFiles(root: string): Promise<ChangedFile[]> {
  const output = await mustGit(root, ["status", "--porcelain=v1", "-z", "--untracked-files=all"], "git status")
  const fields = output.split("\0")
  const files: ChangedFile[] = []
  for (let i = 0; i < fields.length; i += 1) {
    const entry = fields[i]
    if (!entry || entry.length < 4) {
      continue
    }
    const index = entry[0]
    const worktree = entry[1]
    if (index === "!" && worktree === "!") {
      continue
    }
    const file: ChangedFile = { path: entry.slice(3), status: statusOf(index, worktree), staged: index !== " " && index !== "?" }
    if (index === "R" || index === "C" || worktree === "R" || worktree === "C") {
      i += 1
      file.origPath = fields[i]
    }
    files.push(file)
  }
  return files.sort((a, b) => a.path.localeCompare(b.path))
}

export async function hasHead(root: string): Promise<boolean> {
  return (await runGit(root, ["rev-parse", "--verify", "--quiet", "HEAD"])).code === 0
}

export async function currentBranch(root: string): Promise<string | undefined> {
  const result = await runGit(root, ["symbolic-ref", "--quiet", "--short", "HEAD"])
  return result.code === 0 ? result.stdout.trim() : undefined
}
