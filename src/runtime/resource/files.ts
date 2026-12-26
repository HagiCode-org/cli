import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"
import type { ResultFileInput } from "../hagiApi"

/** At most this many result files, each at most this many bytes, are sent with a run (design D8). */
export const MAX_RESULT_FILES = 5
export const MAX_RESULT_FILE_BYTES = 2 * 1024 * 1024
/** A tree this large is not walked further; results are looked for in the first part of it only. */
export const MAX_WALKED_ENTRIES = 50_000
const SKIPPED_DIRECTORIES = new Set([".git", "node_modules"])

export type ResultParserSpec = { kind: string; path: string }

/** Turns a glob such as `**\/TestResults/*.trx` into a regular expression over `/`-separated relative paths. */
export function globToRegExp(glob: string): RegExp {
  let pattern = ""
  let index = 0
  const normalized = glob.replace(/\\/g, "/").replace(/^\.\//, "")
  while (index < normalized.length) {
    const char = normalized[index]!
    if (char === "*" && normalized[index + 1] === "*") {
      index += 2
      if (normalized[index] === "/") {
        pattern += "(?:.*/)?"
        index += 1
      } else {
        pattern += ".*"
      }
      continue
    }

    if (char === "*") {
      pattern += "[^/]*"
    } else if (char === "?") {
      pattern += "[^/]"
    } else {
      pattern += char.replace(/[.+^${}()|[\]\\]/g, "\\$&")
    }
    index += 1
  }

  return new RegExp(`^${pattern}$`)
}

type Candidate = { path: string; name: string; kind: string; modifiedAt: number; size: number }

/** Every file under `root` that a parser glob matches, skipping `.git` and `node_modules`, bounded by MAX_WALKED_ENTRIES. */
function walkFiles(root: string): Array<{ relativePath: string; full: string; modifiedAt: number; size: number }> {
  const found: Array<{ relativePath: string; full: string; modifiedAt: number; size: number }> = []
  let entries = 0
  const stack = [root]
  while (stack.length > 0 && entries < MAX_WALKED_ENTRIES) {
    const directory = stack.pop()!
    let children
    try {
      children = readdirSync(directory, { withFileTypes: true })
    } catch {
      continue
    }

    for (const child of children) {
      entries += 1
      if (entries >= MAX_WALKED_ENTRIES) break
      const full = join(directory, child.name)
      if (child.isDirectory()) {
        if (!SKIPPED_DIRECTORIES.has(child.name)) stack.push(full)
        continue
      }

      if (!child.isFile()) continue
      try {
        const stats = statSync(full)
        found.push({ relativePath: relative(root, full).split(sep).join("/"), full, modifiedAt: stats.mtimeMs, size: stats.size })
      } catch {
        // A file that vanished during the walk is not a result.
      }
    }
  }

  return found
}

export type ResultCollection = { files: ResultFileInput[]; skipped: string[] }

/**
 * Collects the result files of a run (design D8): files matching a parser glob under the working tree, modified since the run
 * started, newest first. Files over the size limit are listed as skipped; no more than MAX_RESULT_FILES are returned. The
 * content is read as bytes and never parsed here: the server parses it with hardened XML rules.
 */
export function collectResultFiles(input: { root: string; parsers: readonly ResultParserSpec[]; since: number }): ResultCollection {
  if (input.parsers.length === 0) {
    return { files: [], skipped: [] }
  }

  const matchers = input.parsers.map((parser) => ({ kind: parser.kind, regexp: globToRegExp(parser.path) }))
  const candidates: Candidate[] = []
  for (const file of walkFiles(input.root)) {
    if (file.modifiedAt < input.since) continue
    const matcher = matchers.find((entry) => entry.regexp.test(file.relativePath))
    if (matcher === undefined) continue
    candidates.push({ path: file.full, name: file.relativePath, kind: matcher.kind, modifiedAt: file.modifiedAt, size: file.size })
  }

  candidates.sort((left, right) => right.modifiedAt - left.modifiedAt || left.name.localeCompare(right.name))
  const files: ResultFileInput[] = []
  const skipped: string[] = []
  for (const candidate of candidates) {
    if (files.length >= MAX_RESULT_FILES) {
      skipped.push(`${candidate.name} (more than ${MAX_RESULT_FILES} files)`)
      continue
    }

    if (candidate.size > MAX_RESULT_FILE_BYTES) {
      skipped.push(`${candidate.name} (larger than 2 MiB)`)
      continue
    }

    try {
      files.push({ kind: candidate.kind, name: candidate.name, content: new Uint8Array(readFileSync(candidate.path)) })
    } catch {
      skipped.push(`${candidate.name} (unreadable)`)
    }
  }

  return { files, skipped }
}
