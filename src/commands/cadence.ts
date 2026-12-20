import type { Command } from "commander"
import { registerCadenceFireCommand } from "./cadence/fire"
import { registerCadenceFiringCommands } from "./cadence/firing"
import { registerCadenceTaskCommands } from "./cadence/task"
import { registerCadenceTriggerCommands } from "./cadence/trigger"
import type { AppDependencies } from "../runtime/commandContext"

export function registerCadenceCommands(program: Command, dependencies: AppDependencies): void {
  const cadence = program
    .command("cadence")
    .description("Manage Cadence (节律): triggers that decide when and which saved HagiTask definitions run, and the firing log. Unlike plan, a definition holds no schedule.")

  registerCadenceTriggerCommands(cadence, dependencies)
  registerCadenceTaskCommands(cadence, dependencies)
  registerCadenceFiringCommands(cadence, dependencies)
  registerCadenceFireCommand(cadence, dependencies)
}
