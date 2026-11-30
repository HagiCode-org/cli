import type { Command } from 'commander';
import { formatScrumSprintCloseHuman, formatScrumSprintWriteHuman } from '../../formatters/scrum';
import { formatJson } from '../../formatters/json';
import { createCommandContext, type AppDependencies, type CommandContext } from '../../runtime/commandContext';
import type { HagiApi } from '../../runtime/hagiApi';
import { CliUsageError } from '../../runtime/errors';
import { resolveScrumCaller } from '../../runtime/scrumActor';
import { scrumActorFlags } from './options';
import {
  addScrumRevisionOption,
  addScrumWriteBase,
  assertWriteApplied,
  parseScrumDate,
  parseScrumRevision,
  parseScrumWipLimit,
  requireTextOption,
  revisionOrRead,
  storedOf,
  trimmedOrUndefined,
} from './writeSupport';

type SprintWriteBase = { actor?: string; session?: string; json?: boolean; reason?: string; revision?: string };

/** The lifecycle verbs of the `sprint` group (goal.md section 4). The read (`show`) is registered by `sprint.ts`. */
export function registerScrumSprintWriteCommands(sprint: Command, dependencies: AppDependencies): void {
  const readRevision = (api: HagiApi, sprintId: string) => async () => (await api.getScrumSprint(sprintId)).sprint.revision;

  addScrumWriteBase(
    sprint.command('plan').description('Create a planning Sprint. The backend numbers it. Only one planning Sprint may exist.'),
  )
    .option('--goal <text>', 'The Sprint goal, one sentence. Optional.')
    .option('--start <date>', 'The first day, as yyyy-MM-dd. Optional.')
    .option('--end <date>', 'The last day, as yyyy-MM-dd, inclusive. Optional.')
    .action(async function scrumSprintPlanAction(this: Command, options: SprintWriteBase & Record<string, any>) {
      const context = createCommandContext(this, dependencies);
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
      const write = await context.api.planScrumSprint({
        actor,
        goal: trimmedOrUndefined(options.goal) ?? null,
        start: parseScrumDate(options.start, '--start') ?? null,
        end: parseScrumDate(options.end, '--end') ?? null,
        reason: trimmedOrUndefined(options.reason) ?? null,
      });
      assertWriteApplied(write, 'Sprint', null, write.sprint?.revision ?? null);
      emit(context, write, formatScrumSprintWriteHuman('Planned a Sprint.', storedOf(write.sprint, 'sprint')));
    });

  addScrumRevisionOption(
    addScrumWriteBase(sprint.command('update <sprint-id>').description('Change a Sprint\'s goal, dates or WIP limit.')),
  )
    .option('--goal <text>', 'A new goal.')
    .option('--start <date>', 'A new first day, as yyyy-MM-dd.')
    .option('--end <date>', 'A new last day, as yyyy-MM-dd, inclusive.')
    .option('--wip-limit <n>', 'Set the WIP limit: a number of in-progress items that the board warns about.')
    .option('--clear-wip-limit', 'Remove the WIP limit.')
    .action(async function scrumSprintUpdateAction(this: Command, sprintId: string, options: SprintWriteBase & Record<string, any>) {
      // A goal given as an empty string clears it; an absent goal is left alone.
      const goal = typeof options.goal === 'string' ? options.goal.trim() : undefined;
      const start = parseScrumDate(options.start, '--start');
      const end = parseScrumDate(options.end, '--end');
      const wipLimit = parseScrumWipLimit(options.wipLimit);
      if (wipLimit !== undefined && options.clearWipLimit) {
        throw new CliUsageError('--wip-limit and --clear-wip-limit cannot be used together.');
      }
      if (goal === undefined && start === undefined && end === undefined && wipLimit === undefined && !options.clearWipLimit) {
        throw new CliUsageError('Nothing to update: give at least one field to change.');
      }

      const id = requireTextOption(sprintId, 'Sprint ID');
      const context = createCommandContext(this, dependencies);
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
      const revision = await revisionOrRead(parseScrumRevision(options.revision), readRevision(context.api, id));
      const write = await context.api.updateScrumSprint({
        actor,
        sprintId: id,
        expectedRevision: revision,
        goal,
        start,
        end,
        wipLimit: options.clearWipLimit ? null : wipLimit,
        reason: trimmedOrUndefined(options.reason) ?? null,
      });
      assertWriteApplied(write, `Sprint ${id}`, revision, write.sprint?.revision ?? null);
      // Unchanged content comes back with the revision that was sent, and nothing is written (K1 fix 2, D-A5).
      const unchanged = write.sprint?.revision === revision;
      emit(context, write, formatScrumSprintWriteHuman(unchanged ? 'No change: the Sprint already has these values.' : 'Updated the Sprint.', storedOf(write.sprint, 'sprint')));
    });

  for (const verb of ['add', 'remove'] as const) {
    addScrumRevisionOption(
      addScrumWriteBase(
        sprint
          .command(`${verb} <sprint-id> <item-id>`)
          .description(
            verb === 'add'
              ? 'Add an item to a planning or active Sprint. Items added to an active Sprint are marked off-plan.'
              : 'Take an item out of a Sprint. It goes back to the backlog.',
          ),
      ),
    ).action(async function scrumSprintItemAction(this: Command, sprintId: string, itemId: string, options: SprintWriteBase & Record<string, any>) {
      const id = requireTextOption(sprintId, 'Sprint ID');
      const item = requireTextOption(itemId, 'Item ID');
      const context = createCommandContext(this, dependencies);
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
      const revision = await revisionOrRead(parseScrumRevision(options.revision), readRevision(context.api, id));
      const input = { actor, sprintId: id, itemId: item, expectedRevision: revision, reason: trimmedOrUndefined(options.reason) ?? null };
      const write = verb === 'add' ? await context.api.addScrumSprintItem(input) : await context.api.unplanScrumSprintItem(input);
      assertWriteApplied(write, `Sprint ${id}`, revision, write.sprint?.revision ?? null);
      const summary = verb === 'add' ? `Added item ${item} to the Sprint.` : `Removed item ${item} from the Sprint.`;
      emit(context, write, formatScrumSprintWriteHuman(summary, storedOf(write.sprint, 'sprint')));
    });
  }

  addScrumRevisionOption(
    addScrumWriteBase(
      sprint
        .command('start <sprint-id>')
        .description('Start a planning Sprint: the items in it are recorded as the commitment and the clock starts. Only one active Sprint may exist.'),
    ),
  )
    .option('--goal <text>', 'The Sprint goal, set when starting. Optional.')
    .option('--start <date>', 'The first day, as yyyy-MM-dd. Optional; defaults to today.')
    .option('--end <date>', 'The last day, as yyyy-MM-dd. Optional.')
    .action(async function scrumSprintStartAction(this: Command, sprintId: string, options: SprintWriteBase & Record<string, any>) {
      const id = requireTextOption(sprintId, 'Sprint ID');
      const context = createCommandContext(this, dependencies);
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
      const revision = await revisionOrRead(parseScrumRevision(options.revision), readRevision(context.api, id));
      const write = await context.api.startScrumSprint({
        actor,
        sprintId: id,
        expectedRevision: revision,
        start: parseScrumDate(options.start, '--start') ?? null,
        end: parseScrumDate(options.end, '--end') ?? null,
        goal: trimmedOrUndefined(options.goal) ?? null,
        reason: trimmedOrUndefined(options.reason) ?? null,
      });
      assertWriteApplied(write, `Sprint ${id}`, revision, write.sprint?.revision ?? null);
      emit(context, write, formatScrumSprintWriteHuman('Started the Sprint.', storedOf(write.sprint, 'sprint')));
    });

  addScrumRevisionOption(
    addScrumWriteBase(sprint.command('close <sprint-id>').description('Close an active Sprint and write its report. Unfinished items carry over.')),
  ).action(async function scrumSprintCloseAction(this: Command, sprintId: string, options: SprintWriteBase) {
    const id = requireTextOption(sprintId, 'Sprint ID');
    const context = createCommandContext(this, dependencies);
    const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
    const revision = await revisionOrRead(parseScrumRevision(options.revision), readRevision(context.api, id));
    const write = await context.api.closeScrumSprint({
      actor,
      sprintId: id,
      expectedRevision: revision,
      reason: trimmedOrUndefined(options.reason) ?? null,
    });
    assertWriteApplied(write, `Sprint ${id}`, revision, write.sprint?.revision ?? null);
    emit(context, write, formatScrumSprintCloseHuman(storedOf(write.sprint, 'sprint'), write.summary));
  });

  for (const verb of ['archive', 'unarchive'] as const) {
    addScrumRevisionOption(
      addScrumWriteBase(sprint.command(`${verb} <sprint-id>`).description(verb === 'archive' ? 'Archive a closed Sprint.' : 'Bring an archived Sprint back.')),
    ).action(async function scrumSprintArchiveAction(this: Command, sprintId: string, options: SprintWriteBase) {
      const id = requireTextOption(sprintId, 'Sprint ID');
      const context = createCommandContext(this, dependencies);
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
      const revision = await revisionOrRead(parseScrumRevision(options.revision), readRevision(context.api, id));
      const input = { actor, sprintId: id, expectedRevision: revision, reason: trimmedOrUndefined(options.reason) ?? null };
      const write = verb === 'archive' ? await context.api.archiveScrumSprint(input) : await context.api.unarchiveScrumSprint(input);
      assertWriteApplied(write, `Sprint ${id}`, revision, write.sprint?.revision ?? null);
      const summary = verb === 'archive' ? 'Archived the Sprint.' : 'Unarchived the Sprint.';
      emit(context, write, formatScrumSprintWriteHuman(summary, storedOf(write.sprint, 'sprint')));
    });
  }
}

function emit(context: CommandContext, value: unknown, human: string): void {
  context.io.stdout(context.outputJson ? formatJson(value) : human);
}
