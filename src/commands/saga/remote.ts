import { Option, type Command } from "commander"
import { formatJson } from "../../formatters/json"
import { emitRecord } from "../../formatters/object"
import { renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"

export function registerSagaRemoteCommands(saga: Command, dependencies: AppDependencies): void {
  const remote = saga.command("remote").description("Read durable Saga overviews, summaries, and files through the backend gRPC API.")

  addJsonOption(remote.command("list").description("List Sagas across all registered projects or one project."))
    .option("--project-id <id>", "Filter by registered project id.")
    .action(async function sagaRemoteListAction(this: Command, raw: { projectId?: string }) {
      const projectId = raw.projectId?.trim() || undefined
      const context = createCommandContext(this, dependencies)
      const list = await context.api.listRemoteSagas(projectId)

      if (context.outputJson) {
        context.io.stdout(formatJson(list))
        return
      }

      const items = Array.isArray(list.sagas) ? (list.sagas as Array<Record<string, unknown>>) : []
      if (items.length === 0) {
        context.io.stdout("No remote Sagas found.\n")
        return
      }

      context.io.stdout(
        `Remote Sagas (${items.length})\n${renderTable(
          [
            { header: "Project ID", value: (item) => String(item.projectId ?? "-") },
            { header: "Saga ID", value: (item) => String(item.sagaId ?? "-") },
            { header: "State", value: (item) => String(item.state ?? "-") },
            { header: "Revision", value: (item) => String(item.revision ?? "-") },
          ],
          items,
        )}\n`,
      )
    })

  addJsonOption(remote.command("summary").description("Read the durable snapshot summary of one remote Saga."))
    .requiredOption("--project-id <id>", "Project id.")
    .requiredOption("--saga-id <id>", "Saga id.")
    .action(async function sagaRemoteSummaryAction(this: Command, raw: { projectId: string; sagaId: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const sagaId = requireOptionValue(raw.sagaId, "--saga-id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getRemoteSagaSummary(projectId, sagaId))
    })

  addJsonOption(remote.command("file").description("Read one durable key file of a remote Saga."))
    .requiredOption("--project-id <id>", "Project id.")
    .requiredOption("--saga-id <id>", "Saga id.")
    .addOption(new Option("--kind <kind>", "Key file kind.").choices(["goal", "research", "acceptance", "progress"]).makeOptionMandatory())
    .action(async function sagaRemoteFileAction(this: Command, raw: { projectId: string; sagaId: string; kind: "goal" | "research" | "acceptance" | "progress" }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const sagaId = requireOptionValue(raw.sagaId, "--saga-id")
      const context = createCommandContext(this, dependencies)
      const file = await context.api.getRemoteSagaFile(projectId, sagaId, raw.kind)

      if (context.outputJson) {
        context.io.stdout(formatJson(file))
        return
      }

      if (!file.exists) {
        context.io.stdout(`Saga file (${raw.kind}) does not exist yet.\n`)
        return
      }

      const text = String(file.content ?? "")
      context.io.stdout(text.endsWith("\n") ? text : `${text}\n`)
    })
}
