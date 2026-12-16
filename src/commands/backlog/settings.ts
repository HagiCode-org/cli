import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatBacklogSettingsHuman, formatBacklogSettingsWriteHuman } from "../../formatters/backlog"
import { addJsonOption, createCommandContext, type AppDependencies, type CommandContext } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { resolveBacklogCaller } from "../../runtime/backlogActor"
import { backlogActorFlags } from "./options"
import { addBacklogRevisionOption, addBacklogWriteBase, assertWriteApplied, parseBacklogRevision, revisionOrRead, storedOf, trimmedOrUndefined } from "./writeSupport"

/** Due-soon window limits the backend enforces too. */
const MIN_DUE_SOON_DAYS = 1
const MAX_DUE_SOON_DAYS = 365

type SettingsWriteBase = { actor?: string; session?: string; json?: boolean; reason?: string; revision?: string }

/**
 * The `settings` group: show and update the backlog settings, the due-soon window and the default definition
 * of done. The first update creates `backlog.yaml`. There is no delete.
 */
export function registerBacklogSettingsCommand(parent: Command, dependencies: AppDependencies): void {
  const settings = parent.command("settings").description("Show and change the backlog settings: the due-soon window and the default definition of done.")

  addJsonOption(settings.command("show").description("Show the backlog settings: the due-soon window, the default definition of done and the revision.")).action(async function backlogSettingsShowAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    const current = await context.api.getBacklogSettings()

    emit(context, current, formatBacklogSettingsHuman(current))
  })

  addBacklogRevisionOption(addBacklogWriteBase(settings.command("update").description("Change the due-soon window or the default definition of done. Without a stored file, the first update creates it.")))
    .option("--due-soon-days <n>", `An open item counts as due soon when it is due within this many days (${MIN_DUE_SOON_DAYS} to ${MAX_DUE_SOON_DAYS}).`)
    .option("--definition-of-done <text>", "The default definition of done, shown as a reminder. An empty string clears it.")
    .action(async function backlogSettingsUpdateAction(this: Command, options: SettingsWriteBase & Record<string, any>) {
      const dueSoonDays = parseDueSoonDays(options.dueSoonDays)
      const definitionOfDone = typeof options.definitionOfDone === "string" ? options.definitionOfDone.trim() : undefined
      if (dueSoonDays === undefined && definitionOfDone === undefined) {
        throw new CliUsageError("Nothing to update: give --due-soon-days or --definition-of-done.")
      }

      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      // A missing backlog.yaml reads as revision 0; the backend takes 0 as "create the file".
      const revision = await revisionOrRead(parseBacklogRevision(options.revision), async () => (await context.api.getBacklogSettings()).revision)
      const write = await context.api.updateBacklogSettings({
        actor,
        expectedRevision: revision,
        dueSoonDays,
        defaultDefinitionOfDone: definitionOfDone,
        reason: trimmedOrUndefined(options.reason) ?? null,
      })
      assertWriteApplied(write, "Settings", revision, write.settings?.revision ?? null)
      emit(context, write, formatBacklogSettingsWriteHuman("Updated the Backlog settings.", storedOf(write.settings, "settings")))
    })
}

function parseDueSoonDays(raw: string | undefined): number | undefined {
  if (raw === undefined) {
    return undefined
  }

  const value = raw.trim()
  const days = /^\d+$/.test(value) ? Number(value) : Number.NaN
  if (!Number.isInteger(days) || days < MIN_DUE_SOON_DAYS || days > MAX_DUE_SOON_DAYS) {
    throw new CliUsageError(`--due-soon-days must be a whole number from ${MIN_DUE_SOON_DAYS} to ${MAX_DUE_SOON_DAYS}.`)
  }

  return days
}

function emit(context: CommandContext, value: unknown, human: string): void {
  context.io.stdout(context.outputJson ? formatJson(value) : human)
}
