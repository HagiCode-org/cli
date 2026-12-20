import type { Command } from "commander"
import type { AppDependencies } from "../runtime/commandContext"
import { registerSessionContinuationCommand } from "./session/continuation"
import { registerSessionTelemetryCommands } from "./session/telemetry"

/**
 * `hagi session`: read-only views that work on any session, whether a chat, a proposal or a HagiTask run. The session id
 * is the same in every family, so these live here rather than under one of them.
 */
export function registerSessionCommands(program: Command, dependencies: AppDependencies): void {
  const session = program.command("session").description("Read-only views of any chat, proposal or HagiTask session: continuation text and session telemetry.")

  registerSessionContinuationCommand(session, dependencies)
  registerSessionTelemetryCommands(session, dependencies)
}
