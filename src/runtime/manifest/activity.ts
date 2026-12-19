import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import path from "node:path"
import { promisify } from "node:util"

const run = promisify(execFile)

export type RepositoryActivity = {
  path: string
  /** False when the directory is missing or is not a Git checkout. The other fields are then absent. */
  cloned: boolean
  branch?: string
  lastCommitAt?: string
  commitsLast30Days?: number
  uncommittedFiles?: number
  /** Commits not yet pushed to the upstream branch; absent when there is no upstream. */
  ahead?: number
}

async function git(directory: string, args: string[]): Promise<string | undefined> {
  try {
    const { stdout } = await run("git", args, { cwd: directory, timeout: 15_000, maxBuffer: 4 * 1024 * 1024 })
    return stdout.trim()
  } catch {
    return undefined
  }
}

/** Reads recent Git activity of one configured repository. Read-only; it never fetches and never writes. */
export async function readRepositoryActivity(root: string, repositoryPath: string): Promise<RepositoryActivity> {
  const directory = path.resolve(root, repositoryPath)
  if (!existsSync(path.join(directory, ".git"))) {
    return { path: repositoryPath, cloned: false }
  }
  const [branch, last, recent, status, ahead] = await Promise.all([
    git(directory, ["rev-parse", "--abbrev-ref", "HEAD"]),
    git(directory, ["log", "-1", "--format=%cI"]),
    git(directory, ["rev-list", "--count", "--since=30.days", "HEAD"]),
    git(directory, ["status", "--porcelain"]),
    git(directory, ["rev-list", "--count", "@{upstream}..HEAD"]),
  ])
  return {
    path: repositoryPath,
    cloned: true,
    branch: branch || undefined,
    lastCommitAt: last || undefined,
    commitsLast30Days: recent !== undefined && recent !== "" ? Number(recent) : undefined,
    uncommittedFiles: status === undefined ? undefined : status.split("\n").filter((line) => line !== "").length,
    ahead: ahead !== undefined && ahead !== "" ? Number(ahead) : undefined,
  }
}
