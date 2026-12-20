import type { Command } from "commander"
import { formatCadenceDeciderFireHuman } from "../../formatters/cadence"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"

const SESSION_ID_ENV = "HAGI_SESSION_ID"

type FireOptions = {
  triggerId: string
  taskId: string
  session?: string
}

/**
 * The call a decider session makes. The caller is identified by its own session id (`--session`, else HAGI_SESSION_ID); the
 * server resolves the project from that session. A refusal is a normal backend answer: it is printed, then the command exits 30
 * so a script or agent can tell it apart from an accepted fire.
 */
export function registerCadenceFireCommand(cadence: Command, dependencies: AppDependencies): void {
  addJsonOption(
    cadence
      .command("fire")
      .description(
        "Decider call: fire one bound HagiTask definition of your own trigger. Run it inside the decider session; the session is --session, else HAGI_SESSION_ID. Exits 30 when the call is refused.",
      ),
  )
    .requiredOption("--trigger-id <id>", "The trigger whose decider you are.")
    .requiredOption("--task-id <id>", "The HagiTask definition to fire. It must be an enabled binding of the trigger.")
    .option("--session <id>", "Your own session id. Defaults to HAGI_SESSION_ID.")
    .action(async function cadenceFireAction(this: Command, options: FireOptions) {
      const context = createCommandContext(this, dependencies)
      const sessionId = options.session?.trim() || context.env[SESSION_ID_ENV]?.trim() || ""
      if (!sessionId) {
        throw new CliUsageError("cadence fire requires --session <id>, or HAGI_SESSION_ID set to your session ID.")
      }

      const result = await context.api.cadenceDeciderFire({
        triggerId: requireOptionValue(options.triggerId, "--trigger-id"),
        hagiTaskId: requireOptionValue(options.taskId, "--task-id"),
        sessionId,
      })
      context.io.stdout(context.outputJson ? formatJson(result) : formatCadenceDeciderFireHuman(result))

      if (!result.accepted) {
        throw new CliOperationFailedError(`Fire refused: ${result.reason ?? "unknown"}${result.message ? ` - ${result.message}` : ""}`, { details: result })
      }
    })
}
