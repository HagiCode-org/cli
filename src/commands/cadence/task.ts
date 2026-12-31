import type { Command } from "commander"
import { formatCadenceTaskHuman, formatCadenceTaskListHuman, formatCadenceTaskRunHuman, formatCadenceTaskSaveHuman } from "../../formatters/cadence"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { addCadenceBatchOption, documentEntry, memberEntry, refuseWithBatch, replacementEntry, requireMember, runCadenceBatch } from "./batch"
import { addProjectIdOption, loadDocumentObject, requireProjectId, type ProjectOption } from "./shared"

type IdOptions = ProjectOption & { id: string; batch?: string }

function saveLine({ definition, warnings }: { definition: { id: string; name: string }; warnings?: { field: string; message: string }[] }): string {
  return [`${definition.id}\t${definition.name}`, ...(warnings ?? []).map((warning) => `  warning ${warning.field}: ${warning.message}`)].join("\n")
}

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

  addCadenceBatchOption(addProjectIdOption(
    addJsonOption(
      task
        .command("create")
        .description(
          "Create a HagiTask definition from a JSON document: { id?, name, description?, presetTaskId | promptId + scriptKey?, presetTaskInput, scope, agent: { heroId }, preflight?, eventSubscriptions?: [{ type, params: [{ name, values }] }] }. An empty id is derived from the name.",
        ),
    ),
  ), "a definition document")
    .option("--input <file|->", "Definition JSON file path, or - to read from stdin. Required without --batch.")
    .action(async function cadenceTaskCreateAction(this: Command, options: ProjectOption & { input?: string; batch?: string }) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { input: "--input" })
        await runCadenceBatch(this, dependencies, options, {
          build: documentEntry,
          send: (api, projectId, bodies) => api.createCadenceTasks(projectId, bodies),
          done: "Created",
          line: saveLine,
        })
        return
      }
      const context = createCommandContext(this, dependencies)
      const saved = await context.api.createCadenceTask(requireProjectId(options), await loadDocumentObject(requireOptionValue(options.input, "--input")))
      context.io.stdout(context.outputJson ? formatJson(saved) : formatCadenceTaskSaveHuman("HagiTask definition created", saved))
    })

  addCadenceBatchOption(
    addProjectIdOption(addJsonOption(task.command("update").description("Replace a HagiTask definition from a JSON document. The id cannot change."))),
    "a definition document with the id of the definition it replaces",
  )
    .option("--id <id>", "Definition id. Required without --batch.")
    .option("--input <file|->", "Definition JSON file path, or - to read from stdin. It replaces the stored definition. Required without --batch.")
    .action(async function cadenceTaskUpdateAction(this: Command, options: IdOptions & { input?: string }) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { id: "--id", input: "--input" })
        await runCadenceBatch(this, dependencies, options, {
          build: replacementEntry,
          send: (api, projectId, entries) => api.updateCadenceTasks(projectId, entries),
          done: "Updated",
          line: saveLine,
        })
        return
      }
      const context = createCommandContext(this, dependencies)
      const saved = await context.api.updateCadenceTask(requireProjectId(options), requireOptionValue(options.id, "--id"), await loadDocumentObject(requireOptionValue(options.input, "--input")))
      context.io.stdout(context.outputJson ? formatJson(saved) : formatCadenceTaskSaveHuman("HagiTask definition updated", saved))
    })

  addCadenceBatchOption(
    addProjectIdOption(addJsonOption(task.command("delete").description("Delete a HagiTask definition. Sessions already created from it, and the triggers that bind it, are not changed."))),
    'an id string or {"id"}',
  )
    .option("--id <id>", "Definition id. Required without --batch.")
    .action(async function cadenceTaskDeleteAction(this: Command, options: IdOptions) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { id: "--id" })
        await runCadenceBatch(this, dependencies, options, {
          build: (raw) => requireMember(memberEntry(raw, {}), "id"),
          send: (api, projectId, ids) => api.deleteCadenceTasks(projectId, ids),
          done: "Deleted",
          line: (id) => id,
        })
        return
      }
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
