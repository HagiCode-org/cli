import { renderKeyValueTable } from "../../formatters/table"
import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { collectRepeatable, emitRecord } from "../../formatters/object"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { loadStructuredJson } from "../../runtime/inputLoader"

export function registerHeroCommunityCommands(hero: Command, dependencies: AppDependencies): void {
  const achievements = hero.command("achievements").description("Read daily/global Hero achievements, user points, or ingest achievement events.")

  addJsonOption(achievements.command("daily").description("Read daily achievement progress.")).action(async function dailyAchievementsAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getDailyAchievements())
  })

  addJsonOption(achievements.command("global").description("Read global achievement progress.")).action(async function globalAchievementsAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getGlobalAchievements())
  })

  addJsonOption(achievements.command("points").description("Read user points balance and totals.")).action(async function userPointsAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getUserPoints())
  })

  addJsonOption(achievements.command("ingest").description("Ingest an achievement event from structured JSON input."))
    .requiredOption("--from <json-or-file>", "JSON AchievementEventRequestDto payload.")
    .action(async function ingestAchievementAction(this: Command, raw: { from: string }) {
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.ingestAchievementEvent(body))
    })

  const template = hero.command("template").description("Browse built-in Hero agent and character templates from the index site.")

  addJsonOption(template.command("agent-manifest").description("Read the agent/soul template manifest.")).action(async function agentManifestAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getAgentTemplateManifest())
  })

  addJsonOption(template.command("agent-types").description("List soul templates for a template type."))
    .requiredOption("--type <template-type>", "Template type.")
    .option("--locale <locale>", "Optional locale filter.")
    .action(async function agentTypesAction(this: Command, raw: { type: string; locale?: string }) {
      const templateType = requireOptionValue(raw.type, "--type")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getAgentTemplateTypeIndex(templateType, raw.locale?.trim() || undefined))
    })

  addJsonOption(template.command("agent").description("Read one agent/soul template detail."))
    .requiredOption("--type <template-type>", "Template type.")
    .requiredOption("--file <file-name>", "Template file name.")
    .action(async function agentDetailAction(this: Command, raw: { type: string; file: string }) {
      const templateType = requireOptionValue(raw.type, "--type")
      const fileName = requireOptionValue(raw.file, "--file")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getAgentTemplateDetail(templateType, fileName))
    })

  addJsonOption(template.command("character-manifest").description("Read the character template manifest.")).action(async function charManifestAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getCharacterTemplateManifest())
  })

  addJsonOption(template.command("character").description("Read one character template detail."))
    .requiredOption("--file <file-name>", "Character template file name.")
    .action(async function charDetailAction(this: Command, raw: { file: string }) {
      const fileName = requireOptionValue(raw.file, "--file")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getCharacterTemplateDetail(fileName))
    })

  const avatar = hero.command("avatar").description("Manage shared custom Hero avatars, avatar plugins, and rotation settings.")

  addJsonOption(avatar.command("catalog").description("Read available Hero avatar plugin catalog.")).action(async function avatarCatalogAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getHeroAvatarCatalog())
  })

  addJsonOption(avatar.command("list").description("List shared custom Hero avatars.")).action(async function avatarListAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const items = await context.api.listSharedCustomAvatars()
    context.io.stdout(context.outputJson ? formatJson(items) : `Shared custom avatars (${items.length}): ${JSON.stringify(items)}\n`)
  })

  addJsonOption(avatar.command("portrait").description("Read the portrait of an avatar: its size and the pictures of each state."))
    .requiredOption("--id <avatar-id>", "Avatar id.")
    .action(async function avatarPortraitAction(this: Command, raw: { id: string }) {
      const avatarId = requireOptionValue(raw.id, "--id")
      const context = createCommandContext(this, dependencies)
      const portrait = await context.api.getHeroAvatarPortrait(avatarId)
      if (context.outputJson) {
        context.io.stdout(formatJson({ portrait: portrait ?? null }))
        return
      }
      if (!portrait) {
        context.io.stdout(`Avatar ${avatarId} has no portrait.\n`)
        return
      }
      const adjutant = portrait.adjutant ? Object.keys(portrait.adjutant.states).sort().join(", ") : "-"
      context.io.stdout(
        `${renderKeyValueTable([
          ["avatarId", portrait.avatarId],
          ["size", `${portrait.width}x${portrait.height}`],
          ["states", Object.keys(portrait.states).sort().join(", ") || "-"],
          ["adjutantStates", adjutant],
        ])}\n`,
      )
    })

  addJsonOption(avatar.command("delete").description("Delete a shared custom Hero avatar."))
    .requiredOption("--id <avatar-id>", "Custom avatar id.")
    .action(async function avatarDeleteAction(this: Command, raw: { id: string }) {
      const avatarId = requireOptionValue(raw.id, "--id")
      const context = createCommandContext(this, dependencies)
      const items = await context.api.deleteSharedCustomAvatar(avatarId)
      context.io.stdout(context.outputJson ? formatJson(items) : `Remaining shared custom avatars: ${items.length}\n`)
    })

  addJsonOption(avatar.command("reorder").description("Reorder shared custom Hero avatars."))
    .option("--avatar-id <id>", "Avatar id in desired order (repeatable).", collectRepeatable, [])
    .action(async function avatarReorderAction(this: Command, raw: { avatarId: string[] }) {
      const ids = raw.avatarId.map((item) => item.trim()).filter((item) => item.length > 0)
      if (ids.length === 0) {
        throw new CliUsageError("Specify at least one --avatar-id <id>.")
      }
      const context = createCommandContext(this, dependencies)
      const items = await context.api.reorderSharedCustomAvatars(ids)
      context.io.stdout(context.outputJson ? formatJson(items) : `Reordered ${items.length} custom avatars.\n`)
    })

  addJsonOption(avatar.command("rotation").description("Read Hero avatar rotation settings.")).action(async function avatarRotationAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getHeroAvatarRotationSettings())
  })

  addJsonOption(avatar.command("apply-rotation").description("Apply Hero avatar rotation assignments from JSON payload."))
    .requiredOption("--from <json-or-file>", "JSON ApplyHeroAvatarRotationDto payload.")
    .action(async function avatarApplyRotationAction(this: Command, raw: { from: string }) {
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      const updated = await context.api.applyHeroAvatarRotation(body)
      context.io.stdout(context.outputJson ? formatJson(updated) : `Applied rotation to ${updated.length} heroes.\n`)
    })

  addJsonOption(avatar.command("plugin-enable").description("Enable or disable an avatar plugin catalog entry."))
    .requiredOption("--catalog-key <key>", "Avatar plugin catalog key.")
    .requiredOption("--enabled <true|false>", "Whether the plugin is enabled.")
    .action(async function avatarPluginEnableAction(this: Command, raw: { catalogKey: string; enabled: string }) {
      const catalogKey = requireOptionValue(raw.catalogKey, "--catalog-key")
      const normalized = raw.enabled.trim().toLowerCase()
      if (normalized !== "true" && normalized !== "false") {
        throw new CliUsageError("--enabled must be true or false.")
      }
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.setAvatarPluginEnablement(catalogKey, normalized === "true"))
    })
}
