import type { Command } from "commander"
import type { AppDependencies } from "../runtime/commandContext"
import { registerHeroBatchCreateCommand } from "./hero/batchCreate"
import { registerHeroCloneCommand } from "./hero/clone"
import { registerHeroCommunityCommands } from "./hero/community"
import { registerHeroCreateCommand } from "./hero/create"
import { registerHeroDeleteCommand } from "./hero/delete"
import { registerHeroEquipmentCommands } from "./hero/equipment"
import { registerHeroGetCommand } from "./hero/get"
import { registerHeroListCommand } from "./hero/list"
import { registerHeroScenarioCommands } from "./hero/scenarios"
import { registerHeroSettingsCommands } from "./hero/settings"
import { registerHeroSkillsCommands } from "./hero/skills"
import { registerHeroUpdateCommand } from "./hero/update"

export function registerHeroCommands(program: Command, dependencies: AppDependencies): void {
  const hero = program.command("hero").description("Manage the Heroes the backend supports: list, read, create, update, clone, delete, and their skill states.")

  registerHeroListCommand(hero, dependencies)
  registerHeroGetCommand(hero, dependencies)
  registerHeroEquipmentCommands(hero, dependencies)
  registerHeroCreateCommand(hero, dependencies)
  registerHeroBatchCreateCommand(hero, dependencies)
  registerHeroUpdateCommand(hero, dependencies)
  registerHeroCloneCommand(hero, dependencies)
  registerHeroDeleteCommand(hero, dependencies)
  registerHeroSkillsCommands(hero, dependencies)
  registerHeroSettingsCommands(hero, dependencies)
  registerHeroScenarioCommands(hero, dependencies)
  registerHeroCommunityCommands(hero, dependencies)
}
