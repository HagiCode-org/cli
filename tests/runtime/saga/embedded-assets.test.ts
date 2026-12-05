import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadSagaAssets } from '../../../src/runtime/saga/assets';
import { readSagaResourceMap, SAGA_EMBED_CONSTANT } from '../../../buildTools/vite-saga-embed';

const packageRoot = fileURLToPath(new URL('../../../', import.meta.url));
const bundledResources = path.join(packageRoot, 'resources', 'saga');
const globals = globalThis as unknown as Record<string, unknown>;

describe('Saga assets: embedded copy first, disk second', () => {
  let temporaryRoot: string;

  beforeEach(() => {
    temporaryRoot = mkdtempSync(path.join(os.tmpdir(), 'hagi-embedded-saga-'));
    delete globals[SAGA_EMBED_CONSTANT];
  });

  afterEach(() => {
    delete globals[SAGA_EMBED_CONSTANT];
    rmSync(temporaryRoot, { recursive: true, force: true });
  });

  /** A module location with no resources/saga above it, as in an empty directory beside the single file. */
  function moduleWithoutResources(): string {
    const directory = path.join(temporaryRoot, 'empty', 'deep');
    mkdirSync(directory, { recursive: true });
    return pathToFileURL(path.join(directory, 'hagi')).href;
  }

  it('reads the embedded copy with no resources directory on disk, and matches the disk bytes exactly', () => {
    globals[SAGA_EMBED_CONSTANT] = readSagaResourceMap(bundledResources);

    const embedded = loadSagaAssets(moduleWithoutResources());
    globals[SAGA_EMBED_CONSTANT] = undefined;
    const fromDisk = loadSagaAssets(pathToFileURL(path.join(packageRoot, 'dist', 'cli.js')).href);

    expect(embedded.methods.size).toBe(6);
    expect([...embedded.install.keys()]).toEqual(['.gitignore']);
    for (const [name, bytes] of fromDisk.methods) {
      expect(embedded.methods.get(name)?.equals(bytes)).toBe(true);
    }
    expect(embedded.install.get('.gitignore')?.equals(fromDisk.install.get('.gitignore') ?? Buffer.alloc(0))).toBe(true);
  });

  it('prefers the embedded copy over a resources directory on disk', () => {
    // A disk copy with a different goal prompt sits beside the module. The embedded goal prompt must win.
    const app = path.join(temporaryRoot, 'app');
    const diskResources = path.join(app, 'resources', 'saga');
    cpSync(bundledResources, diskResources, { recursive: true });
    writeFileSync(path.join(diskResources, 'prompts', 'goal.md'), 'disk copy, not the embedded one');

    globals[SAGA_EMBED_CONSTANT] = readSagaResourceMap(bundledResources);
    const assets = loadSagaAssets(pathToFileURL(path.join(app, 'hagi')).href);

    expect(assets.directory).not.toBe(diskResources);
    expect(assets.methods.get('goal')?.equals(readFileSync(path.join(bundledResources, 'prompts', 'goal.md')))).toBe(true);
  });

  it('fails with an explicit message when the embedded copy lacks a file, and never returns bytes for it', () => {
    const embeddedMap = { ...readSagaResourceMap(bundledResources) };
    delete embeddedMap['prompts/run.md'];
    globals[SAGA_EMBED_CONSTANT] = embeddedMap;

    expect(() => loadSagaAssets(moduleWithoutResources())).toThrow(/Saga asset prompts\/run\.md: it is not part of this build/);
  });

  it('falls back to resources/saga on disk when no embedded copy exists', () => {
    const app = path.join(temporaryRoot, 'app');
    cpSync(bundledResources, path.join(app, 'resources', 'saga'), { recursive: true });

    const assets = loadSagaAssets(pathToFileURL(path.join(app, 'dist', 'cli.js')).href);

    expect(assets.directory).toBe(path.join(app, 'resources', 'saga'));
    expect(assets.methods.size).toBe(6);
  });

  it('keeps the existing error when neither the embedded copy nor resources/saga exists', () => {
    expect(() => loadSagaAssets(moduleWithoutResources())).toThrow(/Unable to locate package resources\/saga/);
  });

  it('treats an undefined embedded constant as absent', () => {
    globals[SAGA_EMBED_CONSTANT] = undefined;
    expect(() => loadSagaAssets(moduleWithoutResources())).toThrow(/Unable to locate package resources\/saga/);
  });
});
