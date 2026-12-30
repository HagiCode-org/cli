import type { Command } from "commander"
import { formatCadenceTaskHuman, formatCadenceTaskListHuman, formatCadenceTaskRunHuman, formatCadenceTaskSaveHuman } from "../../formatters/cadence"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { addProjectIdOption, loadDocumentObject, requireProjectId, type ProjectOption } from "./shared"

type IdOptions = ProjectOption & { id: string }

export function registerCadenceTaskCommands(cadence: Command, dependencies: AppDependencies): void {
  const task = cadence
    .command("task")
    .description("Manage Cadence HagiTask definitions: saved, time-free HagiTask configurations that triggers bind and fire.")

  addProjectIdOption(addJsonOption(task.command("list").description("List the HagiTask definitions of a project, and the files that could not be used."))).action(
    async function cadenceTaskListAction(this: Command, options: ProjectOption) {
      const context = createCommandContext(this, dependencies)
      const list = await context.api.listCadenceTasks(requireProjectId(options))
      context.io.stdout(context.outputJson ? formatJson(list) : formatCadenceTaskListHuman(list))
    },
  )

  addProjectIdOption(addJsonOption(task.command("get").description("Show one HagiTask definition.")))
    .requiredOption("--id <id>", "Definition id.")
    .action(async function cadenceTaskGetAction(this: Command, options: IdOptions) {
      const context = createCommandContext(this, dependencies)
      const found = await context.api.getCadenceTask(requireProjectId(options), requireOptionValue(options.id, "--id"))
      context.io.stdout(context.outputJson ? formatJson({ task: found }) : formatCadenceTaskHuman(found))
    })

  addProjectIdOption(
    addJsonOption(
      task
        .command("create")
        .description(
          "Create a HagiTask definition from a JSON document: { id?, name, description?, presetTaskId | promptId + scriptKey?, presetTaskInput, scope, agent: { heroId }, preflight?, eventSubscriptions?: [{ type, params: [{ name, values }] }] }. An empty id is derived from the name.",
        ),
    ),
  )
    .requiredOption("--input <file|->", "Definition JSON file path, or - to read from stdin.")
    .action(async function cadenceTaskCreateAction(this: Command, options: ProjectOption & { input: string }) {
      const context = createCommandContext(this, dependencies)
      const saved = await context.api.createCadenceTask(requireProjectId(options), await loadDocumentObject(options.input))
      context.io.stdout(context.outputJson ? formatJson(saved) : formatCadenceTaskSaveHuman("HagiTask definition created", saved))
    })

  addProjectIdOption(addJsonOption(task.command("update").description("Replace a HagiTask definition from a JSON document. The id cannot change.")))
    .requiredOption("--id <id>", "Definition id.")
    .requiredOption("--input <file|->", "Definition JSON file path, or - to read from stdin. It replaces the stored definition.")
    .action(async function cadenceTaskUpdateAction(this: Command, options: IdOptions & { input: string }) {
      const context = createCommandContext(this, dependencies)
      const saved = await context.api.updateCadenceTask(requireProjectId(options), requireOptionValue(options.id, "--id"), await loadDocumentObject(options.input))
      context.io.stdout(context.outputJson ? formatJson(saved) : formatCadenceTaskSaveHuman("HagiTask definition updated", saved))
    })

  addProjectIdOption(addJsonOption(task.command("delete").description("Delete a HagiTask definition. Sessions already created from it, and the triggers that bind it, are not changed.")))
    .requiredOption("--id <id>", "Definition id.")
    .action(async function cadenceTaskDeleteAction(this: Command, options: IdOptions) {
      const context = createCommandContext(this, dependencies)
      const taskId = requireOptionValue(options.id, "--id")
      await context.api.deleteCadenceTask(requireProjectId(options), taskId)
      context.io.stdout(context.outputJson ? formatJson({ taskId, deleted: true }) : `HagiTask definition ${taskId} deleted\n`)
    })

  addProjectIdOption(addJsonOption(task.command("run").description("Create one HagiTask session from a definition now, by hand. The definition is not changed.")))
    .requiredOption("--id <id>", "Definition id.")
    .action(async function cadenceTaskRunAction(this: Command, options: IdOptions) {
      const context = createCommandContext(this, dependencies)
      const run = await context.api.runCadenceTask(requireProjectId(options), requireOptionValue(options.id, "--id"))
      context.io.stdout(context.outputJson ? formatJson(run) : formatCadenceTaskRunHuman(run))
    })
}
