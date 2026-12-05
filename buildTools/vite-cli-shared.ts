import { builtinModules } from 'node:module';
import { CLI_MIN_NODE_ENGINE } from '../src/runtime/node-version';

/** Node built-in module names, with and without the `node:` prefix. Every other import is bundled. */
export const NODE_BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map(moduleName => `node:${moduleName}`),
]);

/**
 * Puts the shebang on the entry chunk only, after the bundle has been rendered. A banner would be inserted before
 * minification, where the `#!` line can break the compressed output.
 */
export function preserveCliShebang() {
  const shebang = '#!/usr/bin/env node';

  return {
    name: 'preserve-cli-shebang',
    renderChunk(code: string, chunk: { isEntry: boolean; name: string }) {
      if (!chunk.isEntry || chunk.name !== 'cli') {
        return null;
      }

      return {
        code: `${shebang}\n${code.replace(/^#!.*\n/, '')}`,
        map: null,
      };
    },
  };
}

/**
 * Fails the build when package.json `engines.node` does not express the minimum in src/runtime/node-version.ts, so the
 * published range and the run-time guard cannot drift apart.
 */
export function assertNodeContract(packageJson: { engines?: { node?: string } }): void {
  if (packageJson.engines?.node !== CLI_MIN_NODE_ENGINE) {
    throw new Error(
      `package.json engines.node is ${JSON.stringify(packageJson.engines?.node)} but src/runtime/node-version.ts requires ` +
        `${JSON.stringify(CLI_MIN_NODE_ENGINE)}. Change one so that they agree.`,
    );
  }
}

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

/**
 * The version the build embeds as `__HAGI_CLI_VERSION__`. The server build (hagibuild) builds this repository from
 * source and sets `HAGI_CLI_VERSION` to the server release version, so the bundled CLI reports that version. Without
 * the variable the build uses package.json, as a local or CI build does. A value that is not SemVer fails the build.
 */
export function resolveCliVersion(packageJson: { version: string }, env: NodeJS.ProcessEnv = process.env): string {
  const override = env.HAGI_CLI_VERSION?.trim();
  if (override === undefined || override === '') {
    return packageJson.version;
  }

  if (!SEMVER.test(override)) {
    throw new Error(`HAGI_CLI_VERSION must be a SemVer version such as 0.2.7. Received: ${JSON.stringify(override)}`);
  }

  return override;
}
