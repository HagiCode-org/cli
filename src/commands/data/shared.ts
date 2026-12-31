import { hostname } from "node:os"
import type { Command } from "commander"
import { collectRepeatable, parseWholeInt } from "../../formatters/object"
import { addJsonOption, normalizeOptionalString, type CommandContext } from "../../runtime/commandContext"
import type { DataFilter, DataScope } from "../../runtime/dataTypes"
import { CliCommandExitError, CliUsageError, EXIT_CODES } from "../../runtime/errors"
import { readBatchItems } from "../../runtime/inputLoader"

export type ScopeOptions = { project?: string; shared?: boolean; vault?: string; writer?: string }

export function addScopeOptions(command: Command): Command {
  return addJsonOption(command)
    .option("--project <id|name>", "Project to read or write. Defaults to HAGI_PROJECT_ID.")
    .option("--shared", "Use the shared/ directory instead of a project directory.")
    .option("--vault <id>", "A data vault other than the built-in one.")
}

export function addWriterOption(command: Command): Command {
  return command.option("--writer <name>", "Who writes, for scripts outside a session. HAGI_SESSION_ID wins over it; the default is cli.")
}

/** `--shared` or `--project`, else `HAGI_PROJECT_ID`. With `required` false, none of them means every directory. */
export function resolveScope(options: ScopeOptions, env: NodeJS.ProcessEnv, required = true): DataScope {
  const explicit = normalizeOptionalString(options.project)
  if (options.shared && explicit) {
    throw new CliUsageError("Give --shared or --project, not both.")
  }

  const vaultId = normalizeOptionalString(options.vault)
  if (options.shared) {
    return { vaultId, shared: true }
  }

  const project = explicit ?? (required ? normalizeOptionalString(env.HAGI_PROJECT_ID) : undefined)
  if (required && !project) {
    throw new CliUsageError("No project: give --project <id|name> or --shared (HAGI_PROJECT_ID is not set).")
  }

  return { vaultId, project, shared: false }
}

export function writerIdentity(options: ScopeOptions, env: NodeJS.ProcessEnv): { writer: string; machine: string } {
  return { writer: normalizeOptionalString(env.HAGI_SESSION_ID) ?? normalizeOptionalString(options.writer) ?? "cli", machine: hostname() }
}

function parsePair(raw: string, flag: string): DataFilter {
  const index = raw.indexOf("=")
  const field = raw.slice(0, index).trim()
  if (index < 0 || !field) {
    throw new CliUsageError(`${flag} must look like name=value, got "${raw}".`)
  }

  return { field, value: raw.slice(index + 1) }
}

export function addWhereOption(command: Command): Command {
  return command.option("--where <field=value>", "Keep matches of this field. Repeat to require several.", collectRepeatable)
}

export function parseWhere(values: string[] | undefined): DataFilter[] {
  return (values ?? []).map((raw) => parsePair(raw, "--where"))
}

export function parseDataObject(raw: string): Record<string, unknown> {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new CliUsageError("--data must be a JSON object, and it is not valid JSON.")
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new CliUsageError("--data must be a JSON object.")
  }

  return value as Record<string, unknown>
}

/** `--data` merged with `--field name=value`; a field wins over the same name in `--data`. */
export function buildFieldsJson(data: string | undefined, fields: string[] | undefined): string {
  const merged = new Map(Object.entries(data === undefined ? {} : parseDataObject(data)))
  for (const raw of fields ?? []) {
    const pair = parsePair(raw, "--field")
    merged.set(pair.field, pair.value)
  }

  return JSON.stringify(Object.fromEntries(merged))
}

const UNIT_MS: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 }

/** A span back from now (`24h`, `7d`) or a time, as the ISO text the server takes. */
export function parseTime(raw: string | undefined, flag: string, now: () => number = Date.now): string | undefined {
  const value = normalizeOptionalString(raw)
  if (!value) {
    return undefined
  }

  const span = /^(\d+)([smhdw])$/.exec(value)
  const time = span ? now() - Number(span[1]) * UNIT_MS[span[2]] : Date.parse(value)
  const date = new Date(time)
  if (Number.isNaN(date.getTime())) {
    throw new CliUsageError(`${flag} must be a span such as 24h or 7d, or an ISO 8601 time.`)
  }

  return date.toISOString()
}

export function parseLimit(raw: string | undefined, flag = "--limit", min = 1): number {
  return raw === undefined ? 0 : parseWholeInt(raw, flag, min)
}

export function parseExpectRevision(raw: string | undefined): number | undefined {
  return raw === undefined ? undefined : parseWholeInt(raw, "--expect-revision")
}

/** Ends with a data exit code after the command already printed its result. */
export function dataExit(code: "DATA_NOT_FOUND" | "DATA_DUPLICATE"): CliCommandExitError {
  return new CliCommandExitError("", EXIT_CODES[code], { reported: true })
}

export function warnSkippedLines(context: CommandContext, skipped: number): void {
  if (skipped > 0) {
    context.io.stderr(`Skipped ${skipped} unreadable line(s) in the data file.\n`)
  }
}

export function noteTruncated(context: CommandContext, shown: number, total: number): void {
  if (shown < total) {
    context.io.stderr(`Showing ${shown} of ${total}. Use --limit and --offset for the rest.\n`)
  }
}

/** The most items the server takes in one batch. */
export const MAX_BATCH_ITEMS = 1000

export function addBatchOption(command: Command, shape: string): Command {
  return command.option("--batch <file>", `Many items in one call (- reads stdin): a JSON array or one JSON per line, at most ${MAX_BATCH_ITEMS}. Item: ${shape}.`)
}

/** Refuses the options that describe one item next to `--batch`. */
export function refuseWithBatch(options: Record<string, unknown>, flags: Record<string, string>): void {
  const given = Object.entries(flags).filter(([name]) => options[name] !== undefined)
  if (given.length > 0) {
    throw new CliUsageError(`${given.map(([, flag]) => flag).join(", ")} cannot be used with --batch: put it in the items.`)
  }
}

/** The items of `--batch` as objects. Only the named members are accepted, so a misspelled one is not silently dropped. */
export async function readDataItems(source: string, members: readonly string[], allowKeys = false): Promise<Record<string, unknown>[]> {
  return (await readBatchItems(source, MAX_BATCH_ITEMS)).map((item, position) => {
    const value = allowKeys && typeof item === "string" ? { key: item } : item
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new CliUsageError(`Item ${position + 1} must be a JSON object${allowKeys ? " or a key string" : ""}.`)
    }

    const unknown = Object.keys(value).filter((name) => !members.includes(name))
    if (unknown.length > 0) {
      throw new CliUsageError(`Item ${position + 1} has unknown member(s) ${unknown.join(", ")}; use ${members.join(", ")}. Business fields go inside "data".`)
    }

    return value as Record<string, unknown>
  })
}

export function itemText(item: Record<string, unknown>, name: string, position: number, fallback?: string): string {
  const value = item[name] ?? fallback
  if (typeof value !== "string" || !value.trim()) {
    throw new CliUsageError(`Item ${position + 1} needs "${name}".`)
  }

  return value
}

export function itemFieldsJson(item: Record<string, unknown>, position: number): string {
  const data = item.data ?? {}
  if (typeof data !== "object" || Array.isArray(data)) {
    throw new CliUsageError(`Item ${position + 1}: "data" must be a JSON object.`)
  }

  return JSON.stringify(data)
}

export function itemRevision(item: Record<string, unknown>, position: number): number | undefined {
  const value = item.expectRevision
  if (value !== undefined && !(Number.isInteger(value) && (value as number) >= 0)) {
    throw new CliUsageError(`Item ${position + 1}: "expectRevision" must be a whole number.`)
  }

  return value as number | undefined
}
