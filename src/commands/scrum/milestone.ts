import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatScrumMilestonesHuman, formatScrumMilestoneWriteHuman } from "../../formatters/scrum"
import { addJsonOption, createCommandContext, type AppDependencies, type CommandContext } from "../../runtime/commandContext"
import type { HagiApi } from "../../runtime/hagiApi"
import { CliNotFoundError, CliUsageError } from "../../runtime/errors"
import { resolveScrumCaller } from "../../runtime/scrumActor"
import { scrumActorFlags } from "./options"
import {
  addScrumRevisionOption,
  addScrumWriteBase,
  assertWriteApplied,
  parseOneOf,
  parseScrumDate,
  parseScrumRevision,
  requireOneOf,
  requireTextOption,
  revisionOrRead,
  SCRUM_MILESTONE_STATUSES,
  SCRUM_PRIORITIES,
  storedOf,
  trimmedOrUndefined,
} from "./writeSupport"

type MilestoneWriteBase = { actor?: string; session?: string; json?: boolean; reason?: string; revision?: string }

/**
 * The `milestone` group: list, create, update, set-status, archive and unarchive. Milestones are never deleted.
 * `backlog --milestone <id>` filters items by one.
 */
export function registerScrumMilestoneCommand(parent: Command, dependencies: AppDependencies): void {
  const milestone = parent.command("milestone").description("List and change milestones: goals with an optional target date that group items.")

  const readRevision = (api: HagiApi, milestoneId: string) => async () => {
    const all = await api.listScrumMilestones(true)
    const found = all.find((entry) => entry.id === milestoneId)
    if (!found) {
      throw new CliNotFoundError(`Milestone ${milestoneId} was not found.`)
    }

    return found.revision
  }

  addJsonOption(milestone.command("list").description("List milestones with their target date, progress (done/total) and days left. Archived ones are hidden unless --archived."))
    .option("--archived", "Include archived milestones.")
    .action(async function scrumMilestoneListAction(this: Command, options: { archived?: boolean; json?: boolean }) {
      const context = createCommandContext(this, dependencies)
      const milestones = await context.api.listScrumMilestones(options.archived === true)
      emit(context, milestones, formatScrumMilestonesHuman(milestones))
    })

  addScrumWriteBase(milestone.command("create").description("Create a milestone: a goal with a priority that items can belong to."))
    .option("--title <text>", "The milestone title.")
    .option("--priority <priority>", `How urgent it is: ${SCRUM_PRIORITIES.join(", ")} (p0 is the highest).`)
    .option("--goal <text>", "What it is for. Optional.")
    .option("--scope <text>", "What it covers, and what it does not. Optional.")
    .option("--acceptance <text>", "How you will know it is done. Optional.")
    .option("--target-date <date>", "The date it should be done by, as yyyy-MM-dd. Optional.")
    .action(async function scrumMilestoneCreateAction(this: Command, options: MilestoneWriteBase & Record<string, any>) {
      const title = requireTextOption(options.title, "--title")
      const priority = requireOneOf(options.priority, "--priority", SCRUM_PRIORITIES)
      const targetDate = parseScrumDate(options.targetDate, "--target-date")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env)
      const write = await context.api.createScrumMilestone({
        actor,
        title,
        goal: trimmedOrUndefined(options.goal) ?? "",
        scopeNote: trimmedOrUndefined(options.scope) ?? "",
        acceptance: trimmedOrUndefined(options.acceptance) ?? "",
        priority,
        targetDate: targetDate ?? null,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      assertWriteApplied(write, "Milestone", null, write.milestone?.revision ?? null)
      emit(context, write, formatScrumMilestoneWriteHuman("Created a milestone.", storedOf(write.milestone, "milestone")))
    })

  addScrumRevisionOption(
    addScrumWriteBase(milestone.command("update <milestone-id>").description("Change a milestone's title, goal, scope, acceptance or priority. A field you leave out is kept.")),
  )
    .option("--title <text>", "A new title.")
    .option("--goal <text>", "A new goal. An empty string clears it.")
    .option("--scope <text>", "A new scope note. An empty string clears it.")
    .option("--acceptance <text>", "A new acceptance note. An empty string clears it.")
    .option("--priority <priority>", `A new priority: ${SCRUM_PRIORITIES.join(", ")} (p0 is the highest).`)
    .option("--target-date <date>", "A new target date, as yyyy-MM-dd.")
    .option("--clear-target-date", "Removes the target date.")
    .action(async function scrumMilestoneUpdateAction(this: Command, milestoneId: string, options: MilestoneWriteBase & Record<string, any>) {
      const title = options.title === undefined ? undefined : requireTextOption(options.title, "--title")
      const priority = parseOneOf(options.priority, "--priority", SCRUM_PRIORITIES)
      // An empty string is a real value for these: it clears the stored text. Only an absent flag leaves the field alone.
      const goal = typeof options.goal === "string" ? options.goal.trim() : undefined
      const scope = typeof options.scope === "string" ? options.scope.trim() : undefined
      const acceptance = typeof options.acceptance === "string" ? options.acceptance.trim() : undefined
      const targetDate = parseScrumDate(options.targetDate, "--target-date")
      if (targetDate && options.clearTargetDate) {
        throw new CliUsageError("--target-date and --clear-target-date cannot be used together.")
      }
      if ([title, priority, goal, scope, acceptance, targetDate, options.clearTargetDate].every((value) => value === undefined || value === false)) {
        throw new CliUsageError("Nothing to update: give at least one field to change.")
      }

      const id = requireTextOption(milestoneId, "Milestone ID")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env)
      const revision = await revisionOrRead(parseScrumRevision(options.revision), readRevision(context.api, id))
      const write = await context.api.updateScrumMilestone({
        actor,
        milestoneId: id,
        expectedRevision: revision,
        title,
        goal,
        scopeNote: scope,
        acceptance,
        priority,
        targetDate: options.clearTargetDate ? null : targetDate,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      assertWriteApplied(write, `Milestone ${id}`, revision, write.milestone?.revision ?? null)
      // Unchanged content comes back with the revision that was sent, and nothing is written.
      const unchanged = write.milestone?.revision === revision
      emit(context, write, formatScrumMilestoneWriteHuman(unchanged ? "No change: the milestone already has these values." : "Updated the milestone.", storedOf(write.milestone, "milestone")))
    })

  addScrumRevisionOption(addScrumWriteBase(milestone.command("set-status <milestone-id>").description("Set a milestone's status: planned, active, done or dropped.")))
    .requiredOption("--status <status>", `One of: ${SCRUM_MILESTONE_STATUSES.join(", ")}.`)
    .action(async function scrumMilestoneSetStatusAction(this: Command, milestoneId: string, options: MilestoneWriteBase & Record<string, any>) {
      const status = requireOneOf(options.status, "--status", SCRUM_MILESTONE_STATUSES)
      const id = requireTextOption(milestoneId, "Milestone ID")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env)
      const revision = await revisionOrRead(parseScrumRevision(options.revision), readRevision(context.api, id))
      const write = await context.api.setScrumMilestoneStatus({
        actor,
        milestoneId: id,
        expectedRevision: revision,
        status,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      assertWriteApplied(write, `Milestone ${id}`, revision, write.milestone?.revision ?? null)
      emit(context, write, formatScrumMilestoneWriteHuman(`Set status to ${status}.`, storedOf(write.milestone, "milestone")))
    })

  for (const verb of ["archive", "unarchive"] as const) {
    addScrumRevisionOption(
      addScrumWriteBase(
        milestone.command(`${verb} <milestone-id>`).description(verb === "archive" ? "Archive a finished milestone. It stays visible in the archive view." : "Bring an archived milestone back."),
      ),
    ).action(async function scrumMilestoneArchiveAction(this: Command, milestoneId: string, options: MilestoneWriteBase) {
      const id = requireTextOption(milestoneId, "Milestone ID")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env)
      const revision = await revisionOrRead(parseScrumRevision(options.revision), readRevision(context.api, id))
      const input = { actor, milestoneId: id, expectedRevision: revision, reason: trimmedOrUndefined(options.reason) ?? null }
      const write = verb === "archive" ? await context.api.archiveScrumMilestone(input) : await context.api.unarchiveScrumMilestone(input)
      assertWriteApplied(write, `Milestone ${id}`, revision, write.milestone?.revision ?? null)
      const summary = verb === "archive" ? "Archived the milestone." : "Unarchived the milestone."
      emit(context, write, formatScrumMilestoneWriteHuman(summary, storedOf(write.milestone, "milestone")))
    })
  }
}

function emit(context: CommandContext, value: unknown, human: string): void {
  context.io.stdout(context.outputJson ? formatJson(value) : human)
}
