# HagiCode CLI - Agent Configuration

## Root Configuration

Inherits all behavior from `/AGENTS.md` at the monorepo root. Local rules extend or override the root file for this repository.

## Project Context

`@hagicode/cli` provides the published `hagi` command for project, proposal, vault, chat, HagiTask, and skills management against a HagiCode backend over gRPC-Web (`<base-url>/grpc`). Also carries the canonical embedded Hagi skill under `skills/`.

## Working Directory

Run commands from `repos/cli/`.

## Key Commands

```bash
pnpm install
pnpm run build
pnpm test
pnpm run typecheck
pnpm run pack:check
pnpm run verify:single   # build + single-file check (run in CI)
pnpm run check:registry  # fails on non-registry.npmjs.org tarballs (run in CI)
pnpm run generate:grpc   # regenerate src/generated/grpc (Connect-ES stubs) from ../hagicode-core/protos (or HAGICODE_PROTO_DIR) with the local buf
pnpm run generate:grpc:check   # fail when src/generated/grpc differs from a fresh generation
pnpm run dev <args>  # run the CLI from source via vpx (Vite+) on src/cli.ts; dev-bin/hagi uses tsx
```

Requires Node.js 24+.

## Release & Publishing

- Nothing is published to npm from this repository: `npm-publish.yml` (dev builds and `latest`) was removed.
- This repository no longer drafts or publishes its own releases (`release-draft-action.yml` and `release-publish-scheduled.yml` were removed). The CLI version is the server version: `hagibuild` (`../hagibuild`, `pybuild/hagi_cli.py`) builds the single-file `hagi` from this checkout with `pnpm run build:single`, sets `HAGI_CLI_VERSION` to the server release version (read by `resolveCliVersion` in `buildTools/vite-cli-shared.ts`), bundles it into the server package, and tags this repository `v<version>` through `versionTagSync`. `package.json` `version` is only the local and CI fallback.
- `.github/workflows/ci.yml` runs build, typecheck, test, `pack:check` and the single-file verification on every pull request and push to `main`; keep it green.
- `.gitea/workflows/sync-main.yml` fast-forwards GitHub's `main` to `main` on the NAS (on push and every 30 minutes).

## Key Paths

- `dev-bin/hagi`, `dev-bin/hagi.cmd`: source launchers (tsx on `src/cli.ts`). A server run from source (Local 0) finds them through `BundledHagiLocator` in `repos/hagicode-core` and reports `HAGI_CLI_PATH`; they are not in the npm package and not bundled into a server package.
- `src/`: CLI source (bin entry: `dist/cli.js`)
- `src/commands/`: one command family per file/dir, all registered in `src/main.ts` (activity, adjutant, agent, backlog, cadence, chat, commit, config, git, hagitask, hero, loop, magpie, monospecs, project, projectFile, prompts, proposal, quota, saga, session, skills, system, usage, vault)
- `src/formatters/`: human table and deterministic `--json` output
- `src/runtime/`: API runtime, `HagiApi` facade (`hagiApi.ts`, one gRPC call per method), `grpc/` transport and proto-to-DTO mapper, error mapping (`ConnectError` to exit codes)
- `src/generated/grpc/`: generated gRPC stubs (`buf generate`), committed; regenerate instead of hand-editing
- `src/generated/api/models/`: DTO types only, committed and now maintained by hand. They were once generated from the backend's OpenAPI document; that generator was removed because the document now lists only the retained REST routes, so regenerating would delete the types of every removed route. There is no REST client or runtime. Edit or add a type by hand when a proto DTO changes
- `tests/`: Vitest suites (commands, formatters, runtime, release, docs)
- `resources/saga/`: Saga method prompts, their manifest and the ignore-rule template; shipped in the package and embedded into the single file (`buildTools/vite-saga-embed.ts`)
- `buildTools/`: gRPC generation and Vite build helpers; `scripts/`: package, single-file and registry checks
- `skills/`: canonical embedded Hagi skill for AI-oriented guidance. A commit, merge/pull or rebase that changes `skills/hagi/` triggers the `.githooks/` hooks (`post-commit`, `post-merge`, `post-rewrite`), which sync it into `../built-in-skills` (see `skills/README.md`); run `pnpm run hooks:install` once per clone
- `dist/`: published build output

## Agent Guidelines

- Treat this as a published npm package; avoid breaking changes to the `hagi` CLI contract without version bumps.
- For AI-oriented usage guidance, consult `skills/` content.
- Keep CLI commands aligned with the HagiCode backend API contract. All backend calls go through gRPC (`protos/` in `repos/hagicode-core`); a new operation needs its RPC in the facade, not a REST call.
- If changing command signatures or output formats, update corresponding tests.
- Operation commands need a backend base URL (`--base-url`, `HAGI_API_BASE_URL`, or the local config file); there is no default.
- When adding a command family, also update `README.md` and the embedded skill under `skills/hagi/`.

## References

- `README.md`
- `skills/`

## Package management

- The repository uses pnpm, pinned in `package.json` `packageManager`. Run `corepack enable` once, then `pnpm install`. `pnpm-lock.yaml` is the only lockfile; do not commit `package-lock.json`.
- Settings live in `pnpm-workspace.yaml`. `allowBuilds` lists the dependencies whose install scripts may run (reviewed individually, `false` means reviewed and denied); review any new dependency that has an install script and add it there.
- A local registry mirror belongs in `~/.npmrc` only. Never commit a `registry=` line or a mirror URL; `pnpm run check:registry` (also run in CI) fails on any non-`registry.npmjs.org` `tarball` in the lockfile and on mirror hosts in tracked files.
- Undeclared imports fail under pnpm's strict layout: declare the package instead of hoisting it.
