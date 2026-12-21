import type { Command } from "commander"
import { formatJson } from "../formatters/json"
import { formatGitChangedFilesHuman } from "../formatters/gitChangedFiles"
import { renderKeyValueTable, renderTable } from "../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../runtime/errors"
import { loadStructuredJson } from "../runtime/inputLoader"

function collectValues(value: string, previous: string[] = []): string[] {
  return [...previous, value]
}

function resolveGitTarget(raw: { projectId?: string; repositoryPath?: string }): { projectId?: string; repositoryPath?: string } {
  const projectId = raw.projectId?.trim() || undefined
  const repositoryPath = raw.repositoryPath?.trim() || undefined
  if (!projectId && !repositoryPath) {
    throw new CliUsageError("Specify --project-id <id> or --repository-path <path>.")
  }
  return { projectId, repositoryPath }
}

function emitObjectResult(context: ReturnType<typeof createCommandContext>, payload: Record<string, unknown>, failOnSuccessFalse = false): void {
  if (context.outputJson) {
    context.io.stdout(formatJson(payload))
  } else {
    const rows = Object.entries(payload).map(([key, value]) => [key, typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "-")] as [string, string])
    context.io.stdout(`${renderKeyValueTable(rows)}\n`)
  }
  if (failOnSuccessFalse && payload.success === false) {
    throw new CliOperationFailedError(String(payload.errorMessage ?? payload.message ?? "Git operation failed."))
  }
}

function registerStageCommand(
  git: Command,
  name: "stage" | "unstage",
  description: string,
  actions: {
    single: (context: ReturnType<typeof createCommandContext>, input: { projectId?: string; repositoryPath?: string; filePath: string }) => Promise<Record<string, unknown>>
    all: (context: ReturnType<typeof createCommandContext>, input: { projectId?: string; repositoryPath?: string }) => Promise<Record<string, unknown>>
  },
  dependencies: AppDependencies,
): void {
  addJsonOption(git.command(name).description(description))
    .option("--project-id <id>", "Project id.")
    .option("--repository-path <path>", "Repository path.")
    .option("--file <path>", "Relative file path inside the repository.")
    .option("--all", "Apply to all files in the repository.")
    .action(async function gitStageAction(this: Command, raw: { projectId?: string; repositoryPath?: string; file?: string; all?: boolean }) {
      const target = resolveGitTarget(raw)
      const filePath = raw.file?.trim() || undefined
      if (raw.all !== true && !filePath) {
        throw new CliUsageError(`Specify --file <path> or --all for git ${name}.`)
      }
      if (raw.all === true && filePath) {
        throw new CliUsageError("Pass either --file <path> or --all, not both.")
      }
      const context = createCommandContext(this, dependencies)
      const result = raw.all === true ? await actions.all(context, target) : await actions.single(context, { ...target, filePath: filePath as string })
      emitObjectResult(context, result, true)
    })
}

function registerSyncCommand(
  git: Command,
  name: "push" | "pull" | "rebase",
  description: string,
  actions: {
    single: (context: ReturnType<typeof createCommandContext>, input: { projectId?: string; repositoryPath?: string }) => Promise<Record<string, unknown>>
    batch: (context: ReturnType<typeof createCommandContext>, input: { projectId?: string; repositoryPaths: string[] }) => Promise<Record<string, unknown>>
  },
  dependencies: AppDependencies,
): void {
  addJsonOption(git.command(name).description(description))
    .option("--project-id <id>", "Project id.")
    .option("--repository-path <path>", "Single repository path.")
    .option("--repo <path>", "Repository path for batch operation (repeatable).", collectValues, [])
    .action(async function gitSyncAction(this: Command, raw: { projectId?: string; repositoryPath?: string; repo: string[] }) {
      const projectId = raw.projectId?.trim() || undefined
      const repositoryPath = raw.repositoryPath?.trim() || undefined
      const batchRepos = raw.repo.map((item) => item.trim()).filter((item) => item.length > 0)

      if (batchRepos.length > 0 && repositoryPath) {
        throw new CliUsageError("Pass either --repository-path or repeatable --repo, not both.")
      }
      if (batchRepos.length === 0 && !projectId && !repositoryPath) {
        throw new CliUsageError("Specify --project-id <id>, --repository-path <path>, or repeatable --repo <path>.")
      }

      const context = createCommandContext(this, dependencies)
      if (batchRepos.length > 0) {
        const result = await actions.batch(context, { projectId, repositoryPaths: batchRepos })
        emitObjectResult(context, result)
        return
      }

      const result = await actions.single(context, { projectId, repositoryPath })
      emitObjectResult(context, result, true)
    })
}

export function registerGitCommands(program: Command, dependencies: AppDependencies): void {
  const git = program.command("git").description("Inspect Git status/branches, stage/commit changes, push/pull/rebase, and manage global Git configuration.")

  const config = git.command("config").description("Read or update global Git monitoring, profile, and AI commit settings.")

  addJsonOption(config.command("get").description("Read global Git configuration.")).action(async function gitConfigGetAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const cfg = await context.api.getGitConfig()
    emitObjectResult(context, cfg)
  })

  addJsonOption(config.command("set").description("Update global Git configuration from structured JSON input."))
    .requiredOption("--from <json-or-file>", "JSON object, file path, @file, or '-' for stdin.")
    .action(async function gitConfigSetAction(this: Command, raw: { from: string }) {
      const from = requireOptionValue(raw.from, "--from")
      const body = await loadStructuredJson<Record<string, unknown>>(from)
      const context = createCommandContext(this, dependencies)
      const updated = await context.api.updateGitConfig(body)
      emitObjectResult(context, updated)
    })

  addJsonOption(git.command("status").description("Read Git status for a project or repository path."))
    .option("--project-id <id>", "Project id.")
    .option("--repository-path <path>", "Repository path.")
    .option("--force-refresh", "Force bypassing cached Git status.")
    .action(async function gitStatusAction(this: Command, raw: { projectId?: string; repositoryPath?: string; forceRefresh?: boolean }) {
      const target = resolveGitTarget(raw)
      const context = createCommandContext(this, dependencies)
      const status = await context.api.getGitStatus({ ...target, forceRefresh: raw.forceRefresh === true })
      emitObjectResult(context, status)
    })

  addJsonOption(git.command("changed-files").description("List the changed files of a project's repository, staged and unstaged, with the reason of each. Read-only."))
    .requiredOption("--project-id <id>", "Project id.")
    .option("--repository-path <path>", "Repository path inside the project. Omit for the project's own repository.")
    .action(async function gitChangedFilesAction(this: Command, raw: { projectId: string; repositoryPath?: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      const changed = await context.api.getGitChangedFiles({ projectId, repositoryPath: raw.repositoryPath?.trim() || undefined })
      context.io.stdout(context.outputJson ? formatJson(changed) : formatGitChangedFilesHuman(changed))
      if (changed.outcome !== "GIT_CHANGED_FILES_OUTCOME_OK") {
        const reason = changed.outcome.replace("GIT_CHANGED_FILES_OUTCOME_", "").toLowerCase().replaceAll("_", " ")
        throw new CliOperationFailedError(changed.errorMessage ?? `Reading the changed files failed (${reason}).`)
      }
    })

  addJsonOption(git.command("branch").description("Read Git branch info for a project."))
    .requiredOption("--project-id <id>", "Project id.")
    .action(async function gitBranchAction(this: Command, raw: { projectId: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      const branch = await context.api.getGitBranch(projectId)
      emitObjectResult(context, branch)
    })

  addJsonOption(git.command("remotes").description("List recent changed Git remotes tracked by the backend.")).action(async function gitRemotesAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    const items = (await context.api.getRecentChangedRemotes()) as Array<Record<string, unknown>>

    if (context.outputJson) {
      context.io.stdout(formatJson(items))
      return
    }

    if (items.length === 0) {
      context.io.stdout("No recent changed remotes.\n")
      return
    }

    context.io.stdout(
      `Recent changed remotes (${items.length})\n${renderTable(
        [
          { header: "Remote", value: (item) => String(item.remoteName ?? item.name ?? "-") },
          { header: "URL", value: (item) => String(item.remoteUrl ?? item.url ?? "-") },
          { header: "Branch", value: (item) => String(item.branch ?? "-") },
        ],
        items,
      )}\n`,
    )
  })

  registerStageCommand(
    git,
    "stage",
    "Stage one file or all files in a repository.",
    {
      single: (context, input) => context.api.stageGitFile(input),
      all: (context, input) => context.api.stageAllGitFiles(input),
    },
    dependencies,
  )

  registerStageCommand(
    git,
    "unstage",
    "Unstage one file or all files in a repository.",
    {
      single: (context, input) => context.api.unstageGitFile(input),
      all: (context, input) => context.api.unstageAllGitFiles(input),
    },
    dependencies,
  )

  addJsonOption(git.command("commit").description("Create a Git commit in a project or repository path."))
    .option("--project-id <id>", "Project id.")
    .option("--repository-path <path>", "Repository path.")
    .requiredOption("--message <text>", "Commit message.")
    .option("--skip-ci", "Pass skipCI flag on the commit request.")
    .action(async function gitCommitAction(this: Command, raw: { projectId?: string; repositoryPath?: string; message: string; skipCi?: boolean }) {
      const target = resolveGitTarget(raw)
      const message = requireOptionValue(raw.message, "--message")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.commitGit({ ...target, message, skipCi: raw.skipCi === true })
      emitObjectResult(context, result, true)
    })

  registerSyncCommand(
    git,
    "push",
    "Push one repository or a batch of repositories to remote.",
    {
      single: (context, input) => context.api.pushGit(input),
      batch: (context, input) => context.api.pushGitBatch(input),
    },
    dependencies,
  )

  registerSyncCommand(
    git,
    "pull",
    "Pull one repository or a batch of repositories from remote.",
    {
      single: (context, input) => context.api.pullGit(input),
      batch: (context, input) => context.api.pullGitBatch(input),
    },
    dependencies,
  )

  registerSyncCommand(
    git,
    "rebase",
    "Rebase one repository or a batch of repositories against upstream.",
    {
      single: (context, input) => context.api.rebaseGit(input),
      batch: (context, input) => context.api.rebaseGitBatch(input),
    },
    dependencies,
  )
}
