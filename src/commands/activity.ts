import { Option, type Command } from "commander"
import { formatJson } from "../formatters/json"
import { parseWholeInt } from "../formatters/object"
import { renderTable } from "../formatters/table"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../runtime/commandContext"
import { CliUsageError } from "../runtime/errors"
import type { ActivityEntryDto } from "../runtime/hagiApi"

/** The backend keeps this many entries in each list. */
const LIST_LIMIT = 500
const DEFAULT_LIMIT = 50

const UNIT_MILLISECONDS: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000 }

function parseLimit(raw: string | undefined): number {
  if (raw === undefined) {
    return DEFAULT_LIMIT
  }
  const limit = parseWholeInt(raw, "--limit", 1)
  if (limit > LIST_LIMIT) {
    throw new CliUsageError(`--limit must be ${LIST_LIMIT} or less.`)
  }
  return limit
}

/** `30m`, `2h` or `7d` before `now`, as an RFC 3339 time. */
function parseSince(raw: string | undefined, now: number): string | undefined {
  if (raw === undefined) {
    return undefined
  }
  const match = /^([1-9]\d*)([mhd])$/.exec(raw.trim())
  if (!match) {
    throw new CliUsageError("--since must be a duration such as 30m, 2h or 7d.")
  }
  return new Date(Math.max(0, now - Number(match[1]) * UNIT_MILLISECONDS[match[2]])).toISOString()
}

function formatList(actor: "user" | "agent", entries: ActivityEntryDto[]): string {
  const heading = actor === "user" ? "User activity" : "Agent activity"
  if (entries.length === 0) {
    return `${heading}\nNo ${actor} activity.\n`
  }

  const table = renderTable<ActivityEntryDto>(
    [
      { header: "At", value: (entry) => entry.at },
      { header: "Action", value: (entry) => entry.action },
      { header: "Via", value: (entry) => entry.via },
      ...(actor === "agent" ? [{ header: "From session", value: (entry: ActivityEntryDto) => entry.actorSessionId ?? "-" }] : []),
      { header: "Session", value: (entry) => entry.sessionId ?? "-" },
      { header: "Count", value: (entry) => String(entry.count) },
      { header: "Data", value: (entry) => (entry.data && Object.keys(entry.data).length > 0 ? JSON.stringify(entry.data) : "-") },
    ],
    entries,
  )
  return `${heading}\n${table}\n`
}

export function registerActivityCommands(program: Command, dependencies: AppDependencies): void {
  const activity = program
    .command("activity")
    .description("Read the activity ledger: what the user did and what agents did, as two separate lists.")

  addJsonOption(
    activity
      .command("list")
      .description("List recent activity, newest first in each list. Read-only; entries hold summaries, not full content.")
      .option("--limit <n>", `Entries per list, 1 to ${LIST_LIMIT} (default ${DEFAULT_LIMIT}).`)
      .addOption(new Option("--actor <actor>", "Only this list.").choices(["user", "agent"]))
      .option("--action <pattern>", "An action name, exact or with * wildcards, for example session.*.")
      .option("--session-id <id>", "Entries that act on this session or come from it.")
      .option("--since <duration>", "Only entries newer than this, for example 30m, 2h or 7d."),
  ).action(async function activityListAction(this: Command) {
    const options = this.opts<{ limit?: string; actor?: "user" | "agent"; action?: string; sessionId?: string; since?: string }>()
    // Every option check runs before the context is built and before any backend call.
    const limit = parseLimit(options.limit)
    const since = parseSince(options.since, (dependencies.now ?? Date.now)())

    const context = createCommandContext(this, dependencies)
    const lists = await context.api.listActivities({
      actor: options.actor,
      action: normalizeOptionalString(options.action),
      sessionId: normalizeOptionalString(options.sessionId),
      since,
      limit,
    })

    if (context.outputJson) {
      context.io.stdout(formatJson({ user: lists.user, agent: lists.agent }))
      return
    }
    const actors = options.actor ? [options.actor] : (["user", "agent"] as const)
    context.io.stdout(actors.map((actor) => formatList(actor, lists[actor])).join("\n"))
  })
}
