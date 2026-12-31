import type { Command } from "commander"
import { addSkillBatchOption, refuseWithBatch, requiredMember, runSkillBatch } from "./batch"
import { formatJson } from "../../formatters/json"
import { emitRecord } from "../../formatters/object"
import { renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { loadStructuredJson } from "../../runtime/inputLoader"

export function registerSkillsPresetCommands(skills: Command, dependencies: AppDependencies): void {
  const preset = skills.command("preset").description("Manage installed community preset packages.")

  addJsonOption(preset.command("list").description("List installed community presets.")).action(async function presetListAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const list = await context.api.listCommunityPresets()
    if (context.outputJson) {
      context.io.stdout(formatJson(list))
      return
    }
    const items = Array.isArray(list.items) ? (list.items as Array<Record<string, unknown>>) : []
    if (items.length === 0) {
      context.io.stdout("No community presets installed.\n")
      return
    }
    context.io.stdout(
      `Community presets (${items.length})\n${renderTable(
        [
          { header: "Preset ID", value: (item) => String(item.presetId ?? "-") },
          { header: "Name", value: (item) => String(item.displayName ?? "-") },
          { header: "Version", value: (item) => String(item.version ?? "-") },
          { header: "Enabled", value: (item) => String(item.enabled ?? false) },
        ],
        items,
      )}\n`,
    )
  })

  addJsonOption(preset.command("install").description("Install a community preset from structured JSON payload (archiveBase64)."))
    .requiredOption("--from <json-or-file>", "JSON CommunityPresetInstallRequestDto payload.")
    .action(async function presetInstallAction(this: Command, raw: { from: string }) {
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.installCommunityPreset(body), { checkSucceeded: true })
    })

  for (const [sub, enabled] of [
    ["enable", true],
    ["disable", false],
  ] as const) {
    addJsonOption(
      addSkillBatchOption(
        preset.command(sub).description(`${enabled ? "Enable" : "Disable"} an installed community preset, or many with --batch.`),
        "a preset id or {id}",
      ),
    )
      .option("--id <preset-id>", "Preset id.")
      .action(async function presetToggleAction(this: Command, raw: { id?: string; batch?: string }) {
        if (raw.batch !== undefined) {
          refuseWithBatch(raw, { id: "--id" })
          await runSkillBatch(this, dependencies, raw.batch, {
            members: { id: "text" },
            idKey: "id",
            defaults: {},
            build: (entry) => ({ presetId: requiredMember(entry, "id"), enabled }),
            send: (api, items) => api.setCommunityPresetsEnabled(items),
            done: enabled ? "Enabled" : "Disabled",
          })
          return
        }
        const presetId = requireOptionValue(raw.id, "--id")
        const context = createCommandContext(this, dependencies)
        emitRecord(context, await context.api.setCommunityPresetEnabled(presetId, enabled), { checkSucceeded: true })
      })
  }

  addJsonOption(
    addSkillBatchOption(preset.command("uninstall").description("Uninstall an installed community preset, or many with --batch."), "a preset id or {id}"),
  )
    .option("--id <preset-id>", "Preset id.")
    .action(async function presetUninstallAction(this: Command, raw: { id?: string; batch?: string }) {
      if (raw.batch !== undefined) {
        refuseWithBatch(raw, { id: "--id" })
        await runSkillBatch(this, dependencies, raw.batch, {
          members: { id: "text" },
          idKey: "id",
          defaults: {},
          build: (entry) => requiredMember(entry, "id"),
          send: (api, ids) => api.uninstallCommunityPresets(ids),
          done: "Uninstalled",
        })
        return
      }
      const presetId = requireOptionValue(raw.id, "--id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.uninstallCommunityPreset(presetId), { checkSucceeded: true })
    })

  addJsonOption(preset.command("refresh").description("Refresh community presets cache on the backend.")).action(async function presetRefreshAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.refreshCommunityPresets())
  })

  addJsonOption(preset.command("gallery-install").description("Stream live installation of a community gallery skill."))
    .requiredOption("--id <skill-id>", "Skill id.")
    .requiredOption("--source <source>", "Skill source identifier.")
    .requiredOption("--slug <skill-slug>", "Skill slug.")
    .option("--version <ver>", "Optional skill version.")
    .option("--target <install-target>", "Optional install target.")
    .option("--base-id <skill-base-id>", "Optional target user skill base id.")
    .action(async function presetGalleryInstallAction(
      this: Command,
      raw: { id: string; source: string; slug: string; version?: string; target?: string; baseId?: string },
    ) {
      const id = requireOptionValue(raw.id, "--id")
      const source = requireOptionValue(raw.source, "--source")
      const skillSlug = requireOptionValue(raw.slug, "--slug")
      const context = createCommandContext(this, dependencies)
      const events: Array<Record<string, unknown>> = []

      for await (const event of context.api.streamInstallSkill({
        id,
        source,
        skillSlug,
        ...(raw.version?.trim() ? { version: raw.version.trim() } : {}),
        ...(raw.target?.trim() ? { installTarget: raw.target.trim() } : {}),
        ...(raw.baseId?.trim() ? { skillBaseId: raw.baseId.trim() } : {}),
      })) {
        events.push(event)
        if (!context.outputJson) {
          const line = String(event.latestLine ?? event.userMessage ?? event.diagnosticMessage ?? event.status ?? "")
          context.io.stdout(`[${String(event.eventType ?? "event")}] ${String(event.status ?? "")} ${line}`.trim() + "\n")
        }
      }

      if (context.outputJson) {
        context.io.stdout(formatJson({ skillId: id, events }))
      }
    })
}
