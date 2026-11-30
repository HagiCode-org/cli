import type { Command } from 'commander';
import { formatJson } from '../../formatters/json';
import { formatHeroBatchCreatedHuman } from '../../formatters/hero';
import { addJsonOption, createCommandContext, type AppDependencies } from '../../runtime/commandContext';
import { CliUsageError } from '../../runtime/errors';
import { collectValues, requireHeroOptions } from './options';

/** The count range the backend accepts for one batch (`BatchCreateHeroConstants`). */
const BATCH_MIN_COUNT = 1;
const BATCH_MAX_COUNT = 10;

export type HeroBatchCreateOptions = {
  count?: string;
  cli?: string;
  model?: string;
  name: string[];
  json?: boolean;
};

export function registerHeroBatchCreateCommand(hero: Command, dependencies: AppDependencies): void {
  addJsonOption(
    hero
      .command('batch-create')
      .description('Create several Heroes at once from one AgentCLI and one model, with names from the backend pool or from --name.')
      .option('--count <n>', `How many Heroes to create, from ${BATCH_MIN_COUNT} to ${BATCH_MAX_COUNT}.`)
      .option('--cli <equipment-id>', 'AgentCLI equipment id (see `hagi hero equipment list`).')
      .option('--model <equipment-id>', 'Model equipment id (see `hagi hero equipment list`).')
      .option('--name <name>', 'A name for one of the new Heroes. Repeat the option to pass several names.', collectValues, []),
  ).action(async function heroBatchCreateAction(this: Command, options: HeroBatchCreateOptions) {
    requireHeroOptions([
      ['--count', options.count],
      ['--cli', options.cli],
      ['--model', options.model],
    ]);
    const count = options.count!.trim();
    if (!/^\d+$/.test(count) || Number(count) < BATCH_MIN_COUNT || Number(count) > BATCH_MAX_COUNT) {
      throw new CliUsageError(`--count must be a whole number from ${BATCH_MIN_COUNT} to ${BATCH_MAX_COUNT}.`);
    }

    const context = createCommandContext(this, dependencies);
    const heroNames = options.name.map(name => name.trim()).filter(Boolean);
    const created = await context.api.batchCreateHeroes({
      count: Number(count),
      agentCliId: options.cli!.trim(),
      modelId: options.model!.trim(),
      avatarStrategy: 'Random',
      heroNames: heroNames.length > 0 ? heroNames : undefined,
    });

    const summaries = created.map(hero => ({ heroId: hero.id ?? '', name: hero.name }));
    context.io.stdout(
      context.outputJson ? formatJson({ created: summaries }) : formatHeroBatchCreatedHuman(summaries),
    );
  });
}
