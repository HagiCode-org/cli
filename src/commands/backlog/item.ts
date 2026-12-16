import type { Command } from "commander"
import { formatBacklogItemDetailHuman } from "../../formatters/backlog"
import { formatJson } from "../../formatters/json"
import { renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { registerBacklogItemWriteCommands } from "./itemWrite"

/**
 * The `item` group. The reads live here; the write verbs are added from `itemWrite.ts`.
 */
export function registerBacklogItemCommand(backlog: Command, dependencies: AppDependencies): void {
  const item = backlog.command("item").description("Show and change Backlog items: create, update, claim, assign, close, archive and link them.")

  addJsonOption(item.command("show <item-id>").description("Show an item with its milestone, due date, links and whether it is lost.")).action(async function backlogItemShowAction(
    this: Command,
    itemId: string,
  ) {
    const context = createCommandContext(this, dependencies)
    const detail = await context.api.getBacklogItem(requireOptionValue(itemId, "Item ID"))

    context.io.stdout(context.outputJson ? formatJson(detail) : formatBacklogItemDetailHuman(detail))
  })

  addJsonOption(item.command("by-ref").description("List Backlog items linked to, or responsible through, a proposal, session, saga, or plan."))
    .requiredOption("--kind <kind>", "Reference kind (e.g. proposal, session, hagitask-session, saga, scheduled-plan).")
    .requiredOption("--id <id>", "Reference id.")
    .action(async function backlogItemByRefAction(this: Command, raw: { kind: string; id: string }) {
      const kind = requireOptionValue(raw.kind, "--kind")
      const id = requireOptionValue(raw.id, "--id")
      const context = createCommandContext(this, dependencies)
      const matches = await context.api.listBacklogItemsByReference(kind, id)

      if (context.outputJson) {
        context.io.stdout(formatJson(matches))
        return
      }

      if (matches.length === 0) {
        context.io.stdout("No Backlog items match that reference.\n")
        return
      }

      context.io.stdout(
        `Matching Backlog items (${matches.length})\n${renderTable(
          [
            { header: "Item ID", value: (match) => match.item.id },
            { header: "Role", value: (match) => match.role },
            { header: "Status", value: (match) => match.item.status },
            { header: "Title", value: (match) => match.item.title },
          ],
          matches,
        )}\n`,
      )
    })

  registerBacklogItemWriteCommands(item, dependencies)
}
