import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatBacklogClaimHuman, formatBacklogItemWriteHuman } from "../../formatters/backlog"
import { addJsonOption, createCommandContext, type AppDependencies, type CommandContext } from "../../runtime/commandContext"
import type { HagiApi } from "../../runtime/hagiApi"
import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"
import { resolveBacklogCaller } from "../../runtime/backlogActor"
import type { BacklogClaimDto, BacklogResponsibleInput } from "../../runtime/backlogMapping"
import { addBacklogActorOptions, backlogActorFlags } from "./options"
import {
  actorText,
  addBacklogRevisionOption,
  addBacklogWriteBase,
  assertWriteApplied,
  collectRepeated,
  heldByOtherNotice,
  parseOneOf,
  parseBacklogDate,
  parseBacklogKindRef,
  parseBacklogRevision,
  requireOneOf,
  requireTextOption,
  revisionOrRead,
  BACKLOG_FOUND_IN_KINDS,
  BACKLOG_HANDOFF_TARGETS,
  BACKLOG_ITEM_STATUSES,
  BACKLOG_CLOSE_OUTCOMES,
  BACKLOG_ITEM_TYPES,
  BACKLOG_SEVERITIES,
  BACKLOG_SOURCE_KINDS,
  BACKLOG_VIA_KINDS,
  storedOf,
  trimmedOrUndefined,
} from "./writeSupport"

type ItemWriteBase = { actor?: string; session?: string; json?: boolean; reason?: string; revision?: string }

/** The write verbs of the `item` group. The reads (`show`) are registered by `item.ts`. */
export function registerBacklogItemWriteCommands(item: Command, dependencies: AppDependencies): void {
  const readRevision = (api: HagiApi, itemId: string) => async () => (await api.getBacklogItem(itemId)).item.revision

  addBacklogWriteBase(item.command("create").description("Create an item: a story, a bug or a task. A bug starts as draft; other types start as todo."))
    .option("--type <type>", "story, bug or task.")
    .option("--title <text>", "The item title.")
    .option("--description <text>", "What the item is and why.")
    .option("--milestone <id>", "The milestone it belongs to. Optional.")
    .option("--due <date>", "The date it is due, as yyyy-MM-dd. Optional.")
    .option("--status <status>", "Start in another status (for example ready). Optional.")
    .option("--repo <name>", "A repository name or URL. Repeat for more.", collectRepeated)
    .option("--acceptance <text>", "An acceptance criterion: text, or a command you will run yourself. Repeat for more.", collectRepeated)
    .option("--severity <level>", "For a bug: critical, major, minor or trivial.")
    .option("--source <kind>", "Where it came from: human, agent, review-finding or test-failure.")
    .option("--source-reference <text>", "A reference for the source, such as a review or a test run.")
    .option("--found-in-kind <kind>", "For a bug: item or session, where it was found.")
    .option("--found-in-id <id>", "The ID of the item or session it was found in.")
    .action(async function backlogItemCreateAction(this: Command, options: ItemWriteBase & Record<string, any>) {
      const type = requireOneOf(options.type, "--type", BACKLOG_ITEM_TYPES)
      const title = requireTextOption(options.title, "--title")
      const status = parseOneOf(options.status, "--status", BACKLOG_ITEM_STATUSES)
      const severity = parseOneOf(options.severity, "--severity", BACKLOG_SEVERITIES)
      const sourceKind = parseOneOf(options.source, "--source", BACKLOG_SOURCE_KINDS)
      const foundInKind = parseOneOf(options.foundInKind, "--found-in-kind", BACKLOG_FOUND_IN_KINDS)
      const foundInId = trimmedOrUndefined(options.foundInId)
      if (Boolean(foundInKind) !== Boolean(foundInId)) {
        throw new CliUsageError("--found-in-kind and --found-in-id must be given together.")
      }

      const dueDate = parseBacklogDate(options.due, "--due")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const write = await context.api.createBacklogItem({
        actor,
        type,
        title,
        description: options.description ?? "",
        milestoneId: trimmedOrUndefined(options.milestone) ?? null,
        dueDate: dueDate ?? null,
        status: status ?? null,
        repos: options.repo ?? [],
        acceptance: options.acceptance ?? [],
        severity: severity ?? null,
        sourceKind: sourceKind ?? null,
        sourceReference: trimmedOrUndefined(options.sourceReference) ?? null,
        foundIn: foundInKind && foundInId ? { kind: foundInKind, id: foundInId } : null,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      assertWriteApplied(write, "Item", null, write.item?.revision ?? null)
      emit(context, write, formatBacklogItemWriteHuman("Created item.", storedOf(write.item, "item")))
    })

  addBacklogRevisionOption(addBacklogWriteBase(item.command("update <item-id>").description("Change an item's title, description, acceptance, repos, severity, milestone or due date.")))
    .option("--title <text>", "A new title.")
    .option("--description <text>", "A new description (an empty string clears it).")
    .option("--acceptance <text>", "Replaces the acceptance list. Repeat for more.", collectRepeated)
    .option("--clear-acceptance", "Removes every acceptance criterion.")
    .option("--repo <name>", "Replaces the repos list. Repeat for more.", collectRepeated)
    .option("--clear-repos", "Removes every repo.")
    .option("--severity <level>", "For a bug: critical, major, minor or trivial.")
    .option("--clear-severity", "Removes the severity.")
    .option("--milestone <id|none>", "Move the item into this milestone, or `none` to take it out of its milestone.")
    .option("--due <date>", "Set the due date, as yyyy-MM-dd.")
    .option("--clear-due", "Removes the due date.")
    .action(async function backlogItemUpdateAction(this: Command, itemId: string, options: ItemWriteBase & Record<string, any>) {
      const title = options.title === undefined ? undefined : requireTextOption(options.title, "--title")
      const severity = parseOneOf(options.severity, "--severity", BACKLOG_SEVERITIES)
      if (options.acceptance && options.clearAcceptance) {
        throw new CliUsageError("--acceptance and --clear-acceptance cannot be used together.")
      }
      if (options.repo && options.clearRepos) {
        throw new CliUsageError("--repo and --clear-repos cannot be used together.")
      }
      if (severity && options.clearSeverity) {
        throw new CliUsageError("--severity and --clear-severity cannot be used together.")
      }

      // `--milestone none` clears the milestone; any other value moves the item into that milestone.
      const milestone = options.milestone === undefined ? undefined : requireTextOption(options.milestone, "--milestone")
      const clearMilestone = milestone === "none"
      const dueDate = parseBacklogDate(options.due, "--due")
      if (dueDate && options.clearDue) {
        throw new CliUsageError("--due and --clear-due cannot be used together.")
      }

      const changes = [title, options.description, options.acceptance, options.clearAcceptance, options.repo, options.clearRepos, severity, options.clearSeverity, milestone, dueDate, options.clearDue]
      if (changes.every((value) => value === undefined || value === false)) {
        throw new CliUsageError("Nothing to update: give at least one field to change.")
      }

      const id = requireTextOption(itemId, "Item ID")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), readRevision(context.api, id))
      const write = await context.api.updateBacklogItem({
        actor,
        itemId: id,
        expectedRevision: revision,
        title,
        description: options.description,
        acceptance: options.clearAcceptance ? [] : options.acceptance,
        repos: options.clearRepos ? [] : options.repo,
        severity: options.clearSeverity ? null : severity,
        milestoneId: milestone !== undefined && !clearMilestone ? milestone : undefined,
        unsetMilestone: clearMilestone,
        dueDate: options.clearDue ? null : dueDate,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      assertWriteApplied(write, `Item ${id}`, revision, write.item?.revision ?? null)
      // The backend returns the item unchanged, with the revision that was sent, when no field differed.
      const unchanged = write.item?.revision === revision
      emit(context, write, formatBacklogItemWriteHuman(unchanged ? "No change: the item already has these values." : "Updated item.", storedOf(write.item, "item")))
    })

  addBacklogRevisionOption(addBacklogWriteBase(item.command("rank <item-id>").description("Move an item to the top of the backlog, or just before another item.")))
    .option("--top", "Move the item to the top.")
    .option("--before <item-id>", "Place the item just before this item.")
    .action(async function backlogItemRankAction(this: Command, itemId: string, options: ItemWriteBase & Record<string, any>) {
      const before = trimmedOrUndefined(options.before)
      if (Boolean(options.top) === Boolean(before)) {
        throw new CliUsageError("Give exactly one of --top and --before <item-id>.")
      }

      const id = requireTextOption(itemId, "Item ID")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), readRevision(context.api, id))
      const write = await context.api.rankBacklogItem({
        actor,
        itemId: id,
        expectedRevision: revision,
        top: Boolean(options.top),
        beforeItemId: before ?? null,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      assertWriteApplied(write, `Item ${id}`, revision, write.item?.revision ?? null)
      emit(context, write, formatBacklogItemWriteHuman("Ranked item.", storedOf(write.item, "item")))
    })

  addBacklogRevisionOption(addBacklogWriteBase(item.command("set-status <item-id>").description("Set an item's status. Closing needs `item close` with a reason.")))
    .requiredOption("--status <status>", `One of: ${BACKLOG_ITEM_STATUSES.join(", ")}.`)
    .action(async function backlogItemSetStatusAction(this: Command, itemId: string, options: ItemWriteBase & Record<string, any>) {
      const status = requireOneOf(options.status, "--status", BACKLOG_ITEM_STATUSES)
      const id = requireTextOption(itemId, "Item ID")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const before = (await context.api.getBacklogItem(id)).item
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), async () => before.revision)
      const write = await context.api.setBacklogItemStatus({
        actor,
        itemId: id,
        expectedRevision: revision,
        status,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      assertWriteApplied(write, `Item ${id}`, revision, write.item?.revision ?? null)
      emitWithNotice(context, write, formatBacklogItemWriteHuman(`Set status to ${status}.`, storedOf(write.item, "item")), heldByOtherNotice(before, actor))
    })

  addBacklogRevisionOption(
    addBacklogWriteBase(item.command("assign <item-id>").description("Change the responsible party of an item (reassign). Anyone may do it at any time; it replaces the current holder.")),
  )
    .option("--to <kind:id>", "The new responsible party: human:<id> or agent:<id>.")
    .option("--via <kind:id>", "Only with an agent: session:<id> or proposal:<id> that works on the item.")
    .option("--clear", "Remove the responsible party.")
    .action(async function backlogItemAssignAction(this: Command, itemId: string, options: ItemWriteBase & Record<string, any>) {
      const id = requireTextOption(itemId, "Item ID")
      const to = trimmedOrUndefined(options.to)
      if (Boolean(to) === Boolean(options.clear)) {
        throw new CliUsageError("Give exactly one of --to <kind:id> and --clear.")
      }

      let responsible: BacklogResponsibleInput | null = null
      if (to) {
        const holder = parseBacklogKindRef(to, "--to", ["human", "agent"])
        const via = trimmedOrUndefined(options.via)
        if (via && holder.kind !== "agent") {
          throw new CliUsageError("Only an agent can carry --via.")
        }

        const viaRef = via ? parseBacklogKindRef(via, "--via", BACKLOG_VIA_KINDS) : undefined
        responsible = {
          kind: holder.kind as "human" | "agent",
          id: holder.id,
          via: viaRef ?? null,
        }
      }

      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), readRevision(context.api, id))
      const write = await context.api.assignBacklogItem({
        actor,
        itemId: id,
        expectedRevision: revision,
        responsible,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      assertWriteApplied(write, `Item ${id}`, revision, write.item?.revision ?? null)
      const summary = responsible ? `Assigned item to ${responsible.kind}:${responsible.id}.` : "Cleared the responsible party."
      emit(context, write, formatBacklogItemWriteHuman(summary, storedOf(write.item, "item")))
    })

  addJsonOption(
    addBacklogActorOptions(item.command("claim <item-id>").description("Take an unowned or lost item: you become its responsible party and it goes in progress. Refused if someone else holds it.")),
  ).action(async function backlogItemClaimAction(this: Command, itemId: string, options: ItemWriteBase) {
    const id = requireTextOption(itemId, "Item ID")
    const context = createCommandContext(this, dependencies)
    const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
    const claim = await context.api.claimBacklogItem({ actor, itemId: id })
    if (!claim.succeeded) {
      if (context.outputJson) {
        context.io.stdout(formatJson(claim))
      }
      throw new CliOperationFailedError(claimRefusalMessage(id, claim))
    }

    emit(context, claim, formatBacklogClaimHuman(claim, actorText(actor)))
  })

  addBacklogRevisionOption(
    addBacklogWriteBase(
      item
        .command("close <item-id>")
        .description(
          "Close an item. --outcome says why it ends, --note (optional) says what happened in one sentence, and --reason (optional) is the reason the feed shows. Without --reason the feed shows the note when provided.",
        ),
    ),
  )
    .option(
      "--outcome <outcome>",
      "Why it ends. A story or task takes done, duplicate, wont-do, deferred or superseded. A bug takes fixed, by-design, cannot-reproduce, external, duplicate or wont-fix.",
    )
    .option("--note <text>", "Optional one-sentence note saying what happened. Kept on the item as its close note.")
    .action(async function backlogItemCloseAction(this: Command, itemId: string, options: ItemWriteBase & Record<string, any>) {
      // The outcome is checked before anything is read or sent, so a bad value is a usage error even on a closed item.
      const outcome = requireOneOf(options.outcome, "--outcome", BACKLOG_CLOSE_OUTCOMES)
      const note = trimmedOrUndefined(options.note) ?? ""
      const id = requireTextOption(itemId, "Item ID")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      // The item is read before the write: the close notice needs the status and holder it had before.
      const before = (await context.api.getBacklogItem(id)).item
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), async () => before.revision)
      const write = await context.api.closeBacklogItem({
        actor,
        itemId: id,
        expectedRevision: revision,
        outcome,
        note,
        reason: trimmedOrUndefined(options.reason),
      })
      assertWriteApplied(write, `Item ${id}`, revision, write.item?.revision ?? null)
      emitWithNotice(context, write, formatBacklogItemWriteHuman(`Closed item as ${outcome}.`, storedOf(write.item, "item")), heldByOtherNotice(before, actor))
    })

  addBacklogRevisionOption(addBacklogWriteBase(item.command("reopen <item-id>").description("Reopen a closed item. Optionally pick the status it returns to.")))
    .option("--status <status>", `The status to return to: one of ${BACKLOG_ITEM_STATUSES.join(", ")}. Optional.`)
    .action(async function backlogItemReopenAction(this: Command, itemId: string, options: ItemWriteBase & Record<string, any>) {
      const targetStatus = parseOneOf(options.status, "--status", BACKLOG_ITEM_STATUSES)
      const id = requireTextOption(itemId, "Item ID")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), readRevision(context.api, id))
      const write = await context.api.reopenBacklogItem({
        actor,
        itemId: id,
        expectedRevision: revision,
        targetStatus: targetStatus ?? null,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      assertWriteApplied(write, `Item ${id}`, revision, write.item?.revision ?? null)
      emit(context, write, formatBacklogItemWriteHuman("Reopened item.", storedOf(write.item, "item")))
    })

  for (const [verb, description, summary] of [
    ["archive", "Archive a closed item. It leaves the default backlog and stays in the archive view.", "Archived item."],
    ["unarchive", "Bring an archived item back into the default backlog.", "Unarchived item."],
  ] as const) {
    addBacklogRevisionOption(addBacklogWriteBase(item.command(`${verb} <item-id>`).description(description))).action(async function backlogItemArchiveAction(
      this: Command,
      itemId: string,
      options: ItemWriteBase,
    ) {
      const id = requireTextOption(itemId, "Item ID")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), readRevision(context.api, id))
      const input = { actor, itemId: id, expectedRevision: revision, reason: trimmedOrUndefined(options.reason) ?? null }
      const write = verb === "archive" ? await context.api.archiveBacklogItem(input) : await context.api.unarchiveBacklogItem(input)
      assertWriteApplied(write, `Item ${id}`, revision, write.item?.revision ?? null)
      emit(context, write, formatBacklogItemWriteHuman(summary, storedOf(write.item, "item")))
    })
  }

  for (const verb of ["link", "unlink"] as const) {
    addBacklogRevisionOption(
      addBacklogWriteBase(
        item
          .command(`${verb} <item-id>`)
          .description(
            verb === "link"
              ? "Record that an item is related to a proposal, session, HagiTask session, Saga or scheduled plan. Links are optional and many."
              : "Remove the record that an item is related to a proposal, session, HagiTask session, Saga or scheduled plan.",
          ),
      ),
    )
      .requiredOption("--kind <kind>", "proposal, session, hagitask-session, saga or scheduled-plan.")
      .requiredOption("--id <id>", "The ID of the linked object.")
      .action(async function backlogItemLinkAction(this: Command, itemId: string, options: ItemWriteBase & Record<string, any>) {
        const kind = requireTextOption(options.kind, "--kind")
        const linkedId = requireTextOption(options.id, "--id")
        const id = requireTextOption(itemId, "Item ID")
        const context = createCommandContext(this, dependencies)
        const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
        const revision = await revisionOrRead(parseBacklogRevision(options.revision), readRevision(context.api, id))
        const input = {
          actor,
          itemId: id,
          expectedRevision: revision,
          kind,
          id: linkedId,
          reason: trimmedOrUndefined(options.reason) ?? null,
        }
        const write = verb === "link" ? await context.api.linkBacklogItem(input) : await context.api.unlinkBacklogItem(input)
        assertWriteApplied(write, `Item ${id}`, revision, write.item?.revision ?? null)
        const summary = verb === "link" ? `Linked ${kind} ${linkedId}.` : `Unlinked ${kind} ${linkedId}.`
        emit(context, write, formatBacklogItemWriteHuman(summary, storedOf(write.item, "item")))
      })
  }

  addBacklogWriteBase(item.command("adopt <proposal-id>").description("Adopt a proposal the backlog does not know yet as a task item, linked to it. Use it for proposals made before Backlog."))
    .option("--milestone <id>", "The milestone to put it under. Optional.")
    .action(async function backlogItemAdoptAction(this: Command, proposalId: string, options: ItemWriteBase & Record<string, any>) {
      const id = requireTextOption(proposalId, "Proposal ID")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const adopted = await context.api.adoptBacklogProposal({
        actor,
        proposalId: id,
        milestoneId: trimmedOrUndefined(options.milestone) ?? null,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      emit(context, adopted, formatBacklogItemWriteHuman(`Adopted proposal ${id}.`, adopted))
    })

  addBacklogRevisionOption(
    addBacklogWriteBase(item.command("hand-to-agent <item-id>").description("Create a proposal or a session for an agent to work on the item, and make it the responsible party. Optional convenience.")),
  )
    .option("--target <target>", "What to create: proposal or session.")
    .option("--project <project-id>", "The project the proposal or session is created in.")
    .action(async function backlogItemHandToAgentAction(this: Command, itemId: string, options: ItemWriteBase & Record<string, any>) {
      const target = requireOneOf(options.target, "--target", BACKLOG_HANDOFF_TARGETS)
      const projectId = requireTextOption(options.project, "--project")
      const id = requireTextOption(itemId, "Item ID")
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), readRevision(context.api, id))
      const write = await context.api.handBacklogItemToAgent({
        actor,
        itemId: id,
        expectedRevision: revision,
        target,
        projectId,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      assertWriteApplied(write, `Item ${id}`, revision, write.item?.revision ?? null)
      const summary = `Handed item to an agent: created ${target} ${write.createdId ?? "-"}.`
      emit(context, write, formatBacklogItemWriteHuman(summary, storedOf(write.item, "item")))
    })
}

function emit(context: CommandContext, value: unknown, human: string): void {
  context.io.stdout(context.outputJson ? formatJson(value) : human)
}

/**
 * Like `emit`, plus the non-blocking holder note. The note comes after the normal result, and in JSON it is the `notice`
 * field, which only appears when there is a note.
 */
function emitWithNotice(context: CommandContext, value: object, human: string, notice: string | null): void {
  if (context.outputJson) {
    context.io.stdout(formatJson(notice === null ? value : { ...value, notice }))
    return
  }

  context.io.stdout(notice === null ? human : `${human}${notice}\n`)
}

/** The refusal names who holds the item, so the caller knows whom to ask. */
export function claimRefusalMessage(itemId: string, claim: BacklogClaimDto): string {
  switch (claim.rejection) {
    case "owned": {
      const owner = claim.owner
      const via = owner?.via ? ` (via ${owner.via.kind} ${owner.via.id})` : ""
      const holder = owner ? `${owner.kind}:${owner.id}${via}` : "someone else"
      return (
        `Item ${itemId} is already held by ${holder}. The claim was refused and nothing was changed. ` + "Ask the holder to hand it over. Use `item assign` only if the user asks you to take it over."
      )
    }
    case "closed":
      return `Item ${itemId} is closed. Reopen it (item reopen) before claiming it. Nothing was changed.`
    case "archived":
      return `Item ${itemId} is archived. Unarchive it (item unarchive) before claiming it. Nothing was changed.`
    default:
      return `Item ${itemId} could not be claimed (${claim.rejection ?? "unknown reason"}). Nothing was changed.`
  }
}
