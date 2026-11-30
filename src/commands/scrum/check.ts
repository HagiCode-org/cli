import type { Command } from 'commander';
import { formatScrumCheckHuman } from '../../formatters/scrum';
import { formatJson } from '../../formatters/json';
import { addJsonOption, createCommandContext, type AppDependencies } from '../../runtime/commandContext';
import { CliOperationFailedError } from '../../runtime/errors';

/** `hagi scrum check`: the backend's validation of the Scrum files. It reports only; a failed check exits non-zero. */
export function registerScrumCheckCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    parent
      .command('check')
      .description('Check the Scrum files (format, IDs, references, events). Reports only; it changes nothing.'),
  ).action(async function scrumCheckAction(this: Command) {
    const context = createCommandContext(this, dependencies);
    const report = await context.api.checkScrum();

    context.io.stdout(context.outputJson ? formatJson(report) : formatScrumCheckHuman(report));
    if (!report.ok) {
      throw new CliOperationFailedError(
        `Scrum check found ${report.findings.length} problem${report.findings.length === 1 ? '' : 's'}. Nothing was changed.`,
      );
    }
  });
}
