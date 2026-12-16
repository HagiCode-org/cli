import type { Command } from "commander"
import type { AppDependencies } from "../runtime/commandContext"
import { registerBacklogListCommand } from "./backlog/list"
import { registerBacklogBriefCommand } from "./backlog/brief"
import { registerBacklogCheckCommand } from "./backlog/check"
import { registerBacklogFeedCommand } from "./backlog/feed"
import { registerBacklogItemCommand } from "./backlog/item"
import { registerBacklogMilestoneCommand } from "./backlog/milestone"
import { registerBacklogSettingsCommand } from "./backlog/settings"

/**
 * The top-level `hagi backlog` group. Each family registers itself here; the write verbs are added by the item and milestone registrars, so the group keeps one entry per family.
 */
export function registerBacklogCommands(program: Command, dependencies: AppDependencies): void {
  const backlog = program.command("backlog").description("Personal backlog: the brief, the item list, milestones with target dates, items with due dates and the event feed. Every write goes through the backend.")

  registerBacklogBriefCommand(backlog, dependencies)
  registerBacklogListCommand(backlog, dependencies)
  registerBacklogMilestoneCommand(backlog, dependencies)
  registerBacklogItemCommand(backlog, dependencies)
  registerBacklogSettingsCommand(backlog, dependencies)
  registerBacklogFeedCommand(backlog, dependencies)
  registerBacklogCheckCommand(backlog, dependencies)
}
