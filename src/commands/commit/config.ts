import { readFile } from "node:fs/promises"
import path from "node:path"
import { parse } from "yaml"
import { CliUsageError } from "../../runtime/errors"
import { COMMIT_TYPES } from "./classify"

/** The repository's own commit settings. The file sits in the working tree, next to `monospecs.yaml`. */
export const COMMIT_CONFIG_PATH = ".hagicode/git.yaml"

export type RuleSeverity = "block" | "warn" | "off"

export type CustomGroup = { id: string; match: string[]; type: string | null }

export type CommitConfig = {
  /** Repository-relative path of the file that was read, or null when the repository has none. */
  path: string | null
  /** Free text for whoever writes the commits: traits of this repository the tool cannot detect. */
  notes: string[]
  language: "zh" | "en" | null
  scope: "required" | "optional" | "none"
  types: string[]
  headerMaxLength: number
  descriptionMaxLength: number
  /** Paths that must never be committed: a block finding unless the caller allows it. */
  never: string[]
  /** Paths whose commit is worth a warning. */
  warn: string[]
  /** Paths exempt from the built-in findings, such as test fixtures that hold fake keys. `never` still applies. */
  allow: string[]
  largeFileBytes: number
  hugeFileBytes: number
  /** Deleting this many files from one directory is worth a warning. */
  massDeleteCount: number
  rules: Record<string, RuleSeverity>
  groups: CustomGroup[]
}

export const DEFAULT_CONFIG: CommitConfig = {
  path: null,
  notes: [],
  language: null,
  scope: "optional",
  types: [...COMMIT_TYPES],
  headerMaxLength: 72,
  descriptionMaxLength: 140,
  never: [],
  warn: [],
  allow: [],
  largeFileBytes: 1024 * 1024,
  hugeFileBytes: 10 * 1024 * 1024,
  massDeleteCount: 20,
  rules: {},
  groups: [],
}

const TOP_KEYS = ["version", "notes", "commit", "files", "rules", "groups"]
const COMMIT_KEYS = ["language", "scope", "types", "headerMaxLength", "descriptionMaxLength"]
const FILES_KEYS = ["never", "warn", "allow", "largeFileBytes", "hugeFileBytes", "massDeleteCount"]

type Raw = Record<string, unknown>

const isObject = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value)

function strings(value: unknown, label: string, problems: string[]): string[] {
  if (value === undefined || value === null) {
    return []
  }
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.trim() === "")) {
    problems.push(`${label} must be a list of non-empty strings.`)
    return []
  }
  return value.map((item) => item.trim())
}

function integer(value: unknown, label: string, problems: string[], fallback: number, min = 1): number {
  if (value === undefined) {
    return fallback
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
    problems.push(`${label} must be a whole number of at least ${min}.`)
    return fallback
  }
  return value
}

function unknownKeys(section: Raw, allowed: string[], label: string, problems: string[]) {
  for (const key of Object.keys(section)) {
    if (!allowed.includes(key)) {
      problems.push(`${label}${key} is not a known setting (known: ${allowed.join(", ")}).`)
    }
  }
}

/**
 * Reads and checks the document. Every problem is listed at once, and an unknown key is a problem: a typo in `never`
 * must not silently turn the protection off.
 */
export function parseCommitConfig(text: string, relativePath: string, knownRules: readonly string[]): CommitConfig {
  let document: unknown
  try {
    document = parse(text)
  } catch (error) {
    throw new CliUsageError(`${relativePath} is not valid YAML: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`)
  }
  if (document === null || document === undefined) {
    return { ...DEFAULT_CONFIG, path: relativePath }
  }
  const problems: string[] = []
  if (!isObject(document)) {
    throw new CliUsageError(`${relativePath} must be a YAML mapping.`)
  }
  unknownKeys(document, TOP_KEYS, "", problems)
  if (document.version !== undefined && document.version !== 1) {
    problems.push("version must be 1.")
  }
  const config: CommitConfig = { ...DEFAULT_CONFIG, path: relativePath, types: [...DEFAULT_CONFIG.types], rules: {}, groups: [] }
  config.notes = strings(document.notes, "notes", problems)

  if (document.commit !== undefined) {
    if (!isObject(document.commit)) {
      problems.push("commit must be a mapping.")
    } else {
      const section = document.commit
      unknownKeys(section, COMMIT_KEYS, "commit.", problems)
      if (section.language !== undefined) {
        if (section.language === "zh" || section.language === "en") {
          config.language = section.language
        } else {
          problems.push("commit.language must be zh or en.")
        }
      }
      if (section.scope !== undefined) {
        if (section.scope === "required" || section.scope === "optional" || section.scope === "none") {
          config.scope = section.scope
        } else {
          problems.push("commit.scope must be required, optional or none.")
        }
      }
      if (section.types !== undefined) {
        const types = strings(section.types, "commit.types", problems)
        const unknown = types.filter((type) => !COMMIT_TYPES.includes(type as (typeof COMMIT_TYPES)[number]))
        if (unknown.length > 0) {
          problems.push(`commit.types may only hold ${COMMIT_TYPES.join(", ")}; not ${unknown.join(", ")}.`)
        } else if (types.length > 0) {
          config.types = types
        }
      }
      config.headerMaxLength = integer(section.headerMaxLength, "commit.headerMaxLength", problems, config.headerMaxLength, 20)
      config.descriptionMaxLength = integer(section.descriptionMaxLength, "commit.descriptionMaxLength", problems, config.descriptionMaxLength, 20)
    }
  }

  if (document.files !== undefined) {
    if (!isObject(document.files)) {
      problems.push("files must be a mapping.")
    } else {
      const section = document.files
      unknownKeys(section, FILES_KEYS, "files.", problems)
      config.never = strings(section.never, "files.never", problems)
      config.warn = strings(section.warn, "files.warn", problems)
      config.allow = strings(section.allow, "files.allow", problems)
      config.largeFileBytes = integer(section.largeFileBytes, "files.largeFileBytes", problems, config.largeFileBytes)
      config.hugeFileBytes = integer(section.hugeFileBytes, "files.hugeFileBytes", problems, config.hugeFileBytes)
      config.massDeleteCount = integer(section.massDeleteCount, "files.massDeleteCount", problems, config.massDeleteCount, 2)
    }
  }

  if (document.rules !== undefined) {
    if (!isObject(document.rules)) {
      problems.push("rules must be a mapping from a rule id to block, warn or off.")
    } else {
      for (const [rule, severity] of Object.entries(document.rules)) {
        if (!knownRules.includes(rule)) {
          problems.push(`rules.${rule} is not a known rule (known: ${knownRules.join(", ")}).`)
        } else if (severity === "block" || severity === "warn" || severity === "off") {
          config.rules[rule] = severity
        } else {
          problems.push(`rules.${rule} must be block, warn or off.`)
        }
      }
    }
  }

  if (document.groups !== undefined) {
    if (!Array.isArray(document.groups)) {
      problems.push("groups must be a list.")
    } else {
      document.groups.forEach((entry, index) => {
        const label = `groups[${index}]`
        if (!isObject(entry)) {
          problems.push(`${label} must be a mapping with id, match and optionally type.`)
          return
        }
        unknownKeys(entry, ["id", "match", "type"], `${label}.`, problems)
        const match = strings(entry.match, `${label}.match`, problems)
        if (typeof entry.id !== "string" || entry.id.trim() === "") {
          problems.push(`${label}.id is required.`)
        }
        if (match.length === 0) {
          problems.push(`${label}.match must list at least one path pattern.`)
        }
        const type = typeof entry.type === "string" ? entry.type : null
        if (entry.type !== undefined && (type === null || !COMMIT_TYPES.includes(type as (typeof COMMIT_TYPES)[number]))) {
          problems.push(`${label}.type must be one of ${COMMIT_TYPES.join(", ")}.`)
        }
        config.groups.push({ id: typeof entry.id === "string" ? entry.id.trim() : "", match, type })
      })
    }
  }

  if (config.hugeFileBytes <= config.largeFileBytes) {
    problems.push("files.hugeFileBytes must be larger than files.largeFileBytes.")
  }
  if (problems.length > 0) {
    throw new CliUsageError(`${relativePath} is not valid:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`)
  }
  return config
}

/** The repository's settings, or the defaults when it has no `.hagicode/git.yaml`. A file that exists but is wrong is an error. */
export async function loadCommitConfig(root: string, knownRules: readonly string[]): Promise<CommitConfig> {
  let text: string
  try {
    text = await readFile(path.join(root, COMMIT_CONFIG_PATH), "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { ...DEFAULT_CONFIG, types: [...DEFAULT_CONFIG.types], rules: {}, groups: [] }
    }
    throw new CliUsageError(`${COMMIT_CONFIG_PATH} could not be read: ${(error as Error).message}`)
  }
  return parseCommitConfig(text, COMMIT_CONFIG_PATH, knownRules)
}

/**
 * A gitignore-like pattern. A pattern without a slash matches a file or directory name at any depth; one with a slash is
 * anchored at the repository root. `**` crosses directories, `*` and `?` do not. A trailing slash means everything below.
 */
export function matchesPattern(pattern: string, filePath: string): boolean {
  let source = pattern.replace(/^\.\//, "")
  if (source.endsWith("/")) {
    source = `${source}**`
  }
  const anchored = source.includes("/")
  const body = source.replace(/^\//, "")
  let expression = ""
  for (let i = 0; i < body.length; i += 1) {
    const char = body[i]
    if (char === "*") {
      if (body[i + 1] === "*") {
        const slash = body[i + 2] === "/"
        expression += slash ? "(?:.*/)?" : ".*"
        i += slash ? 2 : 1
      } else {
        expression += "[^/]*"
      }
    } else if (char === "?") {
      expression += "[^/]"
    } else {
      expression += char.replace(/[.+^${}()|[\]\\]/g, "\\$&")
    }
  }
  const regex = new RegExp(anchored ? `^${expression}$` : `(?:^|/)${expression}(?:/.*)?$`)
  return regex.test(filePath)
}

export function matchesAny(patterns: readonly string[], filePath: string): boolean {
  return patterns.some((pattern) => matchesPattern(pattern, filePath))
}
