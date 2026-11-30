import { describe, expect, it } from 'vitest';
import { collectValues, parseWholeNumber, requireHeroOptions } from '../../src/commands/hero/options';
import { resolveRequestedSlugs } from '../../src/commands/hero/skills';
import { CliNotFoundError, CliUsageError } from '../../src/runtime/errors';
import type { HeroSkillRowDto } from '../../src/runtime/hagiApi';

function row(slug: string): HeroSkillRowDto {
  return {
    slug,
    name: slug,
    source: 'built-in',
    globalState: 'enabled',
    heroState: 'inherit',
    effectiveState: 'enabled',
    inCatalog: true,
  } as HeroSkillRowDto;
}

describe('requireHeroOptions (src/commands/hero/options.ts)', () => {
  it('returns quietly when every option has a value', () => {
    expect(() =>
      requireHeroOptions([
        ['--count', '3'],
        ['--cli', 'claude-code'],
      ]),
    ).not.toThrow();
  });

  it('accepts an empty entry list', () => {
    expect(() => requireHeroOptions([])).not.toThrow();
  });

  it('names a single missing option in the singular', () => {
    expect(() =>
      requireHeroOptions([
        ['--cli', 'claude-code'],
        ['--model', undefined],
      ]),
    ).toThrow(new CliUsageError('Missing required option: --model.'));
  });

  it('names every missing option together in the plural, in the order given', () => {
    expect(() =>
      requireHeroOptions([
        ['--count', undefined],
        ['--cli', 'claude-code'],
        ['--model', undefined],
      ]),
    ).toThrow('Missing required options: --count, --model.');
  });

  it.each([
    ['an empty string', ''],
    ['whitespace only', '   '],
    ['tabs and newlines', '\t\n'],
  ])('treats %s as missing', (_name, value) => {
    expect(() => requireHeroOptions([['--name', value]])).toThrow('Missing required option: --name.');
  });

  it('does not trim a value that has content', () => {
    expect(() => requireHeroOptions([['--name', ' Ada ']])).not.toThrow();
  });

  it('throws a CliUsageError', () => {
    expect(() => requireHeroOptions([['--name', undefined]])).toThrow(CliUsageError);
  });
});

describe('parseWholeNumber (src/commands/hero/options.ts)', () => {
  it('keeps undefined as undefined so the backend default applies', () => {
    expect(parseWholeNumber(undefined, '--sort-order')).toBeUndefined();
  });

  it.each([
    ['0', 0],
    ['7', 7],
    ['-3', -3],
    ['007', 7],
    ['  12  ', 12],
  ])('parses %j as %d', (input, expected) => {
    expect(parseWholeNumber(input, '--sort-order')).toBe(expected);
  });

  it.each([
    ['an empty string', ''],
    ['whitespace only', '   '],
    ['a decimal', '1.5'],
    ['letters', 'abc'],
    ['a trailing unit', '10px'],
    ['a plus sign', '+4'],
    ['a lone minus', '-'],
    ['an exponent', '1e3'],
    ['digits split by a space', '1 2'],
  ])('refuses %s and names the flag', (_name, input) => {
    expect(() => parseWholeNumber(input, '--sort-order')).toThrow(new CliUsageError('--sort-order must be a whole number.'));
  });

  it('uses the flag it was given in the message', () => {
    expect(() => parseWholeNumber('x', '--order')).toThrow('--order must be a whole number.');
  });
});

describe('collectValues (src/commands/hero/options.ts)', () => {
  it('appends the new value after the previous ones', () => {
    expect(collectValues('b', ['a'])).toEqual(['a', 'b']);
  });

  it('starts a list from an empty accumulator', () => {
    expect(collectValues('a', [])).toEqual(['a']);
  });

  it('does not mutate the previous list', () => {
    const previous = ['a'];

    const next = collectValues('b', previous);

    expect(previous).toEqual(['a']);
    expect(next).not.toBe(previous);
  });

  it('keeps duplicates and blank values as they are', () => {
    expect(collectValues('', collectValues('a', ['a']))).toEqual(['a', 'a', '']);
  });

  it('works as the commander collector for repeated flags (value first, accumulator second)', () => {
    let collected: string[] = [];
    for (const value of ['Ada', 'Bo', 'Cy']) {
      collected = collectValues(value, collected);
    }

    expect(collected).toEqual(['Ada', 'Bo', 'Cy']);
  });
});

describe('resolveRequestedSlugs (src/commands/hero/skills.ts)', () => {
  const rows = [row('humanizer'), row('impeccable'), row('my-review')];

  it('returns the requested slugs when all are known', () => {
    expect(resolveRequestedSlugs('Ada', rows, ['impeccable', 'humanizer'])).toEqual(['impeccable', 'humanizer']);
  });

  it('trims each slug before checking it', () => {
    expect(resolveRequestedSlugs('Ada', rows, ['  humanizer  '])).toEqual(['humanizer']);
  });

  it('removes duplicates, keeping the first occurrence order', () => {
    expect(resolveRequestedSlugs('Ada', rows, ['my-review', 'humanizer', 'my-review', ' humanizer'])).toEqual([
      'my-review',
      'humanizer',
    ]);
  });

  it('returns an empty list for an empty request', () => {
    expect(resolveRequestedSlugs('Ada', rows, [])).toEqual([]);
  });

  it.each([
    ['an empty slug', ['humanizer', '']],
    ['a whitespace-only slug', ['   ']],
  ])('refuses %s with a usage error', (_name, requested) => {
    expect(() => resolveRequestedSlugs('Ada', rows, requested)).toThrow(new CliUsageError('--skill needs a nonblank skill slug.'));
  });

  it('refuses an unknown slug with a not-found error that names the Hero and promises no change', () => {
    let caught: unknown;
    try {
      resolveRequestedSlugs('Ada', rows, ['zzzzzzzz']);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(CliNotFoundError);
    const message = (caught as Error).message;
    expect(message).toContain('Unknown skill "zzzzzzzz" for Hero Ada.');
    expect(message).toContain('`hagi hero skills list --hero Ada`');
    expect(message).toContain('Nothing was changed.');
    expect(message).not.toContain('did you mean');
  });

  it('offers the closest known slug for a mistyped one', () => {
    expect(() => resolveRequestedSlugs('Ada', rows, ['impecable'])).toThrow(
      'Unknown skill "impecable" (did you mean impeccable?) for Hero Ada.',
    );
  });

  it('lists every unknown slug, joined by semicolons, and refuses the whole call', () => {
    expect(() => resolveRequestedSlugs('Ada', rows, ['humanizer', 'impecable', 'qqqqqqqq'])).toThrow(
      'Unknown skill "impecable" (did you mean impeccable?); "qqqqqqqq" for Hero Ada.',
    );
  });

  it('compares slugs case-sensitively against the known rows', () => {
    expect(() => resolveRequestedSlugs('Ada', rows, ['Humanizer'])).toThrow(CliNotFoundError);
  });

  it('refuses everything when the Hero has no skill rows', () => {
    expect(() => resolveRequestedSlugs('Bo', [], ['humanizer'])).toThrow('for Hero Bo.');
  });
});
