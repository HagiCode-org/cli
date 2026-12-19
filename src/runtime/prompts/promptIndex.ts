import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"
import { parseDocument } from "yaml"
import { CliOperationFailedError } from "../errors"

/** Where the daily prompt index lives, relative to the project root. */
export const PROMPT_INDEX_RELATIVE_PATH = path.join(".hagicode", "prompts", "index.yaml")

/** The fields of one `prompts:` entry that are derived from the prompt file itself. */
export type PromptIndexFields = {
  version?: string
  size: number
  sha256: string
  modifiedAt: string
}

export type PromptIndexFieldName = "version" | "size" | "sha256" | "modifiedAt"

export type PromptIndexChange = {
  prompt: string
  field: PromptIndexFieldName
  from: string | undefined
  to: string
}

export type PromptIndexDrift = {
  prompt: string
  reason: "missing-file" | "sha256" | "size" | "version"
  expected?: string
  actual?: string
}

export type PromptIndexRebuild = {
  file: string
  promptsDir: string
  /** Number of `prompts:` entries in the index. */
  entries: number
  /** The rewritten index text. Equal to the input when nothing changed. */
  text: string
  changes: PromptIndexChange[]
  missing: string[]
  updatedAt: string
}

const FIELD_KEYS: readonly PromptIndexFieldName[] = ["version", "size", "sha256", "modifiedAt"]

/** Walks up from `start` to the nearest directory that holds the prompt index. Falls back to `start` itself. */
export function findPromptIndexRoot(start: string): string {
  let current = path.resolve(start)
  for (;;) {
    if (existsSync(path.join(current, PROMPT_INDEX_RELATIVE_PATH))) {
      return current
    }
    const parent = path.dirname(current)
    if (parent === current) {
      return path.resolve(start)
    }
    current = parent
  }
}

/** The `version:` value written in a prompt's frontmatter, kept as written (`2.0` stays `2.0`). */
export function readFrontmatterVersion(text: string): string | undefined {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!frontmatter) {
    return undefined
  }
  const line = /^version:[ \t]*(.+?)[ \t]*$/m.exec(frontmatter[1]!)
  if (!line) {
    return undefined
  }
  return line[1]!.replace(/^["']|["']$/g, "")
}

/**
 * The time a prompt was last changed, in the index's `modifiedAt` form. A clean file uses its last commit time, so the
 * value does not move when nobody edits the file. A file with uncommitted changes, or one outside Git, uses its mtime.
 */
export function modifiedAtFor(promptsDir: string, name: string): string {
  try {
    const status = execFileSync("git", ["status", "--porcelain", "--", name], { cwd: promptsDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()
    if (status === "") {
      const committed = execFileSync("git", ["log", "-1", "--format=%cI", "--", name], { cwd: promptsDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()
      if (committed !== "") {
        return withMilliseconds(committed)
      }
    }
  } catch {
    // Not a Git checkout, or Git is not installed: fall through to the mtime.
  }
  return new Date(statSync(path.join(promptsDir, name)).mtimeMs).toISOString().replace("Z", "+00:00")
}

/** `2026-12-16T12:14:21-08:00` becomes `2026-12-16T12:14:21.000-08:00`, the form the index already uses. */
function withMilliseconds(iso: string): string {
  const match = /^(.*?)([+-]\d{2}:\d{2}|Z)$/.exec(iso)
  if (!match) {
    return iso
  }
  const [, head, offset] = match
  return head!.includes(".") ? iso : `${head}.000${offset}`
}

/** The `prompts:` entries of the index, with their names, read from the parsed document. */
export function promptNames(indexText: string): string[] {
  const document = parseDocument(indexText)
  const prompts = document.get("prompts")
  if (prompts === null || prompts === undefined || typeof prompts !== "object" || !("items" in prompts)) {
    return []
  }
  return (prompts as { items: Array<{ key: { value: unknown } }> }).items.map((pair) => String(pair.key.value))
}

/** The fields the index should hold for one prompt, computed from the file on disk. */
export function fieldsFor(promptsDir: string, name: string): PromptIndexFields {
  const bytes = readFileSync(path.join(promptsDir, name))
  const version = readFrontmatterVersion(bytes.toString("utf8"))
  return {
    version,
    size: bytes.byteLength,
    sha256: sha256Hex(bytes),
    modifiedAt: modifiedAtFor(promptsDir, name),
  }
}

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex")
}

function formatValue(field: PromptIndexFieldName, value: string | number): string {
  if (field === "modifiedAt") {
    return `'${value}'`
  }
  return String(value)
}

type EntryLine = { name: string; start: number }

/**
 * Rewrites the `prompts:` entries of the index text, changing only the values that differ.
 * Comments, key order, quoting and every other line are kept as they are. A missing key is appended to its entry.
 */
export function rewriteIndexText(indexText: string, updates: ReadonlyMap<string, Partial<Record<PromptIndexFieldName, string | number>>>, updatedAt: string): { text: string; changes: PromptIndexChange[] } {
  const lines = indexText.split("\n")
  const changes: PromptIndexChange[] = []
  const out: string[] = []
  let inPrompts = false
  let current: EntryLine | undefined
  let seen = new Set<PromptIndexFieldName>()
  let entryIndent = "    "

  const flush = (): void => {
    if (!current) {
      return
    }
    const wanted = updates.get(current.name) ?? {}
    for (const field of FIELD_KEYS) {
      const value = wanted[field]
      if (value !== undefined && !seen.has(field) && field !== "version") {
        out.push(`${entryIndent}${field}: ${formatValue(field, value)}`)
        changes.push({ prompt: current.name, field, from: undefined, to: String(value) })
      }
    }
    current = undefined
    seen = new Set()
  }

  for (const line of lines) {
    if (/^prompts:\s*$/.test(line)) {
      flush()
      inPrompts = true
      out.push(line)
      continue
    }
    if (inPrompts && /^\S/.test(line)) {
      flush()
      inPrompts = false
    }
    if (inPrompts) {
      const header = /^ {2}(\S.*?):\s*$/.exec(line)
      if (header) {
        flush()
        current = { name: header[1]!.replace(/^["']|["']$/g, ""), start: out.length }
        out.push(line)
        continue
      }
      if (current) {
        const field = /^( {4})(version|size|sha256|modifiedAt):(.*)$/.exec(line)
        if (field) {
          entryIndent = field[1]!
          const key = field[2] as PromptIndexFieldName
          seen.add(key)
          const wanted = updates.get(current.name)?.[key]
          if (wanted === undefined) {
            out.push(line)
            continue
          }
          const to = formatValue(key, wanted)
          const from = field[3]!.trim()
          if (from !== to) {
            changes.push({ prompt: current.name, field: key, from: from.replace(/^['"]|['"]$/g, ""), to: String(wanted) })
          }
          out.push(`${field[1]}${key}: ${to}`)
          continue
        }
      }
    }
    if (/^updatedAt:/.test(line)) {
      out.push(`updatedAt: '${updatedAt}'`)
      continue
    }
    out.push(line)
  }
  flush()
  return { text: out.join("\n"), changes }
}

/** Computes the rebuilt index for the prompts directory. Nothing is written here. */
export function rebuildPromptIndex(root: string, now: Date = new Date()): PromptIndexRebuild {
  const file = path.join(root, PROMPT_INDEX_RELATIVE_PATH)
  const promptsDir = path.dirname(file)
  if (!existsSync(file)) {
    throw new CliOperationFailedError(`No prompt index at ${file}.`)
  }
  const indexText = readFileSync(file, "utf8")
  const updates = new Map<string, Partial<Record<PromptIndexFieldName, string | number>>>()
  const missing: string[] = []
  const names = promptNames(indexText)
  for (const name of names) {
    if (!existsSync(path.join(promptsDir, name))) {
      missing.push(name)
      continue
    }
    const fields = fieldsFor(promptsDir, name)
    const entry: Partial<Record<PromptIndexFieldName, string | number>> = { size: fields.size, sha256: fields.sha256, modifiedAt: fields.modifiedAt }
    if (fields.version !== undefined) {
      entry.version = fields.version
    }
    updates.set(name, entry)
  }
  const updatedAt = now.toISOString().replace("Z", "+00:00")
  const { text, changes } = rewriteIndexText(indexText, updates, updatedAt)
  return { file, promptsDir, entries: names.length, text, changes, missing, updatedAt }
}

/** Writes the rebuilt text through a temporary file, so a failed write never leaves a half-written index. */
export function writeIndexText(file: string, text: string): void {
  const temporary = `${file}.${process.pid}.tmp`
  try {
    writeFileSync(temporary, text, "utf8")
    renameSync(temporary, file)
  } catch (error) {
    rmSync(temporary, { force: true })
    throw new CliOperationFailedError(`Cannot write ${file}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

function sameNumber(a: string, b: string): boolean {
  const x = Number(a)
  const y = Number(b)
  return Number.isFinite(x) && Number.isFinite(y) ? x === y : a === b
}

/**
 * Checks the index against the files without writing. `modifiedAt` is not compared: it changes with Git state, not with content.
 * Returns one drift per entry whose checksum, size or version no longer matches its prompt file.
 */
export function checkPromptIndex(root: string): PromptIndexDrift[] {
  const file = path.join(root, PROMPT_INDEX_RELATIVE_PATH)
  if (!existsSync(file)) {
    throw new CliOperationFailedError(`No prompt index at ${file}.`)
  }
  const promptsDir = path.dirname(file)
  const document = parseDocument(readFileSync(file, "utf8"))
  const drift: PromptIndexDrift[] = []
  const prompts = document.get("prompts") as { items?: Array<{ key: { value: unknown }; value: unknown }> } | undefined
  for (const pair of prompts?.items ?? []) {
    const name = String(pair.key.value)
    const entry = pair.value as { get: (key: string) => unknown } | undefined
    const indexed = (key: string): string | undefined => {
      const value = entry?.get(key)
      return value === undefined || value === null ? undefined : String(value)
    }
    const target = path.join(promptsDir, name)
    if (!existsSync(target)) {
      drift.push({ prompt: name, reason: "missing-file" })
      continue
    }
    const fields = fieldsFor(promptsDir, name)
    if (indexed("sha256") !== fields.sha256) {
      drift.push({ prompt: name, reason: "sha256", expected: fields.sha256, actual: indexed("sha256") })
    }
    if (indexed("size") !== String(fields.size)) {
      drift.push({ prompt: name, reason: "size", expected: String(fields.size), actual: indexed("size") })
    }
    if (fields.version !== undefined && !sameNumber(indexed("version") ?? "", fields.version)) {
      drift.push({ prompt: name, reason: "version", expected: fields.version, actual: indexed("version") })
    }
  }
  return drift
}
