import type { Command } from "commander"
import type { AppDependencies } from "../runtime/commandContext"
import { registerScrumBacklogCommand } from "./scrum/backlog"
import { registerScrumBriefCommand } from "./scrum/brief"
import { registerScrumCheckCommand } from "./scrum/check"
import { registerScrumFeedCommand } from "./scrum/feed"
import { registerScrumItemCommand } from "./scrum/item"
import { registerScrumMilestoneCommand } from "./scrum/milestone"
import { registerScrumSettingsCommand } from "./scrum/settings"

/**
 * The top-level `hagi scrum` group. Each family registers itself here; the write verbs are added by the item and milestone registrars, so the group keeps one entry per family.
 */
export function registerScrumCommands(program: Command, dependencies: AppDependencies): void {
  const scrum = program.command("scrum").description("Personal backlog: the brief, the backlog, milestones with target dates, items with due dates and the event feed. Every write goes through the backend.")

  registerScrumBriefCommand(scrum, dependencies)
  registerScrumBacklogCommand(scrum, dependencies)
  registerScrumMilestoneCommand(scrum, dependencies)
  registerScrumItemCommand(scrum, dependencies)
  registerScrumSettingsCommand(scrum, dependencies)
  registerScrumFeedCommand(scrum, dependencies)
  registerScrumCheckCommand(scrum, dependencies)
}
