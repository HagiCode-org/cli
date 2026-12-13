import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"

type HagiTaskDeleteOptions = {
  sessionId: string
  deleteFiles?: boolean
  json?: boolean
}

export function registerHagiTaskDeleteCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(parent.command("delete").description("Delete a HagiTask session."))
    .requiredOption("--session-id <id>", "HagiTask session id to delete.")
    .option("--delete-files", "Also remove workspace files owned by the session.")
    .action(async function hagiTaskDeleteAction(this: Command, options: HagiTaskDeleteOptions) {
      const sessionId = requireOptionValue(options.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      const response = await context.api.deleteSession(sessionId, options.deleteFiles === true)

      if (context.outputJson) {
        context.io.stdout(formatJson({ sessionId, deleted: true, message: response.message }))
        return
      }

      context.io.stdout(`HagiTask deleted\nsessionId  ${sessionId}\nmessage    ${response.message}\n`)
    })
}
