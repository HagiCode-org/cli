import type { Command } from "commander"
import { addSkillBatchOption, refuseWithBatch, requiredMember, runSkillBatch } from "../skills/batch"
import { formatJson } from "../../formatters/json"
import { collectRepeatable, emitRecord } from "../../formatters/object"
import { renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"

export function registerHagiTaskCommunityCommands(hagitask: Command, dependencies: AppDependencies): void {
  const source = hagitask.command("source").description("Manage HagiTask preset package sources.")

  addJsonOption(source.command("list").description("List configured HagiTask sources.")).action(async function sourceListAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const list = await context.api.listHagiTaskSources()
    if (context.outputJson) {
      context.io.stdout(formatJson(list))
      return
    }
    const items = Array.isArray(list.items) ? (list.items as Array<Record<string, unknown>>) : []
    if (items.length === 0) {
      context.io.stdout("No HagiTask sources configured.\n")
      return
    }
    context.io.stdout(
      `HagiTask sources (${items.length})\n${renderTable(
        [
          { header: "ID", value: (item) => String(item.id ?? "-") },
          { header: "Name", value: (item) => String(item.displayName ?? "-") },
          { header: "Enabled", value: (item) => String(item.enabled ?? false) },
          { header: "Tasks", value: (item) => String(item.taskCount ?? 0) },
          { header: "Status", value: (item) => String(item.status ?? "-") },
        ],
        items,
      )}\n`,
    )
  })

  addJsonOption(
    addSkillBatchOption(source.command("add").description("Add a local HagiTask source directory, or many with --batch."), "{path, name?}"),
  )
    .option("--path <dir>", "Local directory path.")
    .option("--name <display-name>", "Optional display name.")
    .action(async function sourceAddAction(this: Command, raw: { path?: string; name?: string; batch?: string }) {
      if (raw.batch !== undefined) {
        refuseWithBatch(raw, { path: "--path", name: "--name" })
        await runSkillBatch(this, dependencies, raw.batch, {
          members: { path: "text", name: "text" },
          idKey: null,
          defaults: {},
          build: (entry) => ({
            path: requiredMember(entry, "path"),
            displayName: (entry.name as string | undefined)?.trim() || undefined,
          }),
          send: (api, items) => api.addHagiTaskSources(items),
          done: "Added",
        })
        return
      }
      const path = requireOptionValue(raw.path, "--path")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.addHagiTaskSource(path, raw.name?.trim() || undefined), { checkSucceeded: true })
    })

  for (const [sub, enabled] of [
    ["enable", true],
    ["disable", false],
  ] as const) {
    addJsonOption(
      addSkillBatchOption(source.command(sub).description(`${enabled ? "Enable" : "Disable"} a HagiTask source, or many with --batch.`), "a source id or {id}"),
    )
      .option("--id <source-id>", "Source id.")
      .action(async function sourceToggleAction(this: Command, raw: { id?: string; batch?: string }) {
        if (raw.batch !== undefined) {
          refuseWithBatch(raw, { id: "--id" })
          await runSkillBatch(this, dependencies, raw.batch, {
            members: { id: "text" },
            idKey: "id",
            defaults: {},
            build: (entry) => ({ sourceId: requiredMember(entry, "id"), enabled }),
            send: (api, items) => api.setHagiTaskSourcesEnabled(items),
            done: enabled ? "Enabled" : "Disabled",
          })
          return
        }
        const sourceId = requireOptionValue(raw.id, "--id")
        const context = createCommandContext(this, dependencies)
        emitRecord(context, await context.api.setHagiTaskSourceEnabled(sourceId, enabled), { checkSucceeded: true })
      })
  }

  addJsonOption(addSkillBatchOption(source.command("remove").description("Remove a HagiTask source, or many with --batch."), "a source id or {id}"))
    .option("--id <source-id>", "Source id.")
    .action(async function sourceRemoveAction(this: Command, raw: { id?: string; batch?: string }) {
      if (raw.batch !== undefined) {
        refuseWithBatch(raw, { id: "--id" })
        await runSkillBatch(this, dependencies, raw.batch, {
          members: { id: "text" },
          idKey: "id",
          defaults: {},
          build: (entry) => requiredMember(entry, "id"),
          send: (api, ids) => api.removeHagiTaskSources(ids),
          done: "Removed",
        })
        return
      }
      const sourceId = requireOptionValue(raw.id, "--id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.removeHagiTaskSource(sourceId), { checkSucceeded: true })
    })

  addJsonOption(source.command("refresh").description("Refresh all HagiTask sources.")).action(async function sourceRefreshAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.refreshHagiTaskSources())
  })

  addJsonOption(source.command("reorder").description("Set priority order of HagiTask sources."))
    .option("--source-id <id>", "Ordered source id (repeatable).", collectRepeatable, [])
    .action(async function sourceReorderAction(this: Command, raw: { sourceId: string[] }) {
      const ids = raw.sourceId.map((item) => item.trim()).filter((item) => item.length > 0)
      if (ids.length === 0) {
        throw new CliUsageError("Specify at least one --source-id <id>.")
      }
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.updateHagiTaskSourceOrder(ids), { checkSucceeded: true })
    })

  const gallery = hagitask.command("gallery").description("Browse and install HagiTask community gallery tasks.")

  addJsonOption(gallery.command("index").description("Read the HagiTask community gallery index."))
    .option("--refresh", "Force refreshing gallery metadata.")
    .action(async function galleryIndexAction(this: Command, raw: { refresh?: boolean }) {
      const context = createCommandContext(this, dependencies)
      const index = await context.api.getCommunityGalleryIndex(raw.refresh === true)
      if (context.outputJson) {
        context.io.stdout(formatJson(index))
        return
      }
      const tasks = Array.isArray(index.tasks) ? (index.tasks as Array<Record<string, unknown>>) : []
      if (tasks.length === 0) {
        context.io.stdout("No community gallery tasks found.\n")
        return
      }
      context.io.stdout(
        `Community gallery (${tasks.length})\n${renderTable(
          [
            { header: "Task ID", value: (item) => String(item.taskId ?? "-") },
            { header: "Category", value: (item) => String(item.category ?? "-") },
            { header: "Version", value: (item) => String(item.version ?? "-") },
            { header: "Publisher", value: (item) => String(item.publisher ?? "-") },
          ],
          tasks,
        )}\n`,
      )
    })

  addJsonOption(gallery.command("get").description("Read details for one community gallery task."))
    .requiredOption("--task-id <id>", "Task id.")
    .action(async function galleryGetAction(this: Command, raw: { taskId: string }) {
      const taskId = requireOptionValue(raw.taskId, "--task-id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getCommunityGalleryDetail(taskId))
    })

  addJsonOption(gallery.command("install").description("Install a community gallery task."))
    .requiredOption("--task-id <id>", "Task id.")
    .action(async function galleryInstallAction(this: Command, raw: { taskId: string }) {
      const taskId = requireOptionValue(raw.taskId, "--task-id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.installCommunityGalleryTask(taskId), { checkSucceeded: true })
    })

  addJsonOption(gallery.command("upgrade").description("Upgrade an installed community gallery task."))
    .requiredOption("--task-id <id>", "Task id.")
    .action(async function galleryUpgradeAction(this: Command, raw: { taskId: string }) {
      const taskId = requireOptionValue(raw.taskId, "--task-id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.upgradeCommunityGalleryTask(taskId), { checkSucceeded: true })
    })
}
