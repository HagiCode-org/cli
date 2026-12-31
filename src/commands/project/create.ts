import { addHeroBatchOption } from "../hero/batch"
import { refuseWithBatch, requiredMember, runSkillBatch } from "../skills/batch"
import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatProjectSummaryHuman, toProjectView } from "../../formatters/project"
import { addJsonOption, createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"

export type ProjectCreateOptions = {
  name?: string
  path?: string
  batch?: string
  description?: string
  json?: boolean
}

export function registerProjectCreateCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    addHeroBatchOption(
      parent.command("create").description("Create a project through the generated project client, or many with --batch."),
      "{name, path, description?}",
    ),
  )
    .option("--name <name>", "Project display name.")
    .option("--path <path>", "Project root path.")
    .option("--description <text>", "Optional project description.")
    .action(async function projectCreateAction(this: Command, options: ProjectCreateOptions) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { name: "--name", path: "--path" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { name: "text", path: "text", description: "text" },
          idKey: null,
          defaults: { description: options.description },
          build: (entry) => ({
            name: requiredMember(entry, "name"),
            path: requiredMember(entry, "path"),
            description: normalizeOptionalString(entry.description as string | undefined),
          }),
          send: (api, items) => api.createProjects(items),
          done: "Created",
        })
        return
      }
      const context = createCommandContext(this, dependencies)
      const project = await context.api.createProject({
        name: requireOptionValue(options.name, "--name"),
        path: requireOptionValue(options.path, "--path"),
        description: normalizeOptionalString(options.description),
      })

      const view = toProjectView(project)
      if (context.outputJson) {
        context.io.stdout(formatJson({ project: view }))
        return
      }

      context.io.stdout(`Project created\n${formatProjectSummaryHuman(view)}`)
    })
}
