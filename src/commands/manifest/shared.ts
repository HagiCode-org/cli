import path from "node:path"
import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import type { AppDependencies, CliIo } from "../../runtime/commandContext"
import { CliOperationFailedError } from "../../runtime/errors"
import { formatFindings } from "../../runtime/manifest/findings"
import type { Finding } from "../../runtime/manifest/monospecs"

export type ManifestCommandContext = {
  io: CliIo
  outputJson: boolean
  dryRun: boolean
}

export function addRootOption(command: Command, description: string): Command {
  return command.option("--root <directory>", description)
}

export function addWriteOptions(command: Command): Command {
  return command.option("--dry-run", "Validate and show the result without writing the file.").option("--json", "Print JSON.")
}

export function manifestContext(command: Command, dependencies: AppDependencies): ManifestCommandContext {
  const options = command.optsWithGlobals<{ json?: boolean; dryRun?: boolean }>()
  return { io: dependencies.io, outputJson: options.json === true, dryRun: options.dryRun === true }
}

export function resolveRootOption(root: string | undefined): string {
  return path.resolve(root ?? process.cwd())
}

export function printFindings(findings: readonly Finding[]): string {
  return findings.length === 0 ? "" : `\n${formatFindings(findings)}\n`
}

/** Prints the result of a command, then fails with exit code 30 when it holds an error finding. */
export function finishWithFindings(context: ManifestCommandContext, payload: { findings: readonly Finding[] }, human: string, label: string): void {
  context.io.stdout(context.outputJson ? formatJson(payload) : human)
  const errors = payload.findings.filter((finding) => finding.level === "error")
  if (errors.length > 0) {
    throw new CliOperationFailedError(`${label} is invalid: ${errors.length} error${errors.length > 1 ? "s" : ""}.`, { details: { findings: errors } })
  }
}
