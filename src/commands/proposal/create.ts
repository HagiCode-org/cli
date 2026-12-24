import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatProposalSessionSummaryHuman, toProposalSessionView } from "../../formatters/proposal"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { addMetadataOptions, resolveMetadataOptions } from "../../runtime/metadataOptions"
import { PCode_Models_SessionType } from "../../generated/api/models/PCode_Models_SessionType"

const DEFAULT_PROPOSAL_TITLE = "New Proposal"

type ProposalCreateOptions = {
  projectId: string
  title?: string
  chiefComplaint: string
  originalChiefComplaint?: string
  enableIndependentWorkspace?: boolean
  baseBranch?: string
  defaultTitle?: boolean
  skipOptimization?: boolean
  proposalName?: string
  quotaProfileId?: string
  metadata?: string[]
  metadataJson?: string[]
  json?: boolean
}

function resolveCreateTitle(options: ProposalCreateOptions): string {
  const explicitTitle = normalizeOptionalString(options.title)
  if (explicitTitle) {
    return explicitTitle
  }

  if (options.defaultTitle) {
    return DEFAULT_PROPOSAL_TITLE
  }

  throw new CliUsageError("Provide --title or pass --default-title to use the placeholder proposal title.")
}

/**
 * The proposal name is accepted only when optimization is skipped, because a skipped session has no name from optimization.
 * Its format and uniqueness are checked by the backend.
 */
function resolveProposalName(options: ProposalCreateOptions): string | undefined {
  if (!options.skipOptimization) {
    if (options.proposalName !== undefined) {
      throw new CliUsageError("--proposal-name is only accepted with --skip-optimization. Otherwise optimization writes the proposal name.")
    }
    return undefined
  }

  const proposalName = options.proposalName?.trim()
  if (!proposalName) {
    throw new CliUsageError("--skip-optimization requires --proposal-name <name>: a skipped session gets no name from optimization.")
  }
  return proposalName
}

export function registerProposalCreateCommand(parent: Command, dependencies: AppDependencies): void {
  const command = addJsonOption(parent.command("create").description("Create a proposal session only. This command does not trigger later lifecycle APIs."))

  addMetadataOptions(
    command
      .requiredOption("--project-id <id>", "Project id that owns the new proposal session.")
      .requiredOption("--chief-complaint <text>", "Proposal chief complaint to store on the new session.")
      .option("--original-chief-complaint <text>", "Optional raw chief complaint text to keep alongside the stitched content.")
      .option("--title <title>", "Explicit proposal session title.")
      .option("--default-title", `Mark the title as the placeholder title (${DEFAULT_PROPOSAL_TITLE}).`)
      .option("--enable-independent-workspace", "Request an independent workspace for the proposal session.")
      .option("--base-branch <branch>", "Optional base branch for the independent workspace.")
      .option(
        "--skip-optimization",
        "Skip AI description optimization. Use only for text that is already optimized; a proposal name is then required (--proposal-name), and the session goes straight to Drafting.",
      )
      .option("--proposal-name <name>", "Proposal name for the session. Required with --skip-optimization; rejected without it.")
      .option("--quota-profile-id <id>", "Quota profile of the session, from `quota profile list`."),
    "proposal create",
    '--project-id <id> --chief-complaint "<text>" --default-title',
  ).action(async function proposalCreateAction(this: Command, options: ProposalCreateOptions) {
    const context = createCommandContext(this, dependencies)
    const title = resolveCreateTitle(options)
    // Parsed before the call, so a usage error never reaches the backend.
    const proposalName = resolveProposalName(options)
    const metadata = resolveMetadataOptions({ entries: options.metadata, jsonSources: options.metadataJson })

    const quotaProfileId = normalizeOptionalString(options.quotaProfileId)

    const session = await context.api.createProposalSession({
      title,
      chiefComplaint: options.chiefComplaint.trim(),
      originalChiefComplaint: normalizeOptionalString(options.originalChiefComplaint),
      type: PCode_Models_SessionType.PROPOSAL,
      projectId: options.projectId.trim(),
      enableIndependentWorkspace: options.enableIndependentWorkspace ? true : undefined,
      baseBranch: normalizeOptionalString(options.baseBranch),
      isDefaultTitle: options.defaultTitle ? true : false,
      // Sent only when the flag is set, so the default request stays unchanged.
      ...(options.skipOptimization && proposalName ? { skipOptimization: true, proposalName } : {}),
      ...(quotaProfileId ? { quotaProfileId } : {}),
      ...(metadata ? { metadata } : {}),
    })

    const view = toProposalSessionView(session)
    const nextCommand = options.skipOptimization
      ? // generate requires --proposal-content-language, so the next step carries that placeholder too.
        `hagi proposal generate --session-id ${view.sessionId} --proposal-content-language <language>`
      : `hagi proposal optimize-description --session-id ${view.sessionId} --description "<description>"`

    if (context.outputJson) {
      context.io.stdout(
        formatJson({
          session: view,
          nextCommand,
        }),
      )
      return
    }

    const heading = options.skipOptimization ? "Proposal created (optimization skipped)" : "Proposal session created"
    context.io.stdout(`${heading}\n${formatProposalSessionSummaryHuman(view, [["next", nextCommand]])}`)
  })
}
