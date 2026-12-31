import type { Command } from "commander"
import type { AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import type { HagiApi, HeroBatchResult } from "../../runtime/hagiApi"
import { heroBatchDefaults, readEntry, runHeroBatch, type BatchEntry, type BatchMember } from "../hero/batch"

/** `--batch` of the skill writes. It reads, sends and reports as the Hero batches do. */
export { addHeroBatchOption as addSkillBatchOption } from "../hero/batch"

export type SkillBatch<Input> = {
  members: Record<string, BatchMember>
  /** The member a bare string entry stands for, or null when every entry is an object. */
  idKey: string | null
  /** Members that say the opposite or the same thing: an entry that sets one of a group replaces the command line's choice. */
  exclusive?: string[][]
  /** The options given on the command line that are defaults for the entries. */
  defaults: object
  build: (entry: BatchEntry) => Input
  send: (api: HagiApi, inputs: Input[]) => Promise<HeroBatchResult[]>
  done: string
}

export async function runSkillBatch<Input>(command: Command, dependencies: AppDependencies, file: string, batch: SkillBatch<Input>): Promise<void> {
  const defaults = heroBatchDefaults(batch.defaults, batch.members)
  await runHeroBatch(command, dependencies, file, {
    build: (raw) => {
      const own = readEntry(raw, batch.members, batch.idKey)
      const inherited: BatchEntry = { ...defaults }
      for (const group of batch.exclusive ?? []) {
        if (group.some((name) => own[name] !== undefined)) {
          group.forEach((name) => delete inherited[name])
        }
      }
      return batch.build({ ...inherited, ...own })
    },
    send: batch.send,
    done: batch.done,
  })
}

/** A nonblank text member of an entry. */
export function requiredMember(entry: BatchEntry, name: string): string {
  const value = typeof entry[name] === "string" ? (entry[name] as string).trim() : ""
  if (!value) {
    throw new CliUsageError(`"${name}" is required.`)
  }
  return value
}

/** Options that name one target have no place beside `--batch`. */
export function refuseWithBatch(options: object, flags: Record<string, string>): void {
  for (const [name, flag] of Object.entries(flags)) {
    const value = (options as Record<string, unknown>)[name]
    if (value !== undefined && !(Array.isArray(value) && value.length === 0)) {
      throw new CliUsageError(`${flag} cannot be used with --batch: put it in the entries.`)
    }
  }
}
