import type { Command } from 'commander';
import { formatScrumItemDetailHuman } from '../../formatters/scrum';
import { formatJson } from '../../formatters/json';
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from '../../runtime/commandContext';
import { registerScrumItemWriteCommands } from './itemWrite';

/**
 * The `item` group. C3 adds the write verbs to this group; the reads live here so both share one place.
 */
export function registerScrumItemCommand(scrum: Command, dependencies: AppDependencies): void {
  const item = scrum.command('item').description('Show and change Scrum items: create, update, claim, assign, close, archive and link them.');

  addJsonOption(item.command('show <item-id>').description('Show an item with its links, sprint history and whether it is lost.'))
    .action(async function scrumItemShowAction(this: Command, itemId: string) {
      const context = createCommandContext(this, dependencies);
      const detail = await context.api.getScrumItem(requireOptionValue(itemId, 'Item ID'));

      context.io.stdout(context.outputJson ? formatJson(detail) : formatScrumItemDetailHuman(detail));
    });

  registerScrumItemWriteCommands(item, dependencies);
}
