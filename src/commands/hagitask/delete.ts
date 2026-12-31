import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { addSessionBatchOption, refuseSessionOptions, requireText, runSessionBatch } from "../session/batch"

type HagiTaskDeleteOptions = {
  sessionId?: string
  batch?: string
  deleteFiles?: boolean
  json?: boolean
}

export function registerHagiTaskDeleteCommand(parent: Command, dependencies: AppDependencies): void {
  addSessionBatchOption(
    addJsonOption(parent.command("delete").description("Delete a HagiTask session.")),
    'a session id string or {"sessionId", "deleteFiles"?}',
  )
    .option("--session-id <id>", "HagiTask session id to delete (required without --batch).")
    .option("--delete-files", "Also remove workspace files owned by the session.")
    .action(async function hagiTaskDeleteAction(this: Command, options: HagiTaskDeleteOptions) {
      if (options.batch !== undefined) {
        refuseSessionOptions(options, { sessionId: "--session-id" })
        await runSessionBatch(this, dependencies, options.batch, {
          idKey: "sessionId",
          members: { sessionId: "text", deleteFiles: "flag" },
          defaults: { deleteFiles: options.deleteFiles },
          build: (entry) => ({ sessionId: requireText(entry, "sessionId"), deleteFiles: entry.deleteFiles === true }),
          send: (api, entries) => api.deleteSessions(entries),
          done: "Deleted",
        })
        return
      }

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
