import { createHash } from "node:crypto"
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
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
}

/** `modifiedAt` is only ever removed: the index holds nothing that depends on when it was built. */
export type PromptIndexFieldName = keyof PromptIndexFields | "modifiedAt"

export type PromptIndexChange = {
  prompt: string
  field: PromptIndexFieldName
  from: string | undefined
  /** Absent when the line was removed. */
  to?: string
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
  /** Whether `text` differs from the file. */
  changed: boolean
  changes: PromptIndexChange[]
  missing: string[]
}

const FIELD_KEYS: readonly (keyof PromptIndexFields)[] = ["version", "size", "sha256"]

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
  }
}

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex")
}

type EntryLine = { name: string; start: number }

/**
 * Rewrites the `prompts:` entries of the index text, changing only the values that differ.
 * Comments, key order, quoting and every other line are kept as they are. A missing key is appended to its entry.
 * The timestamp lines (`updatedAt`, each entry's `modifiedAt`) are removed; Git history holds those times.
 */
export function rewriteIndexText(indexText: string, updates: ReadonlyMap<string, Partial<PromptIndexFields>>): { text: string; changes: PromptIndexChange[] } {
  const lines = indexText.split("\n")
  const changes: PromptIndexChange[] = []
  const out: string[] = []
  let inPrompts = false
  let current: EntryLine | undefined
  let seen = new Set<keyof PromptIndexFields>()
  let entryIndent = "    "

  const flush = (): void => {
    if (!current) {
      return
    }
    const wanted = updates.get(current.name) ?? {}
    for (const field of FIELD_KEYS) {
      const value = wanted[field]
      if (value !== undefined && !seen.has(field) && field !== "version") {
        out.push(`${entryIndent}${field}: ${value}`)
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
        const stamp = /^ {4}modifiedAt:(.*)$/.exec(line)
        if (stamp) {
          changes.push({ prompt: current.name, field: "modifiedAt", from: stamp[1]!.trim().replace(/^['"]|['"]$/g, "") })
          continue
        }
        const field = /^( {4})(version|size|sha256):(.*)$/.exec(line)
        if (field) {
          entryIndent = field[1]!
          const key = field[2] as keyof PromptIndexFields
          seen.add(key)
          const wanted = updates.get(current.name)?.[key]
          if (wanted === undefined) {
            out.push(line)
            continue
          }
          const to = String(wanted)
          const from = field[3]!.trim()
          if (from !== to) {
            changes.push({ prompt: current.name, field: key, from: from.replace(/^['"]|['"]$/g, ""), to })
          }
          out.push(`${field[1]}${key}: ${to}`)
          continue
        }
      }
    }
    if (/^updatedAt:/.test(line)) {
      continue
    }
    out.push(line)
  }
  flush()
  return { text: out.join("\n"), changes }
}

/** Computes the rebuilt index for the prompts directory. Nothing is written here. */
export function rebuildPromptIndex(root: string): PromptIndexRebuild {
  const file = path.join(root, PROMPT_INDEX_RELATIVE_PATH)
  const promptsDir = path.dirname(file)
  if (!existsSync(file)) {
    throw new CliOperationFailedError(`No prompt index at ${file}.`)
  }
  const indexText = readFileSync(file, "utf8")
  const updates = new Map<string, PromptIndexFields>()
  const missing: string[] = []
  const names = promptNames(indexText)
  for (const name of names) {
    if (!existsSync(path.join(promptsDir, name))) {
      missing.push(name)
      continue
    }
    updates.set(name, fieldsFor(promptsDir, name))
  }
  const { text, changes } = rewriteIndexText(indexText, updates)
  return { file, promptsDir, entries: names.length, text, changed: text !== indexText, changes, missing }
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
 * Checks the index against the files without writing.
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
