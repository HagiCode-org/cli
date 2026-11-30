import type { Command } from 'commander';
import type { AppDependencies } from '../runtime/commandContext';
import { registerScrumBacklogCommand } from './scrum/backlog';
import { registerScrumBriefCommand } from './scrum/brief';
import { registerScrumCheckCommand } from './scrum/check';
import { registerScrumFeedCommand } from './scrum/feed';
import { registerScrumInitiativeCommand } from './scrum/initiative';
import { registerScrumItemCommand } from './scrum/item';
import { registerScrumSettingsCommand } from './scrum/settings';
import { registerScrumSprintCommand } from './scrum/sprint';

/**
 * The top-level `hagi scrum` group. Each family registers itself here; C3 adds its write verbs to the same group through
 * the item and sprint registrars, so the group keeps one entry per family.
 */
export function registerScrumCommands(program: Command, dependencies: AppDependencies): void {
  const scrum = program
    .command('scrum')
    .description('Personal Scrum: the brief, the backlog, sprints, items and the event feed. Every write goes through the backend.');

  registerScrumBriefCommand(scrum, dependencies);
  registerScrumBacklogCommand(scrum, dependencies);
  registerScrumInitiativeCommand(scrum, dependencies);
  registerScrumItemCommand(scrum, dependencies);
  registerScrumSprintCommand(scrum, dependencies);
  registerScrumSettingsCommand(scrum, dependencies);
  registerScrumFeedCommand(scrum, dependencies);
  registerScrumCheckCommand(scrum, dependencies);
}
