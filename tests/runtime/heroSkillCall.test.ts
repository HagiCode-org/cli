import { Code, ConnectError } from '@connectrpc/connect';
import { describe, expect, it } from 'vitest';
import { normalizeCliError, EXIT_CODES } from '../../src/runtime/errors';
import { heroSkillCall } from '../../src/runtime/hagiApi';

describe('heroSkillCall', () => {
  it('turns UNIMPLEMENTED into a message that says the backend is too old, with the operation exit code', async () => {
    const failure = heroSkillCall(() => Promise.reject(new ConnectError('unknown method', Code.Unimplemented)));

    await expect(failure).rejects.toThrow('The backend is too old for hero skill training');
    await expect(failure).rejects.toThrow('Upgrade the backend');
    try {
      await failure;
    } catch (error) {
      expect(normalizeCliError(error).exitCode).toBe(EXIT_CODES.OPERATION_FAILED);
    }
  });

  it('passes every other failure through unchanged', async () => {
    const original = new ConnectError('not found', Code.NotFound);

    await expect(heroSkillCall(() => Promise.reject(original))).rejects.toBe(original);
  });

  it('returns the result of a successful call', async () => {
    await expect(heroSkillCall(async () => [1, 2])).resolves.toEqual([1, 2]);
  });
});
