import type { Command } from "commander"
import { formatBacklogBriefHuman } from "../../formatters/backlog"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import { resolveBacklogCaller } from "../../runtime/backlogActor"
import { addBacklogActorOptions, backlogActorFlags } from "./options"

type BacklogBriefOptions = { actor?: string; session?: string; json?: boolean }

/** `hagi backlog brief`: the read-only brief an agent reads before it starts work. It changes nothing. */
export function registerBacklogBriefCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(addBacklogActorOptions(parent.command("brief").description("Read the brief for the caller: the active milestones, my items, suggested next items, what is due and what needs a look. Read-only."))).action(
    async function backlogBriefAction(this: Command, options: BacklogBriefOptions) {
      const context = createCommandContext(this, dependencies)
      const actor = await resolveBacklogCaller(context.api, backlogActorFlags(options), context.env)
      const brief = await context.api.getBacklogBrief(actor)

      context.io.stdout(context.outputJson ? formatJson(brief) : formatBacklogBriefHuman(brief))
    },
  )
}
