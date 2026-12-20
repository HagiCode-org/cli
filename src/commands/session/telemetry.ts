import { writeFile } from "node:fs/promises"
import { Command } from "commander"
import { SessionTelemetryEndStatus } from "../../generated/grpc/hagicode/session/v1/session_telemetry_pb"
import { formatJson } from "../../formatters/json"
import {
  dynamicKitsOf,
  formatSessionTelemetryListHuman,
  formatSessionTelemetryRecordHuman,
  formatTelemetryCollectionStatus,
  TELEMETRY_DISABLED_LINE,
} from "../../formatters/sessionTelemetry"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"
import type { SessionTelemetryRangeInput } from "../../runtime/hagiApi"

const END_STATUS_BY_WORD: Record<string, SessionTelemetryEndStatus> = {
  running: SessionTelemetryEndStatus.RUNNING,
  interrupted: SessionTelemetryEndStatus.INTERRUPTED,
  failed: SessionTelemetryEndStatus.FAILED,
  completed: SessionTelemetryEndStatus.COMPLETED,
}

type RangeOptions = {
  from?: string
  to?: string
  agentCli?: string
  model?: string
  hero?: string
  endStatus?: string
}

/** A time flag as the RFC 3339 text the backend reads. It must parse, and `--from` must come before `--to`. */
function parseTime(raw: string, flag: string): string {
  const value = new Date(requireOptionValue(raw, flag))
  if (Number.isNaN(value.getTime())) {
    throw new CliUsageError(`${flag} must be a date and time, for example 2026-12-01T00:00:00Z.`)
  }
  return value.toISOString()
}

/**
 * The start-time range and the filters shared by `list` and `export`. `--from` is required and inclusive, `--to` is
 * required and exclusive. Checks run before any network call.
 */
export function telemetryRangeFrom(options: RangeOptions): SessionTelemetryRangeInput {
  const from = parseTime(options.from ?? "", "--from")
  const to = parseTime(options.to ?? "", "--to")
  if (Date.parse(from) >= Date.parse(to)) {
    throw new CliUsageError("--from must be earlier than --to.")
  }

  let endStatus: SessionTelemetryEndStatus | undefined
  if (options.endStatus !== undefined) {
    const word = options.endStatus.trim().toLowerCase()
    endStatus = END_STATUS_BY_WORD[word]
    if (endStatus === undefined) {
      throw new CliUsageError("--end-status must be one of: running, interrupted, failed, completed.")
    }
  }

  return {
    from,
    to,
    agentCli: options.agentCli?.trim() || undefined,
    model: options.model?.trim() || undefined,
    hero: options.hero?.trim() || undefined,
    endStatus,
  }
}

function addRangeOptions(command: Command): Command {
  return command
    .requiredOption("--from <time>", "Start of the range, inclusive, as RFC 3339 text.")
    .requiredOption("--to <time>", "End of the range, exclusive, as RFC 3339 text.")
    .option("--agent-cli <id>", "Only sessions that ran with this Agent CLI.")
    .option("--model <name>", "Only sessions that used this model.")
    .option("--hero <name-or-id>", "Only sessions run by this Hero.")
    .option("--end-status <status>", "Only sessions that ended as running, interrupted, failed or completed.")
}

/**
 * Registers the read-only telemetry views: one record, a page of summaries, and the full records of a range. Nothing
 * here creates a record or a file; `--output` only writes the exported JSON the user asked for.
 */
export function registerSessionTelemetryCommands(session: Command, dependencies: AppDependencies): void {
  const telemetry = session.command("telemetry").description("Read the aggregated statistics of sessions. Read-only; no message bodies or file contents.")

  addJsonOption(telemetry.command("get").description("Read the telemetry record of one session, with its dynamic Skill Kit selection."))
    .requiredOption("--session-id <id>", "Session id (chat, proposal or HagiTask).")
    .action(async function sessionTelemetryGetAction(this: Command, raw: { sessionId: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      const response = await context.api.getSessionTelemetry(sessionId)

      if (context.outputJson) {
        context.io.stdout(formatJson(response))
        return
      }
      if (formatTelemetryCollectionStatus(response.collectionStatus) === "disabled" || !response.record) {
        context.io.stdout(TELEMETRY_DISABLED_LINE)
        return
      }
      context.io.stdout(formatSessionTelemetryRecordHuman(response.record))
    })

  addJsonOption(addRangeOptions(telemetry.command("list")).option("--page-size <n>", "Summaries per page; the backend chooses when omitted.").option("--continuation-token <token>", "Continue from the token of a previous page.").description("List telemetry summaries whose session started in a time range, one page at a time. Read-only.")).action(
    async function sessionTelemetryListAction(
      this: Command,
      raw: RangeOptions & { pageSize?: string; continuationToken?: string },
    ) {
      const input = telemetryRangeFrom(raw)
      const pageSize = raw.pageSize === undefined ? undefined : parsePageSize(raw.pageSize)
      const context = createCommandContext(this, dependencies)
      const list = await context.api.listSessionTelemetry({
        ...input,
        pageSize,
        continuationToken: raw.continuationToken?.trim() || undefined,
      })

      context.io.stdout(context.outputJson ? formatJson(list) : formatSessionTelemetryListHuman(list))
    },
  )

  addJsonOption(addRangeOptions(telemetry.command("export")).option("--output <file>", "Write the JSON to this file instead of stdout.").description("Read every full telemetry record of a time range as JSON. Read-only.")).action(
    async function sessionTelemetryExportAction(this: Command, raw: RangeOptions & { output?: string }) {
      const input = telemetryRangeFrom(raw)
      const context = createCommandContext(this, dependencies)
      const exported = await context.api.exportSessionTelemetry(input)
      const disabled = formatTelemetryCollectionStatus(exported.collectionStatus) === "disabled"
      const payload = formatJson(exported)

      if (raw.output === undefined) {
        // With collection off there is no data to print in human form, only the reason.
        context.io.stdout(disabled && !context.outputJson ? TELEMETRY_DISABLED_LINE : payload)
        return
      }

      const path = requireOptionValue(raw.output, "--output")
      try {
        await writeFile(path, payload, "utf8")
      } catch (error) {
        throw new CliOperationFailedError(`Cannot write ${path}: ${error instanceof Error ? error.message : String(error)}`)
      }
      const summary = {
        path,
        collectionStatus: exported.collectionStatus,
        records: exported.records.length,
        recordsWithDynamicKits: exported.records.filter((record) => dynamicKitsOf(record).length > 0).length,
      }
      context.io.stdout(
        context.outputJson
          ? formatJson(summary)
          : disabled
            ? TELEMETRY_DISABLED_LINE
            : `Exported ${summary.records} session telemetry record${summary.records === 1 ? "" : "s"} to ${path}.\n`,
      )
    },
  )
}

function parsePageSize(raw: string): number {
  if (!/^\d+$/.test(raw.trim()) || Number(raw.trim()) < 1) {
    throw new CliUsageError("--page-size must be a whole number of 1 or more.")
  }
  return Number(raw.trim())
}
