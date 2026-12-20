import { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatSessionContinuationHuman } from "../../formatters/sessionContinuation"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"

/** The targets the backend accepts for a continuation, the same words `GetSessionContinuation` checks. */
export const CONTINUATION_TARGET_KINDS = ["proposal", "session", "hagitask"] as const

function collectValues(value: string, previous: string[]): string[] {
  return [...previous, value]
}

/** The target kind, trimmed and lowercased, or a usage error before any network call. */
export function parseContinuationTargetKind(raw: string): string {
  const value = requireOptionValue(raw, "--target-kind").toLowerCase()
  if (!(CONTINUATION_TARGET_KINDS as readonly string[]).includes(value)) {
    throw new CliUsageError(`--target-kind must be one of: ${CONTINUATION_TARGET_KINDS.join(", ")}.`)
  }
  return value
}

/**
 * Registers `session continuation`: the text that carries a session's outcome into a new proposal, session or HagiTask,
 * with the repositories and vaults it may edit or only reference. Read-only, though the backend may summarize the
 * conversation first, so it can take a while.
 */
export function registerSessionContinuationCommand(session: Command, dependencies: AppDependencies): void {
  addJsonOption(
    session
      .command("continuation")
      .description("Read the continuation text of a session for a target: proposal, session or hagitask. Read-only; the backend may summarize the conversation first.")
      .requiredOption("--session-id <id>", "Source session id.")
      .requiredOption("--target-kind <kind>", "Where the text goes: proposal, session or hagitask.")
      .option("--locale <locale>", "Language of the text, for example zh-CN.")
      .option("--next-step <text>", "A next step to include in the text; repeatable.", collectValues, []),
  ).action(async function sessionContinuationAction(
    this: Command,
    raw: { sessionId: string; targetKind: string; locale?: string; nextStep: string[] },
  ) {
    const sessionId = requireOptionValue(raw.sessionId, "--session-id")
    const targetKind = parseContinuationTargetKind(raw.targetKind)
    const locale = raw.locale?.trim() || undefined
    const nextSteps = raw.nextStep.map((step) => step.trim()).filter((step) => step !== "")

    const context = createCommandContext(this, dependencies)
    const response = await context.api.getSessionContinuation(sessionId, { targetKind, locale, nextSteps })
    context.io.stdout(context.outputJson ? formatJson(response) : formatSessionContinuationHuman(response))
  })
}
