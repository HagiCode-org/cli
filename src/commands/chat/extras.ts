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

  addJsonOption(chat.command("convert-prompt").description("Read the generated convert-to-proposal skill prompt for a chat session."))
    .requiredOption("--session-id <id>", "Chat session id.")
    .option("--locale <locale>", "Optional locale override (e.g. zh-CN or en-US).")
    .action(async function chatConvertPromptAction(this: Command, raw: { sessionId: string; locale?: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getConvertToProposalHagiSkillPrompt(sessionId, raw.locale?.trim() || undefined))
    })
}
