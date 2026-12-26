import type { Command } from "commander"
import { registerResourceAcquireCommand } from "./resource/acquire"
import { registerResourceInspectCommands } from "./resource/inspect"
import { registerResourceRegisterCommand } from "./resource/register"
import { registerResourceReleaseCommand } from "./resource/release"
import { registerResourceRunCommand } from "./resource/run"
import type { AppDependencies } from "../../runtime/commandContext"

/** `hagi agent resource`: take turns on shared resources that tests and builds compete for (design D1, D7, D11). */
export function registerAgentResourceCommands(agent: Command, dependencies: AppDependencies): void {
  const resource = agent
    .command("resource")
    .description("Shared resources: list and register them, queue for them (run, acquire, release), and report what a run found.")

  registerResourceInspectCommands(resource, dependencies)
  registerResourceRegisterCommand(resource, dependencies)
  registerResourceRunCommand(resource, dependencies)
  registerResourceAcquireCommand(resource, dependencies)
  registerResourceReleaseCommand(resource, dependencies)
}
