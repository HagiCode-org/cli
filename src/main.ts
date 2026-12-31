import { Command, CommanderError } from "commander"
import { registerActivityCommands } from "./commands/activity"
import { registerAgentCommands } from "./commands/agent"
import { registerBatchCommand } from "./commands/batch"
import { registerChatCommands } from "./commands/chat"
import { registerCommitCommands } from "./commands/commit"
import { registerSessionCommands } from "./commands/session"
import { registerDataCommands } from "./commands/data"
import { registerConfigCommands } from "./commands/config"
import { registerGitCommands } from "./commands/git"
import { registerHagiTaskCommands } from "./commands/hagitask"
import { registerMagpieCommands } from "./commands/magpie"
import { registerMonoSpecsCommands } from "./commands/monospecs"
import { registerCadenceCommands } from "./commands/cadence"
import { registerLoopCommands } from "./commands/loop"
import { registerPromptsCommands } from "./commands/prompts"
import { registerProjectCommands } from "./commands/project"
import { registerProjectFileCommands } from "./commands/projectFile"
import { registerProposalCommands } from "./commands/proposal"
import { registerQuotaCommands } from "./commands/quota"
import { registerSagaCommands } from "./commands/saga"
import { registerSkillsCommands } from "./commands/skills"
import { registerBacklogCommands } from "./commands/backlog"
import { registerSystemCommands } from "./commands/system"
import { registerAdjutantCommands } from "./commands/adjutant"
import { registerHeroCommands } from "./commands/hero"
import { registerUsageCommands } from "./commands/usage"
import { registerVaultCommands } from "./commands/vault"
import { endCommandSpan, startCommandSpan } from "./runtime/otel"
import { createDefaultDependencies, addGlobalApiOptions, type AppDependencies } from "./runtime/commandContext"
import { getActiveBaseUrl } from "./runtime/apiRuntime"
import { CliCommandExitError, CliCommitIncompleteError, CliLockLostError, CliSagaRefusalError, EXIT_CODES, normalizeCliError, renderCliError } from "./runtime/errors"

function inferJsonMode(argv: readonly string[]): boolean {
  return argv.includes("--json")
}

export function createCliApp(dependencies: AppDependencies = createDefaultDependencies(), jsonMode = false): Command {
  const program = new Command()

  program
    .name("hagi")
    .description("HagiCode CLI for project, proposal, Saga, vault, chat, and HagiTask management, plus agent-facing capabilities.")
    .showHelpAfterError()
    .exitOverride()

  program.configureOutput({
    writeOut: (value) => {
      dependencies.io.stdout(value)
    },
    writeErr: (value) => {
      if (!jsonMode) {
        dependencies.io.stderr(value)
      }
    },
    getOutHelpWidth: () => 100,
    getErrHelpWidth: () => 100,
  })

  addGlobalApiOptions(program)
  registerProjectCommands(program, dependencies)
  registerMonoSpecsCommands(program, dependencies)
  registerPromptsCommands(program, dependencies)
  registerProjectFileCommands(program, dependencies)
  registerProposalCommands(program, dependencies)
  registerVaultCommands(program, dependencies)
  registerDataCommands(program, dependencies)
  registerChatCommands(program, dependencies)
  registerSessionCommands(program, dependencies)
  registerHagiTaskCommands(program, dependencies)
  registerCadenceCommands(program, dependencies)
  registerLoopCommands(program, dependencies)
  registerSkillsCommands(program, dependencies)
  registerAgentCommands(program, dependencies)
  registerSagaCommands(program, dependencies)
  registerHeroCommands(program, dependencies)
  registerAdjutantCommands(program, dependencies)
  registerUsageCommands(program, dependencies)
  registerQuotaCommands(program, dependencies)
  registerBacklogCommands(program, dependencies)
  registerActivityCommands(program, dependencies)
  registerCommitCommands(program, dependencies)
  registerGitCommands(program, dependencies)
  registerMagpieCommands(program, dependencies)
  registerConfigCommands(program, dependencies)
  registerSystemCommands(program, dependencies)
  registerBatchCommand(program, dependencies, (argv, inner, json) => runProgram(createCliApp(inner, json), argv, inner, json))

  return program
}

function handleCommanderError(error: CommanderError, dependencies: AppDependencies, jsonMode: boolean): number {
  if (error.exitCode === 0 || error.code === "commander.helpDisplayed" || error.code === "commander.version") {
    return 0
  }

  if (jsonMode) {
    dependencies.io.stderr(
      renderCliError(
        {
          exitCode: EXIT_CODES.USAGE,
          message: error.message,
        },
        { json: true },
      ),
    )
  }

  return EXIT_CODES.USAGE
}

export async function runCli(argv: readonly string[] = process.argv, dependencies: AppDependencies = createDefaultDependencies()): Promise<number> {
  const jsonMode = inferJsonMode(argv)
  const program = createCliApp(dependencies, jsonMode)
  const span = startCommandSpan()
  if (span) {
    program.hook("preAction", (_program, actionCommand) => {
      const names: string[] = []
      for (let command: Command = actionCommand; command.parent; command = command.parent) {
        names.unshift(command.name())
      }
      span.command = names.join(" ")
    })
  }

  const exitCode = await runProgram(program, argv, dependencies, jsonMode)
  await endCommandSpan(span, exitCode)
  return exitCode
}

async function runProgram(program: Command, argv: readonly string[], dependencies: AppDependencies, jsonMode: boolean): Promise<number> {
  try {
    await program.parseAsync([...argv])
    return 0
  } catch (error) {
    if (error instanceof CommanderError) {
      return handleCommanderError(error, dependencies, jsonMode)
    }

    const cliError = normalizeCliError(error, { baseUrl: getActiveBaseUrl() })
    // A lock command that already printed its own reason line (the heartbeat watcher) is not reported a second time.
    const alreadyReported =
      (error instanceof CliLockLostError || error instanceof CliSagaRefusalError || error instanceof CliCommitIncompleteError || error instanceof CliCommandExitError) &&
      error.reported
    if (!alreadyReported) {
      dependencies.io.stderr(renderCliError(cliError, { json: jsonMode }))
    }
    return cliError.exitCode
  }
}
