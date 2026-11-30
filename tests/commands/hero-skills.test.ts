import { Code, ConnectError } from '@connectrpc/connect';
import { describe, expect, it, vi } from 'vitest';
import { runCli } from '../../src/main';
import { closestSlugs } from '../../src/commands/hero/skills';
import { heroSkillCall } from '../../src/runtime/hagiApi';
import { createDependencies } from './testHelpers';

const GUID = '3F2A1B4C-0000-4000-8000-00000000C0DE';

const ROWS = [
  { slug: 'humanizer', name: 'Humanizer', source: 'built-in', globalState: 'enabled', heroState: 'disabled', effectiveState: 'disabled', inCatalog: true },
  { slug: 'impeccable', name: 'Impeccable', source: 'built-in', globalState: 'enabled', heroState: 'inherit', effectiveState: 'enabled', inCatalog: true },
  { slug: 'my-review', name: 'My review', source: 'skill-base', globalState: 'disabled', heroState: 'enabled', effectiveState: 'enabled', inCatalog: true },
  { slug: 'retired-skill', name: 'Retired', source: 'skill-base', globalState: 'disabled', heroState: 'enabled', effectiveState: 'enabled', inCatalog: false },
];

/** The rows after a patch: the named slugs carry the new Hero state, the rest stay as they were. */
function applyChanges(changes: Array<{ slug: string; state: string }>) {
  return ROWS.map(row => {
    const change = changes.find(entry => entry.slug === row.slug);
    if (!change) {
      return row;
    }
    const heroState = change.state;
    return { ...row, heroState, effectiveState: heroState === 'inherit' ? row.globalState : heroState };
  });
}

function createSkillDependencies(overrides: Parameters<typeof createDependencies>[0] = {}) {
  return createDependencies({
    listHeroSkills: vi.fn().mockResolvedValue(ROWS),
    trainHeroSkills: vi.fn().mockImplementation(async (_heroId: string, changes: Array<{ slug: string; state: string }>) => applyChanges(changes)),
    ...overrides,
  });
}

describe('hero skills list', () => {
  it('prints the skill table with the global, hero and effective columns', async () => {
    const created = createSkillDependencies();

    expect(await runCli(['node', 'hagi', 'hero', 'skills', 'list', '--hero', GUID], created.dependencies)).toBe(0);
    const output = created.stdout.join('');
    expect(output).toContain('Hero: Coder  hero-1');
    expect(output).toMatch(/^SKILL\s+SOURCE\s+GLOBAL\s+HERO\s+EFFECTIVE$/m);
    expect(output).toMatch(/^humanizer\s+built-in\s+enabled\s+disabled\s+disabled$/m);
    expect(output).toMatch(/^retired-skill\s+skill-base \(not in catalog\)\s+disabled\s+enabled\s+enabled$/m);
  });

  it('prints the rows in json', async () => {
    const created = createSkillDependencies();

    expect(await runCli(['node', 'hagi', 'hero', 'skills', 'list', '--hero', GUID, '--json'], created.dependencies)).toBe(0);
    expect(JSON.parse(created.stdout.join(''))).toEqual({
      hero: { heroId: 'hero-1', name: 'Coder' },
      skills: ROWS,
    });
  });
});

describe('hero skills train, untrain', () => {
  it('teaches one skill with one patch and prints the before and after state', async () => {
    const created = createSkillDependencies();

    expect(
      await runCli(['node', 'hagi', 'hero', 'skills', 'train', '--hero', GUID, '--skill', 'impeccable'], created.dependencies),
    ).toBe(0);
    expect(created.api.trainHeroSkills).toHaveBeenCalledOnce();
    expect(created.api.trainHeroSkills).toHaveBeenCalledWith('hero-1', [{ slug: 'impeccable', state: 'enabled' }]);
    const output = created.stdout.join('');
    expect(output).toContain('impeccable on Coder: inherit -> enabled');
    expect(output).toContain('Applies to agent runs that start afterwards');
  });

  it('sends two skills in one call for untrain', async () => {
    const created = createSkillDependencies();

    expect(
      await runCli(
        ['node', 'hagi', 'hero', 'skills', 'untrain', '--hero', GUID, '--skill', 'impeccable', '--skill', 'my-review'],
        created.dependencies,
      ),
    ).toBe(0);
    expect(created.api.trainHeroSkills).toHaveBeenCalledOnce();
    expect(created.api.trainHeroSkills).toHaveBeenCalledWith('hero-1', [
      { slug: 'impeccable', state: 'disabled' },
      { slug: 'my-review', state: 'disabled' },
    ]);
  });

  it('refuses a missing --skill before any backend call', async () => {
    const created = createSkillDependencies();

    expect(await runCli(['node', 'hagi', 'hero', 'skills', 'train', '--hero', GUID], created.dependencies)).toBe(2);
    expect(created.stderr.join('')).toContain('train needs --skill <slug>');
    expect(created.api.listHeroSkills).not.toHaveBeenCalled();
    expect(created.api.trainHeroSkills).not.toHaveBeenCalled();
  });

  it('refuses an unknown slug, suggests the closest one and changes nothing', async () => {
    const created = createSkillDependencies();

    expect(
      await runCli(['node', 'hagi', 'hero', 'skills', 'train', '--hero', GUID, '--skill', 'impecable'], created.dependencies),
    ).toBe(24);
    expect(created.stderr.join('')).toContain('did you mean impeccable?');
    expect(created.stderr.join('')).toContain('Nothing was changed.');
    expect(created.api.trainHeroSkills).not.toHaveBeenCalled();
  });

  it('refuses the whole call when one of several slugs is unknown', async () => {
    const created = createSkillDependencies();

    expect(
      await runCli(
        ['node', 'hagi', 'hero', 'skills', 'train', '--hero', GUID, '--skill', 'impeccable', '--skill', 'nothing-like-this'],
        created.dependencies,
      ),
    ).toBe(24);
    expect(created.api.trainHeroSkills).not.toHaveBeenCalled();
  });

  it('prints json only on stdout', async () => {
    const created = createSkillDependencies();

    expect(
      await runCli(['node', 'hagi', 'hero', 'skills', 'train', '--hero', GUID, '--skill', 'impeccable', '--json'], created.dependencies),
    ).toBe(0);
    const payload = JSON.parse(created.stdout.join(''));
    expect(payload.changes).toEqual([{ slug: 'impeccable', from: 'inherit', to: 'enabled' }]);
    expect(payload.skills).toHaveLength(ROWS.length);
    expect(created.stderr.join('')).toBe('');
  });

  it('says the backend is too old when it does not implement skill training', async () => {
    const created = createSkillDependencies({
      // The real facade wraps the skill calls in heroSkillCall; the fake reproduces that wrapper around the gRPC failure.
      listHeroSkills: vi.fn().mockImplementation(() =>
        heroSkillCall(() => Promise.reject(new ConnectError('unknown method', Code.Unimplemented))),
      ),
    });

    expect(
      await runCli(['node', 'hagi', 'hero', 'skills', 'train', '--hero', GUID, '--skill', 'impeccable'], created.dependencies),
    ).toBe(30);
    expect(created.stderr.join('')).toContain('The backend is too old for hero skill training');
  });

  it('says the backend is too old when only the patch is unimplemented', async () => {
    const created = createSkillDependencies({
      trainHeroSkills: vi.fn().mockImplementation(() =>
        heroSkillCall(() => Promise.reject(new ConnectError('unknown method', Code.Unimplemented))),
      ),
    });

    expect(
      await runCli(['node', 'hagi', 'hero', 'skills', 'untrain', '--hero', GUID, '--skill', 'impeccable'], created.dependencies),
    ).toBe(30);
    expect(created.stderr.join('')).toContain('too old');
  });
});

describe('hero skills reset', () => {
  it('refuses reset --all without --yes and changes nothing', async () => {
    const created = createSkillDependencies();

    expect(await runCli(['node', 'hagi', 'hero', 'skills', 'reset', '--hero', GUID, '--all'], created.dependencies)).toBe(2);
    expect(created.stderr.join('')).toContain('reset --all changes every skill of the Hero and needs --yes.');
    expect(created.api.trainHeroSkills).not.toHaveBeenCalled();
  });

  it('resets every skill the hero holds a state for, with one patch, when --all --yes is given', async () => {
    const created = createSkillDependencies();

    expect(
      await runCli(['node', 'hagi', 'hero', 'skills', 'reset', '--hero', GUID, '--all', '--yes'], created.dependencies),
    ).toBe(0);
    expect(created.api.trainHeroSkills).toHaveBeenCalledOnce();
    expect(created.api.trainHeroSkills).toHaveBeenCalledWith('hero-1', [
      { slug: 'humanizer', state: 'inherit' },
      { slug: 'my-review', state: 'inherit' },
      { slug: 'retired-skill', state: 'inherit' },
    ]);
  });

  it('resets one named skill to inherit', async () => {
    const created = createSkillDependencies();

    expect(
      await runCli(['node', 'hagi', 'hero', 'skills', 'reset', '--hero', GUID, '--skill', 'humanizer'], created.dependencies),
    ).toBe(0);
    expect(created.api.trainHeroSkills).toHaveBeenCalledWith('hero-1', [{ slug: 'humanizer', state: 'inherit' }]);
    expect(created.stdout.join('')).toContain('humanizer on Coder: disabled -> inherit');
  });

  it('refuses reset with neither --skill nor --all', async () => {
    const created = createSkillDependencies();

    expect(await runCli(['node', 'hagi', 'hero', 'skills', 'reset', '--hero', GUID], created.dependencies)).toBe(2);
    expect(created.api.trainHeroSkills).not.toHaveBeenCalled();
  });
});

describe('closestSlugs', () => {
  it('offers up to three close known slugs, closest first', () => {
    expect(closestSlugs('impecable', ['impeccable', 'humanizer', 'my-review'])).toEqual(['impeccable']);
    expect(closestSlugs('zzzz', ['impeccable'])).toEqual([]);
  });
});
