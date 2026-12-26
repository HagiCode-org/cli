import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, relative } from "node:path"

/** A non-git tree larger than this is not walked; its fingerprint is then unique, so it never matches an earlier run. */
export const MAX_UNTRACKED_FILES = 20_000

const SKIPPED_DIRECTORIES = new Set([".git", "node_modules"])

function sha256(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex")
}

function gitOutput(directory: string, args: string[]): { ok: boolean; stdout: Buffer } {
  const result = spawnSync("git", ["-C", directory, ...args], { stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 * 1024 * 1024 })
  return { ok: result.status === 0, stdout: result.stdout ?? Buffer.alloc(0) }
}

/**
 * The code state fingerprint of a git working tree (design D8): the commit ID, the diff against it, and the content hash of every
 * untracked file, all under SHA-256. Equal fingerprints mean the same code state.
 */
export function gitCodeStateFingerprint(topLevelPath: string): string {
  const head = gitOutput(topLevelPath, ["rev-parse", "HEAD"])
  const commit = head.ok ? head.stdout.toString("utf8").trim() : "no-commit"
  const diff = gitOutput(topLevelPath, head.ok ? ["diff", "HEAD", "--binary", "--no-color"] : ["diff", "--binary", "--no-color"])
  const staged = head.ok ? Buffer.alloc(0) : gitOutput(topLevelPath, ["diff", "--cached", "--binary", "--no-color"]).stdout

  const untracked = gitOutput(topLevelPath, ["ls-files", "--others", "--exclude-standard", "-z"]).stdout.toString("utf8")
  const untrackedEntries = untracked
    .split("\0")
    .filter((file) => file.length > 0)
    .sort()
    .map((file) => {
      let content: Buffer
      try {
        content = readFileSync(join(topLevelPath, file))
      } catch {
        content = Buffer.from("unreadable")
      }
      return `${file}\0${sha256(content)}\n`
    })

  return sha256([`head:${commit}`, `diff:${sha256(diff.stdout)}`, `staged:${sha256(staged)}`, `untracked:${sha256(untrackedEntries.join(""))}`].join("\n"))
}

/**
 * The fingerprint of a directory that is not a git working tree: the relative path, size and modification time of every file.
 * A tree over the file limit gets a fingerprint no other run can share.
 */
export function plainDirectoryFingerprint(topLevelPath: string, now: () => number = Date.now): string {
  const entries: string[] = []
  let overflow = false

  const walk = (directory: string) => {
    if (overflow) return
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory() && SKIPPED_DIRECTORIES.has(entry.name)) continue
      const full = join(directory, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (entry.isFile()) {
        if (entries.length >= MAX_UNTRACKED_FILES) {
          overflow = true
          return
        }
        const stats = statSync(full)
        entries.push(`${relative(topLevelPath, full)}\0${stats.size}\0${stats.mtimeMs}\n`)
      }
    }
  }

  try {
    walk(topLevelPath)
  } catch {
    overflow = true
  }

  if (overflow) {
    return sha256(`unbounded\0${topLevelPath}\0${now()}`)
  }

  return sha256(`plain\n${entries.sort().join("")}`)
}

/** Whether the directory is inside a git working tree. */
export function isGitWorkingTree(directory: string): boolean {
  return gitOutput(directory, ["rev-parse", "--is-inside-work-tree"]).ok
}

/** The top-level path of the working tree, as `git rev-parse --show-toplevel` gives it; outside git, the physical path of the directory. */
export function workingTreeTopLevel(directory: string, realpath: (path: string) => string): string {
  const top = gitOutput(directory, ["rev-parse", "--show-toplevel"])
  if (top.ok) {
    return top.stdout.toString("utf8").trim()
  }

  return realpath(directory)
}

/** The fingerprint of the code state of a working directory, git or not (design D8). */
export function codeStateFingerprint(topLevelPath: string): string {
  return isGitWorkingTree(topLevelPath) ? gitCodeStateFingerprint(topLevelPath) : plainDirectoryFingerprint(topLevelPath)
}
