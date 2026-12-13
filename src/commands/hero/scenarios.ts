import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { renderKeyValueTable, renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { loadStructuredJson } from "../../runtime/inputLoader"

function collectValues(value: string, previous: string[] = []): string[] {
  return [...previous, value]
}

function parseIntOption(value: string, flag: string): number {
  if (!/^\d+$/.test(value.trim())) {
    throw new CliUsageError(`${flag} must be a whole number.`)
  }
  return Number(value.trim())
}

function parseOptionalInt(value: string | undefined, flag: string): number | undefined {
  return value === undefined ? undefined : parseIntOption(value, flag)
}

export function registerHeroScenarioCommands(hero: Command, dependencies: AppDependencies): void {
  const scenario = hero.command("scenario").description("Manage Hero scenario rosters and favorite presets.")

  addJsonOption(scenario.command("list").description("List configured Hero scenarios.")).action(async function scenarioListAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const items = (await context.api.listHeroScenarios()) as Array<Record<string, unknown>>
    if (context.outputJson) {
      context.io.stdout(formatJson(items))
      return
    }
    if (items.length === 0) {
      context.io.stdout("No hero scenarios configured.\n")
      return
    }
    context.io.stdout(
      `Hero scenarios (${items.length})\n${renderTable(
        [
          { header: "Script Key", value: (item) => String(item.scriptKey ?? "-") },
          { header: "Version", value: (item) => String(item.version ?? "-") },
          { header: "Heroes", value: (item) => (Array.isArray(item.heroIds) ? item.heroIds.join(", ") : "-") },
        ],
        items,
      )}\n`,
    )
  })

  addJsonOption(scenario.command("selectable").description("List Heroes selectable for scenario rosters.")).action(async function scenarioSelectableAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    const items = (await context.api.listScenarioSelectableHeroes()) as Array<Record<string, unknown>>
    if (context.outputJson) {
      context.io.stdout(formatJson(items))
      return
    }
    if (items.length === 0) {
      context.io.stdout("No selectable heroes found.\n")
      return
    }
    context.io.stdout(
      `Selectable heroes (${items.length})\n${renderTable(
        [
          { header: "ID", value: (item) => String(item.id ?? item.heroId ?? "-") },
          { header: "Name", value: (item) => String(item.name ?? "-") },
          { header: "Executor", value: (item) => String(item.executorType ?? "-") },
        ],
        items,
      )}\n`,
    )
  })

  addJsonOption(scenario.command("save").description("Save the Hero roster assigned to a scenario."))
    .requiredOption("--script-key <key>", "Scenario script key.")
    .option("--hero-id <id>", "Hero id (repeatable).", collectValues, [])
    .option("--expected-version <n>", "Optimistic concurrency version.")
    .action(async function scenarioSaveAction(this: Command, raw: { scriptKey: string; heroId: string[]; expectedVersion?: string }) {
      const scriptKey = requireOptionValue(raw.scriptKey, "--script-key")
      const heroIds = raw.heroId.map((item) => item.trim()).filter((item) => item.length > 0)
      if (heroIds.length === 0) {
        throw new CliUsageError("Specify at least one --hero-id <id>.")
      }
      const expectedVersion = parseOptionalInt(raw.expectedVersion, "--expected-version")
      const context = createCommandContext(this, dependencies)
      const saved = await context.api.saveHeroScenarioRoster(scriptKey, { heroIds, expectedVersion })
      context.io.stdout(
        context.outputJson
          ? formatJson(saved)
          : renderKeyValueTable([["scriptKey", String(saved.scriptKey ?? scriptKey)], ["heroIds", heroIds.join(", ")]]) + "\n",
      )
    })

  const favorite = scenario.command("favorite").description("List, inspect, save, update, delete, and apply scenario favorite presets.")

  addJsonOption(favorite.command("list").description("List saved scenario favorite presets.")).action(async function favoriteListAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const items = (await context.api.listHeroScenarioFavorites()) as Array<Record<string, unknown>>
    if (context.outputJson) {
      context.io.stdout(formatJson(items))
      return
    }
    if (items.length === 0) {
      context.io.stdout("No scenario favorites saved.\n")
      return
    }
    context.io.stdout(
      `Scenario favorites (${items.length})\n${renderTable(
        [
          { header: "ID", value: (item) => String(item.id ?? "-") },
          { header: "Name", value: (item) => String(item.name ?? "-") },
          { header: "Version", value: (item) => String(item.version ?? "-") },
        ],
        items,
      )}\n`,
    )
  })

  addJsonOption(favorite.command("get").description("Read one scenario favorite preset."))
    .requiredOption("--id <id>", "Favorite id.")
    .action(async function favoriteGetAction(this: Command, raw: { id: string }) {
      const id = requireOptionValue(raw.id, "--id")
      const context = createCommandContext(this, dependencies)
      const item = await context.api.getHeroScenarioFavorite(id)
      context.io.stdout(
        context.outputJson
          ? formatJson(item)
          : renderKeyValueTable([["id", String(item.id ?? id)], ["name", String(item.name ?? "-")], ["version", String(item.version ?? "-")]]) + "\n",
      )
    })

  addJsonOption(favorite.command("create").description("Create a scenario favorite preset from current scenario assignments."))
    .requiredOption("--name <name>", "Favorite preset name.")
    .option("--expected-live <json-or-file>", "Optional HeroScenarioFavoriteLiveVersionsDto JSON.")
    .action(async function favoriteCreateAction(this: Command, raw: { name: string; expectedLive?: string }) {
      const name = requireOptionValue(raw.name, "--name")
      const expectedLive = raw.expectedLive ? await loadStructuredJson<Record<string, unknown>>(raw.expectedLive) : undefined
      const context = createCommandContext(this, dependencies)
      const created = await context.api.createHeroScenarioFavorite(name, expectedLive)
      context.io.stdout(
        context.outputJson
          ? formatJson(created)
          : renderKeyValueTable([["id", String(created.id ?? "-")], ["name", String(created.name ?? name)], ["version", String(created.version ?? "-")]]) + "\n",
      )
    })

  addJsonOption(favorite.command("rename").description("Rename a scenario favorite preset."))
    .requiredOption("--id <id>", "Favorite id.")
    .requiredOption("--name <name>", "New favorite preset name.")
    .requiredOption("--expected-version <n>", "Expected favorite version.")
    .action(async function favoriteRenameAction(this: Command, raw: { id: string; name: string; expectedVersion: string }) {
      const id = requireOptionValue(raw.id, "--id")
      const name = requireOptionValue(raw.name, "--name")
      const expectedVersion = parseIntOption(requireOptionValue(raw.expectedVersion, "--expected-version"), "--expected-version")
      const context = createCommandContext(this, dependencies)
      const updated = await context.api.renameHeroScenarioFavorite(id, name, expectedVersion)
      context.io.stdout(
        context.outputJson
          ? formatJson(updated)
          : renderKeyValueTable([["id", String(updated.id ?? id)], ["name", String(updated.name ?? name)], ["version", String(updated.version ?? "-")]]) + "\n",
      )
    })

  addJsonOption(favorite.command("update").description("Overwrite a scenario favorite preset with current live assignments."))
    .requiredOption("--id <id>", "Favorite id.")
    .requiredOption("--expected-version <n>", "Expected favorite version.")
    .option("--expected-live <json-or-file>", "Optional HeroScenarioFavoriteLiveVersionsDto JSON.")
    .action(async function favoriteUpdateAction(this: Command, raw: { id: string; expectedVersion: string; expectedLive?: string }) {
      const id = requireOptionValue(raw.id, "--id")
      const expectedVersion = parseIntOption(requireOptionValue(raw.expectedVersion, "--expected-version"), "--expected-version")
      const expectedLive = raw.expectedLive ? await loadStructuredJson<Record<string, unknown>>(raw.expectedLive) : undefined
      const context = createCommandContext(this, dependencies)
      const updated = await context.api.updateHeroScenarioFavorite(id, expectedVersion, expectedLive)
      context.io.stdout(
        context.outputJson
          ? formatJson(updated)
          : renderKeyValueTable([["id", String(updated.id ?? id)], ["version", String(updated.version ?? "-")]]) + "\n",
      )
    })

  addJsonOption(favorite.command("delete").description("Delete a scenario favorite preset."))
    .requiredOption("--id <id>", "Favorite id.")
    .requiredOption("--expected-version <n>", "Expected favorite version.")
    .action(async function favoriteDeleteAction(this: Command, raw: { id: string; expectedVersion: string }) {
      const id = requireOptionValue(raw.id, "--id")
      const expectedVersion = parseIntOption(requireOptionValue(raw.expectedVersion, "--expected-version"), "--expected-version")
      const context = createCommandContext(this, dependencies)
      const deleted = await context.api.deleteHeroScenarioFavorite(id, expectedVersion)
      context.io.stdout(context.outputJson ? formatJson({ id, deleted }) : `Deleted favorite ${id} (${deleted}).\n`)
    })

  addJsonOption(favorite.command("apply").description("Apply a scenario favorite preset to the live Hero scenarios."))
    .requiredOption("--id <id>", "Favorite id.")
    .requiredOption("--expected-version <n>", "Expected favorite version.")
    .option("--expected-live <json-or-file>", "Optional HeroScenarioFavoriteLiveVersionsDto JSON.")
    .action(async function favoriteApplyAction(this: Command, raw: { id: string; expectedVersion: string; expectedLive?: string }) {
      const id = requireOptionValue(raw.id, "--id")
      const expectedVersion = parseIntOption(requireOptionValue(raw.expectedVersion, "--expected-version"), "--expected-version")
      const expectedLive = raw.expectedLive ? await loadStructuredJson<Record<string, unknown>>(raw.expectedLive) : undefined
      const context = createCommandContext(this, dependencies)
      const applied = await context.api.applyHeroScenarioFavorite(id, expectedVersion, expectedLive)
      context.io.stdout(
        context.outputJson
          ? formatJson(applied)
          : renderKeyValueTable([
              ["favoriteId", String(applied.favoriteId ?? id)],
              ["favoriteVersion", String(applied.favoriteVersion ?? "-")],
              ["scenarios", String(Array.isArray(applied.scenarios) ? applied.scenarios.length : 0)],
            ]) + "\n",
      )
    })
}
