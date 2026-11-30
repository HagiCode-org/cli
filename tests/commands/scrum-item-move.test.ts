import { describe, expect, it, vi } from 'vitest';
import { runCli } from '../../src/main';
import { EXIT_CODES } from '../../src/runtime/errors';
import type { ScrumItemWriteDto } from '../../src/runtime/scrumMapping';
import { createDependencies } from './testHelpers';
import { createScrumItem } from './scrumTestHelpers';

/** goal.md section 13 (C5, B8): `hagi scrum item update <id> --initiative <id|none>` moves an item into or out of an initiative. */

const scrum = (...args: string[]) => ['node', 'hagi', 'scrum', ...args];

function itemWrite(initiativeId: string | null, revision = 4): ScrumItemWriteDto {
  return { succeeded: true, conflict: null, item: createScrumItem('item-1', { initiativeId, revision }) };
}

describe('hagi scrum item update --initiative', () => {
  it('moves the item into the named initiative, with the revision given', async () => {
    const { dependencies, api, stdout } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue(itemWrite('ini-2')),
    });

    expect(await runCli(scrum('item', 'update', 'item-1', '--initiative', 'ini-2', '--revision', '3', '--actor', 'human'), dependencies)).toBe(0);
    expect(api.updateScrumItem).toHaveBeenCalledWith({
      actor: { kind: 'human', id: 'local', session: null },
      itemId: 'item-1',
      expectedRevision: 3,
      title: undefined,
      description: undefined,
      acceptance: undefined,
      repos: undefined,
      severity: undefined,
      initiativeId: 'ini-2',
      unsetInitiative: false,
      reason: null,
    });
    expect(stdout.join('')).toContain('Updated item.');
  });

  it('takes the item out of its initiative with --initiative none', async () => {
    const { dependencies, api } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue(itemWrite(null)),
    });

    expect(await runCli(scrum('item', 'update', 'item-1', '--initiative', 'none', '--revision', '3', '--actor', 'human'), dependencies)).toBe(0);
    expect(api.updateScrumItem).toHaveBeenCalledWith(
      expect.objectContaining({ initiativeId: undefined, unsetInitiative: true }),
    );
  });

  it('can move the item together with other fields in one write', async () => {
    const { dependencies, api } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue(itemWrite('ini-3')),
    });

    expect(
      await runCli(scrum('item', 'update', 'item-1', '--title', 'Renamed', '--initiative', 'ini-3', '--revision', '3', '--actor', 'human'), dependencies),
    ).toBe(0);
    expect(api.updateScrumItem).toHaveBeenCalledWith(expect.objectContaining({ title: 'Renamed', initiativeId: 'ini-3', unsetInitiative: false }));
  });

  it('reads the current revision when --revision is not given', async () => {
    const { dependencies, api } = createDependencies({
      getScrumItem: vi.fn().mockResolvedValue({ item: createScrumItem('item-1', { revision: 9 }), viaState: null, orphaned: false }),
      updateScrumItem: vi.fn().mockResolvedValue(itemWrite('ini-2', 10)),
    });

    expect(await runCli(scrum('item', 'update', 'item-1', '--initiative', 'ini-2', '--actor', 'human'), dependencies)).toBe(0);
    expect(api.updateScrumItem).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 9 }));
  });

  it('refuses an empty --initiative value before any call', async () => {
    const { dependencies, api, stderr } = createDependencies({ updateScrumItem: vi.fn() });

    expect(await runCli(scrum('item', 'update', 'item-1', '--initiative', '  ', '--actor', 'human'), dependencies)).toBe(EXIT_CODES.USAGE);
    expect(stderr.join('')).toContain('--initiative is required.');
    expect(api.updateScrumItem).not.toHaveBeenCalled();
  });

  it('keeps the refusal of an unknown or archived initiative: the backend message is shown and nothing changed', async () => {
    const { dependencies, stderr } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue({ succeeded: false, conflict: 'missing', item: null }),
    });

    expect(await runCli(scrum('item', 'update', 'item-1', '--initiative', 'ini-gone', '--revision', '3', '--actor', 'human'), dependencies)).toBe(
      EXIT_CODES.OPERATION_FAILED,
    );
    expect(stderr.join('')).toContain('Nothing was changed');
  });

  it('documents --initiative in the help of item update', async () => {
    const { dependencies, stdout } = createDependencies();

    expect(await runCli(scrum('item', 'update', '--help'), dependencies)).toBe(0);
    expect(stdout.join('')).toContain('--initiative <id|none>');
  });
});
