import { existsSync } from "node:fs"
import { lstat } from "node:fs/promises"
import path from "node:path"
import type { CommitIdentityDto, HagiApi } from "../../runtime/hagiApi"
import { CliOperationFailedError } from "../../runtime/errors"
import { findMonoSpecsRoot, MONOSPECS_RELATIVE_PATH } from "../../runtime/manifest/monospecs"
import type { PlannedCommit } from "./validate"
import { currentBranch, mustGit, runGit, type GitResult } from "./git"

export type BranchMode = "current" | "new-custom"

export type ExecuteOptions = {
  root: string
  identity: CommitIdentityDto
  commits: PlannedCommit[]
  needPush: boolean
  pullRebase: boolean
  branchMode: BranchMode
  branchName?: string
}

export type CreatedCommit = { hash: string; header: string; description: string; trailers: string[] }

export type CommitRunResult = {
  status: "created" | "incomplete"
  branch: string | null
  planned: number
  commits: CreatedCommit[]
  push: { requested: boolean; outcome: string; pushed: boolean } | null
  /** Files that were changed but are not in any created commit. */
  uncommitted: string[]
  problems: string[]
}

function identityArgs(identity: CommitIdentityDto): string[] {
  return ["-c", `user.name=${identity.name}`, "-c", `user.email=${identity.email}`]
}

/** The last paragraph of a stored message, which must be the trailer block. */
function lastParagraph(message: string): string {
  const paragraphs = message.trimEnd().split(/\n\s*\n/)
  return paragraphs[paragraphs.length - 1]?.trim() ?? ""
}

/** Reads back the new commits and compares author, committer and trailer paragraph with what the server resolved. */
async function verifyCommits(root: string, count: number, identity: CommitIdentityDto): Promise<string[]> {
  const result = await runGit(root, ["log", "-n", String(count), "--format=%H%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%B%x1e"])
  if (result.code !== 0) {
    return [`Could not read the new commits back: ${result.stderr.trim()}`]
  }
  const problems: string[] = []
  for (const record of result.stdout
    .split("\x1e")
    .map((value) => value.trim())
    .filter(Boolean)) {
    const [hash, authorName, authorEmail, committerName, committerEmail, ...rest] = record.split("\x1f")
    const message = rest.join("\x1f")
    const short = hash.slice(0, 7)
    if (authorName !== identity.name || authorEmail !== identity.email) {
      problems.push(`${short}: the author is ${authorName} <${authorEmail}>, not ${identity.name} <${identity.email}>.`)
    }
    if (committerName !== identity.name || committerEmail !== identity.email) {
      problems.push(`${short}: the committer is ${committerName} <${committerEmail}>, not ${identity.name} <${identity.email}>.`)
    }
    if (identity.trailerBlock) {
      if (lastParagraph(message) !== identity.trailerBlock.trim()) {
        problems.push(`${short}: the last paragraph of the message is not the trailer block.`)
      }
      const copies = message.split(identity.trailerBlock.trim().split("\n")[0]).length - 1
      if (copies > 1) {
        problems.push(`${short}: the trailer block appears more than once.`)
      }
    } else if (/^(Co-Authored-By|Signed-off-by):/im.test(message)) {
      problems.push(`${short}: the message carries a trailer, but this run adds none.`)
    }
  }
  return problems
}

const lastLine = (result: GitResult) => (result.stderr || result.stdout).trim().split("\n").slice(-1)[0]

/** The paths a `git diff --name-only` call lists. */
async function diffPaths(root: string, ...args: string[]): Promise<string[]> {
  const output = await mustGit(root, ["diff", ...args, "--name-only", "--no-renames", "-z"], "list changed files")
  return output.split("\0").filter(Boolean)
}

/** The staged changes as `git update-index` arguments, so they can be staged again after a rebase. */
async function stagedEntries(root: string): Promise<string[][]> {
  const output = await mustGit(root, ["diff", "--cached", "--raw", "--no-renames", "--no-abbrev", "-z"], "read the index")
  const fields = output.split("\0")
  const entries: string[][] = []
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const [, mode, , hash] = fields[i].split(" ")
    const file = fields[i + 1]
    entries.push(mode === "000000" ? ["--force-remove", "--", file] : ["--add", "--cacheinfo", `${mode},${hash},${file}`])
  }
  return entries
}

/**
 * Brings the commits on the remote under the local ones. Nothing is rebased when the remote has not moved, so other
 * uncommitted work (another session editing the same tree) does not block the push. When it has moved, Git stashes the
 * uncommitted files around the rebase; that is only done when the remote changed none of them, so they apply back cleanly.
 * Returns why the push must be skipped, or undefined.
 */
async function pullRemote(root: string, branch: string, identity: CommitIdentityDto): Promise<string | undefined> {
  const failed = (result: GitResult) => `git pull --rebase failed: ${lastLine(result)}`
  const fetched = await runGit(root, ["fetch", "origin", branch])
  if (fetched.code !== 0) {
    return failed(fetched)
  }
  if ((await runGit(root, ["merge-base", "--is-ancestor", "FETCH_HEAD", "HEAD"])).code === 0) {
    return undefined
  }

  const incoming = new Set(await diffPaths(root, "HEAD...FETCH_HEAD"))
  const dirty = new Set([...(await diffPaths(root, "HEAD")), ...(await diffPaths(root, "--cached"))])
  const both = [...dirty].filter((file) => incoming.has(file))
  if (both.length > 0) {
    return `uncommitted changes to files that origin/${branch} also changed: ${both.join(", ")}`
  }

  const staged = await stagedEntries(root)
  // A rebase replays our commits and needs a committer identity; a clone without one configured (a CI runner) would fail.
  const pull = await runGit(root, [...identityArgs(identity), "pull", "--rebase", "--autostash", "origin", branch])
  if (pull.code !== 0) {
    // A conflict stops in the middle of the rebase; going back also restores the stashed files.
    await runGit(root, ["rebase", "--abort"])
    return failed(pull)
  }
  // The stash comes back unstaged, so what was staged is staged again.
  for (const entry of staged) {
    await mustGit(root, ["update-index", ...entry], "stage a file again")
  }
  return undefined
}

async function pushBranch(root: string, branch: string, pullRebase: boolean, allowPull: boolean, identity: CommitIdentityDto): Promise<{ outcome: string; pushed: boolean }> {
  const remotes = (await runGit(root, ["remote"])).stdout.split("\n").filter(Boolean)
  if (!remotes.includes("origin")) {
    return { outcome: "skipped (no remote named origin)", pushed: false }
  }

  if (pullRebase && allowPull) {
    const skipped = await pullRemote(root, branch, identity)
    if (skipped) {
      return { outcome: `skipped (${skipped})`, pushed: false }
    }
  } else {
    // Without a pull, the remote branch must still be known locally for the fast-forward check.
    await runGit(root, ["fetch", "origin", branch])
  }

  const remoteRef = `refs/remotes/origin/${branch}`
  const known = (await runGit(root, ["rev-parse", "--verify", "--quiet", remoteRef])).code === 0
  if (!known) {
    const push = await runGit(root, ["push", "--set-upstream", "origin", branch])
    return push.code === 0
      ? { outcome: `pushed to origin/${branch} (new branch)`, pushed: true }
      : { outcome: `skipped (push failed: ${(push.stderr || push.stdout).trim().split("\n").slice(-1)[0]})`, pushed: false }
  }

  const fastForward = await runGit(root, ["merge-base", "--is-ancestor", remoteRef, "HEAD"])
  if (fastForward.code !== 0) {
    return { outcome: `skipped (origin/${branch} has commits that are not in this branch; not a fast-forward)`, pushed: false }
  }
  const push = await runGit(root, ["push", "origin", branch])
  return push.code === 0
    ? { outcome: `pushed to origin/${branch}`, pushed: true }
    : { outcome: `skipped (push failed: ${(push.stderr || push.stdout).trim().split("\n").slice(-1)[0]})`, pushed: false }
}

async function pathsForStaging(root: string, commitPaths: readonly string[], stagedDeletions: ReadonlySet<string>): Promise<string[]> {
  const paths: string[] = []
  for (const file of commitPaths) {
    if (stagedDeletions.has(file)) {
      // A staged deletion is known to HEAD, but `git add` cannot match it unless it was recreated.
      try {
        await lstat(path.join(root, file))
      } catch (error) {
        if (error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR")) {
          continue
        }
        throw error
      }
    }
    paths.push(file)
  }
  return paths
}

/**
 * The repository as the server names it for `commit.completed`: its path relative to the project root, the nearest parent
 * that holds `.hagicode/monospecs.yaml` (for example `repos/web`). Undefined when the repository is in no project.
 */
export function repositoryPathInProject(root: string): string | undefined {
  const projectRoot = findMonoSpecsRoot(root)
  if (!existsSync(path.join(projectRoot, MONOSPECS_RELATIVE_PATH))) {
    return undefined
  }
  const relative = path.relative(projectRoot, root).split(path.sep).join("/")
  return relative === "" ? "." : relative
}

/**
 * Tells the server about each commit this run created, so `commit.completed` subscriptions can match it. A commit outside
 * any project is not reported. A failed report is returned as a warning and changes nothing else: the commits, the result
 * and the exit code stay as they were.
 */
export async function reportCreatedCommits(api: Pick<HagiApi, "reportCommit">, root: string, commits: readonly CreatedCommit[]): Promise<string[]> {
  const repo = repositoryPathInProject(root)
  if (repo === undefined) {
    return []
  }

  const warnings: string[] = []
  for (const commit of commits) {
    try {
      await api.reportCommit({ repo, commitSha: commit.hash })
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      warnings.push(`Could not report commit ${commit.hash.slice(0, 7)} to the server (${detail}). The commit is made; commit.completed subscriptions do not see it.`)
    }
  }
  return warnings
}

/**
 * Makes the commits of an already validated plan: the branch, one commit per group with the server's identity and trailer
 * block, a read-back check, and the push. It never resets or discards anything; only the pull stashes, see `pullRemote`. A failure stops the run and is
 * reported in the result; files that were not committed are listed.
 */
export async function executeCommits(options: ExecuteOptions, changedPaths: readonly string[]): Promise<CommitRunResult> {
  const { root, identity, commits, needPush, pullRebase, branchMode, branchName } = options
  const problems: string[] = []
  const created: CreatedCommit[] = []
  const trailers = identity.trailerBlock ? identity.trailerBlock.split("\n").filter(Boolean) : []
  const deletedPaths = await mustGit(root, ["diff", "--cached", "--no-renames", "--diff-filter=D", "--name-only", "-z"], "read staged deletions")
  const stagedDeletions = new Set(deletedPaths.split("\0"))

  if (branchMode === "new-custom") {
    const switched = await runGit(root, ["switch", "-c", branchName!])
    if (switched.code !== 0) {
      throw new CliOperationFailedError(`Could not create the branch ${branchName}: ${(switched.stderr || switched.stdout).trim()}`)
    }
  }

  for (const commit of commits) {
    let pathsToStage: string[]
    try {
      pathsToStage = await pathsForStaging(root, commit.commitPaths, stagedDeletions)
    } catch (error) {
      problems.push(`${commit.header}: could not check paths to stage: ${error instanceof Error ? error.message : String(error)}`)
      break
    }
    if (pathsToStage.length > 0) {
      const staged = await runGit(root, ["add", "-A", "--", ...pathsToStage])
      if (staged.code !== 0) {
        problems.push(`${commit.header}: git add failed: ${staged.stderr.trim()}`)
        break
      }
    }
    const messages = ["-m", commit.header, "-m", commit.description, ...(identity.trailerBlock ? ["-m", identity.trailerBlock] : [])]
    const made = await runGit(root, [...identityArgs(identity), "commit", `--author=${identity.name} <${identity.email}>`, ...messages, "--", ...commit.commitPaths])
    if (made.code !== 0) {
      problems.push(`${commit.header}: git commit failed: ${(made.stderr || made.stdout).trim()}`)
      break
    }
    const hash = (await runGit(root, ["rev-parse", "HEAD"])).stdout.trim()
    created.push({ hash, header: commit.header, description: commit.description, trailers })
  }

  if (created.length > 0) {
    problems.push(...(await verifyCommits(root, created.length, identity)))
  }

  const committedPaths = new Set(commits.slice(0, created.length).flatMap((commit) => commit.files))
  const uncommitted = changedPaths.filter((filePath) => !committedPaths.has(filePath))
  const branch = (await currentBranch(root)) ?? null

  let push: CommitRunResult["push"] = null
  if (needPush) {
    if (problems.length > 0) {
      push = { requested: true, outcome: "skipped (the commits are not complete)", pushed: false }
    } else if (!branch) {
      push = { requested: true, outcome: "skipped (HEAD is detached)", pushed: false }
    } else {
      const pushed = await pushBranch(root, branch, pullRebase, branchMode === "current", identity)
      push = { requested: true, ...pushed }
    }
  }

  const complete = problems.length === 0 && created.length === commits.length && (push === null || push.pushed)
  return {
    status: complete ? "created" : "incomplete",
    branch,
    planned: commits.length,
    commits: created,
    push,
    uncommitted,
    problems,
  }
}
