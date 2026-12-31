import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import { resolveBacklogCaller } from "../../runtime/backlogActor"
import type { BacklogActorInput, BacklogItemDto, BacklogMilestoneDto } from "../../runtime/backlogMapping"
import { CliUsageError } from "../../runtime/errors"
import type { HagiApi } from "../../runtime/hagiApi"
import { readBatchItems } from "../../runtime/inputLoader"
import { backlogActorFlags } from "./options"

/**
 * `--batch` of the Backlog write verbs: many entries in one server call, all or nothing. An entry uses the option names of the
 * command (camelCase); an option given on the command line is the default for the entries that leave it out. Each entry is
 * checked by the same code as a single write, and the server reads the revisions, so nothing is read before the write.
 */

/** The most entries the server takes in one batch. */
export const MAX_BACKLOG_BATCH_ITEMS = 1000

export type BatchMember = "text" | "list" | "flag" | "revision" | "integer" | "documents"
export type BatchEntry = Record<string, any>

export function addBacklogBatchOption(command: Command, shape: string): Command {
  return command.option(
    "--batch <file>",
    `Many in one call, all or nothing (- reads stdin): a JSON array or one JSON per line, at most ${MAX_BACKLOG_BATCH_ITEMS}. Entry: ${shape}. Other options are defaults for the entries.`,
  )
}

type BatchWrite = { item?: BacklogItemDto | null; milestone?: BacklogMilestoneDto | null }

export type BacklogBatch<Input> = {
  /** The entry member that names the object, and what the command line's positional argument would have been. Null for creates. */
  idKey: "itemId" | "milestoneId" | null
  positional?: string
  members: Record<string, BatchMember>
  build: (entry: BatchEntry) => Input
  send: (api: HagiApi, inputs: (Input & { actor: BacklogActorInput })[]) => Promise<BatchWrite[]>
  /** The human summary, as in "Closed". */
  done: string
}

export async function runBacklogBatch<Input>(command: Command, dependencies: AppDependencies, options: BatchEntry, batch: BacklogBatch<Input>): Promise<void> {
  if (batch.positional !== undefined) {
    throw new CliUsageError("Give an ID or --batch, not both: put the IDs in the entries.")
  }
  if (options.revision !== undefined) {
    throw new CliUsageError("--revision cannot be used with --batch: put \"revision\" in the entries.")
  }

  const members: Record<string, BatchMember> = batch.idKey === null ? batch.members : { ...batch.members, [batch.idKey]: "text" }
  const defaults = Object.fromEntries(Object.keys(members).flatMap((name) => (options[name] === undefined ? [] : [[name, options[name]]])))
  const inputs = (await readBatchItems(options.batch, MAX_BACKLOG_BATCH_ITEMS)).map((raw, position) => {
    try {
      return batch.build({ ...defaults, ...readEntry(raw, members, batch.idKey) })
    } catch (error) {
      throw error instanceof CliUsageError ? new CliUsageError(`Item ${position + 1}: ${error.message}`) : error
    }
  })

  const context = createCommandContext(command, dependencies)
  const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
  const results = await batch.send(
    context.api,
    inputs.map((input) => ({ ...input, actor })),
  )
  const lines = results.map((result) => {
    const stored = result.item ?? result.milestone
    return stored ? `${stored.id}\t${stored.status}\trevision ${stored.revision}\t${stored.title}` : "-"
  })
  context.io.stdout(context.outputJson ? formatJson({ results, count: results.length }) : `${batch.done} ${results.length}.\n${lines.join("\n")}\n`)
}

/** One entry with its members checked, so a misspelled name is not silently dropped. A bare string is the ID. */
export function readEntry(raw: unknown, members: Record<string, BatchMember>, idKey: string | null): BatchEntry {
  const value = idKey !== null && typeof raw === "string" ? { [idKey]: raw } : raw
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new CliUsageError(`must be a JSON object${idKey === null ? "" : " or an ID string"}.`)
  }

  const entry: BatchEntry = {}
  for (const [name, member] of Object.entries(value)) {
    const kind = Object.hasOwn(members, name) ? members[name] : undefined
    if (kind === undefined) {
      throw new CliUsageError(`unknown member "${name}"; use ${Object.keys(members).join(", ")}.`)
    }

    if (kind === "text" && typeof member !== "string") {
      throw new CliUsageError(`"${name}" must be a string.`)
    }
    if (kind === "list" && !(Array.isArray(member) && member.every((part) => typeof part === "string"))) {
      throw new CliUsageError(`"${name}" must be an array of strings.`)
    }
    if (kind === "documents" && !Array.isArray(member)) {
      throw new CliUsageError(`"${name}" must be an array.`)
    }
    if (kind === "flag" && typeof member !== "boolean") {
      throw new CliUsageError(`"${name}" must be true or false.`)
    }

    if (kind === "integer" && !Number.isInteger(member)) {
      throw new CliUsageError(`"${name}" must be a whole number.`)
    }

    entry[name] = kind === "revision" ? String(member) : member
  }

  return entry
}
