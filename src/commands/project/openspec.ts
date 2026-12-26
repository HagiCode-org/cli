import type { Command } from "commander"
import {
  formatOpenSpecChangeFilesHuman,
  formatOpenSpecChangesHuman,
  formatOpenSpecDocumentHuman,
  formatOpenSpecSourcesHuman,
  formatOpenSpecSpecsHuman,
} from "../../formatters/openspecHistory"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliNotFoundError, CliUsageError } from "../../runtime/errors"
import type { HagiApi, OpenSpecChangeStatus, OpenSpecDocumentScopeName } from "../../runtime/hagiApi"

const STATUSES: readonly OpenSpecChangeStatus[] = ["all", "active", "archived"]
const SCOPES: readonly OpenSpecDocumentScopeName[] = ["active-change", "archived-change", "main-spec"]
const MAX_PAGE_SIZE = 200

type SourceOptions = { id: string; source?: string }

/**
 * Picks the OpenSpec source of a project. `--source` takes the source id or its display name; without it a project with exactly
 * one source needs no flag, and a project with several is refused with the choices.
 */
export async function resolveOpenSpecSourceId(api: HagiApi, projectId: string, source: string | undefined): Promise<string> {
  const sources = await api.getOpenSpecOverview(projectId)
  if (sources.length === 0) {
    throw new CliNotFoundError("This project has no OpenSpec source.")
  }

  const wanted = normalizeOptionalString(source)
  if (wanted === undefined) {
    if (sources.length === 1) {
      return sources[0].sourceId
    }
    const choices = sources.map((item) => `  - ${item.displayName}  ${item.sourceId}`).join("\n")
    throw new CliUsageError(`This project has ${sources.length} OpenSpec sources. Pass --source with one of them:\n${choices}`)
  }

  const exact = sources.find((item) => item.sourceId === wanted)
  if (exact) {
    return exact.sourceId
  }
  const byName = sources.filter((item) => item.displayName.toLowerCase() === wanted.toLowerCase())
  if (byName.length === 1) {
    return byName[0].sourceId
  }
  throw new CliNotFoundError(`No OpenSpec source matches "${wanted}". Run \`hagi project openspec-history overview --id ${projectId}\` to see the sources.`)
}

function withSourceOptions(command: Command): Command {
  return command
    .requiredOption("--id <id>", "Project id.")
    .option("--source <id-or-name>", "OpenSpec source id or display name. Needed only when the project has more than one source.")
}

export function registerProjectOpenSpecHistoryCommand(parent: Command, dependencies: AppDependencies): void {
  const openspec = parent
    .command("openspec-history")
    .description("Read the OpenSpec history of a project: its sources, active and archived changes, main specs and their Markdown documents. Read-only.")

  addJsonOption(openspec.command("overview").description("List the OpenSpec sources of a project with their change and spec counts.").requiredOption("--id <id>", "Project id.")).action(
    async function openspecOverviewAction(this: Command, options: { id: string }) {
      const projectId = requireOptionValue(options.id, "--id")
      const context = createCommandContext(this, dependencies)
      const sources = await context.api.getOpenSpecOverview(projectId)
      context.io.stdout(context.outputJson ? formatJson({ sources }) : formatOpenSpecSourcesHuman(sources))
    },
  )

  addJsonOption(
    withSourceOptions(openspec.command("changes").description("List the active and archived changes of one OpenSpec source."))
      .option("--status <status>", `Which changes to list: ${STATUSES.join(", ")} (default all).`)
      .option("--query <text>", "Case-insensitive text matched against the change name and title.")
      .option("--page-size <n>", `Changes per page (1 to ${MAX_PAGE_SIZE}, default 50).`)
      .option("--page-token <token>", "Page token from a previous response."),
  ).action(async function openspecChangesAction(
    this: Command,
    options: SourceOptions & { status?: string; query?: string; pageSize?: string; pageToken?: string },
  ) {
    const projectId = requireOptionValue(options.id, "--id")
    const status = normalizeOptionalString(options.status)
    if (status !== undefined && !(STATUSES as readonly string[]).includes(status)) {
      throw new CliUsageError(`--status must be one of ${STATUSES.join(", ")}.`)
    }
    let pageSize: number | undefined
    const rawPageSize = normalizeOptionalString(options.pageSize)
    if (rawPageSize !== undefined) {
      pageSize = Number(rawPageSize)
      if (!/^\d+$/.test(rawPageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
        throw new CliUsageError(`--page-size must be a whole number from 1 to ${MAX_PAGE_SIZE}.`)
      }
    }

    const context = createCommandContext(this, dependencies)
    const sourceId = await resolveOpenSpecSourceId(context.api, projectId, options.source)
    const query = normalizeOptionalString(options.query)
    const pageToken = normalizeOptionalString(options.pageToken)
    const history = await context.api.listOpenSpecChangeHistory({
      projectId,
      sourceId,
      status: (status as OpenSpecChangeStatus | undefined) ?? "all",
      ...(query !== undefined ? { query } : {}),
      ...(pageSize !== undefined ? { pageSize } : {}),
      ...(pageToken !== undefined ? { pageToken } : {}),
    })
    context.io.stdout(context.outputJson ? formatJson(history) : formatOpenSpecChangesHuman(history))
  })

  addJsonOption(
    withSourceOptions(openspec.command("change-files").description("List the files of one change folder, with its artifacts and task progress."))
      .requiredOption("--change <name>", "Change name.")
      .option("--archived", "The change is archived.")
      .option("--folder <name>", "Exact folder name from `changes`; takes precedence over --change (needed for an archived change)."),
  ).action(async function openspecChangeFilesAction(this: Command, options: SourceOptions & { change: string; archived?: boolean; folder?: string }) {
    const projectId = requireOptionValue(options.id, "--id")
    const changeName = requireOptionValue(options.change, "--change")
    const context = createCommandContext(this, dependencies)
    const sourceId = await resolveOpenSpecSourceId(context.api, projectId, options.source)
    const folderName = normalizeOptionalString(options.folder)
    const change = await context.api.getOpenSpecChangeFiles({
      projectId,
      sourceId,
      changeName,
      isArchived: options.archived === true,
      ...(folderName !== undefined ? { folderName } : {}),
    })
    context.io.stdout(context.outputJson ? formatJson(change) : formatOpenSpecChangeFilesHuman(change))
  })

  addJsonOption(withSourceOptions(openspec.command("specs").description("List the main specs (capabilities) of one OpenSpec source."))).action(
    async function openspecSpecsAction(this: Command, options: SourceOptions) {
      const projectId = requireOptionValue(options.id, "--id")
      const context = createCommandContext(this, dependencies)
      const sourceId = await resolveOpenSpecSourceId(context.api, projectId, options.source)
      const specs = await context.api.listOpenSpecSpecs(projectId, sourceId)
      context.io.stdout(context.outputJson ? formatJson({ specs }) : formatOpenSpecSpecsHuman(specs))
    },
  )

  addJsonOption(
    withSourceOptions(openspec.command("doc").description("Read one OpenSpec Markdown document. Prints the text; a missing file exits with 24."))
      .requiredOption("--scope <scope>", `Where the document lives: ${SCOPES.join(", ")}.`)
      .requiredOption("--name <name>", "Change name for a change scope, capability name for main-spec.")
      .option("--path <relative-path>", "Path inside the change folder, for example design.md or specs/foo/spec.md. Required for a change scope; main-spec always reads spec.md.")
      .option("--folder <name>", "Exact change folder name; takes precedence over --name for a change scope."),
  ).action(async function openspecDocAction(this: Command, options: SourceOptions & { scope: string; name: string; path?: string; folder?: string }) {
    const projectId = requireOptionValue(options.id, "--id")
    const scope = requireOptionValue(options.scope, "--scope")
    if (!(SCOPES as readonly string[]).includes(scope)) {
      throw new CliUsageError(`--scope must be one of ${SCOPES.join(", ")}.`)
    }
    const name = requireOptionValue(options.name, "--name")
    const relativePath = normalizeOptionalString(options.path)
    if (scope !== "main-spec" && relativePath === undefined) {
      throw new CliUsageError("--path is required for a change scope, for example --path design.md.")
    }

    const context = createCommandContext(this, dependencies)
    const sourceId = await resolveOpenSpecSourceId(context.api, projectId, options.source)
    const folderName = normalizeOptionalString(options.folder)
    const document = await context.api.getOpenSpecDocument({
      projectId,
      sourceId,
      scope: scope as OpenSpecDocumentScopeName,
      name,
      ...(relativePath !== undefined ? { relativePath } : {}),
      ...(folderName !== undefined ? { folderName } : {}),
    })

    if (context.outputJson) {
      context.io.stdout(formatJson(document))
      return
    }
    if (!document.exists) {
      throw new CliNotFoundError(`The document ${document.relativePath || relativePath || "spec.md"} does not exist.`)
    }
    context.io.stdout(formatOpenSpecDocumentHuman(document))
  })
}
