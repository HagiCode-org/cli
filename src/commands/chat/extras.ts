import type { Command } from "commander"
import { emitRecord } from "../../formatters/object"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"

export function registerChatExtrasCommands(chat: Command, dependencies: AppDependencies): void {
  addJsonOption(chat.command("cession-id").description("Generate or update the Cession ID for a session.")).requiredOption(
    "--session-id <id>",
    "Session id.",
  ).action(async function chatCessionIdAction(this: Command, raw: { sessionId: string }) {
    const sessionId = requireOptionValue(raw.sessionId, "--session-id")
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.updateSessionCessionId(sessionId))
  })
}
