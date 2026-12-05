import { describe, expect, it } from 'vitest';
import { checkNodeVersion, CLI_MIN_NODE_ENGINE, CLI_MIN_NODE_MAJOR, CLI_NODE_TARGET, NODE_VERSION_EXIT_CODE } from '../../src/runtime/node-version';
import { EXIT_CODES } from '../../src/runtime/errors';

describe('checkNodeVersion', () => {
  it('accepts the minimum major and every newer major', () => {
    expect(checkNodeVersion('24.0.0')).toEqual({ supported: true });
    expect(checkNodeVersion('24.18.0')).toEqual({ supported: true });
    expect(checkNodeVersion('26.14.0')).toEqual({ supported: true });
  });

  it('refuses an older major with the defined exit code and both versions in the message', () => {
    const result = checkNodeVersion('20.19.5');
    expect(result.supported).toBe(false);
    if (result.supported) {
      return;
    }
    expect(result.exitCode).toBe(NODE_VERSION_EXIT_CODE);
    expect(result.message).toContain('20.19.5');
    expect(result.message).toContain(`>= ${CLI_MIN_NODE_MAJOR}.0.0`);
    expect(result.message).not.toMatch(/\n\s+at /);
  });

  it('refuses a version it cannot read', () => {
    expect(checkNodeVersion('')).toMatchObject({ supported: false, exitCode: NODE_VERSION_EXIT_CODE });
    expect(checkNodeVersion('not-a-version')).toMatchObject({ supported: false });
  });

  it('honours an explicit minimum for other callers', () => {
    expect(checkNodeVersion('22.5.0', 22)).toEqual({ supported: true });
    expect(checkNodeVersion('21.9.0', 22)).toMatchObject({ supported: false });
  });

  it('keeps the exit code in the 30s block of the exit-code table and registered in EXIT_CODES', () => {
    expect(NODE_VERSION_EXIT_CODE).toBe(37);
    expect(EXIT_CODES.NODE_VERSION_UNSUPPORTED).toBe(NODE_VERSION_EXIT_CODE);
  });

  it('derives the engine range and the build target from the one minimum', () => {
    expect(CLI_MIN_NODE_ENGINE).toBe(`>=${CLI_MIN_NODE_MAJOR}.0.0`);
    expect(CLI_NODE_TARGET).toBe(`node${CLI_MIN_NODE_MAJOR}`);
  });
});
