import type { Command } from "commander"
import type { AppDependencies } from "../runtime/commandContext"
import { registerSkillsBaseCommands } from "./skills/bases"
import { registerSkillsCheckCommand } from "./skills/check"
import { registerSkillsKitCommands } from "./skills/kit"
import { registerSkillsLocalCommands } from "./skills/local"
import { registerSkillsPresetCommands } from "./skills/presets"

export function registerSkillsCommands(program: Command, dependencies: AppDependencies): void {
  const skills = program.command("skills").description("Manage local skills, User Skill Bases, Skill Kits, and built-in or Self Evolution skill availability.")

  registerSkillsLocalCommands(skills, dependencies)
  registerSkillsCheckCommand(skills, dependencies)
  registerSkillsBaseCommands(skills, dependencies)
  registerSkillsKitCommands(skills, dependencies)
  registerSkillsPresetCommands(skills, dependencies)
}
