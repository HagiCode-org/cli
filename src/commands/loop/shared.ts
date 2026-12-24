import type { Command } from "commander"
import { parseWholeInt } from "../../formatters/object"
import { requireOptionValue } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"

export type LoopIdOptions = { id: string }

export function addLoopIdOption(command: Command): Command {
  return command.requiredOption("--id <id>", "Loop id.")
}

export function requireLoopId(options: LoopIdOptions): string {
  return requireOptionValue(options.id, "--id")
}

export function optionalWholeInt(value: string | undefined, flag: string, min = 0): number | undefined {
  return value === undefined ? undefined : parseWholeInt(value, flag, min)
}

export function optionalPositiveAmount(value: string | undefined, flag: string): number | undefined {
  if (value === undefined) {
    return undefined
  }
  const parsed = Number(value.trim())
  if (!value.trim() || !Number.isFinite(parsed) || parsed <= 0) {
    throw new CliUsageError(`${flag} must be a number above 0.`)
  }
  return parsed
}
