import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../runtime/commandContext"

export function registerHagiTaskCatalogCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(parent.command("catalog").description("Read the full HagiTask catalog, including active and disabled tasks.")).action(
    async function hagiTaskCatalogAction(this: Command) {
      const context = createCommandContext(this, dependencies)
      const catalog = await context.api.getHagiTaskCatalog()

      if (context.outputJson) {
        context.io.stdout(formatJson(catalog))
        return
      }

      const items = catalog.items ?? []
      const disabled = catalog.disabledItems ?? []
      if (items.length === 0 && disabled.length === 0) {
        context.io.stdout("No HagiTask catalog entries found.\n")
        return
      }

      const activeSection =
        items.length > 0
          ? `Active HagiTasks (${items.length})\n${renderTable(
              [
                { header: "ID", value: (item) => item.id },
                { header: "Title", value: (item) => item.title },
                { header: "Version", value: (item) => item.version },
                { header: "Source", value: (item) => item.sourceKind },
                { header: "Target", value: (item) => item.defaultTargetType },
              ],
              items,
            )}`
          : "Active HagiTasks (0)"
      const disabledSection =
        disabled.length > 0
          ? `\n\nDisabled HagiTasks (${disabled.length})\n${renderTable(
              [
                { header: "ID", value: (item) => item.id },
                { header: "Status", value: (item) => item.status },
                { header: "Source", value: (item) => item.sourceKind },
                { header: "Diagnostics", value: (item) => (item.diagnostics ?? []).map((d) => d.message ?? d.code ?? "").filter(Boolean).join("; ") || "-" },
              ],
              disabled,
            )}`
          : ""
      context.io.stdout(`${activeSection}${disabledSection}\n`)
    },
  )
}
