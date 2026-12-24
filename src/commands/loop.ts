import type { Command } from "commander"
import { registerLoopControlCommands } from "./loop/control"
import { registerLoopEditCommands } from "./loop/edit"
import { registerLoopReadCommands } from "./loop/read"
import type { AppDependencies } from "../runtime/commandContext"

export function registerLoopCommands(program: Command, dependencies: AppDependencies): void {
  const loop = program
    .command("loop")
    .description("Manage Agent Loops: one goal kept running in rounds by a controller session that dispatches workers and records progress in a ledger.")

  registerLoopReadCommands(loop, dependencies)
  registerLoopEditCommands(loop, dependencies)
  registerLoopControlCommands(loop, dependencies)
}
