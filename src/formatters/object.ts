import type { CommandContext } from "../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../runtime/errors"
import { formatJson } from "./json"
import { renderKeyValueTable } from "./table"

export function collectRepeatable(value: string, previous: string[] = []): string[] {
  return [...previous, value]
}

export function parseWholeInt(value: string, flag: string, min = 0): number {
  if (!/^\d+$/.test(value.trim())) {
    throw new CliUsageError(`${flag} must be a whole number.`)
  }
  const parsed = Number(value.trim())
  if (parsed < min) {
    throw new CliUsageError(`${flag} must be at least ${min}.`)
  }
  return parsed
}

export function emitRecord(
  context: CommandContext,
  payload: Record<string, unknown>,
  options: { checkSucceeded?: boolean; checkSuccess?: boolean; failureMessage?: string } = {},
): void {
  if (context.outputJson) {
    context.io.stdout(formatJson(payload))
  } else {
    const rows = Object.entries(payload).map(
      ([key, value]) => [key, typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "-")] as [string, string],
    )
    context.io.stdout(`${renderKeyValueTable(rows)}\n`)
  }

  if (options.checkSucceeded && payload.succeeded === false) {
    throw new CliOperationFailedError(String(payload.error ?? payload.errorReason ?? payload.message ?? options.failureMessage ?? "Operation failed."))
  }
  if (options.checkSuccess && payload.success === false) {
    throw new CliOperationFailedError(String(payload.error ?? payload.message ?? options.failureMessage ?? "Operation failed."))
  }
}
