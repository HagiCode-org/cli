import type { Command } from "commander"
import { formatJsonLines, toStoredState } from "../../formatters/data"
import { formatJson } from "../../formatters/json"
import { createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import {
  addScopeOptions,
  addWriterOption,
  dataExit,
  noteTruncated,
  parseDataObject,
  parseExpectRevision,
  parseLimit,
  resolveScope,
  writerIdentity,
  type ScopeOptions,
} from "./shared"

type SetOptions = ScopeOptions & { data?: string; expectRevision?: string }
type HistoryOptions = ScopeOptions & { limit?: string; offset?: string }

export function registerDataStateCommands(data: Command, dependencies: AppDependencies): void {
  const state = data.command("state").description("Run state of a task: one JSON object, replaced as a whole, older versions kept.")

  addScopeOptions(state.command("get <task>").description("Print the current state. Exit 38 when the task has none."))
    .action(async function dataStateGetAction(this: Command, task: string, options: ScopeOptions) {
      const context = createCommandContext(this, dependencies)
      const result = await context.api.getDataState(resolveScope(options, context.env), task)
      const stored = result.found && result.state ? toStoredState(result.state) : undefined
      if (context.outputJson) {
        context.io.stdout(formatJson({ found: result.found, state: stored }))
      } else {
        context.io.stdout(stored ? formatJson(stored) : "Not found.\n")
      }
      if (!result.found) {
        throw dataExit("DATA_NOT_FOUND")
      }
    })

  addWriterOption(addScopeOptions(state.command("set <task>").description("Replace the state.")))
    .option("--data <json>", "The new state as a JSON object (required).")
    .option("--expect-revision <n>", "Refuse (exit 29) unless the current revision is this; 0 means no state yet.")
    .action(async function dataStateSetAction(this: Command, task: string, options: SetOptions) {
      const context = createCommandContext(this, dependencies)
      const saved = await context.api.setDataState({
        scope: resolveScope(options, context.env),
        task,
        stateJson: JSON.stringify(parseDataObject(requireOptionValue(options.data, "--data"))),
        expectRevision: parseExpectRevision(options.expectRevision),
        ...writerIdentity(options, context.env),
      })
      context.io.stdout(context.outputJson ? formatJson(toStoredState(saved)) : `Saved revision ${saved.revision}.\n`)
    })

  addScopeOptions(state.command("history <task>").description("List replaced versions, newest first."))
    .option("--limit <n>", "Most versions to return (default 100).")
    .option("--offset <n>", "Versions to skip.")
    .action(async function dataStateHistoryAction(this: Command, task: string, options: HistoryOptions) {
      const context = createCommandContext(this, dependencies)
      const offset = parseLimit(options.offset, "--offset", 0)
      const result = await context.api.listDataStateHistory({ scope: resolveScope(options, context.env), task, limit: parseLimit(options.limit), offset })
      const items = result.items.map(toStoredState)
      if (context.outputJson) {
        context.io.stdout(formatJson({ items, total: result.total }))
        return
      }
      context.io.stdout(formatJsonLines(items, "No earlier versions."))
      noteTruncated(context, offset + items.length, result.total)
    })
}
