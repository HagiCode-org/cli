import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { renderKeyValueTable, renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"

function parseDepth(raw: string | undefined): number | undefined {
  if (raw === undefined) {
    return undefined
  }
  if (!/^\d+$/.test(raw.trim())) {
    throw new CliUsageError("--max-depth must be a positive integer.")
  }
  const value = Number(raw.trim())
  if (value < 1 || value > 20) {
    throw new CliUsageError("--max-depth must be between 1 and 20.")
  }
  return value
}

/** Registers project inspection, validation, repository scanning, vault lookup, and OpenSpec commands. */
export function registerProjectExtrasCommands(project: Command, dependencies: AppDependencies): void {
  addJsonOption(project.command("validate-path").description("Validate whether a filesystem path is suitable as a project root."))
    .requiredOption("--path <dir>", "Directory path to validate.")
    .action(async function validatePathAction(this: Command, raw: { path: string }) {
      const path = requireOptionValue(raw.path, "--path")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.validateProjectPath(path)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else {
        context.io.stdout(
          renderKeyValueTable([
            ["path", String(result.path ?? path)],
            ["valid", String(result.valid ?? false)],
            ["isGitRepository", String(result.isGitRepository ?? false)],
            ["message", String(result.message ?? result.errorMessage ?? "-")],
          ]) + "\n",
        )
      }

      if (result.valid === false) {
        throw new CliOperationFailedError(String(result.message ?? result.errorMessage ?? `Invalid project path: ${path}`))
      }
    })

  addJsonOption(project.command("validate-branch").description("Validate whether a branch name is valid for a project repository."))
    .requiredOption("--project-id <id>", "Project id.")
    .requiredOption("--branch <name>", "Branch name to validate.")
    .option("--repository-path <path>", "Optional sub-repository path inside the project.")
    .action(async function validateBranchAction(this: Command, raw: { projectId: string; branch: string; repositoryPath?: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const branchName = requireOptionValue(raw.branch, "--branch")
      const repositoryPath = raw.repositoryPath?.trim() || undefined
      const context = createCommandContext(this, dependencies)
      const result = await context.api.validateProjectBranch(projectId, branchName, repositoryPath)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else {
        context.io.stdout(
          renderKeyValueTable([
            ["projectId", projectId],
            ["branch", branchName],
            ["valid", String(result.valid ?? false)],
            ["existsLocally", String(result.existsLocally ?? false)],
            ["existsOnRemote", String(result.existsOnRemote ?? false)],
            ["message", String(result.message ?? "-")],
          ]) + "\n",
        )
      }

      if (result.valid === false) {
        throw new CliOperationFailedError(String(result.message ?? `Invalid branch '${branchName}'.`))
      }
    })

  addJsonOption(project.command("scan-repos").description("Scan a directory tree on the server for Git repositories."))
    .requiredOption("--root-path <dir>", "Root directory to scan.")
    .option("--max-depth <n>", "Maximum directory traversal depth (1-20, default 3).")
    .option("--include-hidden", "Include hidden directories during scan.")
    .action(async function scanReposAction(this: Command, raw: { rootPath: string; maxDepth?: string; includeHidden?: boolean }) {
      const rootPath = requireOptionValue(raw.rootPath, "--root-path")
      const maxDepth = parseDepth(raw.maxDepth)
      const context = createCommandContext(this, dependencies)
      const repos = (await context.api.scanGitRepositories(rootPath, maxDepth ?? 3, raw.includeHidden !== true)) as Array<Record<string, unknown>>

      if (context.outputJson) {
        context.io.stdout(formatJson(repos))
        return
      }

      if (repos.length === 0) {
        context.io.stdout("No Git repositories found.\n")
        return
      }

      context.io.stdout(
        `Scanned Git repositories (${repos.length})\n${renderTable(
          [
            { header: "Name", value: (item) => String(item.name ?? "-") },
            { header: "Path", value: (item) => String(item.path ?? item.relativePath ?? "-") },
            { header: "Branch", value: (item) => String(item.branch ?? item.currentBranch ?? "-") },
          ],
          repos,
        )}\n`,
      )
    })

  addJsonOption(project.command("vaults").description("List vaults associated with a project."))
    .requiredOption("--project-id <id>", "Project id.")
    .action(async function projectVaultsAction(this: Command, raw: { projectId: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      const items = (await context.api.getProjectVaults(projectId)) as Array<Record<string, unknown>>

      if (context.outputJson) {
        context.io.stdout(formatJson(items))
        return
      }

      if (items.length === 0) {
        context.io.stdout("No vaults linked to this project.\n")
        return
      }

      context.io.stdout(
        `Project vaults (${items.length})\n${renderTable(
          [
            { header: "ID", value: (item) => String(item.id ?? "-") },
            { header: "Name", value: (item) => String(item.name ?? "-") },
            { header: "Description", value: (item) => String(item.description ?? "-") },
          ],
          items,
        )}\n`,
      )
    })

  addJsonOption(project.command("git-watch").description("Read the Git watch status for a project."))
    .requiredOption("--project-id <id>", "Project id.")
    .action(async function projectGitWatchAction(this: Command, raw: { projectId: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      const status = await context.api.getProjectGitWatchStatus(projectId)

      if (context.outputJson) {
        context.io.stdout(formatJson(status))
        return
      }

      context.io.stdout(
        renderKeyValueTable(Object.entries(status).map(([key, value]) => [key, typeof value === "object" ? JSON.stringify(value) : String(value ?? "-")])) +
          "\n",
      )
    })

  addJsonOption(project.command("openspec").description("List OpenSpec changes in a project by id or filesystem path."))
    .option("--project-id <id>", "Project id.")
    .option("--project-path <dir>", "Project filesystem path.")
    .action(async function projectOpenSpecAction(this: Command, raw: { projectId?: string; projectPath?: string }) {
      const projectId = raw.projectId?.trim() || undefined
      const projectPath = raw.projectPath?.trim() || undefined
      if (!projectId && !projectPath) {
        throw new CliUsageError("Specify --project-id <id> or --project-path <dir>.")
      }
      const context = createCommandContext(this, dependencies)
      const result = await context.api.listOpenSpecChanges({ projectId, projectPath })

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
        return
      }

      const changes = Array.isArray(result.changes) ? (result.changes as Array<Record<string, unknown>>) : []
      if (changes.length === 0) {
        context.io.stdout("No OpenSpec changes found.\n")
        return
      }

      context.io.stdout(
        `OpenSpec changes (${changes.length})\n${renderTable(
          [
            { header: "Name", value: (item) => String(item.name ?? item.id ?? "-") },
            { header: "Title", value: (item) => String(item.title ?? "-") },
            { header: "Status", value: (item) => String(item.status ?? "-") },
          ],
          changes,
        )}\n`,
      )
    })

  addJsonOption(project.command("create-demo").description("Create the built-in demo project on the backend.")).action(
    async function projectCreateDemoAction(this: Command) {
      const context = createCommandContext(this, dependencies)
      const demo = await context.api.createDemoProject()
      if (context.outputJson) {
        context.io.stdout(formatJson(demo))
        return
      }
      context.io.stdout(
        renderKeyValueTable(Object.entries(demo).map(([k, v]) => [k, typeof v === "object" && v !== null ? JSON.stringify(v) : String(v ?? "-")])) +
          "\n",
      )
    },
  )
}
