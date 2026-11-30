import { CliUsageError } from '../../runtime/errors';

/** The flags of a command that writes a Hero. `--name` and friends are plain options; the missing ones are named together. */
export function requireHeroOptions(entries: Array<[flag: string, value: string | undefined]>): void {
  const missing = entries.filter(([, value]) => value === undefined || value.trim() === '').map(([flag]) => flag);
  if (missing.length > 0) {
    throw new CliUsageError(`Missing required option${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`);
  }
}

/** A whole number from `--sort-order`. Undefined stays undefined, so the backend keeps its own default. */
export function parseWholeNumber(value: string | undefined, flag: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new CliUsageError(`${flag} must be a whole number.`);
  }

  return Number(trimmed);
}

/** Repeatable option collector: `--name a --name b` gives `['a', 'b']`. */
export function collectValues(value: string, previous: string[]): string[] {
  return [...previous, value];
}
