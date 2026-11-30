import type { Command } from 'commander';
import { formatJson } from '../../formatters/json';
import {
  formatHeroListHuman,
  formatHeroSummaryHuman,
  toHeroListItems,
  toHeroSummaryItems,
} from '../../formatters/hero';
import { addJsonOption, createCommandContext, type AppDependencies } from '../../runtime/commandContext';

export function registerHeroListCommand(hero: Command, dependencies: AppDependencies): void {
  addJsonOption(
    hero
      .command('list')
      .description('List the Heroes a chat can run with, or every Hero with --all. Read-only.')
      .option('--all', 'List every Hero the backend returns, with its enabled, built-in and read-only flags.')
      .addHelpText(
        'after',
        `
Without --all a Hero is listed when it is enabled and is neither built in nor read only. Pass its heroId to \`--hero\`, or its name.
`,
      ),
  ).action(async function heroListAction(this: Command, options: { all?: boolean }) {
    const context = createCommandContext(this, dependencies);
    const heroes = await context.api.listHeroes();

    if (options.all) {
      const items = toHeroSummaryItems(heroes);
      context.io.stdout(context.outputJson ? formatJson({ heroes: items }) : formatHeroSummaryHuman(items));
      return;
    }

    const items = toHeroListItems(heroes);
    context.io.stdout(context.outputJson ? formatJson({ heroes: items }) : formatHeroListHuman(items));
  });
}
