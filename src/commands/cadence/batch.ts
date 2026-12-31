import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import type { HagiApi } from "../../runtime/hagiApi"
import { readBatchItems } from "../../runtime/inputLoader"
import { readEntry, type BatchEntry, type BatchMember } from "../backlog/batch"
import { requireProjectId, type ProjectOption } from "./shared"

/** `--batch` of the Cadence write verbs: many entries in one server call, all or nothing. Nothing is read before the write. */

/** The most entries the server takes in one batch. */
export const MAX_CADENCE_BATCH_ITEMS = 1000

export function addCadenceBatchOption(command: Command, entry: string): Command {
  return command.option(
    "--batch <file>",
    `Many in one call, all or nothing (- reads stdin): a JSON array or one JSON per line, at most ${MAX_CADENCE_BATCH_ITEMS}. Entry: ${entry}.`,
  )
}

/** Refuses the command line options that name one object, which the entries of a batch do themselves. */
export function refuseWithBatch(options: object, names: Record<string, string>): void {
  for (const [name, flag] of Object.entries(names)) {
    if ((options as BatchEntry)[name] !== undefined) {
      throw new CliUsageError(`${flag} cannot be used with --batch: put it in the entries.`)
    }
  }
}

/** An entry that is a whole JSON document. */
export function documentEntry(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new CliUsageError("must be a JSON object.")
  }
  return raw as Record<string, unknown>
}

/** A replacement document, which names its target with its own `id`. */
export function replacementEntry(raw: unknown): { id: string; body: Record<string, unknown> } {
  const body = documentEntry(raw)
  return { id: requireMember(body, "id"), body }
}

/** An entry with the named members, or a bare id string. `defaults` are the options of the command line. */
export function memberEntry(raw: unknown, members: Record<string, BatchMember>, defaults: BatchEntry = {}): BatchEntry {
  const given = Object.fromEntries(Object.entries(defaults).filter(([, value]) => value !== undefined))
  return { ...given, ...readEntry(raw, { ...members, id: "text" }, "id") }
}

export function requireMember(entry: BatchEntry, name: string): string {
  const value = entry[name]
  if (typeof value !== "string" || !value.trim()) {
    throw new CliUsageError(`"${name}" is required.`)
  }
  return value.trim()
}

export type CadenceBatch<Input, Result> = {
  build: (raw: unknown) => Input
  send: (api: HagiApi, projectId: string, inputs: Input[]) => Promise<Result[]>
  /** The human summary, as in "Created". */
  done: string
  line: (result: Result) => string
}

export async function runCadenceBatch<Input, Result>(
  command: Command,
  dependencies: AppDependencies,
  options: ProjectOption & { batch?: string },
  batch: CadenceBatch<Input, Result>,
): Promise<void> {
  const projectId = requireProjectId(options)
  const inputs = (await readBatchItems(options.batch ?? "", MAX_CADENCE_BATCH_ITEMS)).map((raw, position) => {
    try {
      return batch.build(raw)
    } catch (error) {
      throw error instanceof CliUsageError ? new CliUsageError(`Item ${position + 1}: ${error.message}`) : error
    }
  })

  const context = createCommandContext(command, dependencies)
  const results = await batch.send(context.api, projectId, inputs)
  context.io.stdout(
    context.outputJson ? formatJson({ results, count: results.length }) : `${batch.done} ${results.length}.\n${results.map(batch.line).join("\n")}\n`,
  )
}
