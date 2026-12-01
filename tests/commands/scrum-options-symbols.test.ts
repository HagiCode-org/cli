import { Command } from 'commander';
import { describe, expect, it } from 'vitest';
import {
  addScrumActorOptions,
  parseScrumArchiveFilter,
  parseScrumFeedLimit,
  parseScrumOwnerFilter,
  scrumActorFlags,
} from '../../src/commands/scrum/options';
import { CliUsageError } from '../../src/runtime/errors';

describe('addScrumActorOptions (src/commands/scrum/options.ts)', () => {
  function parse(args: string[]) {
    const command = addScrumActorOptions(new Command('probe').exitOverride());
    command.parse(args, { from: 'user' });
    return command.opts();
  }

  it('returns the same command so calls can be chained', () => {
    const command = new Command('probe');
    expect(addScrumActorOptions(command)).toBe(command);
  });

  it('registers --actor, --session and --agent', () => {
    const command = addScrumActorOptions(new Command('probe'));
    expect(command.options.map(option => option.long)).toEqual(['--actor', '--session', '--agent']);
  });

  it('reads the three flags into options', () => {
    expect(parse(['--actor', 'agent', '--session', 's-1', '--agent', 'claude'])).toEqual({
      actor: 'agent',
      session: 's-1',
      agent: 'claude',
    });
  });

  it('leaves every option unset when no flag is given', () => {
    expect(parse([])).toEqual({});
  });
});

describe('scrumActorFlags', () => {
  it('copies actor, session and agent', () => {
    expect(scrumActorFlags({ actor: 'human', session: 's-2', agent: 'codex' })).toEqual({
      actor: 'human',
      session: 's-2',
      agent: 'codex',
    });
  });

  it('keeps missing values as undefined and drops unrelated keys', () => {
    const flags = scrumActorFlags({ actor: 'agent', json: true } as { actor?: string; session?: string; agent?: string });
    expect(flags).toEqual({ actor: 'agent', session: undefined, agent: undefined });
    expect(Object.keys(flags).sort()).toEqual(['actor', 'agent', 'session']);
  });
});

describe('parseScrumArchiveFilter', () => {
  it('returns undefined when the flag is absent', () => {
    expect(parseScrumArchiveFilter(undefined)).toBeUndefined();
  });

  it.each(['active', 'archived', 'all'])('accepts %s', value => {
    expect(parseScrumArchiveFilter(value)).toBe(value);
  });

  it('trims surrounding whitespace', () => {
    expect(parseScrumArchiveFilter('  archived ')).toBe('archived');
  });

  it.each(['', 'ALL', 'none', 'archive'])('rejects %j with a usage error', value => {
    expect(() => parseScrumArchiveFilter(value)).toThrow(CliUsageError);
    expect(() => parseScrumArchiveFilter(value)).toThrow('--archive must be active, archived or all.');
  });
});

describe('parseScrumOwnerFilter', () => {
  it('returns undefined when the flag is absent', () => {
    expect(parseScrumOwnerFilter(undefined)).toBeUndefined();
  });

  it('accepts none, also with whitespace', () => {
    expect(parseScrumOwnerFilter('none')).toBe('none');
    expect(parseScrumOwnerFilter('  none  ')).toBe('none');
  });

  it('parses human:<id> and agent:<id>', () => {
    expect(parseScrumOwnerFilter('human:local')).toEqual({ kind: 'human', id: 'local' });
    expect(parseScrumOwnerFilter('agent:s-8f2c')).toEqual({ kind: 'agent', id: 's-8f2c' });
  });

  it('trims the id and keeps colons inside it', () => {
    expect(parseScrumOwnerFilter('agent: s-1 ')).toEqual({ kind: 'agent', id: 's-1' });
    expect(parseScrumOwnerFilter('agent:a:b')).toEqual({ kind: 'agent', id: 'a:b' });
  });

  it.each(['', 'human', 'human:', 'agent:   ', ':id', 'robot:x', 'None', 'Human:x'])('rejects %j', value => {
    expect(() => parseScrumOwnerFilter(value)).toThrow(CliUsageError);
    expect(() => parseScrumOwnerFilter(value)).toThrow('--owner must be none, human:<id> or agent:<id>.');
  });
});

describe('parseScrumFeedLimit', () => {
  it('returns undefined when the flag is absent', () => {
    expect(parseScrumFeedLimit(undefined)).toBeUndefined();
  });

  it('parses whole numbers, including 0 (the default) and the maximum 500', () => {
    expect(parseScrumFeedLimit('0')).toBe(0);
    expect(parseScrumFeedLimit('25')).toBe(25);
    expect(parseScrumFeedLimit(' 500 ')).toBe(500);
  });

  it.each(['', 'abc', '-1', '1.5', '1e2', '+3', '10 0'])('rejects the non-integer %j', value => {
    expect(() => parseScrumFeedLimit(value)).toThrow(CliUsageError);
    expect(() => parseScrumFeedLimit(value)).toThrow('--limit must be a whole number');
  });

  it('rejects values above 500', () => {
    expect(() => parseScrumFeedLimit('501')).toThrow(CliUsageError);
    expect(() => parseScrumFeedLimit('501')).toThrow('--limit must be 500 or less.');
  });
});
