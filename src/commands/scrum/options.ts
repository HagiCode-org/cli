import type { Command } from 'commander';
import { CliUsageError } from '../../runtime/errors';
import type { ScrumActorOptions } from '../../runtime/scrumActor';
import type { ScrumArchiveFilterInput, ScrumOwnerFilterInput } from '../../runtime/scrumMapping';

/**
 * Adds the caller flags (`--actor`, `--session`, `--agent`) that goal.md section 10 defines for every Scrum command that acts as
 * someone. `--agent` is the agent's name as the backend records it (goal.md section 13).
 */
export function addScrumActorOptions(command: Command): Command {
  return command
    .option('--actor <kind>', 'Who is calling: human or agent. Without it, a session (--session or HAGI_SESSION_ID) or --agent means agent, else human.')
    .option('--session <id>', 'Your session ID when you work as an agent (or set HAGI_SESSION_ID).')
    .option('--agent <name>', 'Your agent name, such as claude or codex. Without it, the name is taken from the executor of your session.');
}

export function scrumActorFlags(options: { actor?: string; session?: string; agent?: string }): ScrumActorOptions {
  return { actor: options.actor, session: options.session, agent: options.agent };
}

const ARCHIVE_FILTERS: readonly ScrumArchiveFilterInput[] = ['active', 'archived', 'all'];

export function parseScrumArchiveFilter(raw: string | undefined): ScrumArchiveFilterInput | undefined {
  if (raw === undefined) {
    return undefined;
  }

  const value = raw.trim() as ScrumArchiveFilterInput;
  if (!ARCHIVE_FILTERS.includes(value)) {
    throw new CliUsageError('--archive must be active, archived or all.');
  }

  return value;
}

/** `none`, or `<kind>:<id>` with kind `human` or `agent`, e.g. `agent:s-8f2c`. */
export function parseScrumOwnerFilter(raw: string | undefined): ScrumOwnerFilterInput | undefined {
  if (raw === undefined) {
    return undefined;
  }

  const value = raw.trim();
  if (value === 'none') {
    return 'none';
  }

  const separator = value.indexOf(':');
  const kind = value.slice(0, separator);
  const id = value.slice(separator + 1).trim();
  if (separator <= 0 || (kind !== 'human' && kind !== 'agent') || !id) {
    throw new CliUsageError('--owner must be none, human:<id> or agent:<id>.');
  }

  return { kind, id };
}

export function parseScrumFeedLimit(raw: string | undefined): number | undefined {
  if (raw === undefined) {
    return undefined;
  }

  if (!/^\d+$/.test(raw.trim())) {
    throw new CliUsageError('--limit must be a whole number (0 means the default of 50; the maximum is 500).');
  }

  const value = Number(raw.trim());
  if (value > 500) {
    throw new CliUsageError('--limit must be 500 or less.');
  }

  return value;
}
