import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { renderKeyValueTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import type { ProjectRepositoryDetailDto, ProjectRepositoryManifestSkillKitDto, ProjectRepositoryManifestUpdate } from "../../runtime/hagiApi"

function collectValues(value: string, previous: string[] = []): string[] {
  return [...previous, value]
}

/** Reads `<id>` or `<id>:<key>=<value>[,<key>=<value>...]`, for example `hagicode-extend:workflow=local-hub-source`. */
export function parseSkillKitEntry(raw: string): ProjectRepositoryManifestSkillKitDto {
  const separator = raw.indexOf(":")
  const id = (separator === -1 ? raw : raw.slice(0, separator)).trim()
  if (!id) {
    throw new CliUsageError(`--skill-kit "${raw}" needs a Skill Kit id before the colon.`)
  }

  const settings: Record<string, string> = {}
  const rest = separator === -1 ? "" : raw.slice(separator + 1)
  for (const pair of rest.split(",").filter((part) => part.trim() !== "")) {
    const equals = pair.indexOf("=")
    const key = (equals === -1 ? "" : pair.slice(0, equals)).trim()
    if (!key) {
      throw new CliUsageError(`--skill-kit "${raw}": "${pair}" must be key=value.`)
    }
    settings[key] = pair.slice(equals + 1).trim()
  }

  return { id, settings }
}

export function formatProjectRepositoryHuman(detail: ProjectRepositoryDetailDto): string {
  const manifest = detail.manifest
  const kits = (manifest?.skillKits ?? []).map((kit) => {
    const settings = Object.entries(kit.settings ?? {}).map(([key, value]) => `${key}=${value}`)
    return settings.length > 0 ? `${kit.id} (${settings.join(", ")})` : kit.id
  })
  const table = renderKeyValueTable([
    ["project", `${detail.projectName} (${detail.projectId})`],
    ["path", detail.relativePath || "."],
    ["mainRepository", detail.isMainRepository ? "yes" : "no"],
    ["monoSpecs", detail.isMonoSpecs ? "yes" : "no"],
    ["hasAgents", detail.hasAgents ? "yes" : "no"],
    ["manifest", manifest?.present ? "present" : "missing"],
    ["manifestName", manifest?.name ?? "-"],
    ["manifestIcon", manifest?.icon ?? "-"],
    ["skillKits", kits.length > 0 ? kits.join("; ") : "-"],
  ])
  return `${table}\n`
}

type RepositoryOptions = { id: string; repository?: string }

type ManifestSetOptions = RepositoryOptions & {
  name?: string
  icon?: string
  removeName?: boolean
  removeIcon?: boolean
  skillKit?: string[]
  noSkillKits?: boolean
}

export function registerProjectRepositoryCommand(parent: Command, dependencies: AppDependencies): void {
  const repository = parent
    .command("repository")
    .description("Read one repository of a project with its .hagicode/project.yaml manifest, or change that manifest.")

  addJsonOption(
    repository
      .command("get")
      .description("Show a repository's place in the project and its .hagicode/project.yaml manifest. Read-only.")
      .requiredOption("--id <id>", "Project id.")
      .option("--repository <name-or-path>", "Repository name or path as the project lists it. Omit for the project's own repository."),
  ).action(async function projectRepositoryGetAction(this: Command, options: RepositoryOptions) {
    const projectId = requireOptionValue(options.id, "--id")
    const context = createCommandContext(this, dependencies)
    const detail = await context.api.getProjectRepository(projectId, normalizeOptionalString(options.repository))

    context.io.stdout(context.outputJson ? formatJson(detail) : formatProjectRepositoryHuman(detail))
  })

  const manifest = repository.command("manifest").description("Change the .hagicode/project.yaml manifest of a repository.")

  addJsonOption(
    manifest
      .command("set")
      .description("Change the name, icon or Skill Kits in a repository's .hagicode/project.yaml. Values you do not mention stay as they are.")
      .requiredOption("--id <id>", "Project id.")
      .option("--repository <name-or-path>", "Repository name or path as the project lists it. Omit for the project's own repository.")
      .option("--name <name>", "Set the manifest name.")
      .option("--icon <icon>", "Set the manifest icon.")
      .option("--remove-name", "Remove the manifest name.")
      .option("--remove-icon", "Remove the manifest icon.")
      .option("--skill-kit <id[:key=value,...]>", "A Skill Kit entry with its settings, for example hagicode-extend:workflow=local-hub-source. Repeat for several; the given entries replace the whole list.", collectValues)
      .option("--no-skill-kits", "Remove every Skill Kit entry."),
  ).action(async function projectRepositoryManifestSetAction(this: Command, options: ManifestSetOptions) {
    const projectId = requireOptionValue(options.id, "--id")
    const name = normalizeOptionalString(options.name)
    const icon = normalizeOptionalString(options.icon)
    const skillKitValues = options.skillKit ?? []

    if (name !== undefined && options.removeName) {
      throw new CliUsageError("Pass either --name or --remove-name, not both.")
    }
    if (icon !== undefined && options.removeIcon) {
      throw new CliUsageError("Pass either --icon or --remove-icon, not both.")
    }
    // commander sets `skillKits` to false for --no-skill-kits and leaves it true otherwise.
    const clearSkillKits = (options as { skillKits?: boolean }).skillKits === false
    if (clearSkillKits && skillKitValues.length > 0) {
      throw new CliUsageError("Pass either --skill-kit or --no-skill-kits, not both.")
    }
    if (name === undefined && icon === undefined && !options.removeName && !options.removeIcon && skillKitValues.length === 0 && !clearSkillKits) {
      throw new CliUsageError("repository manifest set needs at least one change: --name, --icon, --remove-name, --remove-icon, --skill-kit or --no-skill-kits.")
    }

    const skillKits = skillKitValues.map(parseSkillKitEntry)
    const seen = new Set<string>()
    for (const kit of skillKits) {
      if (seen.has(kit.id)) {
        throw new CliUsageError(`--skill-kit "${kit.id}" is given twice.`)
      }
      seen.add(kit.id)
    }

    const context = createCommandContext(this, dependencies)
    const repositoryRef = normalizeOptionalString(options.repository)
    const current = (await context.api.getProjectRepository(projectId, repositoryRef)).manifest

    const next: ProjectRepositoryManifestUpdate = {
      skillKits: clearSkillKits ? [] : skillKitValues.length > 0 ? skillKits : (current?.skillKits ?? []),
    }
    const nextName = options.removeName ? undefined : (name ?? current?.name ?? undefined)
    const nextIcon = options.removeIcon ? undefined : (icon ?? current?.icon ?? undefined)
    if (nextName !== undefined) {
      next.name = nextName
    }
    if (nextIcon !== undefined) {
      next.icon = nextIcon
    }

    const updated = await context.api.updateProjectRepositoryManifest(projectId, repositoryRef, next)
    context.io.stdout(context.outputJson ? formatJson(updated) : formatProjectRepositoryHuman(updated))
  })
}
