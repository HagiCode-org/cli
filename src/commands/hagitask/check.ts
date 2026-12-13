import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { renderKeyValueTable, renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError } from "../../runtime/errors"

export function registerHagiTaskCheckCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(parent.command("check").description("Check backend prerequisite requirements for one HagiTask. Exits 30 when any check fails."))
    .requiredOption("--task-id <id>", "HagiTask id to check.")
    .action(async function hagiTaskCheckAction(this: Command, options: { taskId: string }) {
      const taskId = requireOptionValue(options.taskId, "--task-id")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.checkHagiTaskRequirements(taskId)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else {
        const requirements = result.requirements ?? []
        const summary = renderKeyValueTable([
          ["presetTaskId", result.presetTaskId],
          ["allPassed", result.allPassed ? "yes" : "no"],
          ["requirements", String(requirements.length)],
        ])
        const table =
          requirements.length > 0
            ? `\n${renderTable(
                [
                  { header: "Type", value: (item) => item.type },
                  { header: "Name", value: (item) => item.name },
                  { header: "Passed", value: (item) => (item.passed ? "yes" : "no") },
                  { header: "Message", value: (item) => item.message },
                ],
                requirements,
              )}`
            : ""
        context.io.stdout(`${summary}${table}\n`)
      }

      if (!result.allPassed) {
        throw new CliOperationFailedError(`HagiTask requirement check failed for '${result.presetTaskId}'.`)
      }
    })
}
