import type { Command } from "commander"
import { registerChatArchiveCommand } from "./chat/archive"
import { registerChatCreateCommand } from "./chat/create"
import { registerChatDeleteCommand } from "./chat/delete"
import { registerChatExtrasCommands } from "./chat/extras"
import { registerChatGetCommand } from "./chat/get"
import { registerChatListCommand } from "./chat/list"
import { registerChatMessagesCommand } from "./chat/messages"
import { registerChatRenameCommand } from "./chat/rename"
import { registerChatSendCommand } from "./chat/send"
import { registerSessionAnswerCommand } from "./session/sessionAnswer"
import { registerSessionControlCommands } from "./session/sessionControls"
import type { AppDependencies } from "../runtime/commandContext"

export function registerChatCommands(program: Command, dependencies: AppDependencies): void {
  const chat = program.command("chat").description("Manage normal chat sessions.")

  registerChatListCommand(chat, dependencies)
  registerChatGetCommand(chat, dependencies)
  registerChatMessagesCommand(chat, dependencies)
  registerChatCreateCommand(chat, dependencies)
  registerChatRenameCommand(chat, dependencies)
  registerChatArchiveCommand(chat, dependencies)
  registerChatDeleteCommand(chat, dependencies)
  registerChatSendCommand(chat, dependencies)
  registerSessionAnswerCommand(chat, dependencies, {
    description: "Answer the newest pending question of a chat session.",
    command: "chat",
  })
  registerSessionControlCommands(chat, dependencies, { label: "chat session", includePause: true })
  registerChatExtrasCommands(chat, dependencies)
}
