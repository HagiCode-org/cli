import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatBacklogMilestonesHuman, formatBacklogMilestoneWriteHuman } from "../../formatters/backlog"
import { addJsonOption, createCommandContext, type AppDependencies, type CommandContext } from "../../runtime/commandContext"
import type { HagiApi } from "../../runtime/hagiApi"
import { CliNotFoundError, CliUsageError } from "../../runtime/errors"
import { resolveBacklogCaller } from "../../runtime/backlogActor"
import { backlogActorFlags } from "./options"
import { addBacklogBatchOption, runBacklogBatch, type BatchEntry } from "./batch"
import {
  addBacklogRevisionOption,
  addBacklogWriteBase,
  assertWriteApplied,
  parseOneOf,
  parseBacklogDate,
  parseBacklogRevision,
  requireOneOf,
  requireTextOption,
  revisionOrRead,
  BACKLOG_MILESTONE_STATUSES,
  BACKLOG_PRIORITIES,
  storedOf,
  trimmedOrUndefined,
} from "./writeSupport"

type MilestoneWriteBase = { actor?: string; session?: string; json?: boolean; reason?: string; revision?: string }

/**
 * The `milestone` group: list, create, update, set-status, archive and unarchive. Milestones are never deleted.
 * `list --milestone <id>` filters items by one.
 */
export function registerBacklogMilestoneCommand(parent: Command, dependencies: AppDependencies): void {
  const milestone = parent.command("milestone").description("List and change milestones: goals with an optional target date that group items.")

  const readRevision = (api: HagiApi, milestoneId: string) => async () => {
    const all = await api.listBacklogMilestones(true)
    const found = all.find((entry) => entry.id === milestoneId)
    if (!found) {
      throw new CliNotFoundError(`Milestone ${milestoneId} was not found.`)
    }

    return found.revision
  }

  addJsonOption(milestone.command("list").description("List milestones with their target date, progress (done/total) and days left. Archived ones are hidden unless --archived."))
    .option("--archived", "Include archived milestones.")
    .action(async function backlogMilestoneListAction(this: Command, options: { archived?: boolean; json?: boolean }) {
      const context = createCommandContext(this, dependencies)
      const milestones = await context.api.listBacklogMilestones(options.archived === true)
      emit(context, milestones, formatBacklogMilestonesHuman(milestones))
    })

  addBacklogBatchOption(addBacklogWriteBase(milestone.command("create").description("Create a milestone: a goal with a priority that items can belong to."))
    .option("--title <text>", "The milestone title.")
    .option("--priority <priority>", `How urgent it is: ${BACKLOG_PRIORITIES.join(", ")} (p0 is the highest).`)
    .option("--goal <text>", "What it is for. Optional.")
    .option("--scope <text>", "What it covers, and what it does not. Optional.")
    .option("--acceptance <text>", "How you will know it is done. Optional.")
    .option("--target-date <date>", "The date it should be done by, as yyyy-MM-dd. Optional."), '{"title","priority","goal"?,"scope"?,"acceptance"?,"targetDate"?}')
    .action(async function backlogMilestoneCreateAction(this: Command, options: MilestoneWriteBase & Record<string, any>) {
      if (options.batch !== undefined) {
        return runBacklogBatch(this, dependencies, options, {
          idKey: null,
          members: { title: "text", priority: "text", goal: "text", scope: "text", acceptance: "text", targetDate: "text", reason: "text" },
          build: buildMilestoneCreate,
          send: (api, inputs) => api.createBacklogMilestones(inputs),
          done: "Created milestones:",
        })
      }

      const input = buildMilestoneCreate(options)
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const write = await context.api.createBacklogMilestone({ actor, ...input })
      assertWriteApplied(write, "Milestone", null, write.milestone?.revision ?? null)
      emit(context, write, formatBacklogMilestoneWriteHuman("Created a milestone.", storedOf(write.milestone, "milestone")))
    })

  addBacklogBatchOption(addBacklogRevisionOption(
    addBacklogWriteBase(milestone.command("update [milestone-id]").description("Change a milestone's title, goal, scope, acceptance or priority. A field you leave out is kept.")),
  )
    .option("--title <text>", "A new title.")
    .option("--goal <text>", "A new goal. An empty string clears it.")
    .option("--scope <text>", "A new scope note. An empty string clears it.")
    .option("--acceptance <text>", "A new acceptance note. An empty string clears it.")
    .option("--priority <priority>", `A new priority: ${BACKLOG_PRIORITIES.join(", ")} (p0 is the highest).`)
    .option("--target-date <date>", "A new target date, as yyyy-MM-dd.")
    .option("--clear-target-date", "Removes the target date."), '{"milestoneId",<fields as options>,"revision"?}')
    .action(async function backlogMilestoneUpdateAction(this: Command, milestoneId: string | undefined, options: MilestoneWriteBase & Record<string, any>) {
      if (options.batch !== undefined) {
        return runBacklogBatch(this, dependencies, options, {
          idKey: "milestoneId",
          positional: milestoneId,
          members: {
            title: "text", goal: "text", scope: "text", acceptance: "text", priority: "text", targetDate: "text", clearTargetDate: "flag",
            reason: "text", revision: "revision",
          },
          build: (entry) => ({ ...buildMilestoneUpdate(entry), expectedRevision: parseBacklogRevision(entry.revision) ?? null }),
          send: (api, inputs) => api.updateBacklogMilestones(inputs),
          done: "Updated milestones:",
        })
      }

      const input = buildMilestoneUpdate({ ...options, milestoneId })
      const id = input.milestoneId
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), readRevision(context.api, id))
      const write = await context.api.updateBacklogMilestone({ actor, ...input, expectedRevision: revision })
      assertWriteApplied(write, `Milestone ${id}`, revision, write.milestone?.revision ?? null)
      // Unchanged content comes back with the revision that was sent, and nothing is written.
      const unchanged = write.milestone?.revision === revision
      emit(context, write, formatBacklogMilestoneWriteHuman(unchanged ? "No change: the milestone already has these values." : "Updated the milestone.", storedOf(write.milestone, "milestone")))
    })

  addBacklogBatchOption(addBacklogRevisionOption(addBacklogWriteBase(milestone.command("set-status [milestone-id]").description("Set a milestone's status: planned, active, done or dropped.")))
    .option("--status <status>", `One of: ${BACKLOG_MILESTONE_STATUSES.join(", ")}.`), '{"milestoneId","status"} or an ID')
    .action(async function backlogMilestoneSetStatusAction(this: Command, milestoneId: string | undefined, options: MilestoneWriteBase & Record<string, any>) {
      if (options.batch !== undefined) {
        return runBacklogBatch(this, dependencies, options, {
          idKey: "milestoneId",
          positional: milestoneId,
          members: { status: "text", reason: "text", revision: "revision" },
          build: (entry) => ({ ...buildMilestoneStatus(entry), expectedRevision: parseBacklogRevision(entry.revision) ?? null }),
          send: (api, inputs) => api.setBacklogMilestoneStatuses(inputs),
          done: "Set the status of milestones:",
        })
      }

      const input = buildMilestoneStatus({ ...options, milestoneId })
      const { milestoneId: id, status } = input
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), readRevision(context.api, id))
      const write = await context.api.setBacklogMilestoneStatus({ actor, ...input, expectedRevision: revision })
      assertWriteApplied(write, `Milestone ${id}`, revision, write.milestone?.revision ?? null)
      emit(context, write, formatBacklogMilestoneWriteHuman(`Set status to ${status}.`, storedOf(write.milestone, "milestone")))
    })

  for (const verb of ["archive", "unarchive"] as const) {
    addBacklogBatchOption(addBacklogRevisionOption(
      addBacklogWriteBase(
        milestone.command(`${verb} [milestone-id]`).description(verb === "archive" ? "Archive a finished milestone. It stays visible in the archive view." : "Bring an archived milestone back."),
      ),
    ), '{"milestoneId","reason"?,"revision"?} or an ID').action(async function backlogMilestoneArchiveAction(this: Command, milestoneId: string | undefined, options: MilestoneWriteBase & Record<string, any>) {
      if (options.batch !== undefined) {
        return runBacklogBatch(this, dependencies, options, {
          idKey: "milestoneId",
          positional: milestoneId,
          members: { reason: "text", revision: "revision" },
          build: (entry) => ({ ...buildMilestoneArchive(entry), expectedRevision: parseBacklogRevision(entry.revision) ?? null }),
          send: (api, inputs) => (verb === "archive" ? api.archiveBacklogMilestones(inputs) : api.unarchiveBacklogMilestones(inputs)),
          done: verb === "archive" ? "Archived milestones:" : "Unarchived milestones:",
        })
      }

      const archive = buildMilestoneArchive({ ...options, milestoneId })
      const id = archive.milestoneId
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), readRevision(context.api, id))
      const input = { actor, ...archive, expectedRevision: revision }
      const write = verb === "archive" ? await context.api.archiveBacklogMilestone(input) : await context.api.unarchiveBacklogMilestone(input)
      assertWriteApplied(write, `Milestone ${id}`, revision, write.milestone?.revision ?? null)
      const summary = verb === "archive" ? "Archived the milestone." : "Unarchived the milestone."
      emit(context, write, formatBacklogMilestoneWriteHuman(summary, storedOf(write.milestone, "milestone")))
    })
  }
}

// The checks of one entry, shared by the single form of a verb and its `--batch`.

function buildMilestoneCreate(options: BatchEntry) {
  const title = requireTextOption(options.title, "--title")
  const priority = requireOneOf(options.priority, "--priority", BACKLOG_PRIORITIES)
  return {
    title,
    goal: trimmedOrUndefined(options.goal) ?? "",
    scopeNote: trimmedOrUndefined(options.scope) ?? "",
    acceptance: trimmedOrUndefined(options.acceptance) ?? "",
    priority,
    targetDate: parseBacklogDate(options.targetDate, "--target-date") ?? null,
    reason: trimmedOrUndefined(options.reason) ?? null,
  }
}

function buildMilestoneUpdate(options: BatchEntry) {
  const title = options.title === undefined ? undefined : requireTextOption(options.title, "--title")
  const priority = parseOneOf(options.priority, "--priority", BACKLOG_PRIORITIES)
  // An empty string is a real value for these: it clears the stored text. Only an absent flag leaves the field alone.
  const goal = typeof options.goal === "string" ? options.goal.trim() : undefined
  const scope = typeof options.scope === "string" ? options.scope.trim() : undefined
  const acceptance = typeof options.acceptance === "string" ? options.acceptance.trim() : undefined
  const targetDate = parseBacklogDate(options.targetDate, "--target-date")
  if (targetDate && options.clearTargetDate) {
    throw new CliUsageError("--target-date and --clear-target-date cannot be used together.")
  }
  if ([title, priority, goal, scope, acceptance, targetDate, options.clearTargetDate].every((value) => value === undefined || value === false)) {
    throw new CliUsageError("Nothing to update: give at least one field to change.")
  }

  return {
    milestoneId: requireTextOption(options.milestoneId, "Milestone ID"),
    title,
    goal,
    scopeNote: scope,
    acceptance,
    priority,
    targetDate: options.clearTargetDate ? null : targetDate,
    reason: trimmedOrUndefined(options.reason) ?? null,
  }
}

function buildMilestoneStatus(options: BatchEntry) {
  return {
    status: requireOneOf(options.status, "--status", BACKLOG_MILESTONE_STATUSES),
    milestoneId: requireTextOption(options.milestoneId, "Milestone ID"),
    reason: trimmedOrUndefined(options.reason) ?? null,
  }
}

function buildMilestoneArchive(options: BatchEntry) {
  return { milestoneId: requireTextOption(options.milestoneId, "Milestone ID"), reason: trimmedOrUndefined(options.reason) ?? null }
}

function emit(context: CommandContext, value: unknown, human: string): void {
  context.io.stdout(context.outputJson ? formatJson(value) : human)
}
