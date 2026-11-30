import type { Command } from 'commander';
import { formatScrumBriefHuman } from '../../formatters/scrum';
import { formatJson } from '../../formatters/json';
import { addJsonOption, createCommandContext, type AppDependencies } from '../../runtime/commandContext';
import { resolveScrumCaller } from '../../runtime/scrumActor';
import { addScrumActorOptions, scrumActorFlags } from './options';

type ScrumBriefOptions = { actor?: string; session?: string; json?: boolean };

/** `hagi scrum brief`: the read-only brief an agent reads before it starts work. It changes nothing. */
export function registerScrumBriefCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    addScrumActorOptions(
      parent
        .command('brief')
        .description('Read the brief for the caller: this sprint, my items, suggested next items and what needs a look. Read-only.'),
    ),
  ).action(async function scrumBriefAction(this: Command, options: ScrumBriefOptions) {
    const context = createCommandContext(this, dependencies);
    const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
    const brief = await context.api.getScrumBrief(actor);

    context.io.stdout(context.outputJson ? formatJson(brief) : formatScrumBriefHuman(brief));
  });
}
