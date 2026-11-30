import type { Command } from 'commander';
import { formatJson } from '../../formatters/json';
import { formatHeroEquipmentHuman, toHeroEquipmentItems } from '../../formatters/hero';
import { addJsonOption, createCommandContext, type AppDependencies } from '../../runtime/commandContext';

export function registerHeroEquipmentCommands(hero: Command, dependencies: AppDependencies): void {
  const equipment = hero
    .command('equipment')
    .description('Look up the AgentCLI and model equipment ids a Hero is created from. Read-only.');

  addJsonOption(
    equipment
      .command('list')
      .description('List the AgentCLIs and, under each, the models that `hero create --cli --model` accepts.'),
  ).action(async function heroEquipmentListAction(this: Command) {
    const context = createCommandContext(this, dependencies);
    const items = toHeroEquipmentItems(await context.api.listHeroEquipment());

    context.io.stdout(context.outputJson ? formatJson({ agentClis: items }) : formatHeroEquipmentHuman(items));
  });
}
