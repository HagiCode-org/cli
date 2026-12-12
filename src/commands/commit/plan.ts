import type { Command } from "commander"
import { formatSnapshotHuman } from "../../formatters/commit"
import { addJsonOption, normalizeOptionalString, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { resolveRepositoryRoot } from "./git"
import { readRepositorySnapshot } from "./snapshot"

type PlanOptions = { repositoryPath?: string; maxDiffBytes?: string; json?: boolean }

export const DEFAULT_DIFF_BYTES = 24000

export function registerCommitPlanCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    parent
      .command("plan")
      .description(
        "Read the uncommitted changes of a repository for grouping and message writing. Local only: no backend call, nothing is changed. With --json, one compact document: files with stats and budgeted diffs, suggested groups, recent commit subjects and style, branch and upstream, findings (what the changes hold that should probably not be committed) and the repository settings of .hagicode/git.yaml.",
      ),
  )
    .option("--repository-path <path>", "Repository to read. Defaults to the current directory.")
    .option("--max-diff-bytes <n>", `Total size of the diff text in the output (default ${DEFAULT_DIFF_BYTES}). Lock files, generated files, assets and binaries never carry a diff.`)
    .action(async function commitPlanAction(this: Command, options: PlanOptions) {
      const limitText = normalizeOptionalString(options.maxDiffBytes)
      const limit = limitText === undefined ? DEFAULT_DIFF_BYTES : Number(limitText)
      if (!Number.isInteger(limit) || limit < 0) {
        throw new CliUsageError("--max-diff-bytes must be a whole number of bytes, zero or more.")
      }
      const root = await resolveRepositoryRoot(normalizeOptionalString(options.repositoryPath))
      const snapshot = await readRepositorySnapshot(root, limit)
      const json = this.optsWithGlobals<{ json?: boolean }>().json === true
      dependencies.io.stdout(json ? `${JSON.stringify(snapshot)}\n` : formatSnapshotHuman(snapshot))
    })
}
