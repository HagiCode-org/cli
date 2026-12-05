import { readFileSync } from "node:fs"
import path from "node:path"
import { defineConfig } from "vite-plus"
import { assertNodeContract, NODE_BUILTINS, preserveCliShebang, resolveCliVersion } from "./buildTools/vite-cli-shared"
import { CLI_NODE_TARGET } from "./src/runtime/node-version"

const packageJson = JSON.parse(readFileSync(path.resolve(__dirname, "package.json"), "utf8")) as {
  version: string
  engines?: { node?: string }
}
assertNodeContract(packageJson)

export default defineConfig({
  fmt: { semi: false, printWidth: 200, ignorePatterns: ["**/*.md", "**/*.json", "**/*.toml", "**/*.yaml", "**/*.yml", "pnpm-lock.yaml"] },
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    // tsc (the typecheck script) owns type checking; the bundled checker disagrees with it.
    options: { typeAware: true },
  },
  define: {
    __HAGI_CLI_VERSION__: JSON.stringify(resolveCliVersion(packageJson)),
  },
  build: {
    lib: {
      entry: {
        cli: path.resolve(__dirname, "src/cli.ts"),
        main: path.resolve(__dirname, "src/main.ts"),
      },
      formats: ["cjs"],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    minify: "esbuild",
    outDir: "dist",
    reportCompressedSize: false,
    sourcemap: false,
    target: CLI_NODE_TARGET,
    rollupOptions: {
      external: (source) => NODE_BUILTINS.has(source),
      output: {
        chunkFileNames: "chunks/[name]-[hash].js",
        entryFileNames: "[name].js",
        exports: "named",
      },
      plugins: [preserveCliShebang()],
    },
  },
})
