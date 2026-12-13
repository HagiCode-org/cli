import type { Command } from "commander"
import { formatJson } from "../formatters/json"
import { emitRecord } from "../formatters/object"
import { renderTable } from "../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../runtime/commandContext"
import { loadStructuredJson } from "../runtime/inputLoader"

export function registerConfigCommands(program: Command, dependencies: AppDependencies): void {
  const config = program.command("config").description("Manage HagiCode frontend settings, standard phrases, favorites, and quick actions.")

  const frontend = config.command("frontend").description("Read, update, or reset frontend configuration and notification settings.")

  addJsonOption(frontend.command("get").description("Read frontend configuration.")).action(async function frontendGetAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getFrontendConfig())
  })

  addJsonOption(frontend.command("set").description("Update frontend configuration from structured JSON input."))
    .requiredOption("--from <json-or-file>", "JSON UpdateFrontendConfigRequestDto payload.")
    .action(async function frontendSetAction(this: Command, raw: { from: string }) {
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.updateFrontendConfig(body))
    })

  addJsonOption(frontend.command("reset-notifications").description("Reset notification settings to defaults.")).action(
    async function frontendResetNotificationsAction(this: Command) {
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.resetNotificationSettings())
    },
  )

  const phrases = config.command("phrases").description("Read or update global standard phrase configuration.")

  addJsonOption(phrases.command("get").description("Read standard phrase configuration.")).action(async function phrasesGetAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getStandardPhrases())
  })

  addJsonOption(phrases.command("set").description("Update standard phrase configuration from structured JSON input."))
    .requiredOption("--from <json-or-file>", "JSON StandardPhraseConfigurationDto payload.")
    .action(async function phrasesSetAction(this: Command, raw: { from: string }) {
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.updateStandardPhrases(body))
    })

  const favorite = config.command("favorite").description("List, inspect, create, update, or delete saved favorites in a catalog.")

  addJsonOption(favorite.command("list").description("List favorites in a catalog."))
    .requiredOption("--catalog-id <id>", "Catalog id.")
    .option("--session-id <id>", "Optional session id filter.")
    .action(async function favoriteListAction(this: Command, raw: { catalogId: string; sessionId?: string }) {
      const catalogId = requireOptionValue(raw.catalogId, "--catalog-id")
      const context = createCommandContext(this, dependencies)
      const list = await context.api.listFavorites(catalogId, raw.sessionId?.trim() || undefined)
      if (context.outputJson) {
        context.io.stdout(formatJson(list))
        return
      }
      const items = Array.isArray(list.items) ? (list.items as Array<Record<string, unknown>>) : []
      if (items.length === 0) {
        context.io.stdout("No favorites found.\n")
        return
      }
      context.io.stdout(
        `Favorites (${items.length})\n${renderTable(
          [
            { header: "ID", value: (item) => String(item.id ?? "-") },
            { header: "Name", value: (item) => String(item.name ?? "-") },
            { header: "Catalog", value: (item) => String(item.catalogId ?? catalogId) },
          ],
          items,
        )}\n`,
      )
    })

  addJsonOption(favorite.command("get").description("Read a favorite item."))
    .requiredOption("--id <id>", "Favorite id.")
    .requiredOption("--catalog-id <id>", "Catalog id.")
    .option("--session-id <id>", "Optional session id.")
    .action(async function favoriteGetAction(this: Command, raw: { id: string; catalogId: string; sessionId?: string }) {
      const context = createCommandContext(this, dependencies)
      emitRecord(
        context,
        await context.api.getFavorite(requireOptionValue(raw.id, "--id"), requireOptionValue(raw.catalogId, "--catalog-id"), raw.sessionId?.trim() || undefined),
      )
    })

  addJsonOption(favorite.command("create").description("Create a favorite item from structured JSON input."))
    .requiredOption("--from <json-or-file>", "JSON CreateFavoriteRequestDto payload.")
    .action(async function favoriteCreateAction(this: Command, raw: { from: string }) {
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.createFavorite(body))
    })

  addJsonOption(favorite.command("update").description("Update a favorite item from structured JSON input."))
    .requiredOption("--id <id>", "Favorite id.")
    .requiredOption("--catalog-id <id>", "Catalog id.")
    .option("--session-id <id>", "Optional session id.")
    .requiredOption("--from <json-or-file>", "JSON UpdateFavoriteRequestDto payload.")
    .action(async function favoriteUpdateAction(this: Command, raw: { id: string; catalogId: string; sessionId?: string; from: string }) {
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitRecord(
        context,
        await context.api.updateFavorite(
          requireOptionValue(raw.id, "--id"),
          requireOptionValue(raw.catalogId, "--catalog-id"),
          raw.sessionId?.trim() || undefined,
          body,
        ),
      )
    })

  addJsonOption(favorite.command("delete").description("Delete a favorite item."))
    .requiredOption("--id <id>", "Favorite id.")
    .requiredOption("--catalog-id <id>", "Catalog id.")
    .option("--session-id <id>", "Optional session id.")
    .action(async function favoriteDeleteAction(this: Command, raw: { id: string; catalogId: string; sessionId?: string }) {
      const context = createCommandContext(this, dependencies)
      emitRecord(
        context,
        await context.api.deleteFavorite(requireOptionValue(raw.id, "--id"), requireOptionValue(raw.catalogId, "--catalog-id"), raw.sessionId?.trim() || undefined),
      )
    })

  const quickAction = config.command("quick-action").description("List configured quick actions or execute one on a project.")

  addJsonOption(quickAction.command("list").description("List available quick action configurations.")).action(async function quickActionListAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    const result = await context.api.getQuickActionConfigs()
    if (context.outputJson) {
      context.io.stdout(formatJson(result))
      return
    }
    const commands = Array.isArray(result.commands) ? (result.commands as Array<Record<string, unknown>>) : []
    if (commands.length === 0) {
      context.io.stdout("No quick action commands configured.\n")
      return
    }
    context.io.stdout(
      `Quick actions (${commands.length})\n${renderTable(
        [
          { header: "Type", value: (item) => String(item.actionType ?? "-") },
          { header: "Name", value: (item) => String(item.displayName ?? "-") },
          { header: "Category", value: (item) => String(item.category ?? "-") },
          { header: "Timeout", value: (item) => String(item.timeoutSeconds ?? "-") },
        ],
        commands,
      )}\n`,
    )
  })

  addJsonOption(quickAction.command("run").description("Execute a quick action command from structured JSON input."))
    .requiredOption("--from <json-or-file>", "JSON QuickActionCommandDto payload.")
    .action(async function quickActionRunAction(this: Command, raw: { from: string }) {
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.executeQuickAction(body), { checkSuccess: true })
    })

  const docs = config.command("docs").description("Read documentation & provider promotion presets.")

  addJsonOption(docs.command("index").description("Read the docs preset index.")).action(async function docsIndexAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getDocsPresetIndex())
  })

  addJsonOption(docs.command("provider").description("Read a provider docs preset."))
    .requiredOption("--type <preset-type>", "Preset type.")
    .requiredOption("--file <provider-file>", "Provider file name.")
    .action(async function docsProviderAction(this: Command, raw: { type: string; file: string }) {
      const context = createCommandContext(this, dependencies)
      emitRecord(
        context,
        await context.api.getDocsProviderPreset(requireOptionValue(raw.type, "--type"), requireOptionValue(raw.file, "--file")),
      )
    })

  addJsonOption(config.command("voice-reminders").description("Read the voice reminder plugin and sound catalog.")).action(
    async function voiceRemindersAction(this: Command) {
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getVoiceReminderCatalog())
    },
  )

  addJsonOption(config.command("chat-profile").description("Read the current user chat profile settings.")).action(async function chatProfileAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getChatProfile())
  })

  const doubao = config.command("doubao").description("Check Doubao voice input status or test Doubao credentials.")

  addJsonOption(doubao.command("status").description("Read Doubao voice input service status.")).action(async function doubaoStatusAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getDoubaoInputStatus())
  })

  addJsonOption(doubao.command("test").description("Test Doubao voice connection from structured JSON ClientConfigDto."))
    .requiredOption("--from <json-or-file>", "JSON ClientConfigDto payload.")
    .action(async function doubaoTestAction(this: Command, raw: { from: string }) {
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.testDoubaoConnection(body), { checkSuccess: true })
    })

  const images = config.command("images").description("Inspect or delete uploaded images scoped by session or owner id.")

  addJsonOption(images.command("list").description("List images belonging to a session or owner."))
    .requiredOption("--session-id <id>", "Session or owner id.")
    .action(async function imagesListAction(this: Command, raw: { sessionId: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      const items = (await context.api.getSessionImages(sessionId)) as Array<Record<string, unknown>>
      if (context.outputJson) {
        context.io.stdout(formatJson(items))
        return
      }
      if (items.length === 0) {
        context.io.stdout("No images found.\n")
        return
      }
      context.io.stdout(
        `Images (${items.length})\n${renderTable(
          [
            { header: "Image ID", value: (item) => String(item.imageId ?? "-") },
            { header: "File", value: (item) => String(item.fileName ?? "-") },
            { header: "Type", value: (item) => String(item.contentType ?? "-") },
            { header: "Size", value: (item) => String(item.fileSize ?? "-") },
          ],
          items,
        )}\n`,
      )
    })

  addJsonOption(images.command("get").description("Read metadata for one image."))
    .requiredOption("--session-id <id>", "Session or owner id.")
    .requiredOption("--image-id <id>", "Image id.")
    .action(async function imagesGetAction(this: Command, raw: { sessionId: string; imageId: string }) {
      const context = createCommandContext(this, dependencies)
      emitRecord(
        context,
        await context.api.getImageInfo(requireOptionValue(raw.sessionId, "--session-id"), requireOptionValue(raw.imageId, "--image-id")),
      )
    })

  addJsonOption(images.command("delete").description("Delete an uploaded image."))
    .requiredOption("--session-id <id>", "Session or owner id.")
    .requiredOption("--image-id <id>", "Image id.")
    .action(async function imagesDeleteAction(this: Command, raw: { sessionId: string; imageId: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const imageId = requireOptionValue(raw.imageId, "--image-id")
      const context = createCommandContext(this, dependencies)
      const deleted = await context.api.deleteImage(sessionId, imageId)
      context.io.stdout(context.outputJson ? formatJson({ sessionId, imageId, deleted }) : `Deleted image ${imageId}: ${deleted}.\n`)
    })

  addJsonOption(config.command("hagi-input").description("Persist a Hagi input message record on the backend."))
    .option("--content <text>", "Input message content.")
    .option("--source-context <text>", "Optional source context.")
    .option("--timestamp <iso>", "Optional RFC 3339 timestamp.")
    .action(async function hagiInputAction(this: Command, raw: { content?: string; sourceContext?: string; timestamp?: string }) {
      const context = createCommandContext(this, dependencies)
      emitRecord(
        context,
        await context.api.persistHagiInput({
          ...(raw.content !== undefined ? { content: raw.content } : {}),
          ...(raw.sourceContext !== undefined ? { sourceContext: raw.sourceContext } : {}),
          ...(raw.timestamp?.trim() ? { timestamp: raw.timestamp.trim() } : {}),
        }),
      )
    })
}
