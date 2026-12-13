import type { Command } from "commander"
import { formatScrumItemDetailHuman } from "../../formatters/scrum"
import { formatJson } from "../../formatters/json"
import { renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { registerScrumItemWriteCommands } from "./itemWrite"

/**
 * The `item` group. C3 adds the write verbs to this group; the reads live here so both share one place.
 */
export function registerScrumItemCommand(scrum: Command, dependencies: AppDependencies): void {
  const item = scrum.command("item").description("Show and change Scrum items: create, update, claim, assign, close, archive and link them.")

  addJsonOption(item.command("show <item-id>").description("Show an item with its links, sprint history and whether it is lost.")).action(async function scrumItemShowAction(
    this: Command,
    itemId: string,
  ) {
    const context = createCommandContext(this, dependencies)
    const detail = await context.api.getScrumItem(requireOptionValue(itemId, "Item ID"))

    context.io.stdout(context.outputJson ? formatJson(detail) : formatScrumItemDetailHuman(detail))
  })

  addJsonOption(item.command("by-ref").description("List Scrum items linked to, or responsible through, a proposal, session, saga, or plan."))
    .requiredOption("--kind <kind>", "Reference kind (e.g. proposal, session, hagitask-session, saga, scheduled-plan).")
    .requiredOption("--id <id>", "Reference id.")
    .action(async function scrumItemByRefAction(this: Command, raw: { kind: string; id: string }) {
      const kind = requireOptionValue(raw.kind, "--kind")
      const id = requireOptionValue(raw.id, "--id")
      const context = createCommandContext(this, dependencies)
      const matches = await context.api.listScrumItemsByReference(kind, id)

      if (context.outputJson) {
        context.io.stdout(formatJson(matches))
        return
      }

      if (matches.length === 0) {
        context.io.stdout("No Scrum items match that reference.\n")
        return
      }

      context.io.stdout(
        `Matching Scrum items (${matches.length})\n${renderTable(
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

  registerScrumItemWriteCommands(item, dependencies)
}
