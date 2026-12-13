import type { Command } from "commander"
import { formatJson } from "../formatters/json"
import { renderKeyValueTable } from "../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../runtime/commandContext"
import { CliOperationFailedError } from "../runtime/errors"
import { loadStructuredJson } from "../runtime/inputLoader"

function emitResult(context: ReturnType<typeof createCommandContext>, payload: Record<string, unknown>, failOnSuccessFalse = false): void {
  if (context.outputJson) {
    context.io.stdout(formatJson(payload))
  } else {
    const rows = Object.entries(payload).map(([key, value]) => [key, typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "-")] as [string, string])
    context.io.stdout(`${renderKeyValueTable(rows)}\n`)
  }
  if (failOnSuccessFalse && payload.success === false) {
    throw new CliOperationFailedError(String(payload.message ?? "Magpie operation failed."))
  }
}

export function registerMagpieCommands(program: Command, dependencies: AppDependencies): void {
  const magpie = program.command("magpie").description("Manage Magpie integration configuration, connection status, and model catalog.")

  const config = magpie.command("config").description("Read or save Magpie service configuration.")

  addJsonOption(config.command("get").description("Read current Magpie service configuration.")).action(async function magpieConfigGetAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitResult(context, await context.api.getMagpieConfiguration())
  })

  addJsonOption(config.command("save").description("Save Magpie service configuration from structured JSON input."))
    .requiredOption("--from <json-or-file>", "JSON object, file path, @file, or '-' for stdin.")
    .action(async function magpieConfigSaveAction(this: Command, raw: { from: string }) {
      const from = requireOptionValue(raw.from, "--from")
      const body = await loadStructuredJson<Record<string, unknown>>(from)
      const context = createCommandContext(this, dependencies)
      emitResult(context, await context.api.saveMagpieConfiguration(body))
    })

  addJsonOption(magpie.command("test").description("Test connectivity to the configured Magpie service.")).action(async function magpieTestAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitResult(context, await context.api.testMagpieConnection(), true)
  })

  addJsonOption(magpie.command("status").description("Read Magpie runtime status.")).action(async function magpieStatusAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitResult(context, await context.api.getMagpieStatus())
  })

  addJsonOption(magpie.command("catalog").description("Read the cached Magpie model catalog.")).action(async function magpieCatalogAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitResult(context, await context.api.getMagpieCatalog())
  })

  addJsonOption(magpie.command("refresh").description("Refresh the Magpie model catalog for an executor."))
    .requiredOption("--executor-id <id>", "Executor / Agent CLI id.")
    .option("--from <json-or-file>", "Optional JSON refresh parameters.")
    .action(async function magpieRefreshAction(this: Command, raw: { executorId: string; from?: string }) {
      const executorId = requireOptionValue(raw.executorId, "--executor-id")
      const body = raw.from ? await loadStructuredJson<Record<string, unknown>>(raw.from) : {}
      const context = createCommandContext(this, dependencies)
      emitResult(context, await context.api.refreshMagpieCatalog(executorId, body))
    })
}
