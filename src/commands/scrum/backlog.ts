import type { Command } from 'commander';
import { formatScrumItemsHuman } from '../../formatters/scrum';
import { formatJson } from '../../formatters/json';
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from '../../runtime/commandContext';
import type { HagiApi } from '../../runtime/hagiApi';
import type { ScrumItemDto } from '../../runtime/scrumMapping';
import { parseScrumArchiveFilter, parseScrumOwnerFilter } from './options';

type ScrumBacklogOptions = {
  initiative?: string;
  status?: string;
  owner?: string;
  archive?: string;
  json?: boolean;
};

/** `hagi scrum backlog`: the items, filtered. Archived items are hidden unless `--archive archived|all`. */
export function registerScrumBacklogCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    parent
      .command('backlog')
      .description('List Scrum items. Archived items are hidden unless --archive says otherwise.'),
  )
    .option('--initiative <id>', 'Only items of this initiative.')
    .option('--status <status>', 'Only items in this status (draft, ready, todo, in-progress, in-review, blocked or closed).')
    .option('--owner <owner>', 'Only items this party holds: none, human:<id> or agent:<id>.')
    .option('--archive <filter>', 'active (the default), archived or all.')
    .action(async function scrumBacklogAction(this: Command, options: ScrumBacklogOptions) {
      const context = createCommandContext(this, dependencies);
      const items = await context.api.listScrumItems({
        initiativeId: normalizeOptionalString(options.initiative),
        status: normalizeOptionalString(options.status),
        owner: parseScrumOwnerFilter(normalizeOptionalString(options.owner)),
        archive: parseScrumArchiveFilter(normalizeOptionalString(options.archive)),
      });

      if (context.outputJson) {
        context.io.stdout(formatJson(items));
        return;
      }

      context.io.stdout(formatScrumItemsHuman(items, await sprintNumbersOf(context.api, items)));
    });
}

/** The number of each sprint that an item is in, so the Sprint column reads `Sprint 7` rather than an ID (K1 fix 2, D-A2). */
async function sprintNumbersOf(api: HagiApi, items: ScrumItemDto[]): Promise<Map<string, number>> {
  const numbers = new Map<string, number>();
  if (!items.some(item => item.sprintId)) {
    return numbers;
  }

  for (const sprint of await api.listScrumSprints(true)) {
    numbers.set(sprint.id, sprint.number);
  }
  return numbers;
}
