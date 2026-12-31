import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"
import type { HagiApi, SessionBatchResult } from "../../runtime/hagiApi"
import { readBatchItems } from "../../runtime/inputLoader"
import { readEntry, type BatchEntry, type BatchMember } from "../backlog/batch"

/**
 * `--batch` of the session cleanup commands: many entries in one server call. Each entry succeeds or fails on its own, the
 * results follow the order of the entries, and the command exits non-zero when any entry failed. Nothing is read first.
 */

/** The most entries the server takes in one batch. */
export const MAX_SESSION_BATCH_ITEMS = 1000

export function addSessionBatchOption(command: Command, entry: string): Command {
  return command.option(
    "--batch <file>",
    `Many in one call, each succeeding or failing on its own (- reads stdin): a JSON array or one JSON per line, at most ${MAX_SESSION_BATCH_ITEMS}. Entry: ${entry}.`,
  )
}

/** A required text member of an entry, or of a command line option. */
export function requireText(entry: BatchEntry, name: string): string {
  const value = entry[name]
  if (typeof value !== "string" || !value.trim()) {
    throw new CliUsageError(`"${name}" is required.`)
  }
  return value.trim()
}

/** Refuses the command line options that name one object, which the entries of a batch do themselves. */
export function refuseSessionOptions(options: object, names: Record<string, string>): void {
  for (const [name, flag] of Object.entries(names)) {
    if ((options as BatchEntry)[name] !== undefined) {
      throw new CliUsageError(`${flag} cannot be used with --batch: put it in the entries.`)
    }
  }
}

export type SessionBatch<Input> = {
  /** The member a bare string entry stands for. */
  idKey: string
  members: Record<string, BatchMember>
  /** Command line options that are defaults for the entries that leave them out. */
  defaults?: BatchEntry
  build: (entry: BatchEntry) => Input
  send: (api: HagiApi, inputs: Input[]) => Promise<SessionBatchResult[]>
  /** The human summary, as in "Archived". */
  done: string
}

export async function runSessionBatch<Input>(command: Command, dependencies: AppDependencies, file: string, batch: SessionBatch<Input>): Promise<void> {
  const defaults = Object.fromEntries(Object.entries(batch.defaults ?? {}).filter(([, value]) => value !== undefined))
  const inputs = (await readBatchItems(file, MAX_SESSION_BATCH_ITEMS)).map((raw, position) => {
    try {
      return batch.build({ ...defaults, ...readEntry(raw, batch.members, batch.idKey) })
    } catch (error) {
      throw error instanceof CliUsageError ? new CliUsageError(`Item ${position + 1}: ${error.message}`) : error
    }
  })

  const context = createCommandContext(command, dependencies)
  const results = await batch.send(context.api, inputs)
  const failed = results.filter((result) => !result.success).length
  const succeeded = results.length - failed
  const lines = results.map((result) =>
    [result.sessionId, result.success ? "ok" : `failed ${result.errorStatus ?? ""}`.trim(), result.message].join("\t"),
  )
  context.io.stdout(
    context.outputJson
      ? formatJson({ results, count: results.length, succeeded, failed })
      : `${batch.done} ${succeeded} of ${results.length}.\n${lines.join("\n")}\n`,
  )
  if (failed > 0) {
    throw new CliOperationFailedError(`${failed} of ${results.length} items failed; see the results.`)
  }
}
