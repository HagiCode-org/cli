import type { Command } from "commander"
import { CliUsageError } from "./errors"

export type SessionPageOptions = {
  activeAfter?: string
  activeBefore?: string
  limit?: string
  cursor?: string
}

export type SessionPageInput = {
  activeAfter?: string
  activeBefore?: string
  limit?: number
  cursor?: string
}

export function addSessionPageOptions(command: Command): Command {
  return command
    .option("--active-after <time>", "Only sessions last active after this ISO 8601 time. Pages oldest first.")
    .option("--active-before <time>", "Only sessions last active at or before this ISO 8601 time. Pages oldest first.")
    .option("--limit <count>", "Sessions per page, 1 to 50. Pages oldest first.")
    .option("--cursor <cursor>", "Continue from the nextCursor of the previous page.")
}

const isoTime = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})?)?$/

function readTime(flag: string, value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined
  }

  const time = value.trim()
  if (!isoTime.test(time) || Number.isNaN(Date.parse(time))) {
    throw new CliUsageError(`${flag} must be an ISO 8601 time, for example 2026-01-31T08:00:00Z.`)
  }

  return time
}

/** The validated paging options, or undefined when none was given. */
export function readSessionPageOptions(options: SessionPageOptions): SessionPageInput | undefined {
  const { activeAfter, activeBefore, limit, cursor } = options
  if (activeAfter === undefined && activeBefore === undefined && limit === undefined && cursor === undefined) {
    return undefined
  }

  const count = limit === undefined ? undefined : Number(limit)
  if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > 50)) {
    throw new CliUsageError("--limit must be an integer from 1 to 50.")
  }

  if (cursor !== undefined && !cursor.trim()) {
    throw new CliUsageError("--cursor must not be empty.")
  }

  return {
    activeAfter: readTime("--active-after", activeAfter),
    activeBefore: readTime("--active-before", activeBefore),
    limit: count,
    cursor: cursor?.trim(),
  }
}
