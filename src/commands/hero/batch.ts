import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"
import type { HagiApi, HeroBatchResult } from "../../runtime/hagiApi"
import { readBatchItems } from "../../runtime/inputLoader"
import { readEntry, type BatchEntry, type BatchMember } from "../backlog/batch"

/**
 * `--batch` of the Hero and Hero model writes: many entries in one server call. Each entry succeeds or fails on its own, the
 * results follow the order of the entries, and the command exits non-zero when any entry failed. The server reads what a
 * write needs, so nothing is read first; it also reports a missing or unknown value on its own entry.
 */

/** The most entries the server takes in one batch. */
export const MAX_HERO_BATCH_ITEMS = 1000

export function addHeroBatchOption(command: Command, entry: string): Command {
  return command.option(
    "--batch <file>",
    `Many in one call, each succeeding or failing on its own (- reads stdin): a JSON array or one JSON per line, at most ${MAX_HERO_BATCH_ITEMS}. Entry: ${entry}.`,
  )
}

export type HeroBatch<Input> = {
  /** The entries, turned into what `send` takes. A thrown usage error is reported with the entry's position. */
  build: (raw: unknown) => Input
  send: (api: HagiApi, inputs: Input[]) => Promise<HeroBatchResult[]>
  /** The human summary, as in "Deleted". */
  done: string
}

export async function runHeroBatch<Input>(command: Command, dependencies: AppDependencies, file: string, batch: HeroBatch<Input>): Promise<void> {
  const inputs = (await readBatchItems(file, MAX_HERO_BATCH_ITEMS)).map((raw, position) => {
    try {
      return batch.build(raw)
    } catch (error) {
      throw error instanceof CliUsageError ? new CliUsageError(`Item ${position + 1}: ${error.message}`) : error
    }
  })

  const context = createCommandContext(command, dependencies)
  const results = await batch.send(context.api, inputs)
  const failed = results.filter((result) => !result.success).length
  const succeeded = results.length - failed
  context.io.stdout(
    context.outputJson
      ? formatJson({ results, count: results.length, succeeded, failed })
      : `${batch.done} ${succeeded} of ${results.length}.\n${results.map(line).join("\n")}\n`,
  )
  if (failed > 0) {
    throw new CliOperationFailedError(`${failed} of ${results.length} items failed; see the results.`)
  }
}

function line(result: HeroBatchResult): string {
  const sync = result.syncImpact?.affectedHeroCount
    ? ` ${result.syncImpact.affectedHeroCount} Heroes keep the old values; sync token ${result.syncImpact.syncToken}`
    : ""
  return [
    result.name || result.modelId || "-",
    result.heroId || result.agentCliId || result.id || "-",
    result.success ? "ok" : `failed ${result.errorStatus ?? ""}`.trim(),
    `${result.message}${sync}`,
  ].join("\t")
}

/** The options given on the command line that are defaults for the entries, under their entry names. */
export function heroBatchDefaults(options: object, members: Record<string, BatchMember>): BatchEntry {
  return Object.fromEntries(
    Object.keys(members).flatMap((name) => {
      const value = (options as BatchEntry)[name]
      return value === undefined || (Array.isArray(value) && value.length === 0) ? [] : [[name, value]]
    }),
  )
}

export { readEntry, type BatchEntry, type BatchMember }
