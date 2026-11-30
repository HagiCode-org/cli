import type { Command } from 'commander';
import { formatJson } from '../../formatters/json';
import { formatHeroDeletedHuman } from '../../formatters/hero';
import { addJsonOption, createCommandContext, type AppDependencies } from '../../runtime/commandContext';
import { CliUsageError } from '../../runtime/errors';
import { loadHero } from '../../runtime/heroLookup';

export function registerHeroDeleteCommand(hero: Command, dependencies: AppDependencies): void {
  addJsonOption(
    hero
      .command('delete')
      .description('Delete one Hero. It also removes its persona files and scenario membership, so --yes is required.')
      .requiredOption('--hero <name-or-id>', 'The Hero to delete, by name or id.')
      .option('--yes', 'Confirm the deletion. Without it nothing is deleted.'),
  ).action(async function heroDeleteAction(this: Command, options: { hero: string; yes?: boolean }) {
    const context = createCommandContext(this, dependencies);
    const target = await loadHero(context.api, options.hero);
    const summary = { heroId: target.id ?? '', name: target.name };

    if (options.yes !== true) {
      throw new CliUsageError(
        `Refusing to delete Hero ${summary.name} (${summary.heroId}) without --yes. Nothing was deleted.`,
      );
    }

    await context.api.deleteHero(summary.heroId);
    context.io.stdout(context.outputJson ? formatJson({ deleted: summary }) : formatHeroDeletedHuman(summary));
  });
}
