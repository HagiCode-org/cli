import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatProposalSessionListHuman, toProposalSessionListPayload } from "../../formatters/proposal"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../../runtime/commandContext"
import { addSessionPageOptions, readSessionPageOptions, type SessionPageOptions } from "../../runtime/sessionPage"
import { CliUsageError } from "../../runtime/errors"
import { PCode_Models_SessionType } from "../../generated/api/models/PCode_Models_SessionType"

type ProposalListOptions = SessionPageOptions & {
  projectId?: string
  projectIds?: string[]
  activeOnly?: boolean
  includeArchived?: boolean
  includeLoopSessions?: boolean
  json?: boolean
}

export function registerProposalListCommand(parent: Command, dependencies: AppDependencies): void {
  const command = addJsonOption(parent.command("list").description("List proposal sessions from the backend Sessions API."))

  addSessionPageOptions(command)
    .option("--project-id <id>", "Filter proposal sessions by a single project id.")
    .option("--project-ids <ids...>", "Filter proposal sessions by multiple project ids.")
    .option("--active-only", "Only return non-archived proposal sessions.")
    .option("--include-archived", "Include archived proposal sessions in the result set.")
    .option("--include-loop-sessions", "Also list the controller and worker sessions of Loops that are hidden from session lists.")
    .action(async function proposalListAction(this: Command, options: ProposalListOptions) {
      if (options.projectId && options.projectIds?.length) {
        throw new CliUsageError("Use either --project-id or --project-ids, not both.")
      }

      const page = readSessionPageOptions(options)
      const context = createCommandContext(this, dependencies)
      const response = await context.api.listSessions({
        type: PCode_Models_SessionType.PROPOSAL,
        projectId: normalizeOptionalString(options.projectId),
        projectIds: options.projectIds?.map(normalizeOptionalString).filter(Boolean) as string[] | undefined,
        activeOnly: options.activeOnly ? true : undefined,
        includeArchived: options.includeArchived ? true : undefined,
        includeLoopSessions: options.includeLoopSessions ? true : undefined,
        ...page,
      })

      const payload = toProposalSessionListPayload(response, page !== undefined)
      if (context.outputJson) {
        context.io.stdout(formatJson(payload))
        return
      }

      context.io.stdout(formatProposalSessionListHuman(payload.sessions, payload.nextCursor))
    })
}
