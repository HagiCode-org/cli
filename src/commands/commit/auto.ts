import type { Command } from "commander"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"
import { addCommitStageOptions, formatBlockingFindings, runCommitStage } from "./apply"
import type { IdentityOptions } from "./identity"
import { DEFAULT_DIFF_BYTES } from "./plan"
import { resolveRepositoryRoot } from "./git"
import { readRepositorySnapshot } from "./snapshot"
import { readCommitInputs } from "./validate"

type AutoOptions = IdentityOptions & {
  resultLanguage?: string
  allow?: string[]
  repositoryPath?: string
  maxDiffBytes?: string
  locale?: string
  needPush?: boolean
  pullRebase?: boolean
  targetBranchMode?: string
  targetBranchName?: string
  allowPartial?: boolean
  dryRun?: boolean
}

const LOCALES = ["en-US", "zh-CN"]

export function registerCommitAutoCommand(parent: Command, dependencies: AppDependencies): void {
  addCommitStageOptions(
    addJsonOption(
      parent
        .command("auto")
        .description(
          "Commit the uncommitted changes with no agent in the loop: read the snapshot (as `plan` does), let the backend write the grouping and the messages in one AI call, then run the same checks and Git work as `apply`. Needs a backend with the commit-plan call. Prints the Super Commit result block; exit code 30 when it is `## Commits Incomplete`.",
        ),
    )
      .option("--locale <locale>", "Language of the subjects and descriptions: en-US or zh-CN. Default: the language of the recent commits.")
      .option("--max-diff-bytes <n>", `Total size of the diff text sent to the model (default ${DEFAULT_DIFF_BYTES}).`),
  ).action(async function commitAutoAction(this: Command, options: AutoOptions) {
    const locale = normalizeOptionalString(options.locale)
    if (locale && !LOCALES.includes(locale)) {
      throw new CliUsageError(`--locale must be one of ${LOCALES.join(", ")}.`)
    }
    const limitText = normalizeOptionalString(options.maxDiffBytes)
    const limit = limitText === undefined ? DEFAULT_DIFF_BYTES : Number(limitText)
    if (!Number.isInteger(limit) || limit < 0) {
      throw new CliUsageError("--max-diff-bytes must be a whole number of bytes, zero or more.")
    }

    const root = await resolveRepositoryRoot(normalizeOptionalString(options.repositoryPath))
    const snapshot = await readRepositorySnapshot(root, limit)
    if (snapshot.files.length === 0 && options.needPush === true) {
      await runCommitStage(this, dependencies, root, [], { ...options, resultLanguage: options.resultLanguage ?? locale })
      return
    }
    if (snapshot.files.length === 0) {
      throw new CliOperationFailedError("There is nothing to commit: the working tree is clean.")
    }

    // A model cannot judge a credential, so stop before the call when a blocking finding is not allowed.
    const allowed = new Set(options.allow ?? [])
    const blocking = snapshot.findings.filter((finding) => finding.severity === "block" && !allowed.has(finding.id))
    if (blocking.length > 0) {
      throw new CliOperationFailedError(`${formatBlockingFindings(blocking)}\nNo plan was generated and nothing was committed.`)
    }

    const context = createCommandContext(this, dependencies)
    const generated = await context.api.generateCommitPlan(JSON.stringify(snapshot), locale)

    let inputs
    try {
      inputs = readCommitInputs(JSON.parse(generated.commitsJson))
    } catch (error) {
      throw new CliOperationFailedError(
        `The generated commit plan could not be read: ${error instanceof Error ? error.message : String(error)}. Write the plan yourself with \`hagi commit plan\` and \`hagi commit apply\`.`,
      )
    }

    const generation = { generation: { inputTokens: generated.inputTokens, outputTokens: generated.outputTokens } }
    if (!context.outputJson) {
      context.io.stderr(`Commit plan generated: ${generated.inputTokens} input and ${generated.outputTokens} output tokens.\n`)
    }
    try {
      await runCommitStage(this, dependencies, root, inputs, { ...options, resultLanguage: options.resultLanguage ?? locale }, generation)
    } catch (error) {
      if (error instanceof CliUsageError && error.message.startsWith("The commit plan is not valid")) {
        throw new CliUsageError(`The generated ${error.message.slice(4)}\nNothing was committed. Run again, or write the plan yourself with \`hagi commit plan\` and \`hagi commit apply\`.`)
      }
      throw error
    }
  })
}
