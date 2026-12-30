import type { Command } from "commander"
import { formatCommitResultHuman, type ResultLanguage } from "../../formatters/commit"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../../runtime/commandContext"
import { CliCommitIncompleteError, CliUsageError } from "../../runtime/errors"
import { loadStructuredJson } from "../../runtime/inputLoader"
import { executeCommits, reportCreatedCommits, type BranchMode, type CommitRunResult } from "./execute"
import { loadCommitConfig } from "./config"
import { readChangedFiles, resolveRepositoryRoot, runGit } from "./git"
import { inspectFiles, RULE_IDS, splitFindings, type Finding } from "./inspect"
import { addIdentityOptions, resolveIdentity, type IdentityOptions } from "./identity"
import { readCommitInputs, validateCommitInputs, type CommitInput } from "./validate"

type ApplyOptions = IdentityOptions & {
  resultLanguage?: string
  allow?: string[]
  repositoryPath?: string
  commits?: string
  needPush?: boolean
  pullRebase?: boolean
  targetBranchMode?: string
  targetBranchName?: string
  allowPartial?: boolean
  dryRun?: boolean
  json?: boolean
}

function parseBranch(options: ApplyOptions): { mode: BranchMode; name?: string } {
  const mode = normalizeOptionalString(options.targetBranchMode) ?? "current"
  const name = normalizeOptionalString(options.targetBranchName)
  if (mode === "ai-generated-new") {
    throw new CliUsageError(
      "--target-branch-mode ai-generated-new is not available here: the branch name is not generated. Choose a name and use --target-branch-mode new-custom with --target-branch-name.",
    )
  }
  if (mode !== "current" && mode !== "new-custom") {
    throw new CliUsageError("--target-branch-mode must be current or new-custom.")
  }
  if (name && mode !== "new-custom") {
    throw new CliUsageError("--target-branch-name requires --target-branch-mode new-custom.")
  }
  if (mode === "new-custom" && !name) {
    throw new CliUsageError("--target-branch-name is required when --target-branch-mode is new-custom.")
  }
  return { mode, name }
}

function collectOption(value: string, previous: string[]): string[] {
  return [...previous, value]
}

const RESULT_LANGUAGES: ResultLanguage[] = ["en-US", "zh-CN"]

export function readResultLanguage(value: string | undefined): ResultLanguage {
  const language = normalizeOptionalString(value) ?? "en-US"
  if (!RESULT_LANGUAGES.includes(language as ResultLanguage)) {
    throw new CliUsageError(`--result-language must be one of ${RESULT_LANGUAGES.join(", ")}.`)
  }
  return language as ResultLanguage
}

export type CommitStageOptions = IdentityOptions & {
  resultLanguage?: string
  allow?: string[]
  needPush?: boolean
  pullRebase?: boolean
  targetBranchMode?: string
  targetBranchName?: string
  allowPartial?: boolean
  dryRun?: boolean
}

/**
 * The stage `apply` and `auto` share: check the whole plan, ask the backend for the identity, then dry-run or make the
 * commits and print the result block. Nothing changes before the plan is valid and the identity is known.
 */
export async function runCommitStage(
  command: Command,
  dependencies: AppDependencies,
  root: string,
  inputs: CommitInput[],
  options: CommitStageOptions,
  extraInput: Record<string, unknown> = {},
): Promise<void> {
  let extra = extraInput
  const branch = parseBranch(options)
  readResultLanguage(options.resultLanguage)
  const changed = await readChangedFiles(root)
  if (inputs.length === 0 && changed.length > 0) {
    throw new CliUsageError("An empty commit plan only pushes earlier commits, and needs a clean working tree. Put the uncommitted changes in commits.")
  }
  // Every rule is checked before the first Git command that changes anything.
  const config = await loadCommitConfig(root, RULE_IDS)
  const commits = validateCommitInputs(inputs, changed, config)
  if (branch.mode === "new-custom" && (await runGit(root, ["check-ref-format", "--branch", branch.name!])).code !== 0) {
    throw new CliUsageError(`${branch.name} is not a valid branch name.`)
  }

  // What the planned files hold is read before the first commit: a credential or a conflict marker must not get in.
  const planned = new Set(commits.flatMap((commit) => commit.files))
  const findings = await inspectFiles(
    root,
    changed.filter((file) => planned.has(file.path)),
    config,
  )
  const verdict = decideFindings(findings, options.allow ?? [])

  const context = createCommandContext(command, dependencies)
  if (!context.outputJson) {
    for (const finding of verdict.warnings) {
      context.io.stderr(`Warning [${finding.rule}] ${finding.message}\n`)
    }
  }
  extra = { ...extra, findings: { warnings: verdict.warnings, allowed: verdict.allowed } }
  const identity = await resolveIdentity(root, options, context.api)

  if (options.dryRun) {
    const plan = {
      dryRun: true,
      repository: root,
      identity: { name: identity.name, email: identity.email, trailerBlock: identity.trailerBlock },
      commits: commits.map((commit) => ({ header: commit.header, description: commit.description, files: commit.files })),
      findings: { blocking: [], warnings: verdict.warnings, allowed: verdict.allowed },
      uncommitted: changed.map((file) => file.path).filter((filePath) => !commits.some((commit) => commit.files.includes(filePath))),
      ...extra,
    }
    context.io.stdout(
      context.outputJson
        ? formatJson(plan)
        : `${commits.map((commit, index) => `${index + 1}. ${commit.header}\n   - ${commit.description}\n   files: ${commit.files.join(", ")}`).join("\n")}\n\nDry run: nothing was changed.\n`,
    )
    return
  }

  const result: CommitRunResult = await executeCommits(
    {
      root,
      identity,
      commits,
      needPush: options.needPush === true,
      pullRebase: options.pullRebase === true,
      branchMode: branch.mode,
      branchName: branch.name,
    },
    changed.map((file) => file.path),
  )
  // The report is best effort: a failure is a warning on stderr and never changes the result or the exit code.
  for (const warning of await reportCreatedCommits(context.api, root, result.commits)) {
    context.io.stderr(`Warning [commit.report] ${warning}\n`)
  }
  if (result.uncommitted.length > 0 && options.allowPartial !== true && result.status === "created") {
    result.status = "incomplete"
    result.problems.push("Changed files are not in any commit. Add them to the plan, or run again with --allow-partial.")
  }

  context.io.stdout(context.outputJson ? formatJson({ ...result, ...extra }) : formatCommitResultHuman(result, readResultLanguage(options.resultLanguage)))
  if (result.status === "incomplete") {
    throw new CliCommitIncompleteError("Commits Incomplete.", { reported: true })
  }
}

/**
 * Splits the findings of the planned files into what stops the commit, what only warns and what the caller allowed.
 * An allowed id that matches no finding is an error, so a typo cannot pass as consent.
 */
function decideFindings(findings: readonly Finding[], allow: readonly string[]) {
  const known = new Set(findings.filter((finding) => finding.severity === "block").map((finding) => finding.id))
  const unknown = allow.filter((id) => !known.has(id))
  if (unknown.length > 0) {
    throw new CliUsageError(
      `--allow ${unknown.join(", ")} matches no blocking finding of the files in this plan. Run \`hagi commit plan --json\` and copy an id from "findings"; only files that are in the plan are checked.`,
    )
  }
  const verdict = splitFindings(findings, new Set(allow))
  if (verdict.blocking.length > 0) {
    throw new CliUsageError(formatBlockingFindings(verdict.blocking))
  }
  return verdict
}

export function formatBlockingFindings(blocking: readonly Finding[]): string {
  return [
    "These files hold something that should not be committed. Nothing was committed.",
    ...blocking.map((finding) => `  - [${finding.rule}] ${finding.message} (allow id: ${finding.id})`),
    "Read the file, then decide: leave it out of the plan (the run then reports it as uncommitted; add --allow-partial only if that is intended), fix it or add it to .gitignore, or, when it is a false positive such as a test fixture, pass --allow <id> for that finding only.",
  ].join("\n")
}

/** The options both `apply` and `auto` take for the branch, the push and the partial case. */
export function addCommitStageOptions(command: Command): Command {
  return addIdentityOptions(command)
    .option("--repository-path <path>", "Repository to commit in. Defaults to the current directory.")
    .option("--need-push", "Publish the commits to origin after they are created.")
    .option("--pull-rebase", "Run git pull --rebase before the push. Only with --need-push and --target-branch-mode current.")
    .option("--target-branch-mode <mode>", "current (default) or new-custom. new-custom needs --target-branch-name.")
    .option("--target-branch-name <name>", "Branch to create before the first commit. Requires --target-branch-mode new-custom.")
    .option("--allow-partial", "Do not treat changed files that are not in the plan as incomplete. They stay uncommitted and are listed.")
    .option("--result-language <language>", "Language of the result block's headings and labels: en-US (default) or zh-CN. `auto` follows --locale when this is not given.")
    .option(
      "--allow <id>",
      "Commit a file despite one blocking finding, named by the id `plan` printed (<rule>:<path>). Repeatable. Read the file first: never use it for a real secret.",
      collectOption,
      [],
    )
    .option("--dry-run", "Validate the plan and print the commits it would make. Nothing is changed.")
}

export function registerCommitApplyCommand(parent: Command, dependencies: AppDependencies): void {
  addCommitStageOptions(
    addJsonOption(
      parent
        .command("apply")
        .description(
          "Create the commits of a commit plan: validate it, make the branch, commit each group with the Git identity and trailer block (the server's saved profile, or the ones the caller passes), check the new commits, and push when asked. The plan is the caller's grouping and messages; this command does the Git work. Prints the Super Commit result block; exit code 30 when it is `## Commits Incomplete`.",
        ),
    ).requiredOption(
      "--commits <file|->",
      'The commit plan as JSON: { "commits": [{ "files": [...], "type": "feat", "scope": "cli", "subject": "...", "description": "..." }] }. A file, or - for stdin. With --need-push and a clean working tree, { "commits": [] } pushes the earlier commits.',
    ),
  ).action(async function commitApplyAction(this: Command, options: ApplyOptions) {
    parseBranch(options)
    const input = await loadStructuredJson<unknown>(options.commits ?? "")
    const inputs = readCommitInputs(input, options.needPush === true)
    const root = await resolveRepositoryRoot(normalizeOptionalString(options.repositoryPath))
    await runCommitStage(this, dependencies, root, inputs, options)
  })
}
