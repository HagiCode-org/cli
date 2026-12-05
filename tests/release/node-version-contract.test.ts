import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assertNodeContract, NODE_BUILTINS } from '../../buildTools/vite-cli-shared';
import { CLI_MIN_NODE_ENGINE, CLI_NODE_TARGET } from '../../src/runtime/node-version';
import regularConfig from '../../vite.config';
import singleConfig from '../../vite.single.config';

const packageRoot = fileURLToPath(new URL('../../', import.meta.url));
const packageJson = JSON.parse(readFileSync(path.join(packageRoot, 'package.json'), 'utf8')) as { engines?: { node?: string } };

describe('one Node minimum for engines, build target and run-time guard', () => {
  it('has package.json engines.node equal to the shared constant', () => {
    expect(packageJson.engines?.node).toBe(CLI_MIN_NODE_ENGINE);
  });

  it('has both Vite configs target the shared Node target', () => {
    expect(regularConfig.build?.target).toBe(CLI_NODE_TARGET);
    expect(singleConfig.build?.target).toBe(CLI_NODE_TARGET);
  });

  it('fails the build contract when engines.node disagrees with the constant', () => {
    expect(() => assertNodeContract({ engines: { node: '>=20.0.0' } })).toThrow(/engines\.node is ".*>=20\.0\.0"/);
    expect(() => assertNodeContract({})).toThrow(/requires ">=24\.0\.0"/);
    expect(() => assertNodeContract({ engines: { node: CLI_MIN_NODE_ENGINE } })).not.toThrow();
  });

  it('keeps Node built-ins external with and without the node: prefix', () => {
    expect(NODE_BUILTINS.has('node:fs')).toBe(true);
    expect(NODE_BUILTINS.has('fs')).toBe(true);
    expect(NODE_BUILTINS.has('commander')).toBe(false);
  });
});
