import type { Command } from 'commander';
import { formatJson } from '../../formatters/json';
import { formatHeroDetailHuman, toHeroDetailView } from '../../formatters/hero';
import { addJsonOption, createCommandContext, type AppDependencies } from '../../runtime/commandContext';
import { loadHero } from '../../runtime/heroLookup';

export function registerHeroGetCommand(hero: Command, dependencies: AppDependencies): void {
  addJsonOption(
    hero
      .command('get')
      .description('Show one Hero: its executor, equipment, enabled state and its own skill states. Read-only.')
      .requiredOption('--hero <name-or-id>', 'The Hero, by name or id.'),
  ).action(async function heroGetAction(this: Command, options: { hero: string }) {
    const context = createCommandContext(this, dependencies);
    const view = toHeroDetailView(await loadHero(context.api, options.hero));

    context.io.stdout(context.outputJson ? formatJson({ hero: view }) : formatHeroDetailHuman(view));
  });
}
