import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { renderKeyValueTable, renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { loadStructuredJson } from "../../runtime/inputLoader"
import { addHeroBatchOption, readEntry, runHeroBatch } from "./batch"

/** One object entry of a model batch; the server checks its fields, so each bad entry is reported on its own. */
function modelEntry(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new CliUsageError("must be a JSON object.")
  }
  return raw as Record<string, unknown>
}

function refuseWithBatch(options: Record<string, unknown>, names: Record<string, string>): void {
  for (const [name, flag] of Object.entries(names)) {
    if (options[name] !== undefined) {
      throw new CliUsageError(`${flag} cannot be used with --batch: put it in the entries.`)
    }
  }
}

function collectValues(value: string, previous: string[] = []): string[] {
  return [...previous, value]
}

function parseOptionalInt(value: string | undefined, flag: string, min = 0): number | undefined {
  if (value === undefined) {
    return undefined
  }
  if (!/^\d+$/.test(value.trim())) {
    throw new CliUsageError(`${flag} must be a whole number.`)
  }
  const parsed = Number(value.trim())
  if (parsed < min) {
    throw new CliUsageError(`${flag} must be at least ${min}.`)
  }
  return parsed
}

export function registerHeroSettingsCommands(hero: Command, dependencies: AppDependencies): void {
  addJsonOption(hero.command("dashboard").description("Read the Hero realtime dashboard cards."))
    .option("--limit <n>", "Maximum number of hero cards to return.")
    .action(async function heroDashboardAction(this: Command, raw: { limit?: string }) {
      const limit = parseOptionalInt(raw.limit, "--limit", 1)
      const context = createCommandContext(this, dependencies)
      const dashboard = await context.api.getHeroRealtimeDashboard(limit)

      if (context.outputJson) {
        context.io.stdout(formatJson(dashboard))
        return
      }

      const items = Array.isArray(dashboard.items) ? (dashboard.items as Array<Record<string, unknown>>) : []
      if (items.length === 0) {
        context.io.stdout("No hero realtime dashboard cards available.\n")
        return
      }

      context.io.stdout(
        `Hero dashboard (${items.length})\n${renderTable(
          [
            { header: "Hero ID", value: (item) => String(item.heroId ?? "-") },
            { header: "Name", value: (item) => String(item.heroName ?? "-") },
            { header: "Executor", value: (item) => String(item.executorType ?? "-") },
            { header: "Rank", value: (item) => String(item.rank ?? "-") },
            { header: "Grade", value: (item) => String(item.grade ?? "-") },
            { header: "Status", value: (item) => String(item.status ?? "-") },
          ],
          items,
        )}\n`,
      )
    })

  const cli = hero.command("cli").description("Enable or disable an Agent CLI provider for Hero creation and execution.")
  for (const [subcommand, isEnabled] of [
    ["enable", true],
    ["disable", false],
  ] as const) {
    addJsonOption(cli.command(subcommand).description(`${isEnabled ? "Enable" : "Disable"} an Agent CLI provider.`))
      .requiredOption("--id <agent-cli-id>", "Agent CLI id.")
      .action(async function heroCliToggleAction(this: Command, raw: { id: string }) {
        const id = requireOptionValue(raw.id, "--id")
        const context = createCommandContext(this, dependencies)
        const result = await context.api.updateHeroAgentCliEnablement(id, isEnabled)
        if (context.outputJson) {
          context.io.stdout(formatJson(result))
          return
        }
        context.io.stdout(renderKeyValueTable([["id", result.id], ["isEnabled", String(result.isEnabled)]]) + "\n")
      })
  }

  addJsonOption(cli.command("clear-icon").description("Clear the custom icon of an Agent CLI provider."))
    .requiredOption("--id <agent-cli-id>", "Agent CLI id.")
    .action(async function heroCliClearIconAction(this: Command, raw: { id: string }) {
      const id = requireOptionValue(raw.id, "--id")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.clearAgentCliIcon(id)
      context.io.stdout(context.outputJson ? formatJson(result) : renderKeyValueTable([["id", result.id], ["cleared", "true"]]) + "\n")
    })

  const model = hero.command("model").description("Create, update, sync, or delete custom Hero model entries.")

  addHeroBatchOption(addJsonOption(model.command("create").description("Create a custom model entry, or many with --batch, from structured JSON input.")), "a CreateHeroModelDto object")
    .option("--from <json-or-file>", "JSON CreateHeroModelDto payload.")
    .action(async function heroModelCreateAction(this: Command, raw: { from?: string; batch?: string }) {
      if (raw.batch !== undefined) {
        refuseWithBatch(raw, { from: "--from" })
        await runHeroBatch(this, dependencies, raw.batch, { build: modelEntry, send: (api, items) => api.createHeroModels(items), done: "Created" })
        return
      }
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      const settings = await context.api.createHeroModel(body)
      context.io.stdout(context.outputJson ? formatJson(settings) : "Model created.\n")
    })

  addHeroBatchOption(addJsonOption(model.command("update").description("Update a custom model entry, or many with --batch, from structured JSON input.")), "{id, plus the UpdateHeroModelDto fields}")
    .option("--id <model-id>", "Model id.")
    .option("--from <json-or-file>", "JSON UpdateHeroModelDto payload.")
    .action(async function heroModelUpdateAction(this: Command, raw: { id?: string; from?: string; batch?: string }) {
      if (raw.batch !== undefined) {
        refuseWithBatch(raw, { id: "--id", from: "--from" })
        await runHeroBatch(this, dependencies, raw.batch, {
          build: (item) => {
            const { id, ...body } = modelEntry(item)
            return { modelId: typeof id === "string" ? id : "", body }
          },
          send: (api, items) => api.updateHeroModels(items),
          done: "Updated",
        })
        return
      }
      const modelId = requireOptionValue(raw.id, "--id")
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      const settings = await context.api.updateHeroModel(modelId, body)
      context.io.stdout(context.outputJson ? formatJson(settings) : `Model ${modelId} updated.\n`)
    })

  addJsonOption(model.command("sync").description("Sync a Hero model entry using an Agent CLI sync token."))
    .requiredOption("--id <model-id>", "Model id.")
    .requiredOption("--agent-cli-id <id>", "Agent CLI id.")
    .requiredOption("--sync-token <token>", "Sync token.")
    .action(async function heroModelSyncAction(this: Command, raw: { id: string; agentCliId: string; syncToken: string }) {
      const modelId = requireOptionValue(raw.id, "--id")
      const agentCliId = requireOptionValue(raw.agentCliId, "--agent-cli-id")
      const syncToken = requireOptionValue(raw.syncToken, "--sync-token")
      const context = createCommandContext(this, dependencies)
      const settings = await context.api.syncHeroModel(modelId, { agentCliId, syncToken })
      context.io.stdout(context.outputJson ? formatJson(settings) : `Model ${modelId} synced.\n`)
    })

  addHeroBatchOption(addJsonOption(model.command("delete").description("Delete a custom Hero model entry, or many with --batch.")), "a model id, or {id, agentCliId}; --agent-cli-id is the default for the entries")
    .option("--id <model-id>", "Model id.")
    .option("--agent-cli-id <id>", "Agent CLI id.")
    .action(async function heroModelDeleteAction(this: Command, raw: { id?: string; agentCliId?: string; batch?: string }) {
      if (raw.batch !== undefined) {
        refuseWithBatch(raw, { id: "--id" })
        await runHeroBatch(this, dependencies, raw.batch, {
          build: (item) => {
            const entry = { agentCliId: raw.agentCliId, ...readEntry(item, { id: "text", agentCliId: "text" }, "id") } as { id?: string; agentCliId?: string }
            return { modelId: entry.id ?? "", agentCliId: entry.agentCliId ?? "" }
          },
          send: (api, items) => api.deleteHeroModels(items),
          done: "Deleted",
        })
        return
      }
      const modelId = requireOptionValue(raw.id, "--id")
      const agentCliId = requireOptionValue(raw.agentCliId, "--agent-cli-id")
      const context = createCommandContext(this, dependencies)
      const settings = await context.api.deleteHeroModel(modelId, agentCliId)
      context.io.stdout(context.outputJson ? formatJson(settings) : `Model ${modelId} deleted.\n`)
    })

  const emergency = hero.command("emergency").description("Read or update the Hero Special Emergency Team roster.")

  addJsonOption(emergency.command("get").description("Read the Special Emergency Team configuration.")).action(async function heroEmergencyGetAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    const team = await context.api.getSpecialEmergencyTeam()
    if (context.outputJson) {
      context.io.stdout(formatJson(team))
      return
    }
    const heroIds = Array.isArray(team.heroIds) ? (team.heroIds as string[]) : []
    context.io.stdout(renderKeyValueTable([["version", String(team.version ?? "-")], ["heroIds", heroIds.join(", ") || "(empty)"]]) + "\n")
  })

  addJsonOption(emergency.command("set").description("Set the Special Emergency Team hero ids."))
    .option("--hero-id <id>", "Hero id (repeatable).", collectValues, [])
    .option("--expected-version <n>", "Optimistic concurrency version.")
    .action(async function heroEmergencySetAction(this: Command, raw: { heroId: string[]; expectedVersion?: string }) {
      const heroIds = raw.heroId.map((item) => item.trim()).filter((item) => item.length > 0)
      if (heroIds.length === 0) {
        throw new CliUsageError("Specify at least one --hero-id <id>.")
      }
      const expectedVersion = parseOptionalInt(raw.expectedVersion, "--expected-version")
      const context = createCommandContext(this, dependencies)
      const updated = await context.api.updateSpecialEmergencyTeam({ heroIds, expectedVersion })
      if (context.outputJson) {
        context.io.stdout(formatJson(updated))
        return
      }
      const ids = Array.isArray(updated.heroIds) ? (updated.heroIds as string[]) : heroIds
      context.io.stdout(renderKeyValueTable([["version", String(updated.version ?? "-")], ["heroIds", ids.join(", ")]]) + "\n")
    })

  const defaultHero = hero.command("default").description("Read or set the global default Hero.")

  addJsonOption(defaultHero.command("get").description("Read the global default Hero setting.")).action(async function heroDefaultGetAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const result = await context.api.getDefaultHero()
    if (context.outputJson) {
      context.io.stdout(formatJson(result))
      return
    }
    context.io.stdout(
      renderKeyValueTable([
        ["heroId", String(result.heroId ?? "-")],
        ["effectiveHeroId", String(result.effectiveHeroId ?? "-")],
      ]) + "\n",
    )
  })

  addJsonOption(defaultHero.command("set").description("Set or clear the global default Hero."))
    .option("--hero-id <id>", "Hero id to make default.")
    .option("--clear", "Clear the explicit default Hero.")
    .action(async function heroDefaultSetAction(this: Command, raw: { heroId?: string; clear?: boolean }) {
      const heroId = raw.heroId?.trim() || undefined
      if (!raw.clear && !heroId) {
        throw new CliUsageError("Specify --hero-id <id> or --clear.")
      }
      if (raw.clear && heroId) {
        throw new CliUsageError("Pass either --hero-id <id> or --clear, not both.")
      }
      const context = createCommandContext(this, dependencies)
      const result = await context.api.setDefaultHero(raw.clear ? undefined : heroId)
      if (context.outputJson) {
        context.io.stdout(formatJson(result))
        return
      }
      context.io.stdout(renderKeyValueTable([["heroId", result.heroId ?? "(cleared)"]]) + "\n")
    })
}
