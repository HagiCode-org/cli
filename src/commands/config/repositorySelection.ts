import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { collectRepeatable } from "../../formatters/object"
import { renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies, type CommandContext } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { loadStructuredJson } from "../../runtime/inputLoader"
import type { RepositorySelectionEntry } from "../../runtime/systemTypes"

/** Every call answers with the whole history. */
function print(context: CommandContext, entries: RepositorySelectionEntry[]): void {
  if (context.outputJson) {
    context.io.stdout(formatJson({ entries }))
    return
  }
  if (entries.length === 0) {
    context.io.stdout("No repository selections found.\n")
    return
  }
  context.io.stdout(
    `${renderTable(
      [
        { header: "Project", value: (entry) => entry.projectKey },
        { header: "Task type", value: (entry) => entry.taskType ?? "-" },
        { header: "Path", value: (entry) => entry.path },
        { header: "Count", value: (entry) => String(entry.count) },
        { header: "Last selected", value: (entry) => entry.lastSelectedAt ?? "-" },
      ],
      entries,
    )}\n`,
  )
}

export function registerRepositorySelectionCommands(config: Command, dependencies: AppDependencies): void {
  const selection = config.command("repository-selection").description("Read or add to the history of repositories chosen when tasks are created.")

  addJsonOption(selection.command("list").description("List the whole history.")).action(async function selectionListAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    print(context, await context.api.getRepositorySelectionHistory())
  })

  addJsonOption(selection.command("record").description("Count one choice of each path."))
    .requiredOption("--project-key <key>", "Project key of the history.")
    .option("--task-type <type>", "Task type. Without it the project-level history is counted.")
    .requiredOption("--path <path>", "Chosen repository path. Repeat for more.", collectRepeatable)
    .action(async function selectionRecordAction(this: Command, options: { projectKey: string; taskType?: string; path: string[] }) {
      const input = { projectKey: requireOptionValue(options.projectKey, "--project-key"), taskType: normalizeOptionalString(options.taskType), paths: options.path }
      const context = createCommandContext(this, dependencies)
      print(context, await context.api.recordRepositorySelections(input))
    })

  addJsonOption(selection.command("import").description("Merge entries. A stored entry keeps the larger count and the later time."))
    .requiredOption("--from <json-or-file>", "JSON array of { projectKey, taskType?, path, count, lastSelectedAt }.")
    .action(async function selectionImportAction(this: Command, options: { from: string }) {
      const entries = await loadStructuredJson<unknown>(requireOptionValue(options.from, "--from"))
      if (!Array.isArray(entries)) {
        throw new CliUsageError("--from must contain a JSON array.")
      }
      const context = createCommandContext(this, dependencies)
      print(context, await context.api.importRepositorySelections(entries as RepositorySelectionEntry[]))
    })
}
