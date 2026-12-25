import type { Command } from "commander"
import type { PCode_Application_Contracts_Dto_AnnotationSubmissionDto } from "../../generated/api/models/PCode_Application_Contracts_Dto_AnnotationSubmissionDto"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { loadStructuredJson } from "../../runtime/inputLoader"

type ProposalAnnotateOptions = {
  sessionId: string
  input: string
  json?: boolean
}

/**
 * Builds the proposal-wide submission. The input is a JSON object whose `globalPrompt` is required and non-blank.
 * `files` may be omitted or empty; any file-level annotation is rejected with a usage error.
 */
function buildAnnotationRequest(sessionId: string, raw: unknown): PCode_Application_Contracts_Dto_AnnotationSubmissionDto {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new CliUsageError("Annotation input must be a JSON object.")
  }

  const record = raw as Record<string, unknown>
  if (record.files !== undefined && !(Array.isArray(record.files) && record.files.length === 0)) {
    throw new CliUsageError("Annotation input accepts only globalPrompt; remove the files field or leave it as an empty array.")
  }

  if (typeof record.globalPrompt !== "string" || !record.globalPrompt.trim()) {
    throw new CliUsageError("Annotation input must include a non-blank globalPrompt string.")
  }

  const submittedAt = typeof record.submittedAt === "string" && record.submittedAt.trim() ? record.submittedAt : new Date().toISOString()

  return {
    sessionId,
    submittedAt,
    globalPrompt: record.globalPrompt,
  }
}

export function registerProposalAnnotateCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(parent.command("annotate").description("Submit a proposal-wide revision request from structured JSON input (globalPrompt)."))
    .requiredOption("--session-id <id>", "Proposal session id.")
    .requiredOption("--input <file>", "JSON file path, or - to read from stdin.")
    .action(async function proposalAnnotateAction(this: Command, options: ProposalAnnotateOptions) {
      const context = createCommandContext(this, dependencies)
      const sessionId = options.sessionId.trim()
      const loaded = await loadStructuredJson<unknown>(options.input)
      const request = buildAnnotationRequest(sessionId, loaded)
      const response = await context.api.submitAnnotations(sessionId, request)
      const annotationCount = response.annotationCount ?? 1

      if (context.outputJson) {
        context.io.stdout(
          formatJson({
            sessionId,
            message: response.message,
            annotationCount,
          }),
        )
        return
      }

      context.io.stdout(`Proposal annotations submitted\nsessionId        ${sessionId}\nmessage          ${response.message}\nannotationCount  ${annotationCount}\n`)
    })
}
