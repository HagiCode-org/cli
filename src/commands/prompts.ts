import type { Command } from "commander"
import path from "node:path"
import { formatJson } from "../formatters/json"
import type { AppDependencies } from "../runtime/commandContext"
import { CliOperationFailedError } from "../runtime/errors"
import {
  checkPromptIndex,
  findPromptIndexRoot,
  PROMPT_INDEX_RELATIVE_PATH,
  rebuildPromptIndex,
  writeIndexText,
  type PromptIndexChange,
  type PromptIndexDrift,
} from "../runtime/prompts/promptIndex"
import { addRootOption, addWriteOptions, manifestContext, resolveRootOption } from "./manifest/shared"

const ROOT_HELP = "Project root that holds .hagicode/prompts/index.yaml. Default: the nearest parent of the current directory that has one."

/** Groups the field changes by prompt, so the report names each prompt once. */
function groupChanges(changes: readonly PromptIndexChange[]): Array<{ prompt: string; fields: string[] }> {
  const byPrompt = new Map<string, string[]>()
  for (const change of changes) {
    const fields = byPrompt.get(change.prompt) ?? []
    if (!fields.includes(change.field)) {
      fields.push(change.field)
    }
    byPrompt.set(change.prompt, fields)
  }
  return [...byPrompt].map(([prompt, fields]) => ({ prompt, fields }))
}

function describeDrift(drift: readonly PromptIndexDrift[]): string {
  return drift
    .map((item) => {
      if (item.reason === "missing-file") {
        return `  ${item.prompt}: the prompt file is missing`
      }
      return `  ${item.prompt}: ${item.reason} is ${item.actual ?? "absent"}, the file has ${item.expected}`
    })
    .join("\n")
}

export function registerPromptsCommands(program: Command, dependencies: AppDependencies): void {
  const prompts = program
    .command("prompts")
    .description("Maintain the daily prompt index .hagicode/prompts/index.yaml directly on disk. No backend is needed.")

  addRootOption(
    addWriteOptions(
      prompts
        .command("index")
        .description(
          "Rebuild each prompt's sha256, size, version (from its frontmatter) and modifiedAt (last commit, or mtime when the file has uncommitted changes). Only changed values are rewritten. With --check, change nothing and exit 30 when an entry no longer matches its file.",
        )
        .option("--check", "Verify only: write nothing and exit 30 when an entry does not match its prompt file. modifiedAt is not compared."),
    ),
    ROOT_HELP,
  ).action(function promptsIndex(this: Command, options: { root?: string; check?: boolean }) {
    const context = manifestContext(this, dependencies)
    const root = options.root === undefined ? findPromptIndexRoot(process.cwd()) : resolveRootOption(options.root)
    const file = path.join(root, PROMPT_INDEX_RELATIVE_PATH)

    if (options.check === true) {
      const drift = checkPromptIndex(root)
      if (drift.length === 0) {
        context.io.stdout(context.outputJson ? formatJson({ file, upToDate: true, drift: [] }) : `Prompt index is up to date: ${file}\n`)
        return
      }
      const human = `Prompt index is out of date: ${file}\n${describeDrift(drift)}\nRun \`hagi prompts index\` to rebuild it.`
      context.io.stdout(context.outputJson ? formatJson({ file, upToDate: false, drift }) : `${human}\n`)
      throw new CliOperationFailedError(`${file} is out of date: ${drift.length} entr${drift.length > 1 ? "ies" : "y"} do not match.`, { details: { drift } })
    }

    const result = rebuildPromptIndex(root)
    if (result.missing.length > 0) {
      throw new CliOperationFailedError(`${result.missing.length} prompt file${result.missing.length > 1 ? "s" : ""} listed in ${file} ${result.missing.length > 1 ? "are" : "is"} missing; nothing was written.`, {
        details: { missing: result.missing },
      })
    }

    // Write only when a value really changed. Otherwise the file (and its updatedAt) is left alone.
    const written = result.changes.length > 0 && !context.dryRun
    if (written) {
      writeIndexText(result.file, result.text)
    }
    const groups = groupChanges(result.changes)
    const payload = { file, entries: result.entries, written, dryRun: context.dryRun, updatedAt: result.updatedAt, changes: result.changes }
    if (context.outputJson) {
      context.io.stdout(formatJson(payload))
      return
    }
    const header = result.changes.length === 0
      ? `Prompt index is already up to date (${result.entries} entries): ${file}`
      : `${context.dryRun ? "Dry run, nothing written. " : written ? "Prompt index rebuilt. " : ""}${result.entries} entries, ${result.changes.length} field change${result.changes.length > 1 ? "s" : ""} in ${groups.length} prompt${groups.length > 1 ? "s" : ""}: ${file}`
    const lines = groups.map((group) => `  ${group.prompt}: ${group.fields.join(", ")}`)
    context.io.stdout(`${[header, ...lines].join("\n")}\n`)
  })
}
