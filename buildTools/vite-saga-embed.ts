import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/**
 * Name of the build-time constant that carries the embedded Saga resources. `src/runtime/saga/assets.ts` reads it with a
 * `typeof` check, so the constant is undefined in every build that does not use this plugin (the regular build and tests).
 */
export const SAGA_EMBED_CONSTANT = '__HAGI_SAGA_EMBEDDED__';

/**
 * Reads every file under `resources/saga` into a map from its relative path (always `/`-separated) to its bytes in base64,
 * so binary and text files round-trip exactly. Entries are sorted, so the output does not depend on directory order.
 */
export function readSagaResourceMap(resourcesDirectory: string): Record<string, string> {
  const resources: Record<string, string> = {};

  const walk = (directory: string, prefix: string): void => {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).sort((left, right) => (left.name < right.name ? -1 : 1));
    for (const entry of entries) {
      const relativePath = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(absolutePath, relativePath);
      } else if (entry.isFile()) {
        resources[relativePath] = fs.readFileSync(absolutePath).toString('base64');
      } else {
        throw new Error(`Unsupported entry in resources/saga, only regular files and directories can be embedded: ${relativePath}`);
      }
    }
  };

  walk(resourcesDirectory, '');
  return resources;
}

/**
 * Saga-embed build plugin for the single-file build. It defines the content of `resources/saga` at build time, so the
 * single file loads its Saga assets without a `resources` directory beside it. Only the single-file config uses it.
 */
export function sagaEmbedPlugin(resourcesDirectory: string): Plugin {
  return {
    name: 'hagi-saga-embed',
    config() {
      return {
        define: {
          [SAGA_EMBED_CONSTANT]: JSON.stringify(readSagaResourceMap(resourcesDirectory)),
        },
      };
    },
  };
}
