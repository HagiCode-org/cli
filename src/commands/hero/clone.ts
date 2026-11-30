import type { Command } from 'commander';
import { formatJson } from '../../formatters/json';
import { formatHeroClonedHuman } from '../../formatters/hero';
import { addJsonOption, createCommandContext, type AppDependencies } from '../../runtime/commandContext';
import { loadHero } from '../../runtime/heroLookup';

export function registerHeroCloneCommand(hero: Command, dependencies: AppDependencies): void {
  addJsonOption(
    hero
      .command('clone')
      .description('Clone one Hero. The backend names the clone and copies its settings.')
      .requiredOption('--hero <name-or-id>', 'The Hero to clone, by name or id.'),
  ).action(async function heroCloneAction(this: Command, options: { hero: string }) {
    const context = createCommandContext(this, dependencies);
    const source = await loadHero(context.api, options.hero);
    const clone = await context.api.cloneHero(source.id ?? '');

    const summary = { heroId: clone.id ?? '', name: clone.name };
    context.io.stdout(context.outputJson ? formatJson({ cloned: summary }) : formatHeroClonedHuman(summary));
  });
}
