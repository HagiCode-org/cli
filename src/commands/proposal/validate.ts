import { Command, Option } from "commander"
import { formatJson } from "../../formatters/json"
import { renderKeyValueTable, renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError } from "../../runtime/errors"

type ValidateStage = "start" | "execute" | "archive"

export function registerProposalValidateCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(parent.command("validate").description("Validate whether a proposal session can start, execute, or archive. Exits 30 when invalid."))
    .requiredOption("--session-id <id>", "Proposal session id.")
    .addOption(new Option("--stage <stage>", "Lifecycle stage to validate.").choices(["start", "execute", "archive"]).default("execute"))
    .action(async function proposalValidateAction(this: Command, options: { sessionId: string; stage: ValidateStage }) {
      const sessionId = requireOptionValue(options.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      const result =
        options.stage === "start"
          ? await context.api.validateProposalStart(sessionId)
          : options.stage === "archive"
            ? await context.api.validateProposalArchive(sessionId)
            : await context.api.validateProposalExecute(sessionId)

      if (context.outputJson) {
        context.io.stdout(formatJson({ sessionId, stage: options.stage, ...result }))
      } else {
        const errors = result.errors ?? []
        const warnings = result.warnings ?? []
        const conflicts = result.conflicts ?? []
        const header = renderKeyValueTable([
          ["sessionId", sessionId],
          ["stage", options.stage],
          ["isValid", result.isValid ? "yes" : "no"],
          ["errors", String(errors.length)],
          ["warnings", String(warnings.length)],
          ["conflicts", String(conflicts.length)],
        ])
        const issues = [...errors, ...warnings]
        const issueTable =
          issues.length > 0
            ? `\n${renderTable(
                [
                  { header: "Severity", value: (item) => item.severity },
                  { header: "Code", value: (item) => item.code },
                  { header: "Message", value: (item) => item.message },
                ],
                issues,
              )}`
            : ""
        context.io.stdout(`${header}${issueTable}\n`)
      }

      if (!result.isValid) {
        throw new CliOperationFailedError(`Proposal validation failed for stage '${options.stage}'.`)
      }
    })
}
