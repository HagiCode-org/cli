import { describe, expect, it } from 'vitest';
import { enforceNodeVersion, type NodeVersionGuardIo } from '../../src/runtime/node-version-guard';
import { NODE_VERSION_EXIT_CODE } from '../../src/runtime/node-version';

function recordingIo(): NodeVersionGuardIo & { stderr_: string[]; exits: number[] } {
  const record = {
    stderr_: [] as string[],
    exits: [] as number[],
    stderr(text: string) {
      record.stderr_.push(text);
    },
    exit(code: number) {
      record.exits.push(code);
    },
  };
  return record;
}

describe('enforceNodeVersion (entry guard)', () => {
  it('does nothing on a supported Node', () => {
    const io = recordingIo();
    enforceNodeVersion('24.18.0', io);
    expect(io.stderr_).toEqual([]);
    expect(io.exits).toEqual([]);
  });

  it('prints one message with the detected and required versions, then exits with the defined code', () => {
    const io = recordingIo();
    enforceNodeVersion('22.12.0', io);

    expect(io.stderr_).toHaveLength(1);
    expect(io.stderr_[0]).toMatch(/^hagi requires Node\.js >= 24\.0\.0/);
    expect(io.stderr_[0]).toContain('22.12.0');
    expect(io.stderr_[0].endsWith('\n')).toBe(true);
    expect(io.stderr_[0]).not.toMatch(/\bat\s+\S+\s+\(/);
    expect(io.exits).toEqual([NODE_VERSION_EXIT_CODE]);
  });

  it('uses the running Node by default, which is supported in this test run', () => {
    const io = recordingIo();
    enforceNodeVersion(undefined, io);
    expect(io.exits).toEqual([]);
  });
});
