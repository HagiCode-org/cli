import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { addSessionBatchOption, refuseSessionOptions, requireText, runSessionBatch } from "../session/batch"

type ChatDeleteOptions = {
  sessionId?: string
  batch?: string
  json?: boolean
}

export function registerChatDeleteCommand(parent: Command, dependencies: AppDependencies): void {
  addSessionBatchOption(
    addJsonOption(parent.command("delete").description("Delete a chat session.")),
    'a session id string or {"sessionId"}',
  )
    .option("--session-id <id>", "Chat session id to delete (required without --batch).")
    .action(async function chatDeleteAction(this: Command, options: ChatDeleteOptions) {
      if (options.batch !== undefined) {
        refuseSessionOptions(options, { sessionId: "--session-id" })
        await runSessionBatch(this, dependencies, options.batch, {
          idKey: "sessionId",
          members: { sessionId: "text" },
          build: (entry) => ({ sessionId: requireText(entry, "sessionId"), deleteFiles: false }),
          send: (api, entries) => api.deleteSessions(entries),
          done: "Deleted",
        })
        return
      }

      const sessionId = requireOptionValue(options.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      const response = await context.api.deleteSession(sessionId, false)

      if (context.outputJson) {
        context.io.stdout(formatJson({ sessionId, deleted: true, message: response.message }))
        return
      }

      context.io.stdout(`Chat deleted\nsessionId  ${sessionId}\nmessage    ${response.message}\n`)
    })
}
