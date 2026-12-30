import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { renderTable } from "../../formatters/table"
import { formatLoopDetailHuman, formatLoopListHuman, formatLoopRoundsHuman } from "../../formatters/loop"
import { addJsonOption, createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { addLoopIdOption, optionalWholeInt, requireLoopId, type LoopIdOptions } from "./shared"

export function registerLoopReadCommands(loop: Command, dependencies: AppDependencies): void {
  addJsonOption(loop.command("list").description("List Agent Loops."))
    .option("--project-id <id>", "Only the Loops of this project.")
    .option("--include-archived", "Include archived Loops.")
    .action(async function loopListAction(this: Command, options: { projectId?: string; includeArchived?: boolean }) {
      const context = createCommandContext(this, dependencies)
      const loops = await context.api.listLoops({
        projectId: normalizeOptionalString(options.projectId),
        includeArchived: options.includeArchived ? true : undefined,
      })
      context.io.stdout(context.outputJson ? formatJson({ loops }) : formatLoopListHuman(loops))
    })

  addJsonOption(loop.command("templates").description("List the Loop templates in a project's .hagicode/loop/templates, and the files that could not be used."))
    .requiredOption("--project-id <id>", "Project id.")
    .action(async function loopTemplatesAction(this: Command, options: { projectId: string }) {
      const projectId = requireOptionValue(options.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      const list = await context.api.listLoopTemplates(projectId)
      if (context.outputJson) {
        context.io.stdout(formatJson(list))
        return
      }
      const table = list.templates.length
        ? `${renderTable(
            [
              { header: "ID", value: (item) => item.id },
              { header: "Name", value: (item) => item.name },
              { header: "Description", value: (item) => item.description ?? "-" },
            ],
            list.templates,
          )}\n`
        : "No Loop templates found.\n"
      const problems = list.problems.map((problem) => `Not used: ${problem.filePath}: ${problem.message}\n`).join("")
      context.io.stdout(`${table}${problems}`)
    })

  addLoopIdOption(addJsonOption(loop.command("get").description("Show one Loop with its ledger (and the ledger revision `ledger set` needs), decisions and current round."))).action(
    async function loopGetAction(this: Command, options: LoopIdOptions) {
      const loopId = requireLoopId(options)
      const context = createCommandContext(this, dependencies)
      const detail = await context.api.getLoop(loopId)
      context.io.stdout(context.outputJson ? formatJson(detail) : formatLoopDetailHuman(detail))
    },
  )

  addLoopIdOption(
    addJsonOption(
      loop
        .command("rounds")
        .description("List the rounds of a Loop, newest first. Read the messages of one round with `chat messages --from-message-id <its header message>`."),
    ),
  )
    .option("--page <n>", "Page number, from 1.")
    .option("--page-size <n>", "Rounds per page.")
    .action(async function loopRoundsAction(this: Command, options: LoopIdOptions & { page?: string; pageSize?: string }) {
      const loopId = requireLoopId(options)
      const page = optionalWholeInt(options.page, "--page", 1)
      const pageSize = optionalWholeInt(options.pageSize, "--page-size", 1)
      const context = createCommandContext(this, dependencies)
      const rounds = await context.api.listLoopRounds(loopId, page, pageSize)
      context.io.stdout(context.outputJson ? formatJson(rounds) : formatLoopRoundsHuman(rounds))
    })
}
