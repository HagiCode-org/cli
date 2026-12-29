import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { isMap, parseDocument, YAMLMap, type Document } from "yaml"
import { CliUsageError } from "../errors"
import { assertResourceName } from "./definitions"
import { parseMemoryBytes, MEMORY_POOL, parseCount } from "./amounts"

/** The project definition file of a working tree: `<top level>/.hagicode/resources.yaml` (design D7). */
export function projectResourceFile(topLevel: string): string {
  return join(topLevel, ".hagicode", "resources.yaml")
}

export type ReportAgentEntry = { name: string; description: string; required: boolean }
export type ParserEntry = { kind: string; path: string }

/** A resource as a project file records it (design D7). Pool sizes and command fields are not part of it. */
export type ProjectResourceInput = {
  name: string
  type: "exclusive" | "rate"
  scope: "directory" | "project"
  /** Pool amounts as the user typed them (`memory=8GiB`, `cpu=4`); validated here, written back as typed. */
  request: Record<string, string>
  pin: boolean
  concurrency?: number
  perHour?: number
  reportAgent?: ReportAgentEntry[]
  parsers?: ParserEntry[]
  /** Display text: it helps to find a resource and takes no part in scheduling. */
  displayName?: string
  description?: string
  tags?: string[]
}

/** The limits the server applies; a project file outside them would be ignored as a whole. */
const MAX_DISPLAY_NAME = 64
const MAX_DESCRIPTION = 500
const MAX_TAG = 32
const MAX_TAGS = 10
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/

/** `--tag a,b --tag c` as a list: trimmed, repeats dropped whatever their case. */
export function parseTagOptions(values: readonly string[]): string[] {
  const tags = new Map<string, string>()
  for (const part of values.flatMap((value) => value.split(","))) {
    const tag = part.trim()
    if (tag.length === 0) continue
    if (tag.length > MAX_TAG || CONTROL.test(tag)) throw new CliUsageError(`--tag '${tag}' must be 1 to ${MAX_TAG} characters on one line.`)
    if (!tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(), tag)
  }
  if (tags.size > MAX_TAGS) throw new CliUsageError(`A resource takes at most ${MAX_TAGS} tags.`)
  return [...tags.values()]
}

export function assertDisplayText(displayName: string | undefined, description: string | undefined): void {
  if (displayName !== undefined && (displayName.trim().length > MAX_DISPLAY_NAME || CONTROL.test(displayName.trim()))) {
    throw new CliUsageError(`--display-name must be at most ${MAX_DISPLAY_NAME} characters on one line.`)
  }
  if (description !== undefined && description.trim().length > MAX_DESCRIPTION) {
    throw new CliUsageError(`--description must be at most ${MAX_DESCRIPTION} characters.`)
  }
}

const PARSER_KINDS = ["trx", "junit"] as const
const POOL_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/

/** Checks what a project file may say, so a bad registration is refused before anything is written. */
export function validateProjectResource(input: ProjectResourceInput): void {
  assertResourceName(input.name)
  assertDisplayText(input.displayName, input.description)
  parseTagOptions(input.tags ?? [])
  if (input.type !== "exclusive" && input.type !== "rate") {
    throw new CliUsageError("--type must be exclusive or rate.")
  }

  if (input.scope !== "directory" && input.scope !== "project") {
    throw new CliUsageError("A project resource is directory or project scope. Host and global resources are registered with --system.")
  }

  for (const [pool, amount] of Object.entries(input.request)) {
    if (!POOL_NAME.test(pool)) throw new CliUsageError(`Invalid pool name '${pool}' in --request.`)
    if (pool === MEMORY_POOL) parseMemoryBytes(amount, "--request memory")
    else parseCount(amount, `--request ${pool}`)
  }

  if (input.type === "rate") {
    if (input.concurrency !== undefined && (!Number.isInteger(input.concurrency) || input.concurrency < 0)) {
      throw new CliUsageError("--concurrency must be a whole number, 0 for no limit.")
    }
    if (input.perHour !== undefined && (!Number.isInteger(input.perHour) || input.perHour < 0)) {
      throw new CliUsageError("--per-hour must be a whole number, 0 for no limit.")
    }
  } else if (input.concurrency !== undefined || input.perHour !== undefined) {
    throw new CliUsageError("--concurrency and --per-hour apply to rate resources only.")
  }

  const seen = new Set<string>()
  for (const entry of input.reportAgent ?? []) {
    if (!/^[a-z0-9_-]+$/.test(entry.name)) throw new CliUsageError(`Invalid report field name '${entry.name}': use a-z, 0-9, '_' or '-'.`)
    if (seen.has(entry.name)) throw new CliUsageError(`Report field '${entry.name}' is named more than once.`)
    seen.add(entry.name)
    if (entry.description.trim().length === 0) throw new CliUsageError(`Report field '${entry.name}' needs a description.`)
  }

  for (const parser of input.parsers ?? []) {
    if (!(PARSER_KINDS as readonly string[]).includes(parser.kind)) throw new CliUsageError(`--parser kind must be one of: ${PARSER_KINDS.join(", ")}.`)
    if (parser.path.trim().length === 0) throw new CliUsageError("--parser needs a glob after the kind.")
  }
}

/** The YAML value of one resource entry, in the shape design D7 gives. */
export function projectResourceValue(input: ProjectResourceInput): Record<string, unknown> {
  // Memory stays as typed (8GiB); every other pool is a count, written as a number.
  const request = Object.fromEntries(Object.entries(input.request).map(([pool, amount]) => [pool, pool === MEMORY_POOL ? amount : Number(amount)]))
  const value: Record<string, unknown> = { type: input.type, scope: input.scope, request, pin: input.pin }
  if (input.type === "rate") {
    value.concurrency = input.concurrency ?? 0
    value.perHour = input.perHour ?? 0
  }

  if ((input.reportAgent?.length ?? 0) > 0 || (input.parsers?.length ?? 0) > 0) {
    const report: Record<string, unknown> = {}
    if ((input.reportAgent?.length ?? 0) > 0) {
      report.agent = input.reportAgent!.map((entry) => ({ name: entry.name, description: entry.description, required: entry.required }))
    }
    if ((input.parsers?.length ?? 0) > 0) {
      report.parsers = input.parsers!.map((parser) => ({ kind: parser.kind, path: parser.path }))
    }
    value.report = report
  }
  if (input.displayName?.trim()) value.displayName = input.displayName.trim()
  if (input.description?.trim()) value.description = input.description.trim()
  if (input.tags && input.tags.length > 0) value.tags = input.tags
  return value
}

/**
 * Adds one resource to the project file (design D7). The file is edited as a YAML document, so comments and the order of the other
 * entries stay as they are. A name already defined in the file is refused. A missing file is created with `version: 1`.
 */
export function addProjectResource(file: string, input: ProjectResourceInput): { created: boolean } {
  validateProjectResource(input)
  const created = !existsSync(file)
  const text = created ? "version: 1\n" : readFileSync(file, "utf8")
  const document: Document = parseDocument(text)
  if (document.errors.length > 0) {
    throw new CliUsageError(`${file} cannot be read: ${document.errors[0]!.message}`)
  }

  if (!document.has("version")) {
    document.set("version", 1)
  }

  const resources = document.get("resources")
  if (resources !== undefined && resources !== null && !isMap(resources)) {
    throw new CliUsageError(`${file}: 'resources' must be a mapping.`)
  }

  if (resources !== undefined && resources !== null && isMap(resources) && resources.has(input.name)) {
    throw new CliUsageError(`${input.name} is already defined in ${file}. Edit that entry, or choose another name.`)
  }

  // An absent or empty `resources` (including the flow form `{}`) becomes a block mapping, so the entries are written in block style.
  if (!resources || !isMap(resources) || resources.items.length === 0) {
    document.set("resources", new YAMLMap())
  }

  document.setIn(["resources", input.name], projectResourceValue(input))
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, String(document), "utf8")
  return { created }
}
