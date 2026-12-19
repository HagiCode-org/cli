import type { Command } from "commander"
import path from "node:path"
import { formatJson } from "../formatters/json"
import { addJsonOption, type AppDependencies } from "../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../runtime/errors"
import { readRepositoryActivity } from "../runtime/manifest/activity"
import {
  addRepository,
  findMonoSpecsRoot,
  initMonoSpecsDocument,
  loadMonoSpecs,
  MONOSPECS_RELATIVE_PATH,
  normalizeRepositoryPath,
  removeRepository,
  reorderRepositories,
  repositoryNameFromUrl,
  requireCommittedUrl,
  requireVisibility,
  setConfig,
  setRepository,
  summarizeMonoSpecs,
  WORKFLOW_FORMS,
  assertValid,
  type GithubMetadataInput,
  type MonoSpecsSummary,
  type SetRepositoryInput,
} from "../runtime/manifest/monospecs"
import { writeYamlFile, type YamlFile } from "../runtime/manifest/yamlFile"
import { addRootOption, addWriteOptions, finishWithFindings, manifestContext, printFindings, resolveRootOption, type ManifestCommandContext } from "./manifest/shared"

const ROOT_HELP = "Project root that holds .hagicode/monospecs.yaml. Default: the nearest parent of the current directory that has one."

function collect(value: string, previous: string[]): string[] {
  return [...previous, value]
}

function resolveRoot(root: string | undefined): string {
  return root === undefined ? findMonoSpecsRoot(process.cwd()) : resolveRootOption(root)
}

type GithubOptions = { githubVisibility?: string; githubDescription?: string; githubHomepage?: string; githubTopic: string[] }

function addGithubOptions(command: Command): Command {
  return command
    .option("--github-visibility <public|private>", "metadata.github.visibility; metadata.github.public follows it.")
    .option("--github-description <text>", "metadata.github.description.")
    .option("--github-homepage <url>", "metadata.github.homepage.")
    .option("--github-topic <topic>", "metadata.github.topics; replaces the list. Repeatable.", collect, [])
}

function githubFrom(options: GithubOptions): GithubMetadataInput | undefined {
  const github: GithubMetadataInput = {
    visibility: options.githubVisibility === undefined ? undefined : requireVisibility(options.githubVisibility),
    description: options.githubDescription,
    homepage: options.githubHomepage,
    topics: options.githubTopic.length > 0 ? options.githubTopic : undefined,
  }
  return Object.values(github).every((value) => value === undefined) ? undefined : github
}

function parseBoolean(value: string, flag: string): boolean {
  if (value !== "true" && value !== "false") {
    throw new CliUsageError(`${flag} must be true or false.`)
  }
  return value === "true"
}

export function formatMonoSpecsHuman(summary: MonoSpecsSummary): string {
  const lines = [`MonoSpecs: ${summary.file}${summary.exists ? "" : " (missing)"}`]
  if (summary.exists) {
    lines.push(`version ${summary.version ?? "-"}, commit_when_archive ${summary.commitWhenArchive ?? false}, ${summary.repositories.length} repositories`)
    for (const repository of summary.repositories) {
      const flags = [repository.workflow ? `workflow=${repository.workflow}` : undefined, repository.collapseToMore ? "collapsed" : undefined, repository.optional ? "optional" : undefined].filter(Boolean)
      lines.push(`  ${repository.path}  ${repository.displayName ?? ""}${flags.length > 0 ? `  [${flags.join(", ")}]` : ""}`)
      lines.push(`    ${repository.url}${repository.effectiveUrl !== repository.url ? `  (clones from ${repository.effectiveUrl})` : ""}`)
    }
  }
  return `${lines.join("\n")}\n${printFindings(summary.findings)}`
}

/** Loads the file, applies the change, validates the result, and writes only when it is valid. */
function mutate(command: Command, dependencies: AppDependencies, rootOption: string | undefined, change: (file: YamlFile, root: string) => string): void {
  const context = manifestContext(command, dependencies)
  const root = resolveRoot(rootOption)
  const file = loadMonoSpecs(root)
  if (!file.exists) {
    throw new CliOperationFailedError(`${path.join(root, MONOSPECS_RELATIVE_PATH)} does not exist. Run \`hagi monospecs init\` first.`)
  }
  const heading = change(file, root)
  commitChange(context, file, root, heading)
}

function commitChange(context: ManifestCommandContext, file: YamlFile, root: string, heading: string): void {
  assertValid(file.document, root)
  if (!context.dryRun) {
    writeYamlFile(file)
  }
  const summary = summarizeMonoSpecs(root, { ...file, exists: true })
  if (context.outputJson) {
    context.io.stdout(formatJson({ ...summary, written: !context.dryRun, action: heading }))
    return
  }
  context.io.stdout(`${context.dryRun ? "Dry run, nothing written. " : ""}${heading}\n${formatMonoSpecsHuman(summary)}`)
}

export function registerMonoSpecsCommands(program: Command, dependencies: AppDependencies): void {
  const monospecs = program
    .command("monospecs")
    .description("Read and edit .hagicode/monospecs.yaml directly on disk. No backend is needed; every write validates the whole file first and leaves it untouched on failure.")

  addRootOption(addJsonOption(monospecs.command("show").description("Show the configuration, each repository's effective clone URL, and any findings.")), ROOT_HELP).action(async function monospecsShow(this: Command, options: { root?: string }) {
    const context = manifestContext(this, dependencies)
    const root = resolveRoot(options.root)
    const summary = summarizeMonoSpecs(root, loadMonoSpecs(root))
    context.io.stdout(context.outputJson ? formatJson(summary) : formatMonoSpecsHuman(summary))
  })

  addRootOption(addJsonOption(monospecs.command("validate").description("Validate the file. Exits 30 when there is an error; warnings do not fail.")), ROOT_HELP).action(async function monospecsValidate(this: Command, options: { root?: string }) {
    const context = manifestContext(this, dependencies)
    const root = resolveRoot(options.root)
    const file = loadMonoSpecs(root)
    const summary = summarizeMonoSpecs(root, file)
    finishWithFindings(context, summary, formatMonoSpecsHuman(summary), MONOSPECS_RELATIVE_PATH)
  })

  addRootOption(addWriteOptions(monospecs.command("init").description("Create .hagicode/monospecs.yaml with no repositories. An existing valid file is left unchanged.")), "Project root. Default: the current directory.").action(async function monospecsInit(this: Command, options: { root?: string }) {
    const context = manifestContext(this, dependencies)
    const root = options.root === undefined ? findMonoSpecsRoot(process.cwd()) : resolveRootOption(options.root)
    const file = loadMonoSpecs(root)
    if (file.exists) {
      assertValid(file.document, root)
      const summary = summarizeMonoSpecs(root, file)
      context.io.stdout(context.outputJson ? formatJson({ ...summary, written: false, action: "already initialized" }) : `Already initialized; left unchanged.\n${formatMonoSpecsHuman(summary)}`)
      return
    }
    initMonoSpecsDocument(file)
    commitChange(context, file, root, "Created monospecs.yaml.")
  })

  addRootOption(
    addWriteOptions(
      addGithubOptions(monospecs
        .command("add <url...>")
        .description("Add repositories by clone URL, in the order given. The path is repos/<name> and the display name is <name>. Nothing is cloned.")
        .option("--path <path>", "Repository path. Only with a single URL.")
        .option("--display-name <name>", "Display name. Only with a single URL.")
        .option("--code <code>", "Repository code. Only with a single URL.")
        .option("--icon <path>", "Icon path relative to the project root. Only with a single URL.")
        .option("--workflow <form>", `Workflow form (${WORKFLOW_FORMS.join(", ")}).`)
        .option("--collapse-to-more <true|false>", "Write ui.collapseToMore.")
        .option("--tag <tag>", "Tag. Repeatable.", collect, [])),
    ),
    ROOT_HELP,
  ).action(function monospecsAdd(this: Command, urls: string[], options: GithubOptions & { root?: string; path?: string; displayName?: string; code?: string; icon?: string; workflow?: string; collapseToMore?: string; tag: string[] }) {
    if (urls.length > 1 && (options.path !== undefined || options.displayName !== undefined || options.code !== undefined || options.icon !== undefined)) {
      throw new CliUsageError("--path, --display-name, --code and --icon apply to a single URL only.")
    }
    mutate(this, dependencies, options.root, (file, root) => {
      for (const url of urls) {
        const checked = requireCommittedUrl(url)
        const name = repositoryNameFromUrl(checked)
        if (!name && options.path === undefined) {
          throw new CliUsageError(`Cannot infer a repository name from ${url}; pass --path.`)
        }
        addRepository(file.document, root, {
          path: options.path ?? `repos/${name}`,
          url: checked,
          displayName: options.displayName,
          code: options.code,
          icon: options.icon,
          tags: options.tag,
          workflow: options.workflow,
          github: githubFrom(options),
          collapseToMore: options.collapseToMore === undefined ? undefined : parseBoolean(options.collapseToMore, "--collapse-to-more"),
        })
      }
      return `Added ${urls.length} repositor${urls.length > 1 ? "ies" : "y"}.`
    })
  })

  addRootOption(addWriteOptions(monospecs.command("remove <path>").description("Remove a repository entry from the file. The checkout on disk is not touched.")), ROOT_HELP).action(function monospecsRemove(this: Command, repositoryPath: string, options: { root?: string }) {
    mutate(this, dependencies, options.root, (file) => {
      removeRepository(file.document, repositoryPath)
      return `Removed ${normalizeRepositoryPath(repositoryPath)}.`
    })
  })

  addRootOption(
    addWriteOptions(
      addGithubOptions(monospecs
        .command("set <path>")
        .description("Change one repository entry. Only the fields you pass change; every other key, comment and entry stays as it is.")
        .option("--url <url>", "Committed clone URL. A LAN or mirror address is refused; use monospecs.local.yaml for that.")
        .option("--display-name <name>", "Display name.")
        .option("--code <code>", "Repository code.")
        .option("--icon <path>", "Icon path relative to the project root.")
        .option("--tag <tag>", "Replace the tags with these. Repeatable.", collect, [])
        .option("--clear-tags", "Remove all tags.")
        .option("--workflow <form>", `Set metadata.workflow (${WORKFLOW_FORMS.join(", ")}).`)
        .option("--clear-workflow", "Remove metadata.workflow.")
        .option("--collapse-to-more <true|false>", "Set ui.collapseToMore.")
        .option("--optional <true|false>", "Set optional.")),
    ),
    ROOT_HELP,
  ).action(function monospecsSet(
    this: Command,
    repositoryPath: string,
    options: GithubOptions & { root?: string; url?: string; displayName?: string; code?: string; icon?: string; tag: string[]; clearTags?: boolean; workflow?: string; clearWorkflow?: boolean; collapseToMore?: string; optional?: string },
  ) {
    if (options.workflow !== undefined && options.clearWorkflow) {
      throw new CliUsageError("--workflow and --clear-workflow cannot be used together.")
    }
    if (options.tag.length > 0 && options.clearTags) {
      throw new CliUsageError("--tag and --clear-tags cannot be used together.")
    }
    const input: SetRepositoryInput = {
      github: githubFrom(options),
      url: options.url,
      displayName: options.displayName,
      code: options.code,
      icon: options.icon,
      tags: options.clearTags ? [] : options.tag.length > 0 ? options.tag : undefined,
      workflow: options.workflow,
      clearWorkflow: options.clearWorkflow,
      collapseToMore: options.collapseToMore === undefined ? undefined : parseBoolean(options.collapseToMore, "--collapse-to-more"),
      optional: options.optional === undefined ? undefined : parseBoolean(options.optional, "--optional"),
    }
    if (Object.values(input).every((value) => value === undefined)) {
      throw new CliUsageError("Provide at least one change: --url, --display-name, --code, --icon, --tag, --clear-tags, --workflow, --clear-workflow, --collapse-to-more, --optional, --github-*.")
    }
    mutate(this, dependencies, options.root, (file) => {
      setRepository(file.document, repositoryPath, input)
      return `Changed ${normalizeRepositoryPath(repositoryPath)}.`
    })
  })

  addRootOption(
    addWriteOptions(monospecs.command("config").description("Change the top-level settings.").option("--version <value>", "Configuration version.").option("--commit-when-archive <true|false>", "Whether archiving commits the MonoSpecs changes.")),
    ROOT_HELP,
  ).action(function monospecsConfig(this: Command, options: { root?: string; version?: string; commitWhenArchive?: string }) {
    if (options.version === undefined && options.commitWhenArchive === undefined) {
      throw new CliUsageError("Provide at least one change: --version, --commit-when-archive.")
    }
    const commitWhenArchive = options.commitWhenArchive === undefined ? undefined : parseBoolean(options.commitWhenArchive, "--commit-when-archive")
    mutate(this, dependencies, options.root, (file) => {
      setConfig(file.document, { version: options.version, commitWhenArchive })
      return "Changed the top-level settings."
    })
  })

  addRootOption(
    addWriteOptions(monospecs.command("reorder <path...>").description("Move the listed repositories to the front, in the listed order. Every other repository keeps its relative order.")),
    ROOT_HELP,
  ).action(function monospecsReorder(this: Command, paths: string[], options: { root?: string }) {
    mutate(this, dependencies, options.root, (file) => {
      reorderRepositories(file.document, paths)
      return `Moved ${paths.length} repositor${paths.length > 1 ? "ies" : "y"} to the front.`
    })
  })

  addRootOption(
    addJsonOption(monospecs.command("activity").description("Report recent Git activity of the cloned repositories: last commit, commits in 30 days, uncommitted files, unpushed commits. Read-only; it never fetches.")),
    ROOT_HELP,
  ).action(async function monospecsActivity(this: Command, options: { root?: string }) {
    const context = manifestContext(this, dependencies)
    const root = resolveRoot(options.root)
    const summary = summarizeMonoSpecs(root, loadMonoSpecs(root))
    const activity = await Promise.all(summary.repositories.map((repository) => readRepositoryActivity(root, repository.path)))
    if (context.outputJson) {
      context.io.stdout(formatJson({ root, repositories: activity }))
      return
    }
    const lines = activity.map((entry) =>
      entry.cloned
        ? `${entry.path}  last ${entry.lastCommitAt ?? "-"}  30d ${entry.commitsLast30Days ?? "-"}  dirty ${entry.uncommittedFiles ?? "-"}  unpushed ${entry.ahead ?? "-"}`
        : `${entry.path}  not cloned`,
    )
    context.io.stdout(`${lines.join("\n")}\n`)
  })
}
