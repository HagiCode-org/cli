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
}

const PARSER_KINDS = ["trx", "junit"] as const
const POOL_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/

/** Checks what a project file may say, so a bad registration is refused before anything is written. */
export function validateProjectResource(input: ProjectResourceInput): void {
  assertResourceName(input.name)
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
