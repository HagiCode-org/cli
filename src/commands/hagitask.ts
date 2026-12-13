import type { Command } from "commander"
import { registerHagiTaskAnswerCommand } from "./hagitask/answer"
import { registerHagiTaskCatalogCommand } from "./hagitask/catalog"
import { registerHagiTaskCheckCommand } from "./hagitask/check"
import { registerHagiTaskCommunityCommands } from "./hagitask/community"
import { registerHagiTaskCreateCommand } from "./hagitask/create"
import { registerHagiTaskDeleteCommand } from "./hagitask/delete"
import { registerHagiTaskGetCommand } from "./hagitask/get"
import { registerHagiTaskMessagesCommand } from "./hagitask/messages"
import { registerHagiTaskListCommand } from "./hagitask/list"
import { registerHagiTaskSchemaCommand } from "./hagitask/schema"
import { registerHagiTaskSendCommand } from "./hagitask/send"
import { registerSessionControlCommands } from "./session/sessionControls"
import type { AppDependencies } from "../runtime/commandContext"

export function registerHagiTaskCommands(program: Command, dependencies: AppDependencies): void {
  const hagitask = program
    .command("hagitask")
    .description(
      "Manage HagiTask sessions: list tasks, read a task schema or catalog, check requirements, create/delete sessions, read one session with get (--wait to follow a run) and its messages, and manage active runs.",
    )

  registerHagiTaskListCommand(hagitask, dependencies)
  registerHagiTaskCatalogCommand(hagitask, dependencies)
  registerHagiTaskCheckCommand(hagitask, dependencies)
  registerHagiTaskSchemaCommand(hagitask, dependencies)
  registerHagiTaskCreateCommand(hagitask, dependencies)
  registerHagiTaskDeleteCommand(hagitask, dependencies)
  registerHagiTaskSendCommand(hagitask, dependencies)
  registerHagiTaskGetCommand(hagitask, dependencies)
  registerHagiTaskMessagesCommand(hagitask, dependencies)
  registerHagiTaskAnswerCommand(hagitask, dependencies)
  registerSessionControlCommands(hagitask, dependencies, { label: "HagiTask session" })
  registerHagiTaskCommunityCommands(hagitask, dependencies)
}
