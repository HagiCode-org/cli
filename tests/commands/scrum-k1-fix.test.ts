import { Code, ConnectError } from '@connectrpc/connect';
import { describe, expect, it, vi } from 'vitest';
import { runCli } from '../../src/main';
import { EXIT_CODES } from '../../src/runtime/errors';
import { createDependencies } from './testHelpers';
import { createScrumItem } from './scrumTestHelpers';

// K1 fix pass (K1-trial.md): regression tests for the CLI side of D3 (stale write shows the stored version), D5 (carried-over
// marker in the backlog and in --json) and D15 (a missing sprint is a plain not-found message).

const scrum = (...args: string[]) => ['node', 'hagi', 'scrum', ...args];

describe('D3: a refused item write returns the stored version', () => {
  const latest = createScrumItem('item-1', { revision: 2, title: 'Latest title', status: 'in-progress', responsible: null });

  it('text: names the stored revision and shows the key fields, and changes nothing', async () => {
    const { dependencies, stderr } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue({ succeeded: false, conflict: 'stale', item: latest }),
    });

    expect(await runCli(scrum('item', 'update', 'item-1', '--title', 'Mine', '--revision', '1'), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED);
    const message = stderr.join('');
    expect(message).toContain('stored revision is 2');
    expect(message).toContain('Latest stored version (revision 2):');
    expect(message).toContain('Title: Latest title');
    expect(message).toContain('Status: in-progress');
    expect(message).toContain('Nothing was changed');
  });

  it('--json: puts the stored item under error.details.latest', async () => {
    const { dependencies, stderr } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue({ succeeded: false, conflict: 'stale', item: latest }),
    });

    expect(await runCli(scrum('item', 'update', 'item-1', '--title', 'Mine', '--revision', '1', '--json'), dependencies)).toBe(
      EXIT_CODES.OPERATION_FAILED,
    );
    const error = JSON.parse(stderr.join('')).error;
    expect(error.exitCode).toBe(EXIT_CODES.OPERATION_FAILED);
    expect(error.details.latest).toMatchObject({ id: 'item-1', title: 'Latest title', status: 'in-progress', revision: 2 });
  });

  it('a conflict without a stored object still fails cleanly, with no details', async () => {
    const { dependencies, stderr } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue({ succeeded: false, conflict: 'stale', item: null }),
    });

    expect(await runCli(scrum('item', 'update', 'item-1', '--title', 'Mine', '--revision', '1'), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED);
    expect(stderr.join('')).toContain('Nothing was changed');
  });
});

describe('D15: a missing sprint is a plain not-found message', () => {
  it('sprint show with no active or planning sprint: no status and no error code in the message, exit 24', async () => {
    const { dependencies, stderr } = createDependencies({
      getScrumSprint: vi.fn().mockRejectedValue(new ConnectError('There is no active or planning sprint.', Code.NotFound)),
    });

    expect(await runCli(scrum('sprint', 'show'), dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND);
    const message = stderr.join('');
    expect(message).toContain('There is no active or planning sprint.');
    expect(message).not.toContain('status=');
    expect(message).not.toContain('errorCode');
    expect(message).not.toContain('PCode.Scrum');
  });

  it('sprint show --json: the error has no HTTP status and no error code', async () => {
    const { dependencies, stderr } = createDependencies({
      getScrumSprint: vi.fn().mockRejectedValue(new ConnectError('There is no active or planning sprint.', Code.NotFound)),
    });

    expect(await runCli(scrum('sprint', 'show', '--json'), dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND);
    const error = JSON.parse(stderr.join('')).error;
    expect(error.exitCode).toBe(EXIT_CODES.HTTP_NOT_FOUND);
    expect(error.status).toBeUndefined();
    expect(error.errorCode).toBeUndefined();
  });

  it('sprint show with an ID that does not exist: a plain message, exit 24', async () => {
    const { dependencies, api, stderr } = createDependencies({
      getScrumSprint: vi.fn().mockRejectedValue(new ConnectError("No sprint with ID 'sp-9'.", Code.NotFound)),
    });

    expect(await runCli(scrum('sprint', 'show', 'sp-9'), dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND);
    expect(api.getScrumSprint).toHaveBeenCalledWith('sp-9');
    const message = stderr.join('');
    expect(message).toContain("No sprint with ID 'sp-9'.");
    expect(message).not.toContain('status=');
  });

  it('other failures of sprint show pass through unchanged', async () => {
    const { dependencies, stderr } = createDependencies({
      getScrumSprint: vi.fn().mockRejectedValue(new ConnectError('backend is down', Code.Unavailable)),
    });

    expect(await runCli(scrum('sprint', 'show'), dependencies)).not.toBe(EXIT_CODES.HTTP_NOT_FOUND);
    expect(stderr.join('')).toContain('backend is down');
  });
});

describe('D5: the carried-over marker in the backlog', () => {
  it('text: marks the carried item after its title and leaves the others alone', async () => {
    const { dependencies, stdout } = createDependencies({
      listScrumItems: vi.fn().mockResolvedValue([
        createScrumItem('i1', { title: 'Carried one', carriedOver: true }),
        createScrumItem('i2', { title: 'Plain one', carriedOver: false }),
      ]),
    });

    expect(await runCli(scrum('backlog'), dependencies)).toBe(0);
    const text = stdout.join('');
    expect(text).toContain('Carried one (carried over)');
    expect(text).toContain('Plain one');
    expect(text).not.toContain('Plain one (carried over)');
  });

  it('--json: carries carriedOver for each item', async () => {
    const { dependencies, stdout } = createDependencies({
      listScrumItems: vi.fn().mockResolvedValue([createScrumItem('i1', { carriedOver: true }), createScrumItem('i2')]),
    });

    expect(await runCli(scrum('backlog', '--json'), dependencies)).toBe(0);
    const items = JSON.parse(stdout.join(''));
    expect(items.map((item: { id: string; carriedOver: boolean }) => [item.id, item.carriedOver])).toEqual([
      ['i1', true],
      ['i2', false],
    ]);
  });
});
