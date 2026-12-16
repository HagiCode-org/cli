import type { Command } from "commander"
import { formatBacklogFeedHuman, type BacklogTargetNames } from "../../formatters/backlog"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../../runtime/commandContext"
import { resolveBacklogCaller } from "../../runtime/backlogActor"
import { CliUsageError } from "../../runtime/errors"
import { addBacklogActorOptions, parseBacklogFeedLimit, backlogActorFlags } from "./options"
import type { HagiApi } from "../../runtime/hagiApi"
import type { BacklogEventDto, BacklogFeedInput } from "../../runtime/backlogMapping"

type BacklogFeedOptions = {
  who?: string
  targetKind?: string
  targetId?: string
  limit?: string
  actor?: string
  session?: string
  json?: boolean
}

const WHO_VALUES = ["all", "agent", "me"] as const

/** `hagi backlog feed`: the event stream, newest first. `--who me` uses the caller from the actor flags. */
export function registerBacklogFeedCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(addBacklogActorOptions(parent.command("feed").description("Show the Backlog event stream, newest first: who changed what and when.")))
    .option("--who <who>", "all (the default), agent, or me (the caller given by the actor flags).")
    .option("--target-kind <kind>", "Only events about this kind of object (milestone or item).")
    .option("--target-id <id>", "Only events about this object. Needs --target-kind.")
    .option("--limit <n>", "How many events to show (0 or unset means 50; the maximum is 500).")
    .action(async function backlogFeedAction(this: Command, options: BacklogFeedOptions) {
      const who = normalizeOptionalString(options.who) ?? "all"
      if (!(WHO_VALUES as readonly string[]).includes(who)) {
        throw new CliUsageError("--who must be all, agent or me.")
      }

      const targetKind = normalizeOptionalString(options.targetKind)
      const targetId = normalizeOptionalString(options.targetId)
      if (Boolean(targetKind) !== Boolean(targetId)) {
        throw new CliUsageError("--target-kind and --target-id must be given together.")
      }

      const limit = parseBacklogFeedLimit(normalizeOptionalString(options.limit))
      const context = createCommandContext(this, dependencies)
      const input: BacklogFeedInput = {
        who: who as BacklogFeedInput["who"],
        actor: who === "me" ? await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env) : null,
        targetKind,
        targetId,
        limit: limit ?? null,
      }
      const events = await context.api.listBacklogFeed(input)

      if (context.outputJson) {
        context.io.stdout(formatJson(events))
        return
      }

      context.io.stdout(formatBacklogFeedHuman(events, await backlogTargetNames(context.api, events)))
    })
}

/**
 * Display names for the targets the events are about: titles of items and milestones. The lookups are for display
 * only. When one fails, its targets are shown by ID, so the feed still prints.
 */
async function backlogTargetNames(api: HagiApi, events: BacklogEventDto[]): Promise<BacklogTargetNames> {
  const kinds = new Set(events.flatMap((event) => (event.target ? [event.target.kind] : [])))
  const names = new Map<string, string>()
  if (kinds.has("item")) {
    for (const item of await lookup(() => api.listBacklogItems({ archive: "all" }))) {
      names.set(`item:${item.id}`, item.title)
    }
  }

  if (kinds.has("milestone")) {
    for (const milestone of await lookup(() => api.listBacklogMilestones(true))) {
      names.set(`milestone:${milestone.id}`, milestone.title)
    }
  }

  return names
}

async function lookup<T>(read: () => Promise<T[]>): Promise<T[]> {
  try {
    return await read()
  } catch {
    return []
  }
}
