import type { Command } from 'commander';
import { Code, ConnectError } from '@connectrpc/connect';
import { formatScrumSprintDetailHuman } from '../../formatters/scrum';
import { formatJson } from '../../formatters/json';
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from '../../runtime/commandContext';
import { CliNotFoundError } from '../../runtime/errors';
import type { HagiApi } from '../../runtime/hagiApi';
import { registerScrumSprintWriteCommands } from './sprintWrite';

/**
 * The `sprint` group. C3 adds the sprint lifecycle verbs here; the read lives here so both share one place.
 */
export function registerScrumSprintCommand(scrum: Command, dependencies: AppDependencies): void {
  const sprint = scrum.command('sprint').description('Show and run Scrum sprints: plan, start, add or take out items, close, archive.');

  addJsonOption(
    sprint
      .command('show [sprint-id]')
      .description('Show a sprint with its counts and items. Without an ID: the active sprint, or else the planning one.'),
  ).action(async function scrumSprintShowAction(this: Command, sprintId: string | undefined) {
    const context = createCommandContext(this, dependencies);
    const id = normalizeOptionalString(sprintId) ?? null;
    const detail = await context.api.getScrumSprint(id).catch((error: unknown) => {
      throw notFoundMessage(error, id);
    });

    context.io.stdout(context.outputJson ? formatJson(detail) : formatScrumSprintDetailHuman(detail));
  });

  addJsonOption(
    sprint
      .command('report <sprint>')
      .description('Print the report of a closed sprint. Takes the sprint ID or its number (for example 3). Fails when there is no report.'),
  ).action(async function scrumSprintReportAction(this: Command, reference: string) {
    const context = createCommandContext(this, dependencies);
    const id = await resolveSprintReference(context.api, reference.trim());
    const detail = await context.api.getScrumSprint(id).catch((error: unknown) => {
      throw notFoundMessage(error, id);
    });
    const { sprint: stored, reportMarkdown } = detail;
    if (reportMarkdown === null) {
      throw new CliNotFoundError(
        stored.status === 'closed'
          ? `Sprint ${stored.number} is closed but has no report on file.`
          : `Sprint ${stored.number} is ${stored.status}, so it has no report. A report is written when the sprint closes.`,
      );
    }

    const text = reportMarkdown.endsWith('\n') ? reportMarkdown : `${reportMarkdown}\n`;
    context.io.stdout(context.outputJson ? formatJson({ sprint: stored, reportMarkdown }) : text);
  });

  registerScrumSprintWriteCommands(sprint, dependencies);
}

/** A sprint given as a number (`3`) is looked up among all sprints, archived ones included; anything else is an ID. */
async function resolveSprintReference(api: HagiApi, reference: string): Promise<string> {
  if (!/^\d+$/.test(reference)) {
    return reference;
  }

  const number = Number(reference);
  const match = (await api.listScrumSprints(true)).find(candidate => candidate.number === number);
  if (!match) {
    throw new CliNotFoundError(`No sprint numbered ${number}.`);
  }

  return match.id;
}

/**
 * A sprint that does not exist is a plain "not found" for the user: the message names the case and carries no HTTP status or
 * internal error code. Every other error passes through unchanged.
 */
function notFoundMessage(error: unknown, sprintId: string | null): unknown {
  if (!(error instanceof ConnectError) || error.code !== Code.NotFound) {
    return error;
  }

  return sprintId === null
    ? new CliNotFoundError('There is no active or planning sprint. Plan one with: hagi scrum sprint plan.')
    : new CliNotFoundError(`No sprint with ID '${sprintId}'.`);
}
