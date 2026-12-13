import type { Command } from "commander"
import type { AppDependencies } from "../../runtime/commandContext"
import { registerSessionGetCommand } from "../session/sessionGet"

export function registerChatGetCommand(parent: Command, dependencies: AppDependencies): void {
  registerSessionGetCommand(parent, dependencies, {
    description: "Read one chat session by id, or pass --wait to poll until the run settles.",
    label: "chat session",
    command: "chat",
  })
}
