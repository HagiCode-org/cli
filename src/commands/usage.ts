import type { Command } from "commander"
import { formatJson } from "../formatters/json"
import { emitRecord } from "../formatters/object"
import { renderKeyValueTable, renderTable } from "../formatters/table"
import { formatUsageLimitsHuman, formatUsageLimitsPayload, type UsageLimitsPayload } from "../formatters/usage"
import { addJsonOption, createCommandContext, requireOptionValue, sleepForMilliseconds, type AppDependencies } from "../runtime/commandContext"
import { CliQuotaUnknownError, CliUsageError, EXIT_CODES } from "../runtime/errors"
import { loadStructuredJson } from "../runtime/inputLoader"
import {
  DEFAULT_JITTER_SECONDS,
  DEFAULT_MAX_WAIT_SECONDS,
  MAX_JITTER_LIMIT_SECONDS,
  MAX_WAIT_LIMIT_SECONDS,
  readLimitWindows,
  unusableReason,
  waitForQuota,
  type QuotaClock,
} from "../runtime/usageLimits"

export function registerUsageCommands(program: Command, dependencies: AppDependencies): void {
  const usage = program.command("usage").description("Read Token Monitor usage: each provider's limit windows with their remaining percent and reset times.")

  addJsonOption(
    usage
      .command("limits")
      .description("Read provider limit windows. With --wait-until-above, wait for a reset for a bounded time. Read-only.")
      .option("--provider <id>", "Only this provider, for example claude or codex. Required with --wait-until-above.")
      .option("--wait-until-above <percent>", "Wait until every short window (six hours or less) of --provider is above this remaining percent.")
      .option("--max-wait <seconds>", `Longest wait with --wait-until-above (default ${DEFAULT_MAX_WAIT_SECONDS}; 0 checks once; at most ${MAX_WAIT_LIMIT_SECONDS}).`)
      .option("--jitter-seconds <seconds>", `Random delay after a wait that ends ready (default ${DEFAULT_JITTER_SECONDS}; 0 disables; at most ${MAX_JITTER_LIMIT_SECONDS}).`)
      .addHelpText(
        "after",
        `
Exit codes: 0 a usable reading (with --wait-until-above: ready or low; low is not a failure),
${EXIT_CODES.QUOTA_UNKNOWN} unavailable (no usable figure was read), 2 invalid options.
Transport and HTTP failures keep their usual codes. Quota comes only from the backend Token Monitor usage RPC.
`,
      ),
  ).action(async function usageLimitsAction(this: Command) {
    const options = this.opts<{ provider?: string; waitUntilAbove?: string; maxWait?: string; jitterSeconds?: string }>()
    const provider = options.provider?.trim() || undefined
    const threshold = parseWholeNumber(options.waitUntilAbove, "--wait-until-above", 0, 100)
    const maxWait = parseWholeNumber(options.maxWait, "--max-wait", 0, MAX_WAIT_LIMIT_SECONDS)
    const jitter = parseWholeNumber(options.jitterSeconds, "--jitter-seconds", 0, MAX_JITTER_LIMIT_SECONDS)

    // Every option check runs before the context is built and before any backend call.
    if (threshold === undefined) {
      if (options.maxWait !== undefined || options.jitterSeconds !== undefined) {
        throw new CliUsageError("--max-wait and --jitter-seconds apply only with --wait-until-above <percent>.")
      }
    } else if (provider === undefined) {
      throw new CliUsageError("--wait-until-above needs --provider <id>: a wait watches one provider's windows.")
    }

    const context = createCommandContext(this, dependencies)
    const clock: QuotaClock = {
      now: dependencies.now ?? Date.now,
      sleep: dependencies.sleep ?? sleepForMilliseconds,
      random: Math.random,
    }
    const readSnapshot = () => context.api.getTokenMonitorUsage()
    const emit = (payload: UsageLimitsPayload) => {
      context.io.stdout(context.outputJson ? formatJson(payload) : formatUsageLimitsHuman(payload))
    }

    if (threshold === undefined) {
      const snapshot = await readSnapshot()
      const windows = readLimitWindows(snapshot, clock.now(), provider)
      const reason = unusableReason(snapshot, windows, provider, false)

      emit(formatUsageLimitsPayload(snapshot, windows, { provider, reason, guard: null }))
      if (reason !== null) {
        throw new CliQuotaUnknownError(`Quota unavailable: ${reason}.`)
      }
      return
    }

    const outcome = await waitForQuota(
      readSnapshot,
      {
        provider: provider as string,
        thresholdPercent: threshold,
        maxWaitSeconds: maxWait ?? DEFAULT_MAX_WAIT_SECONDS,
        jitterSeconds: jitter ?? DEFAULT_JITTER_SECONDS,
      },
      clock,
    )

    emit(formatUsageLimitsPayload(outcome.snapshot, outcome.windows, { provider, reason: null, guard: outcome.wait }))
    if (outcome.wait.state === "unknown") {
      throw new CliQuotaUnknownError(`${provider} quota could not be read: ${outcome.wait.reason ?? "no usable figure"}.`)
    }
  })

  addJsonOption(usage.command("history").description("Read paginated Token Monitor history samples within a time window."))
    .option("--from <timestamp>", "Start timestamp (RFC 3339). Defaults to 7 days ago.")
    .option("--to <timestamp>", "End timestamp (RFC 3339). Defaults to now.")
    .option("--page-size <n>", "Maximum number of samples per page (1-500).")
    .option("--page-token <token>", "Pagination cursor returned by a previous call.")
    .action(async function usageHistoryAction(this: Command, raw: { from?: string; to?: string; pageSize?: string; pageToken?: string }) {
      const { from, to } = resolveTimeWindow(raw.from, raw.to, 7 * 24)
      const pageSize = parseWholeNumber(raw.pageSize, "--page-size", 1, 500)
      const pageToken = raw.pageToken?.trim() || undefined
      const context = createCommandContext(this, dependencies)
      const page = await context.api.getTokenMonitorHistory({ from, to, pageSize, pageToken })

      if (context.outputJson) {
        context.io.stdout(formatJson(page))
        return
      }

      const samples = Array.isArray(page.samples) ? (page.samples as Array<Record<string, unknown>>) : []
      if (samples.length === 0) {
        context.io.stdout("No token monitor history samples found.\n")
        return
      }

      const table = renderTable(
        [
          { header: "Observed At", value: (item) => String(item.observedAtUtc ?? "-") },
          { header: "Source", value: (item) => String(item.source ?? "-") },
          { header: "Status", value: (item) => String(item.status ?? "-") },
          { header: "Tokens", value: (item) => String(item.totalTokens ?? "-") },
          { header: "Cost USD", value: (item) => String(item.costUsd ?? "-") },
        ],
        samples,
      )
      const next = page.nextPageToken ? `\nnextPageToken: ${String(page.nextPageToken)}` : ""
      context.io.stdout(`Token monitor history (${samples.length})\n${table}${next}\n`)
    })

  addJsonOption(usage.command("hourly").description("Read hourly token and cost buckets within a time window."))
    .option("--from <timestamp>", "Start timestamp (RFC 3339). Defaults to 24 hours ago.")
    .option("--to <timestamp>", "End timestamp (RFC 3339). Defaults to now.")
    .action(async function usageHourlyAction(this: Command, raw: { from?: string; to?: string }) {
      const { from, to } = resolveTimeWindow(raw.from, raw.to, 24)
      const context = createCommandContext(this, dependencies)
      const buckets = (await context.api.getTokenMonitorHourlyUsage({ from, to })) as Array<Record<string, unknown>>

      if (context.outputJson) {
        context.io.stdout(formatJson(buckets))
        return
      }

      if (buckets.length === 0) {
        context.io.stdout("No hourly usage buckets found.\n")
        return
      }

      context.io.stdout(
        `Hourly usage (${buckets.length})\n${renderTable(
          [
            { header: "Hour Start", value: (item) => String(item.hourStartUtc ?? "-") },
            { header: "Tokens", value: (item) => String(item.tokens ?? "-") },
            { header: "Cost USD", value: (item) => String(item.costUsd ?? "-") },
            { header: "Estimated", value: (item) => (item.estimated ? "yes" : "no") },
          ],
          buckets,
        )}\n`,
      )
    })

  addJsonOption(usage.command("rates").description("Read Token Monitor time-of-day usage rates per provider window.")).action(async function usageRatesAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    const rates = await context.api.getTokenMonitorTimeOfDayRates()

    if (context.outputJson) {
      context.io.stdout(formatJson(rates))
      return
    }

    const windows = Array.isArray(rates.windows) ? (rates.windows as Array<Record<string, unknown>>) : []
    const summary = renderKeyValueTable([
      ["currentPeriod", String(rates.currentPeriod ?? "-")],
      ["lookbackDays", String(rates.lookbackDays ?? "-")],
      ["windows", String(windows.length)],
    ])
    const table =
      windows.length > 0
        ? `\n${renderTable(
            [
              { header: "Provider", value: (item) => String(item.provider ?? "-") },
              { header: "Kind", value: (item) => String(item.kind ?? "-") },
              { header: "Current Rate %/h", value: (item) => String(item.currentRatePercentPerHour ?? "-") },
            ],
            windows,
          )}`
        : ""
    context.io.stdout(`${summary}${table}\n`)
  })

  addJsonOption(usage.command("battle-report").description("Read the daily Hero battle report summary."))
    .option("--date <YYYY-MM-DD>", "Report date. Defaults to today on the server.")
    .action(async function usageBattleReportAction(this: Command, raw: { date?: string }) {
      const date = raw.date?.trim() || undefined
      const context = createCommandContext(this, dependencies)
      const report = await context.api.getHeroBattleReport(date)

      if (context.outputJson) {
        context.io.stdout(formatJson(report))
        return
      }

      const activity = (report.activitySummary ?? {}) as Record<string, unknown>
      const achievements = (report.achievements ?? {}) as Record<string, unknown>
      context.io.stdout(
        renderKeyValueTable([
          ["reportDate", String(report.reportDate ?? date ?? "-")],
          ["timeZoneId", String(report.timeZoneId ?? "-")],
          ["sessionsCreated", String(activity.sessionCreatedCount ?? 0)],
          ["proposalsExecuted", String(activity.proposalExecutedCount ?? 0)],
          ["achievements", `${String(achievements.completedCount ?? 0)}/${String(achievements.totalCount ?? 0)}`],
        ]) + "\n",
      )
    })

  const extreme = usage.command("extreme").description("Inspect or stop Extreme Mode sub-sessions.")

  addJsonOption(extreme.command("list").description("List Extreme Mode sub-sessions for a quota provider."))
    .requiredOption("--provider-id <id>", "Quota provider id, for example claude.")
    .action(async function extremeListAction(this: Command, raw: { providerId: string }) {
      const providerId = requireOptionValue(raw.providerId, "--provider-id")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.listExtremeModeSubSessions(providerId)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
        return
      }

      const sessions = Array.isArray(result.sessions) ? (result.sessions as Array<Record<string, unknown>>) : []
      context.io.stdout(
        `Extreme sub-sessions: ${String(result.runningCount ?? 0)} running / ${String(result.totalCount ?? sessions.length)} total\n${
          sessions.length > 0
            ? renderTable(
                [
                  { header: "Session ID", value: (item) => String(item.sessionId ?? "-") },
                  { header: "Provider", value: (item) => String(item.providerId ?? "-") },
                  { header: "Status", value: (item) => String(item.status ?? "-") },
                  { header: "Parent", value: (item) => String(item.parentSessionId ?? "-") },
                ],
                sessions,
              )
            : "No active Extreme Mode sub-sessions."
        }\n`,
      )
    })

  addJsonOption(extreme.command("stop").description("Stop all running Extreme Mode sub-sessions for a provider."))
    .requiredOption("--provider-id <id>", "Provider id to stop sub-sessions for.")
    .action(async function extremeStopAction(this: Command, raw: { providerId: string }) {
      const providerId = requireOptionValue(raw.providerId, "--provider-id")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.stopExtremeModeSubSessions(providerId)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
        return
      }

      context.io.stdout(
        renderKeyValueTable([
          ["providerId", String(result.providerId ?? providerId)],
          ["stoppedCount", String(result.stoppedCount ?? 0)],
        ]) + "\n",
      )
    })

  addJsonOption(usage.command("timeline").description("Query historical timeline events across entities, projects, or sessions."))
    .option("--from <json-or-file>", "Optional JSON GetHistoricalTimelineRequest payload (entityType, projectId, sessionId, cursor, pageSize).")
    .option("--project-id <id>", "Filter by project id.")
    .option("--session-id <id>", "Filter by session id.")
    .option("--page-size <n>", "Maximum number of items per page (1-500).")
    .action(async function usageTimelineAction(this: Command, raw: { from?: string; projectId?: string; sessionId?: string; pageSize?: string }) {
      const body = raw.from ? await loadStructuredJson<Record<string, unknown>>(raw.from) : {}
      const pageSize = parseWholeNumber(raw.pageSize, "--page-size", 1, 500)
      const payload = {
        ...body,
        ...(raw.projectId?.trim() ? { projectId: raw.projectId.trim() } : {}),
        ...(raw.sessionId?.trim() ? { sessionId: raw.sessionId.trim() } : {}),
        ...(pageSize !== undefined ? { pageSize } : {}),
      }
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getHistoricalTimeline(payload))
    })

  addJsonOption(usage.command("timeline-samples").description("Read sample historical timeline event payloads.")).action(
    async function usageTimelineSamplesAction(this: Command) {
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getHistoricalTimelineSamples())
    },
  )
}

function resolveTimeWindow(fromRaw: string | undefined, toRaw: string | undefined, defaultHours: number): { from: string; to: string } {
  const nowMs = Date.now()
  const toValue = toRaw?.trim()
  const fromValue = fromRaw?.trim()
  const toMs = toValue ? Date.parse(toValue) : nowMs
  if (Number.isNaN(toMs)) {
    throw new CliUsageError("--to must be a valid RFC 3339 timestamp.")
  }
  const fromMs = fromValue ? Date.parse(fromValue) : toMs - defaultHours * 3600 * 1000
  if (Number.isNaN(fromMs)) {
    throw new CliUsageError("--from must be a valid RFC 3339 timestamp.")
  }
  if (fromMs > toMs) {
    throw new CliUsageError("--from must be earlier than or equal to --to.")
  }
  return {
    from: new Date(fromMs).toISOString(),
    to: new Date(toMs).toISOString(),
  }
}

function parseWholeNumber(value: string | undefined, flag: string, min: number, max: number): number | undefined {
  if (value === undefined) {
    return undefined
  }

  if (!/^\d+$/.test(value.trim())) {
    throw new CliUsageError(`${flag} must be a whole number.`)
  }

  const parsed = Number(value.trim())
  if (parsed < min || parsed > max) {
    throw new CliUsageError(`${flag} must be between ${min} and ${max}.`)
  }

  return parsed
}
