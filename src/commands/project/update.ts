import { addHeroBatchOption } from "../hero/batch"
import { refuseWithBatch, requiredMember, runSkillBatch } from "../skills/batch"
import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatProjectSummaryHuman, toProjectView } from "../../formatters/project"
import { addJsonOption, createCommandContext, requireOptionValue, normalizeOptionalString, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"

export type ProjectUpdateOptions = {
  id?: string
  batch?: string
  name?: string
  path?: string
  description?: string
  clearDescription?: boolean
  json?: boolean
}

export function registerProjectUpdateCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    addHeroBatchOption(
      parent.command("update").description("Change some fields of one project, or of many with --batch. The server keeps the fields you do not pass."),
      "{id, name?, path?, description?, clearDescription?}",
    ),
  )
    .option("--id <id>", "Project id to update.")
    .option("--name <name>", "Updated project name.")
    .option("--path <path>", "Updated project path.")
    .option("--description <text>", "Updated project description.")
    .option("--clear-description", "Clear the stored description.")
    .action(async function projectUpdateAction(this: Command, options: ProjectUpdateOptions) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { id: "--id", name: "--name", path: "--path", description: "--description", clearDescription: "--clear-description" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { id: "text", name: "text", path: "text", description: "text", clearDescription: "flag" },
          idKey: null,
          defaults: {},
          build: (entry) => patch(requiredMember(entry, "id"), entry as ProjectUpdateOptions),
          send: (api, items) => api.updateProjects(items),
          done: "Updated",
        })
        return
      }

      const change = patch(requireOptionValue(options.id, "--id"), options)
      const context = createCommandContext(this, dependencies)
      const view = toProjectView(await context.api.patchProject(change))
      if (context.outputJson) {
        context.io.stdout(formatJson({ project: view }))
        return
      }

      context.io.stdout(`Project updated\n${formatProjectSummaryHuman(view)}`)
    })
}

/** The fields to change, as `UpdateProject` takes them; a blank one is not a change. */
function patch(id: string, fields: { name?: string; path?: string; description?: string; clearDescription?: boolean }) {
  if (!fields.name && !fields.path && !fields.description && !fields.clearDescription) {
    throw new CliUsageError("Provide at least one field to update: --name, --path, --description, or --clear-description.")
  }

  if (fields.description && fields.clearDescription) {
    throw new CliUsageError("Use either --description or --clear-description, not both.")
  }

  return {
    id,
    name: normalizeOptionalString(fields.name) ?? undefined,
    path: normalizeOptionalString(fields.path) ?? undefined,
    description: normalizeOptionalString(fields.description) ?? undefined,
    removeDescription: fields.clearDescription === true,
  }
}
