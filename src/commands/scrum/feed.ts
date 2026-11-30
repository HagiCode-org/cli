import type { Command } from 'commander';
import { formatScrumFeedHuman, type ScrumTargetNames } from '../../formatters/scrum';
import { formatJson } from '../../formatters/json';
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from '../../runtime/commandContext';
import { resolveScrumCaller } from '../../runtime/scrumActor';
import { CliUsageError } from '../../runtime/errors';
import { addScrumActorOptions, parseScrumFeedLimit, scrumActorFlags } from './options';
import type { HagiApi } from '../../runtime/hagiApi';
import type { ScrumEventDto, ScrumFeedInput } from '../../runtime/scrumMapping';

type ScrumFeedOptions = {
  who?: string;
  targetKind?: string;
  targetId?: string;
  limit?: string;
  actor?: string;
  session?: string;
  json?: boolean;
};

const WHO_VALUES = ['all', 'agent', 'me'] as const;

/** `hagi scrum feed`: the event stream, newest first. `--who me` uses the caller from the actor flags. */
export function registerScrumFeedCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    addScrumActorOptions(
      parent
        .command('feed')
        .description('Show the Scrum event stream, newest first: who changed what and when.'),
    ),
  )
    .option('--who <who>', 'all (the default), agent, or me (the caller given by the actor flags).')
    .option('--target-kind <kind>', 'Only events about this kind of object (initiative, item or sprint).')
    .option('--target-id <id>', 'Only events about this object. Needs --target-kind.')
    .option('--limit <n>', 'How many events to show (0 or unset means 50; the maximum is 500).')
    .action(async function scrumFeedAction(this: Command, options: ScrumFeedOptions) {
      const who = normalizeOptionalString(options.who) ?? 'all';
      if (!(WHO_VALUES as readonly string[]).includes(who)) {
        throw new CliUsageError('--who must be all, agent or me.');
      }

      const targetKind = normalizeOptionalString(options.targetKind);
      const targetId = normalizeOptionalString(options.targetId);
      if (Boolean(targetKind) !== Boolean(targetId)) {
        throw new CliUsageError('--target-kind and --target-id must be given together.');
      }

      const limit = parseScrumFeedLimit(normalizeOptionalString(options.limit));
      const context = createCommandContext(this, dependencies);
      const input: ScrumFeedInput = {
        who: who as ScrumFeedInput['who'],
        actor: who === 'me' ? await resolveScrumCaller(context.api, scrumActorFlags(options), context.env) : null,
        targetKind,
        targetId,
        limit: limit ?? null,
      };
      const events = await context.api.listScrumFeed(input);

      if (context.outputJson) {
        context.io.stdout(formatJson(events));
        return;
      }

      context.io.stdout(formatScrumFeedHuman(events, await scrumTargetNames(context.api, events)));
    });
}

/**
 * Display names for the targets the events are about: titles of items and initiatives, and `Sprint N`. The lookups are for display
 * only. When one fails, its targets are shown by ID, so the feed still prints (K1 fix 2, D-A1).
 */
async function scrumTargetNames(api: HagiApi, events: ScrumEventDto[]): Promise<ScrumTargetNames> {
  const kinds = new Set(events.flatMap(event => (event.target ? [event.target.kind] : [])));
  const names = new Map<string, string>();
  if (kinds.has('item')) {
    for (const item of await lookup(() => api.listScrumItems({ archive: 'all' }))) {
      names.set(`item:${item.id}`, item.title);
    }
  }

  if (kinds.has('initiative')) {
    for (const initiative of await lookup(() => api.listScrumInitiatives(true))) {
      names.set(`initiative:${initiative.id}`, initiative.title);
    }
  }

  if (kinds.has('sprint')) {
    for (const sprint of await lookup(() => api.listScrumSprints(true))) {
      names.set(`sprint:${sprint.id}`, `Sprint ${sprint.number}`);
    }
  }

  return names;
}

async function lookup<T>(read: () => Promise<T[]>): Promise<T[]> {
  try {
    return await read();
  } catch {
    return [];
  }
}
