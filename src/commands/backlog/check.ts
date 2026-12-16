import type { Command } from "commander"
import { formatBacklogCheckHuman } from "../../formatters/backlog"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError } from "../../runtime/errors"

/** `hagi backlog check`: the backend's validation of the Backlog files. It reports only; a failed check exits non-zero. */
export function registerBacklogCheckCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(parent.command("check").description("Check the Backlog files (format, IDs, references, events). Reports only; it changes nothing.")).action(async function backlogCheckAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    const report = await context.api.checkBacklog()

    context.io.stdout(context.outputJson ? formatJson(report) : formatBacklogCheckHuman(report))
    if (!report.ok) {
      throw new CliOperationFailedError(`Backlog check found ${report.findings.length} problem${report.findings.length === 1 ? "" : "s"}. Nothing was changed.`)
    }
  })
}
