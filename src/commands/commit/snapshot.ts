import { readFile, stat } from "node:fs/promises"
import path from "node:path"
import { classifyPath, groupFiles, skipsDiff, type CommitType, type FileGroup, type FileKind } from "./classify"
import { loadCommitConfig, matchesAny, type CommitConfig } from "./config"
import { inspectFiles, RULE_IDS, type Finding } from "./inspect"
import { currentBranch, hasHead, readChangedFiles, runGit, type ChangedFile } from "./git"

export type SnapshotFile = ChangedFile & {
  kind: FileKind
  additions: number | null
  deletions: number | null
  binary: boolean
  /** The diff text, cut to the budget. Null when the file is a lock file, generated, an asset, binary, or over the budget. */
  diff: string | null
  diffTruncated: boolean
}

export type CommitStyle = {
  /** Share of the recent subjects that start with `type(scope):` or `type:`. */
  conventional: boolean
  scoped: boolean
  /** zh when most recent subjects contain CJK characters, otherwise en. */
  language: "zh" | "en"
}

export type RepositorySnapshot = {
  root: string
  branch: string | null
  upstream: string | null
  remotes: string[]
  ahead: number | null
  behind: number | null
  hasCommits: boolean
  files: SnapshotFile[]
  /** A starting point from path rules. The caller merges or splits it by what the changes mean. */
  groups: FileGroup[]
  recentSubjects: string[]
  style: CommitStyle
  diffBudget: { limitBytes: number; usedBytes: number; omittedFiles: number }
  /**
   * What the changes hold that probably should not be committed, found by reading content, size and type and not only
   * paths. `block` findings stop `commit apply` unless the caller allows that finding by its id; `warn` findings are
   * reported. The caller reads the file and decides: leave it out, fix it, or allow it.
   */
  findings: Finding[]
  /** What `.hagicode/git.yaml` set for this repository. `path` is null when the repository has no such file. */
  config: { path: string | null; notes: string[]; scope: CommitConfig["scope"]; types: string[]; headerMaxLength: number; descriptionMaxLength: number }
}

const PER_FILE_CAP = 3000
const MIN_PER_FILE = 600
const MAX_UNTRACKED_READ = 1024 * 1024

function looksBinary(buffer: Buffer): boolean {
  return buffer.subarray(0, 8000).includes(0)
}

function cut(text: string, limit: number): { text: string; truncated: boolean } {
  if (text.length <= limit) {
    return { text, truncated: false }
  }
  const marker = "\n… (truncated)"
  return { text: `${text.slice(0, Math.max(0, limit - marker.length))}${marker}`, truncated: true }
}

async function readNumstat(root: string, head: boolean): Promise<Map<string, { add: number | null; del: number | null }>> {
  const stats = new Map<string, { add: number | null; del: number | null }>()
  const result = await runGit(root, head ? ["diff", "HEAD", "--numstat", "--no-renames"] : ["diff", "--cached", "--numstat", "--no-renames"])
  if (result.code !== 0) {
    return stats
  }
  for (const line of result.stdout.split("\n")) {
    const [add, del, ...rest] = line.split("\t")
    const filePath = rest.join("\t")
    if (filePath) {
      stats.set(filePath, { add: add === "-" ? null : Number(add), del: del === "-" ? null : Number(del) })
    }
  }
  return stats
}

/** The repository's own groups first (a file goes to the first one that matches), then the path-rule groups for the rest. */
function groupWithConfig(changed: readonly ChangedFile[], config: CommitConfig): FileGroup[] {
  const custom = new Map<string, FileGroup>()
  const rest: ChangedFile[] = []
  for (const file of changed) {
    const rule = config.groups.find((group) => matchesAny(group.match, file.path))
    if (!rule) {
      rest.push(file)
      continue
    }
    const group = custom.get(rule.id) ?? { id: `custom:${rule.id}`, kind: "mixed" as const, suggestedType: (rule.type as CommitType | null) ?? null, files: [] }
    group.files.push(file.path)
    custom.set(rule.id, group)
  }
  return [...custom.values(), ...groupFiles(rest)]
}

export function detectStyle(subjects: readonly string[]): CommitStyle {
  if (subjects.length === 0) {
    return { conventional: true, scoped: true, language: "en" }
  }
  const conventional = subjects.filter((subject) => /^[a-z]+(\([^)]+\))?!?: /.test(subject))
  const cjk = subjects.filter((subject) => /[㐀-鿿]/.test(subject))
  return {
    conventional: conventional.length / subjects.length >= 0.6,
    scoped: conventional.filter((subject) => subject.includes("(")).length / subjects.length >= 0.5,
    language: cjk.length / subjects.length >= 0.5 ? "zh" : "en",
  }
}

/** Reads the uncommitted state of a repository: everything an agent needs to group the files and write the messages, and nothing else. */
export async function readRepositorySnapshot(root: string, diffLimitBytes: number, loaded?: CommitConfig): Promise<RepositorySnapshot> {
  const config = loaded ?? (await loadCommitConfig(root, RULE_IDS))
  const [changed, head, branch] = await Promise.all([readChangedFiles(root), hasHead(root), currentBranch(root)])
  const stats = await readNumstat(root, head)

  const upstreamResult = await runGit(root, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"])
  const upstream = upstreamResult.code === 0 ? upstreamResult.stdout.trim() : null
  let ahead: number | null = null
  let behind: number | null = null
  if (upstream) {
    const counts = await runGit(root, ["rev-list", "--left-right", "--count", `${upstream}...HEAD`])
    if (counts.code === 0) {
      const [left, right] = counts.stdout.trim().split(/\s+/).map(Number)
      behind = left
      ahead = right
    }
  }
  const remotes = (await runGit(root, ["remote"])).stdout.split("\n").filter(Boolean)
  const subjects = head ? (await runGit(root, ["log", "-n", "10", "--format=%s"])).stdout.split("\n").filter(Boolean) : []

  const perFileCap = Math.min(PER_FILE_CAP, Math.max(MIN_PER_FILE, Math.floor(diffLimitBytes / Math.max(changed.length, 1))))
  let used = 0
  let omitted = 0
  const files: SnapshotFile[] = []
  // Code first, so a tight budget is spent where the meaning is.
  const order = [...changed].sort((a, b) => Number(skipsDiff(classifyPath(a.path).kind)) - Number(skipsDiff(classifyPath(b.path).kind)))
  for (const file of order) {
    const { kind } = classifyPath(file.path)
    let additions: number | null = null
    let deletions: number | null = null
    let binary = false
    let text: string | null = null

    if (file.status === "untracked") {
      const absolute = path.join(root, file.path)
      const info = await stat(absolute).catch(() => null)
      if (info?.isFile() && info.size <= MAX_UNTRACKED_READ) {
        const buffer = await readFile(absolute)
        binary = looksBinary(buffer)
        if (!binary) {
          text = buffer.toString("utf8")
          additions = text.split("\n").length - (text.endsWith("\n") ? 1 : 0)
          deletions = 0
        }
      } else if (info?.isFile()) {
        binary = true
      }
    } else {
      const stat = stats.get(file.path)
      additions = stat?.add ?? null
      deletions = stat?.del ?? null
      binary = stat !== undefined && stat.add === null
      if (!binary && !skipsDiff(kind) && file.status !== "deleted") {
        const result = await runGit(root, head ? ["diff", "HEAD", "--no-color", "-U2", "--no-renames", "--", file.path] : ["diff", "--cached", "--no-color", "-U2", "--", file.path])
        text = result.code === 0 ? result.stdout.replace(/^diff --git .*\n(?:(?:index|new file mode|deleted file mode|old mode|new mode) .*\n)*/m, "") : null
      }
    }

    let diff: string | null = null
    let diffTruncated = false
    if (text !== null && !skipsDiff(kind) && !binary && file.status !== "deleted") {
      const room = Math.max(0, diffLimitBytes - used)
      if (room < MIN_PER_FILE) {
        omitted += 1
      } else {
        const limited = cut(text, Math.min(perFileCap, room))
        diff = limited.text
        diffTruncated = limited.truncated
        used += limited.text.length
      }
    }
    files.push({ ...file, kind, additions, deletions, binary, diff, diffTruncated })
  }
  files.sort((a, b) => a.path.localeCompare(b.path))

  return {
    root,
    branch: branch ?? null,
    upstream,
    remotes,
    ahead,
    behind,
    hasCommits: head,
    files,
    groups: groupWithConfig(changed, config),
    recentSubjects: subjects,
    style: {
      ...detectStyle(subjects),
      ...(config.language ? { language: config.language } : {}),
      ...(config.scope === "none" ? { scoped: false } : config.scope === "required" ? { scoped: true } : {}),
    },
    diffBudget: { limitBytes: diffLimitBytes, usedBytes: used, omittedFiles: omitted },
    findings: await inspectFiles(root, changed, config),
    config: { path: config.path, notes: config.notes, scope: config.scope, types: config.types, headerMaxLength: config.headerMaxLength, descriptionMaxLength: config.descriptionMaxLength },
  }
}
