import type { Command } from 'commander';
import { formatJson } from '../../formatters/json';
import { formatHeroCreatedHuman } from '../../formatters/hero';
import { addJsonOption, createCommandContext, type AppDependencies } from '../../runtime/commandContext';
import { equipmentForCreate } from '../../runtime/heroLookup';
import { requireHeroOptions, parseWholeNumber } from './options';

export type HeroCreateOptions = {
  name?: string;
  cli?: string;
  model?: string;
  description?: string;
  disabled?: boolean;
  sortOrder?: string;
  soulCatalogId?: string;
  json?: boolean;
};

export function registerHeroCreateCommand(hero: Command, dependencies: AppDependencies): void {
  addJsonOption(
    hero
      .command('create')
      .description('Create one Hero from an AgentCLI and a model. The equipment ids come from `hagi hero equipment list`.')
      .option('--name <name>', 'Name of the new Hero.')
      .option('--cli <equipment-id>', 'AgentCLI equipment id (see `hagi hero equipment list`).')
      .option('--model <equipment-id>', 'Model equipment id (see `hagi hero equipment list`).')
      .option('--description <text>', 'Description of the Hero.')
      .option('--disabled', 'Create the Hero disabled. By default it is enabled.')
      .option('--sort-order <n>', 'Whole number that orders the Hero in lists.')
      .option('--soul-catalog-id <id>', 'Soul preset id to give the Hero.'),
  ).action(async function heroCreateAction(this: Command, options: HeroCreateOptions) {
    requireHeroOptions([
      ['--name', options.name],
      ['--cli', options.cli],
      ['--model', options.model],
    ]);
    const sortOrder = parseWholeNumber(options.sortOrder, '--sort-order');

    const context = createCommandContext(this, dependencies);
    const agentCliId = options.cli!.trim();
    const modelId = options.model!.trim();
    const equipment = await equipmentForCreate(context.api, agentCliId, modelId);
    const created = await context.api.createHero({
      name: options.name!.trim(),
      executorType: equipment.executorType,
      cliEquipmentId: agentCliId,
      modelEquipmentId: modelId,
      description: options.description,
      isEnabled: options.disabled !== true,
      sortOrder,
      soulCatalogId: options.soulCatalogId?.trim() || undefined,
      // The backend rejects a create body without the equipment configuration, and requires a display name for each part.
      configuration: {
        cli: { equipmentId: agentCliId, name: equipment.agentCliName },
        model: { equipmentId: modelId, name: equipment.modelName },
      },
    });

    const summary = { heroId: created.id ?? '', name: created.name };
    context.io.stdout(context.outputJson ? formatJson({ created: summary }) : formatHeroCreatedHuman(summary));
  });
}
