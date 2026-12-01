import { Command } from 'commander';
import { describe, expect, it } from 'vitest';
import {
  actorText,
  addScrumRevisionOption,
  addScrumWriteBase,
  assertWriteApplied,
  collectRepeated,
  heldByOtherNotice,
  parseOneOf,
  parseScrumDate,
  parseScrumKindRef,
  parseScrumRevision,
  parseScrumWipLimit,
  requireOneOf,
  requireTextOption,
  revisionOrRead,
  storedOf,
  trimmedOrUndefined,
  type ScrumWriteOutcome,
} from '../../src/commands/scrum/writeSupport';
import { CliOperationFailedError, CliUsageError } from '../../src/runtime/errors';
import type { ScrumItemDto } from '../../src/runtime/scrumMapping';
import { createScrumItem } from './scrumTestHelpers';

function catchError(action: () => void): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error('expected the action to throw');
}

describe('addScrumWriteBase / addScrumRevisionOption (src/commands/scrum/writeSupport.ts)', () => {
  it('adds the caller flags, --json and --reason, and returns the command', () => {
    const command = new Command('probe');
    expect(addScrumWriteBase(command)).toBe(command);
    expect(command.options.map(option => option.long)).toEqual(['--actor', '--session', '--agent', '--json', '--reason']);
  });

  it('parses --reason as text', () => {
    const command = addScrumWriteBase(new Command('probe'));
    command.parse(['--reason', 'because', '--json'], { from: 'user' });
    expect(command.opts()).toMatchObject({ reason: 'because', json: true });
  });

  it('adds only --revision', () => {
    const command = new Command('probe');
    expect(addScrumRevisionOption(command)).toBe(command);
    expect(command.options.map(option => option.long)).toEqual(['--revision']);
    command.parse(['--revision', '7'], { from: 'user' });
    expect(command.opts()).toEqual({ revision: '7' });
  });
});

describe('collectRepeated', () => {
  it('starts a list from the first value', () => {
    expect(collectRepeated('a')).toEqual(['a']);
  });

  it('appends without mutating the previous list', () => {
    const previous = ['a'];
    expect(collectRepeated('b', previous)).toEqual(['a', 'b']);
    expect(previous).toEqual(['a']);
  });

  it('collects repeated flag uses through commander', () => {
    const command = new Command('probe').option('--repo <name>', 'repo', collectRepeated);
    command.parse(['--repo', 'x', '--repo', 'y'], { from: 'user' });
    expect(command.opts().repo).toEqual(['x', 'y']);
  });
});

describe('trimmedOrUndefined', () => {
  it('trims text and maps blank, null and undefined to undefined', () => {
    expect(trimmedOrUndefined('  hi ')).toBe('hi');
    expect(trimmedOrUndefined('   ')).toBeUndefined();
    expect(trimmedOrUndefined('')).toBeUndefined();
    expect(trimmedOrUndefined(null)).toBeUndefined();
    expect(trimmedOrUndefined(undefined)).toBeUndefined();
  });
});

describe('requireTextOption', () => {
  it('returns the trimmed text', () => {
    expect(requireTextOption('  Ship it ', '--title')).toBe('Ship it');
  });

  it.each([undefined, '', '   '])('names the flag when the value is %j', value => {
    const error = catchError(() => requireTextOption(value, '--title'));
    expect(error).toBeInstanceOf(CliUsageError);
    expect((error as Error).message).toBe('--title is required.');
  });
});

describe('parseOneOf / requireOneOf', () => {
  const allowed = ['story', 'bug', 'task'] as const;

  it('returns undefined for a missing or blank value', () => {
    expect(parseOneOf(undefined, '--type', allowed)).toBeUndefined();
    expect(parseOneOf('  ', '--type', allowed)).toBeUndefined();
  });

  it('accepts a listed value, trimmed', () => {
    expect(parseOneOf(' bug ', '--type', allowed)).toBe('bug');
  });

  it('rejects an unlisted value and lists the choices', () => {
    const error = catchError(() => parseOneOf('epic', '--type', allowed));
    expect(error).toBeInstanceOf(CliUsageError);
    expect((error as Error).message).toBe('--type must be one of: story, bug, task.');
  });

  it('is case-sensitive', () => {
    expect(() => parseOneOf('Bug', '--type', allowed)).toThrow(CliUsageError);
  });

  it('requireOneOf returns a valid value', () => {
    expect(requireOneOf('task', '--type', allowed)).toBe('task');
  });

  it('requireOneOf demands a value and lists the choices', () => {
    const error = catchError(() => requireOneOf(undefined, '--type', allowed));
    expect(error).toBeInstanceOf(CliUsageError);
    expect((error as Error).message).toBe('--type is required (one of: story, bug, task).');
  });

  it('requireOneOf still rejects an unlisted value', () => {
    expect(() => requireOneOf('epic', '--type', allowed)).toThrow('--type must be one of: story, bug, task.');
  });
});

describe('parseScrumRevision', () => {
  it('returns undefined when absent or blank', () => {
    expect(parseScrumRevision(undefined)).toBeUndefined();
    expect(parseScrumRevision('   ')).toBeUndefined();
  });

  it('parses positive whole numbers, trimmed', () => {
    expect(parseScrumRevision('1')).toBe(1);
    expect(parseScrumRevision(' 42 ')).toBe(42);
  });

  it.each(['0', '-1', '01', '1.5', 'x', '1x'])('rejects %j', value => {
    expect(() => parseScrumRevision(value)).toThrow(CliUsageError);
    expect(() => parseScrumRevision(value)).toThrow('--revision must be a whole number of 1 or more.');
  });
});

describe('parseScrumDate', () => {
  it('returns undefined only when the flag is absent', () => {
    expect(parseScrumDate(undefined, '--start')).toBeUndefined();
  });

  it('accepts yyyy-MM-dd, trimmed', () => {
    expect(parseScrumDate('2026-12-01', '--start')).toBe('2026-12-01');
    expect(parseScrumDate(' 2026-01-31 ', '--end')).toBe('2026-01-31');
  });

  it.each(['', '  ', '2026-1-1', '2026/12/01', '12-01-2026', '2026-12-01T00:00', 'tomorrow'])('rejects %j and names the flag', value => {
    const error = catchError(() => parseScrumDate(value, '--end'));
    expect(error).toBeInstanceOf(CliUsageError);
    expect((error as Error).message).toBe('--end must be a date as yyyy-MM-dd.');
  });

  it('checks the shape only, not the calendar', () => {
    expect(parseScrumDate('2026-13-45', '--start')).toBe('2026-13-45');
  });
});

describe('parseScrumWipLimit', () => {
  it('returns undefined when absent', () => {
    expect(parseScrumWipLimit(undefined)).toBeUndefined();
  });

  it('parses whole numbers of 1 or more, trimmed', () => {
    expect(parseScrumWipLimit('1')).toBe(1);
    expect(parseScrumWipLimit(' 12 ')).toBe(12);
  });

  it.each(['', '0', '-3', '2.5', 'many'])('rejects %j', value => {
    expect(() => parseScrumWipLimit(value)).toThrow(CliUsageError);
    expect(() => parseScrumWipLimit(value)).toThrow('--wip-limit must be a whole number of 1 or more.');
  });
});

describe('parseScrumKindRef', () => {
  it('splits kind and id', () => {
    expect(parseScrumKindRef('human:local', '--owner', ['human', 'agent'])).toEqual({ kind: 'human', id: 'local' });
    expect(parseScrumKindRef(' agent: claude ', '--owner', ['human', 'agent'])).toEqual({ kind: 'agent', id: 'claude' });
  });

  it('keeps colons that follow the first separator in the id', () => {
    expect(parseScrumKindRef('session:a:b', '--via', ['session'])).toEqual({ kind: 'session', id: 'a:b' });
  });

  it.each(['plain', ':id', 'human:', 'human:  ', 'robot:x'])('rejects %j and lists the kinds', value => {
    const error = catchError(() => parseScrumKindRef(value, '--owner', ['human', 'agent']));
    expect(error).toBeInstanceOf(CliUsageError);
    expect((error as Error).message).toBe('--owner must be human:<id> or agent:<id>.');
  });
});

describe('revisionOrRead', () => {
  it('uses an explicit revision without reading', async () => {
    let reads = 0;
    const revision = await revisionOrRead(3, async () => {
      reads += 1;
      return 9;
    });
    expect(revision).toBe(3);
    expect(reads).toBe(0);
  });

  it('reads the current revision when none is given', async () => {
    expect(await revisionOrRead(undefined, async () => 9)).toBe(9);
  });

  it('keeps an explicit revision of 0 instead of reading', async () => {
    expect(await revisionOrRead(0, async () => 9)).toBe(0);
  });

  it('propagates a failure of the read', async () => {
    await expect(
      revisionOrRead(undefined, async () => {
        throw new Error('read failed');
      }),
    ).rejects.toThrow('read failed');
  });
});

describe('assertWriteApplied', () => {
  it('returns quietly when the write succeeded', () => {
    expect(() => assertWriteApplied({ succeeded: true, conflict: null }, 'Item X', 1, 1)).not.toThrow();
  });

  it('explains a stale write with both revisions', () => {
    const error = catchError(() => assertWriteApplied({ succeeded: false, conflict: 'stale' }, 'Item X', 2, 5)) as CliOperationFailedError;
    expect(error).toBeInstanceOf(CliOperationFailedError);
    expect(error.message).toContain('Item X changed since you read it: the stored revision is 5, you sent 2.');
    expect(error.message).toContain('Nothing was changed.');
    expect(error.message).toContain('Check what changed against the stored version above');
    expect(error.details).toBeUndefined();
  });

  it('uses unknown and none when the revisions are not known', () => {
    const error = catchError(() => assertWriteApplied({ succeeded: false, conflict: 'stale' }, 'Sprint S', null, null)) as Error;
    expect(error.message).toContain('the stored revision is unknown, you sent none.');
  });

  it('shows the key fields of the stored object and returns it under details.latest', () => {
    const stored = {
      type: 'task',
      title: 'Write tests',
      status: 'todo',
      archived: false,
      revision: 5,
      responsible: { kind: 'agent', id: 'claude' },
      description: 'not shown',
    };
    const outcome = { succeeded: false, conflict: 'stale', item: stored } as ScrumWriteOutcome;
    const error = catchError(() => assertWriteApplied(outcome, 'Item X', 2, 5)) as CliOperationFailedError;

    expect(error.message).toContain('Latest stored version (revision 5):');
    expect(error.message).toContain('  Type: task');
    expect(error.message).toContain('  Title: Write tests');
    expect(error.message).toContain('  Status: todo');
    expect(error.message).toContain('  Revision: 5');
    expect(error.message).toContain('  Responsible: agent:claude');
    expect(error.message).not.toContain('Archived');
    expect(error.message).not.toContain('not shown');
    expect(error.details).toEqual({ latest: stored });
    expect(error.message.indexOf('  Type: task')).toBeLessThan(error.message.indexOf('  Revision: 5'));
  });

  it('reads the stored object from a sprint or an initiative too, and omits the revision when unknown', () => {
    const sprint = { succeeded: false, conflict: 'stale', sprint: { goal: 'Ship', number: 3 } } as ScrumWriteOutcome;
    const sprintError = catchError(() => assertWriteApplied(sprint, 'Sprint 3', 1, null)) as CliOperationFailedError;
    expect(sprintError.message).toContain('Latest stored version:\n');
    expect(sprintError.message).toContain('  Number: 3');
    expect(sprintError.message).toContain('  Goal: Ship');

    const initiative = { succeeded: false, conflict: 'stale', initiative: { priority: 'p1' } } as ScrumWriteOutcome;
    const initiativeError = catchError(() => assertWriteApplied(initiative, 'Initiative I', 1, 2)) as CliOperationFailedError;
    expect(initiativeError.message).toContain('  Priority: p1');
  });

  it('prints no latest block when the stored object has no showable field', () => {
    const outcome = { succeeded: false, conflict: 'stale', item: { description: 'only this', title: '' } } as ScrumWriteOutcome;
    const error = catchError(() => assertWriteApplied(outcome, 'Item X', 1, 2)) as CliOperationFailedError;
    expect(error.message).not.toContain('Latest stored version');
    expect(error.details).toEqual({ latest: { description: 'only this', title: '' } });
  });

  it('ignores a stored value that is not an object', () => {
    const outcome = { succeeded: false, conflict: 'stale', item: 'oops' } as unknown as ScrumWriteOutcome;
    const error = catchError(() => assertWriteApplied(outcome, 'Item X', 1, 2)) as CliOperationFailedError;
    expect(error.details).toBeUndefined();
  });

  it('explains revision-required, missing and other conflicts', () => {
    const messageOf = (conflict: string | null) =>
      (catchError(() => assertWriteApplied({ succeeded: false, conflict }, 'Item X', null, null)) as Error).message;
    expect(messageOf('revision-required')).toBe('Item X needs the revision you read. Nothing was changed.');
    expect(messageOf('missing')).toBe('Item X no longer exists. Nothing was changed.');
    expect(messageOf(null)).toBe('Item X was not changed. Nothing was changed.');
    expect(messageOf('something-new')).toBe('Item X was not changed. Nothing was changed.');
  });
});

describe('storedOf', () => {
  it('returns the stored object, including falsy values', () => {
    const value = { id: 'item-1' };
    expect(storedOf(value, 'item')).toBe(value);
    expect(storedOf(0, 'count')).toBe(0);
    expect(storedOf('', 'text')).toBe('');
  });

  it.each([null, undefined])('throws a backend-fault error for %s', value => {
    const error = catchError(() => storedOf(value, 'sprint'));
    expect(error).toBeInstanceOf(CliOperationFailedError);
    expect((error as Error).message).toBe('The backend did not return the sprint after the write.');
  });
});

describe('actorText', () => {
  it('joins kind and id with a colon', () => {
    expect(actorText({ kind: 'agent', id: 'claude' })).toBe('agent:claude');
    expect(actorText({ kind: 'human', id: 'local' })).toBe('human:local');
  });
});

describe('heldByOtherNotice', () => {
  const claude = { kind: 'agent' as const, id: 'claude' };

  function item(overrides: Partial<ScrumItemDto>): ScrumItemDto {
    return createScrumItem('item-1', overrides);
  }

  it('is null when nobody holds the item', () => {
    expect(heldByOtherNotice(item({ status: 'in-progress', responsible: null }), claude)).toBeNull();
  });

  it('is null when the holder is not working on it', () => {
    for (const status of ['draft', 'ready', 'todo', 'blocked', 'closed'] as const) {
      expect(heldByOtherNotice(item({ status, responsible: { kind: 'agent', id: 'codex', via: null } }), claude)).toBeNull();
    }
  });

  it('is null when the caller holds it by kind and id', () => {
    expect(heldByOtherNotice(item({ status: 'in-progress', responsible: { kind: 'agent', id: 'claude', via: null } }), claude)).toBeNull();
  });

  it('names another holder of an item in progress or in review', () => {
    const responsible = { kind: 'agent', id: 'codex', via: null };
    expect(heldByOtherNotice(item({ status: 'in-progress', responsible }), claude)).toBe('Note: held by agent:codex (was in-progress).');
    expect(heldByOtherNotice(item({ status: 'in-review', responsible }), claude)).toBe('Note: held by agent:codex (was in-review).');
  });

  it('treats the same id with another kind as another holder', () => {
    const responsible = { kind: 'human', id: 'claude', via: null };
    expect(heldByOtherNotice(item({ status: 'in-progress', responsible }), claude)).toBe('Note: held by human:claude (was in-progress).');
  });

  it('matches a session holder by session only', () => {
    const responsible = { kind: 'agent', id: 'claude', via: { kind: 'session', id: 's-1' } };
    expect(heldByOtherNotice(item({ status: 'in-progress', responsible }), { ...claude, session: 's-1' })).toBeNull();
    expect(heldByOtherNotice(item({ status: 'in-progress', responsible }), { ...claude, session: 's-2' })).toBe(
      'Note: held by agent:claude (was in-progress).',
    );
    expect(heldByOtherNotice(item({ status: 'in-progress', responsible }), claude)).toBe('Note: held by agent:claude (was in-progress).');
    expect(heldByOtherNotice(item({ status: 'in-progress', responsible }), { ...claude, session: null })).not.toBeNull();
  });

  it('never matches a proposal holder, even with the same kind and id', () => {
    const responsible = { kind: 'agent', id: 'claude', via: { kind: 'proposal', id: 'p-1' } };
    expect(heldByOtherNotice(item({ status: 'in-review', responsible }), { ...claude, session: 'p-1' })).toBe(
      'Note: held by agent:claude (was in-review).',
    );
  });
});
