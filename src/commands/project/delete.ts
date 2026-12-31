import { addHeroBatchOption } from "../hero/batch"
import { refuseWithBatch, requiredMember, runSkillBatch } from "../skills/batch"
import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"

export type ProjectDeleteOptions = {
  id?: string
  batch?: string
  json?: boolean
}

export function registerProjectDeleteCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(addHeroBatchOption(parent.command("delete").description("Delete a project by id, or many with --batch."), "a project id or {id}"))
    .option("--id <id>", "Project id to delete.")
    .action(async function projectDeleteAction(this: Command, options: ProjectDeleteOptions) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { id: "--id" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { id: "text" },
          idKey: "id",
          defaults: {},
          build: (entry) => requiredMember(entry, "id"),
          send: (api, ids) => api.deleteProjects(ids),
          done: "Deleted",
        })
        return
      }
      const context = createCommandContext(this, dependencies)
      const projectId = requireOptionValue(options.id, "--id")
      await context.api.deleteProject(projectId)

      if (context.outputJson) {
        context.io.stdout(formatJson({ projectId, deleted: true }))
        return
      }

      context.io.stdout(`Project deleted\nprojectId  ${projectId}\n`)
    })
}
