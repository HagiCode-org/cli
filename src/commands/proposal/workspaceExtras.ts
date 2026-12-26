import type { Command } from "commander"
import { emitRecord } from "../../formatters/object"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { loadStructuredJson } from "../../runtime/inputLoader"

export function registerProposalWorkspaceExtraCommands(proposal: Command, dependencies: AppDependencies): void {
  addJsonOption(proposal.command("rename").description("Correct or rename a proposal session's proposal name."))
    .requiredOption("--session-id <id>", "Proposal session id.")
    .requiredOption("--name <proposal-name>", "New proposal name.")
    .option("--method <method>", "Correction method label (default cli).", "cli")
    .action(async function proposalRenameAction(this: Command, raw: { sessionId: string; name: string; method?: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const name = requireOptionValue(raw.name, "--name")
      const method = raw.method?.trim() || "cli"
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.correctProposalName(sessionId, name, method))
    })
}
