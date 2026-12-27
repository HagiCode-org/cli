import type { Command } from "commander"
import { createCommandContext, type AppDependencies } from "../../../runtime/commandContext"
import { CliCommandExitError, CliUsageError } from "../../../runtime/errors"
import { createResourceRunEnvironment, runResource } from "../../../runtime/resource/run"
import { parseWholeSeconds } from "../lock/options"
import { claimFromOptions, collectRepeatable } from "./shared"

type ResourceRunCommandOptions = { timeout?: string; with?: string[]; memory?: string; cpu?: string; scope?: string; variant?: string; callback?: boolean }

export function registerResourceRunCommand(parent: Command, dependencies: AppDependencies): void {
  parent
    .command("run")
    .description(
      "Run a command under shared resources: queue for them, run the command in its own scope with a heartbeat, record the run. " +
        "The command's stdout is left alone; the CLI's messages go to stderr. The exit code is the command's.",
    )
    .argument("<name>", "Resource name, for example domain-test.")
    .argument("<command...>", "The command to run, after --.")
    .option("--timeout <seconds>", "Give up waiting in the queue after this many seconds (exit 31; the command does not run).")
    .option("--callback", "Do not wait when queued: nothing runs, exit 33; end your turn and the session is woken to run the command again. Not with --timeout.")
    .option("--with <name>", "Also take this resource, granted together with the first one. Repeatable.", collectRepeatable, [])
    .option("--memory <amount>", "Memory asked for, for example 8GiB. Overrides the definition and the history.")
    .option("--cpu <count>", "CPU count asked for. Overrides the definition.")
    .option("--scope <scope>", "Scope of the resource: directory, project, host or global. Absent means the definition's scope.")
    .option("--variant <name>", "Group the run under this variant, so its history and estimates are kept apart. Absent means default.")
    .action(async function resourceRunAction(this: Command, name: string, command: string[], options: ResourceRunCommandOptions) {
      if (command.length === 0) {
        throw new CliUsageError("resource run needs the command to run after --, for example: resource run domain-test -- npm test.")
      }

      const timeoutSeconds = parseWholeSeconds(options.timeout, "--timeout", 1)
      const claim = claimFromOptions(options)
      const context = createCommandContext(this, dependencies)
      const environment = createResourceRunEnvironment({
        api: context.api,
        env: context.env,
        cwd: process.cwd(),
        stderr: (text) => context.io.stderr(text),
      })
      const exitCode = await runResource(
        { name, command, timeoutSeconds, callback: options.callback === true, with: options.with ?? [], scope: claim.scope, amounts: claim.amounts, variant: claim.variant },
        environment,
      )
      if (exitCode !== 0) {
        throw new CliCommandExitError("", exitCode, { reported: true })
      }
    })
}
