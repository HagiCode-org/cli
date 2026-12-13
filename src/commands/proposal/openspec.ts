import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { renderKeyValueTable, renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"

function collectValues(value: string, previous: string[] = []): string[] {
  return [...previous, value]
}

export function registerProposalUnlinkedCommands(parent: Command, dependencies: AppDependencies): void {
  const unlinked = parent.command("unlinked").description("Inspect and import unlinked OpenSpec changes in a project.")

  addJsonOption(unlinked.command("list").description("List OpenSpec changes in a project that have no proposal session yet."))
    .requiredOption("--project-id <id>", "Project id.")
    .action(async function unlinkedListAction(this: Command, options: { projectId: string }) {
      const projectId = requireOptionValue(options.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      const list = await context.api.listUnlinkedOpenSpecChanges(projectId)

      if (context.outputJson) {
        context.io.stdout(formatJson(list))
        return
      }

      const changes = list.changes ?? []
      if (changes.length === 0) {
        context.io.stdout("No unlinked OpenSpec changes found.\n")
        return
      }

      context.io.stdout(
        `Unlinked OpenSpec changes (${changes.length})\n${renderTable(
          [
            { header: "Name", value: (item) => item.name },
            { header: "Title", value: (item) => item.title },
            { header: "Tasks", value: (item) => `${item.tasksCompleted ?? 0}/${item.tasksTotal ?? 0}` },
            { header: "Importable", value: (item) => (item.notImportableReason ? `no (${item.notImportableReason})` : "yes") },
          ],
          changes,
        )}\n`,
      )
    })

  addJsonOption(unlinked.command("file").description("Read a file inside an unlinked OpenSpec change directory."))
    .requiredOption("--project-id <id>", "Project id.")
    .requiredOption("--change <name>", "OpenSpec change directory name.")
    .requiredOption("--path <file>", "Relative file path inside the change, e.g. proposal.md.")
    .action(async function unlinkedFileAction(this: Command, options: { projectId: string; change: string; path: string }) {
      const projectId = requireOptionValue(options.projectId, "--project-id")
      const changeName = requireOptionValue(options.change, "--change")
      const filePath = requireOptionValue(options.path, "--path")
      const context = createCommandContext(this, dependencies)
      const file = await context.api.getUnlinkedOpenSpecChangeFile(projectId, changeName, filePath)

      if (context.outputJson) {
        context.io.stdout(formatJson(file))
        return
      }

      context.io.stdout(file.content.endsWith("\n") ? file.content : `${file.content}\n`)
    })

  addJsonOption(unlinked.command("import").description("Import one or more unlinked OpenSpec changes as proposal sessions."))
    .requiredOption("--project-id <id>", "Project id.")
    .option("--change <name>", "Change name to import (repeatable).", collectValues, [])
    .action(async function unlinkedImportAction(this: Command, options: { projectId: string; change: string[] }) {
      const projectId = requireOptionValue(options.projectId, "--project-id")
      const changeNames = options.change.map((name) => name.trim()).filter((name) => name.length > 0)
      if (changeNames.length === 0) {
        throw new CliUsageError("Specify at least one --change <name> to import.")
      }

      const context = createCommandContext(this, dependencies)
      const result = await context.api.importOpenSpecChanges(projectId, changeNames)
      const entries = result.results ?? []

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else {
        context.io.stdout(
          `Import results (${entries.length})\n${renderTable(
            [
              { header: "Change", value: (item) => item.name },
              { header: "Status", value: (item) => item.status },
              { header: "Message", value: (item) => item.message ?? "-" },
            ],
            entries,
          )}\n`,
        )
      }

      const failed = entries.filter((entry) => entry.status === "FAILED" || entry.status === "NOT_FOUND" || entry.status === "NOT_IMPORTABLE")
      if (failed.length > 0) {
        throw new CliOperationFailedError(`Failed to import ${failed.length} OpenSpec change(s): ${failed.map((f) => f.name).join(", ")}.`)
      }
    })

  addJsonOption(unlinked.command("count").description("Count OpenSpec changes in a project that do not yet have a linked proposal session."))
    .requiredOption("--project-id <id>", "Project id.")
    .action(async function unlinkedCountAction(this: Command, options: { projectId: string }) {
      const projectId = requireOptionValue(options.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      const count = await context.api.countUnlinkedOpenSpecChanges(projectId)

      if (context.outputJson) {
        context.io.stdout(formatJson({ projectId, count }))
        return
      }

      context.io.stdout(renderKeyValueTable([["projectId", projectId], ["unlinkedCount", String(count)]]) + "\n")
    })
}
