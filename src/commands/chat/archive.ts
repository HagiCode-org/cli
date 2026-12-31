import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { addSessionBatchOption, refuseSessionOptions, requireText, runSessionBatch } from "../session/batch"

type ChatArchiveOptions = {
  sessionId?: string
  batch?: string
  json?: boolean
}

export function registerChatArchiveCommand(parent: Command, dependencies: AppDependencies): void {
  addSessionBatchOption(
    addJsonOption(parent.command("archive").description("Archive a chat session through the dedicated chat archive endpoint.")),
    'a session id string or {"sessionId"}',
  )
    .option("--session-id <id>", "Chat session id to archive (required without --batch).")
    .action(async function chatArchiveAction(this: Command, options: ChatArchiveOptions) {
      if (options.batch !== undefined) {
        refuseSessionOptions(options, { sessionId: "--session-id" })
        await runSessionBatch(this, dependencies, options.batch, {
          idKey: "sessionId",
          members: { sessionId: "text" },
          build: (entry) => requireText(entry, "sessionId"),
          send: (api, ids) => api.archiveChats(ids),
          done: "Archived",
        })
        return
      }

      const sessionId = requireOptionValue(options.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      const response = await context.api.archiveChat(sessionId)

      if (context.outputJson) {
        context.io.stdout(formatJson({ sessionId, message: response.message }))
        return
      }

      context.io.stdout(`Chat archived\nsessionId  ${sessionId}\nmessage    ${response.message}\n`)
    })
}
