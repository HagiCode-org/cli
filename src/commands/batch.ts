import type { Command } from "commander"
import { formatJson } from "../formatters/json"
import { addJsonOption, createCommandContext, type AppDependencies } from "../runtime/commandContext"
import { CliCommandExitError, CliUsageError, EXIT_CODES } from "../runtime/errors"
import { readBatchItems } from "../runtime/inputLoader"

export const MAX_BATCH_COMMANDS = 1000

/** Runs one command line of a batch and answers its exit code. `main.ts` provides it, which keeps this file out of an import cycle. */
export type RunCommandLine = (argv: string[], dependencies: AppDependencies, json: boolean) => Promise<number>

type CommandResult = { index: number; command: string[]; exitCode: number; stdout: string; stderr: string }

function toCommandLine(item: unknown, index: number): string[] {
  if (!Array.isArray(item) || item.length === 0 || !item.every((part) => typeof part === "string")) {
    throw new CliUsageError(`Command ${index} must be a JSON array of strings such as ["backlog","list"].`)
  }

  const line = item[0] === "hagi" ? item.slice(1) : item
  if (line[0] === "batch") {
    throw new CliUsageError(`Command ${index}: a batch cannot run a batch.`)
  }

  return line as string[]
}

/** `hagi batch`: any hagi commands, run one after another in this process. */
export function registerBatchCommand(program: Command, dependencies: AppDependencies, run: RunCommandLine): void {
  addJsonOption(
    program
      .command("batch <file>")
      .description(`Run many hagi commands in one call (- reads stdin). One JSON array of arguments per line, without "hagi"; at most ${MAX_BATCH_COMMANDS}. Not a transaction: finished commands stay done when a later one fails.`),
  )
    .option("--stop-on-error", "Stop at the first command that exits non-zero. The default runs them all.")
    .action(async function batchAction(this: Command, file: string, options: { stopOnError?: boolean }) {
      const context = createCommandContext(this, dependencies)
      // Every line is read and checked before the first one runs.
      const items = await readBatchItems(file, MAX_BATCH_COMMANDS)
      // A single line such as ["data","list"] parses as the array itself: it is one command.
      const commands = items.every((item) => typeof item === "string") ? [items] : items
      const lines = commands.map((item, index) => toCommandLine(item, index + 1))
      const globals = this.optsWithGlobals<{ baseUrl?: string; token?: string; lang?: string }>()
      const inherited = [
        ...(globals.baseUrl ? ["--base-url", globals.baseUrl] : []),
        ...(globals.token ? ["--token", globals.token] : []),
        ...(globals.lang ? ["--lang", globals.lang] : []),
      ]

      const results: CommandResult[] = []
      let failed = 0
      for (const [position, command] of lines.entries()) {
        let stdout = ""
        let stderr = ""
        const io = {
          stdout: (value: string) => {
            stdout += value
          },
          stderr: (value: string) => {
            stderr += value
          },
        }
        const exitCode = await run(["node", "hagi", ...inherited, ...command], { ...dependencies, io }, command.includes("--json"))
        const result = { index: position + 1, command, exitCode, stdout, stderr }
        results.push(result)
        if (!context.outputJson) {
          context.io.stdout(`## ${result.index} ${command.join(" ")} (exit ${exitCode})\n${stdout}`)
          if (stderr) {
            context.io.stderr(stderr)
          }
        }

        if (exitCode !== 0) {
          failed += 1
          if (options.stopOnError) {
            break
          }
        }
      }

      const notRun = lines.length - results.length
      if (context.outputJson) {
        context.io.stdout(formatJson({ results, failed, notRun }))
      } else {
        context.io.stdout(`${results.length - failed} succeeded, ${failed} failed, ${notRun} not run.\n`)
      }

      if (failed > 0) {
        throw new CliCommandExitError("", EXIT_CODES.OPERATION_FAILED, { reported: true })
      }
    })
}
