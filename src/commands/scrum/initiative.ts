import type { Command } from 'commander';
import { formatJson } from '../../formatters/json';
import { formatScrumInitiativeWriteHuman } from '../../formatters/scrum';
import { createCommandContext, type AppDependencies, type CommandContext } from '../../runtime/commandContext';
import type { HagiApi } from '../../runtime/hagiApi';
import { CliNotFoundError, CliUsageError } from '../../runtime/errors';
import { resolveScrumCaller } from '../../runtime/scrumActor';
import { scrumActorFlags } from './options';
import {
  addScrumRevisionOption,
  addScrumWriteBase,
  assertWriteApplied,
  parseOneOf,
  parseScrumRevision,
  requireOneOf,
  requireTextOption,
  revisionOrRead,
  SCRUM_INITIATIVE_STATUSES,
  SCRUM_PRIORITIES,
  storedOf,
  trimmedOrUndefined,
} from './writeSupport';

type InitiativeWriteBase = { actor?: string; session?: string; json?: boolean; reason?: string; revision?: string };

/**
 * The `initiative` group (goal.md sections 10 and 13): create, update, set-status, archive and unarchive. Initiatives are never deleted.
 * Initiatives have no read command of their own yet; `backlog --initiative <id>` filters items by one.
 */
export function registerScrumInitiativeCommand(parent: Command, dependencies: AppDependencies): void {
  const initiative = parent.command('initiative').description('Create and change initiatives: the goals that group items.');

  const readRevision = (api: HagiApi, initiativeId: string) => async () => {
    const all = await api.listScrumInitiatives(true);
    const found = all.find(entry => entry.id === initiativeId);
    if (!found) {
      throw new CliNotFoundError(`Initiative ${initiativeId} was not found.`);
    }

    return found.revision;
  };

  addScrumWriteBase(initiative.command('create').description('Create an initiative: a goal with a priority that items can belong to.'))
    .option('--title <text>', 'The initiative title.')
    .option('--priority <priority>', `How urgent it is: ${SCRUM_PRIORITIES.join(', ')} (p0 is the highest).`)
    .option('--goal <text>', 'What it is for. Optional.')
    .option('--scope <text>', 'What it covers, and what it does not. Optional.')
    .option('--acceptance <text>', 'How you will know it is done. Optional.')
    .action(async function scrumInitiativeCreateAction(this: Command, options: InitiativeWriteBase & Record<string, any>) {
      const title = requireTextOption(options.title, '--title');
      const priority = requireOneOf(options.priority, '--priority', SCRUM_PRIORITIES);
      const context = createCommandContext(this, dependencies);
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
      const write = await context.api.createScrumInitiative({
        actor,
        title,
        goal: trimmedOrUndefined(options.goal) ?? '',
        scopeNote: trimmedOrUndefined(options.scope) ?? '',
        acceptance: trimmedOrUndefined(options.acceptance) ?? '',
        priority,
        reason: trimmedOrUndefined(options.reason) ?? null,
      });
      assertWriteApplied(write, 'Initiative', null, write.initiative?.revision ?? null);
      emit(context, write, formatScrumInitiativeWriteHuman('Created an initiative.', storedOf(write.initiative, 'initiative')));
    });

  addScrumRevisionOption(
    addScrumWriteBase(
      initiative
        .command('update <initiative-id>')
        .description('Change an initiative\'s title, goal, scope, acceptance or priority. A field you leave out is kept.'),
    ),
  )
    .option('--title <text>', 'A new title.')
    .option('--goal <text>', 'A new goal. An empty string clears it.')
    .option('--scope <text>', 'A new scope note. An empty string clears it.')
    .option('--acceptance <text>', 'A new acceptance note. An empty string clears it.')
    .option('--priority <priority>', `A new priority: ${SCRUM_PRIORITIES.join(', ')} (p0 is the highest).`)
    .action(async function scrumInitiativeUpdateAction(this: Command, initiativeId: string, options: InitiativeWriteBase & Record<string, any>) {
      const title = options.title === undefined ? undefined : requireTextOption(options.title, '--title');
      const priority = parseOneOf(options.priority, '--priority', SCRUM_PRIORITIES);
      // An empty string is a real value for these: it clears the stored text. Only an absent flag leaves the field alone.
      const goal = typeof options.goal === 'string' ? options.goal.trim() : undefined;
      const scope = typeof options.scope === 'string' ? options.scope.trim() : undefined;
      const acceptance = typeof options.acceptance === 'string' ? options.acceptance.trim() : undefined;
      if ([title, priority, goal, scope, acceptance].every(value => value === undefined)) {
        throw new CliUsageError('Nothing to update: give at least one field to change.');
      }

      const id = requireTextOption(initiativeId, 'Initiative ID');
      const context = createCommandContext(this, dependencies);
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
      const revision = await revisionOrRead(parseScrumRevision(options.revision), readRevision(context.api, id));
      const write = await context.api.updateScrumInitiative({
        actor,
        initiativeId: id,
        expectedRevision: revision,
        title,
        goal,
        scopeNote: scope,
        acceptance,
        priority,
        reason: trimmedOrUndefined(options.reason) ?? null,
      });
      assertWriteApplied(write, `Initiative ${id}`, revision, write.initiative?.revision ?? null);
      // Unchanged content comes back with the revision that was sent, and nothing is written (K1 fix 2, D-A5).
      const unchanged = write.initiative?.revision === revision;
      emit(context, write, formatScrumInitiativeWriteHuman(unchanged ? 'No change: the initiative already has these values.' : 'Updated the initiative.', storedOf(write.initiative, 'initiative')));
    });

  addScrumRevisionOption(
    addScrumWriteBase(initiative.command('set-status <initiative-id>').description('Set an initiative\'s status: planned, active, done or dropped.')),
  )
    .requiredOption('--status <status>', `One of: ${SCRUM_INITIATIVE_STATUSES.join(', ')}.`)
    .action(async function scrumInitiativeSetStatusAction(this: Command, initiativeId: string, options: InitiativeWriteBase & Record<string, any>) {
      const status = requireOneOf(options.status, '--status', SCRUM_INITIATIVE_STATUSES);
      const id = requireTextOption(initiativeId, 'Initiative ID');
      const context = createCommandContext(this, dependencies);
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
      const revision = await revisionOrRead(parseScrumRevision(options.revision), readRevision(context.api, id));
      const write = await context.api.setScrumInitiativeStatus({
        actor,
        initiativeId: id,
        expectedRevision: revision,
        status,
        reason: trimmedOrUndefined(options.reason) ?? null,
      });
      assertWriteApplied(write, `Initiative ${id}`, revision, write.initiative?.revision ?? null);
      emit(context, write, formatScrumInitiativeWriteHuman(`Set status to ${status}.`, storedOf(write.initiative, 'initiative')));
    });

  for (const verb of ['archive', 'unarchive'] as const) {
    addScrumRevisionOption(
      addScrumWriteBase(
        initiative
          .command(`${verb} <initiative-id>`)
          .description(verb === 'archive' ? 'Archive a finished initiative. It stays visible in the archive view.' : 'Bring an archived initiative back.'),
      ),
    ).action(async function scrumInitiativeArchiveAction(this: Command, initiativeId: string, options: InitiativeWriteBase) {
      const id = requireTextOption(initiativeId, 'Initiative ID');
      const context = createCommandContext(this, dependencies);
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
      const revision = await revisionOrRead(parseScrumRevision(options.revision), readRevision(context.api, id));
      const input = { actor, initiativeId: id, expectedRevision: revision, reason: trimmedOrUndefined(options.reason) ?? null };
      const write = verb === 'archive' ? await context.api.archiveScrumInitiative(input) : await context.api.unarchiveScrumInitiative(input);
      assertWriteApplied(write, `Initiative ${id}`, revision, write.initiative?.revision ?? null);
      const summary = verb === 'archive' ? 'Archived the initiative.' : 'Unarchived the initiative.';
      emit(context, write, formatScrumInitiativeWriteHuman(summary, storedOf(write.initiative, 'initiative')));
    });
  }
}

function emit(context: CommandContext, value: unknown, human: string): void {
  context.io.stdout(context.outputJson ? formatJson(value) : human);
}
