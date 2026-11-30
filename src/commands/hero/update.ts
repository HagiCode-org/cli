import type { Command } from 'commander';
import { formatJson } from '../../formatters/json';
import { formatHeroDetailHuman, toHeroDetailView } from '../../formatters/hero';
import { addJsonOption, createCommandContext, type AppDependencies } from '../../runtime/commandContext';
import type { HeroRecordDto, HeroWriteDto } from '../../runtime/hagiApi';
import { CliUsageError } from '../../runtime/errors';
import { executorTypeForAgentCli, loadHero } from '../../runtime/heroLookup';
import { parseWholeNumber } from './options';

export type HeroUpdateOptions = {
  hero: string;
  name?: string;
  description?: string;
  enable?: boolean;
  disable?: boolean;
  sortOrder?: string;
  cli?: string;
  model?: string;
  json?: boolean;
};

/**
 * Every field of a Hero, in the shape `UpdateHero` takes, including its skill map. `hero update` does not send this map as
 * is; see `heroUpdateBodyFrom`.
 */
export function heroWriteBodyFrom(hero: HeroRecordDto): HeroWriteDto {
  return {
    name: hero.name,
    executorType: String(hero.executorType ?? ''),
    icon: hero.icon ?? null,
    description: hero.description ?? null,
    customAvatar: hero.customAvatar ?? null,
    useCustomAvatar: hero.useCustomAvatar === true,
    removeCustomAvatar: false,
    soul: hero.soul ?? null,
    soulCatalogId: hero.soulCatalogId ?? null,
    model: hero.model ?? null,
    isEnabled: hero.isEnabled === true,
    sortOrder: hero.sortOrder ?? 0,
    agentCliFamily: hero.agentCliFamily ?? null,
    modelFamily: hero.modelFamily ?? null,
    agentCliModelSummary: hero.agentCliModelSummary ?? null,
    cliEquipmentId: hero.cliEquipmentId,
    modelEquipmentId: hero.modelEquipmentId,
    styleEquipmentId: hero.styleEquipmentId ?? null,
    configuration: (hero.configuration as unknown as Record<string, unknown> | null | undefined) ?? null,
  };
}

/**
 * The body `hero update` sends. It carries every field of the Hero except its skill states: the skill map is left out and
 * `builtInSkillsOmitted` is set, so the backend keeps the persisted states. Skill states change only through `hero skills`,
 * which means a rename or any other `hero update` cannot overwrite a skill change made elsewhere. A Hero without a
 * configuration sends none, which the backend also reads as "keep the states".
 */
export function heroUpdateBodyFrom(hero: HeroRecordDto): HeroWriteDto {
  const body = heroWriteBodyFrom(hero);
  if (body.configuration) {
    const configuration: Record<string, unknown> = { ...body.configuration, builtInSkillsOmitted: true };
    delete configuration.builtInSkills;
    body.configuration = configuration;
  }
  return body;
}

export function registerHeroUpdateCommand(hero: Command, dependencies: AppDependencies): void {
  addJsonOption(
    hero
      .command('update')
      .description('Change some fields of one Hero. Only the fields you pass change; the rest, including its skill states, stay as they are.')
      .requiredOption('--hero <name-or-id>', 'The Hero to change, by name or id.')
      .option('--name <name>', 'New name.')
      .option('--description <text>', 'New description. An empty value clears it.')
      .option('--enable', 'Enable the Hero.')
      .option('--disable', 'Disable the Hero.')
      .option('--sort-order <n>', 'New sort order, a whole number.')
      .option('--cli <equipment-id>', 'New AgentCLI equipment id. The executor type follows it.')
      .option('--model <equipment-id>', 'New model equipment id.'),
  ).action(async function heroUpdateAction(this: Command, options: HeroUpdateOptions) {
    // Every check that needs no backend call runs first, so a bad invocation changes nothing and reads nothing.
    if (options.enable === true && options.disable === true) {
      throw new CliUsageError('Pass --enable or --disable, not both.');
    }
    if (options.name !== undefined && options.name.trim() === '') {
      throw new CliUsageError('--name needs a nonblank name.');
    }
    const sortOrder = parseWholeNumber(options.sortOrder, '--sort-order');
    const enabled = options.enable === true ? true : options.disable === true ? false : undefined;
    const requested = [
      options.name,
      options.description,
      enabled,
      sortOrder,
      options.cli,
      options.model,
    ].some(value => value !== undefined);
    if (!requested) {
      throw new CliUsageError(
        'hero update needs at least one change: --name, --description, --enable, --disable, --sort-order, --cli or --model.',
      );
    }

    const context = createCommandContext(this, dependencies);
    const current = await loadHero(context.api, options.hero);
    const body = heroUpdateBodyFrom(current);

    if (options.name !== undefined) {
      body.name = options.name.trim();
    }
    if (options.description !== undefined) {
      body.description = options.description;
    }
    if (enabled !== undefined) {
      body.isEnabled = enabled;
    }
    if (sortOrder !== undefined) {
      body.sortOrder = sortOrder;
    }
    if (options.cli !== undefined) {
      body.cliEquipmentId = options.cli.trim();
      body.executorType = await executorTypeForAgentCli(context.api, body.cliEquipmentId);
    }
    if (options.model !== undefined) {
      body.modelEquipmentId = options.model.trim();
    }

    const updated = await context.api.updateHero(current.id ?? '', body);
    const view = toHeroDetailView(updated);
    context.io.stdout(context.outputJson ? formatJson({ hero: view }) : formatHeroDetailHuman(view));
  });
}
