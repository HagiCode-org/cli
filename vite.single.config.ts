import { readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { assertNodeContract, NODE_BUILTINS, preserveCliShebang, resolveCliVersion } from './buildTools/vite-cli-shared';
import { sagaEmbedPlugin } from './buildTools/vite-saga-embed';
import { CLI_NODE_TARGET } from './src/runtime/node-version';

// Single-file build: one CommonJS `hagi` file in dist-single/, with every dependency bundled and no code splitting.
// The regular build (vite.config.ts) and dist/ are not touched by this config.
const packageJson = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as { version: string; engines?: { node?: string } };
assertNodeContract(packageJson);

export default defineConfig({
  define: {
    __HAGI_CLI_VERSION__: JSON.stringify(resolveCliVersion(packageJson)),
  },
  plugins: [sagaEmbedPlugin(path.resolve(__dirname, 'resources/saga'))],
  build: {
    lib: {
      entry: {
        cli: path.resolve(__dirname, 'src/cli.ts'),
      },
      formats: ['cjs'],
      fileName: () => 'hagi',
    },
    minify: 'esbuild',
    outDir: 'dist-single',
    emptyOutDir: true,
    reportCompressedSize: false,
    sourcemap: false,
    target: CLI_NODE_TARGET,
    rollupOptions: {
      external: source => NODE_BUILTINS.has(source),
      output: {
        codeSplitting: false,
        exports: 'named',
      },
      plugins: [preserveCliShebang()],
    },
  },
});
