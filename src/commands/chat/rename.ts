import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatSessionSummaryHuman, toSessionView } from "../../formatters/session"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"

type ChatRenameOptions = {
  sessionId: string
  title: string
  json?: boolean
}

export function registerChatRenameCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(parent.command("rename").description("Change the title of a chat session. Other session fields are kept."))
    .requiredOption("--session-id <id>", "Chat session id to rename.")
    .requiredOption("--title <title>", "New chat session title.")
    .action(async function chatRenameAction(this: Command, options: ChatRenameOptions) {
      const context = createCommandContext(this, dependencies)
      const sessionId = requireOptionValue(options.sessionId, "--session-id")
      const title = requireOptionValue(options.title, "--title")

      // The save endpoint replaces the whole record, so read first and write the other fields back unchanged.
      const current = await context.api.getSession(sessionId)
      await context.api.updateSession(sessionId, {
        title,
        description: current.description,
        status: current.status,
        metadata: current.metadata,
      })

      const view = toSessionView({ ...current, title })
      if (context.outputJson) {
        context.io.stdout(formatJson({ session: view }))
        return
      }

      context.io.stdout(`Chat renamed\n${formatSessionSummaryHuman(view)}`)
    })
}
