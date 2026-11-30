import type { Command } from 'commander';
import { formatJson } from '../../formatters/json';
import { formatScrumSettingsHuman, formatScrumSettingsWriteHuman } from '../../formatters/scrum';
import { addJsonOption, createCommandContext, type AppDependencies, type CommandContext } from '../../runtime/commandContext';
import { CliUsageError } from '../../runtime/errors';
import { resolveScrumCaller } from '../../runtime/scrumActor';
import { scrumActorFlags } from './options';
import {
  addScrumRevisionOption,
  addScrumWriteBase,
  assertWriteApplied,
  parseScrumRevision,
  revisionOrRead,
  storedOf,
  trimmedOrUndefined,
} from './writeSupport';

/** Sprint length limits the backend enforces too (goal.md section 13: `settings update`). */
const MIN_SPRINT_LENGTH_DAYS = 1;
const MAX_SPRINT_LENGTH_DAYS = 365;

type SettingsWriteBase = { actor?: string; session?: string; json?: boolean; reason?: string; revision?: string };

/**
 * The `settings` group (goal.md section 13): show and update the Scrum settings, the sprint length and the default definition
 * of done. The first update creates `scrum.yaml`. There is no delete.
 */
export function registerScrumSettingsCommand(parent: Command, dependencies: AppDependencies): void {
  const settings = parent.command('settings').description('Show and change the Scrum settings: the sprint length and the default definition of done.');

  addJsonOption(settings.command('show').description('Show the Scrum settings: the sprint length, the default definition of done and the revision.'))
    .action(async function scrumSettingsShowAction(this: Command) {
      const context = createCommandContext(this, dependencies);
      const current = await context.api.getScrumSettings();

      emit(context, current, formatScrumSettingsHuman(current));
    });

  addScrumRevisionOption(
    addScrumWriteBase(
      settings
        .command('update')
        .description('Change the sprint length or the default definition of done. Without a stored file, the first update creates it.'),
    ),
  )
    .option('--sprint-length-days <n>', `Days in a sprint, from ${MIN_SPRINT_LENGTH_DAYS} to ${MAX_SPRINT_LENGTH_DAYS}.`)
    .option('--definition-of-done <text>', 'The default definition of done, shown as a reminder. An empty string clears it.')
    .action(async function scrumSettingsUpdateAction(this: Command, options: SettingsWriteBase & Record<string, any>) {
      const sprintLengthDays = parseSprintLengthDays(options.sprintLengthDays);
      const definitionOfDone = typeof options.definitionOfDone === 'string' ? options.definitionOfDone.trim() : undefined;
      if (sprintLengthDays === undefined && definitionOfDone === undefined) {
        throw new CliUsageError('Nothing to update: give --sprint-length-days or --definition-of-done.');
      }

      const context = createCommandContext(this, dependencies);
      const actor = await resolveScrumCaller(context.api, scrumActorFlags(options), context.env);
      // A missing scrum.yaml reads as revision 0; the backend takes 0 as "create the file".
      const revision = await revisionOrRead(parseScrumRevision(options.revision), async () => (await context.api.getScrumSettings()).revision);
      const write = await context.api.updateScrumSettings({
        actor,
        expectedRevision: revision,
        sprintLengthDays,
        defaultDefinitionOfDone: definitionOfDone,
        reason: trimmedOrUndefined(options.reason) ?? null,
      });
      assertWriteApplied(write, 'Settings', revision, write.settings?.revision ?? null);
      emit(context, write, formatScrumSettingsWriteHuman('Updated the Scrum settings.', storedOf(write.settings, 'settings')));
    });
}

function parseSprintLengthDays(raw: string | undefined): number | undefined {
  if (raw === undefined) {
    return undefined;
  }

  const value = raw.trim();
  const days = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isInteger(days) || days < MIN_SPRINT_LENGTH_DAYS || days > MAX_SPRINT_LENGTH_DAYS) {
    throw new CliUsageError(`--sprint-length-days must be a whole number from ${MIN_SPRINT_LENGTH_DAYS} to ${MAX_SPRINT_LENGTH_DAYS}.`);
  }

  return days;
}

function emit(context: CommandContext, value: unknown, human: string): void {
  context.io.stdout(context.outputJson ? formatJson(value) : human);
}
