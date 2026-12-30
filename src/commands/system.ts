import type { Command } from "commander"
import type { ReleaseNotes } from "../runtime/systemTypes"
import { formatJson } from "../formatters/json"
import { emitRecord } from "../formatters/object"
import { renderKeyValueTable, renderTable } from "../formatters/table"
import { addJsonOption, createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies } from "../runtime/commandContext"
import { CliUsageError } from "../runtime/errors"
import { loadStructuredJson } from "../runtime/inputLoader"

const RESTART_DELAY_UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 }
const MIN_RESTART_DELAY_SECONDS = 1
const MAX_RESTART_DELAY_SECONDS = 86400

/**
 * `--in` of `system announce-restart`: a number of seconds, or a number with s, m, h or d (`5m`, `2h`). Returns seconds.
 * Only 1 second to 24 hours is accepted; the server refuses the same range, so the usage error comes first.
 */
export function parseRestartDelaySeconds(raw: string): number {
  const match = /^(\d+)([smhd])?$/.exec(raw.trim())
  if (!match) {
    throw new CliUsageError("--in takes a duration: a number of seconds, or a number with s, m, h or d, for example 5m or 2h.")
  }

  const seconds = Number(match[1]) * RESTART_DELAY_UNIT_SECONDS[match[2] ?? "s"]
  if (seconds < MIN_RESTART_DELAY_SECONDS || seconds > MAX_RESTART_DELAY_SECONDS) {
    throw new CliUsageError("--in must be between 1 second and 24 hours, for example 30s, 5m or 2h.")
  }
  return seconds
}

function emitObject(context: ReturnType<typeof createCommandContext>, payload: Record<string, unknown>): void {
  if (context.outputJson) {
    context.io.stdout(formatJson(payload))
    return
  }
  const rows = Object.entries(payload).map(([key, value]) => [key, typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "-")] as [string, string])
  context.io.stdout(`${renderKeyValueTable(rows)}\n`)
}

function formatReleaseNotesHuman(notes: ReleaseNotes): string {
  const lines = [`Release notes ${notes.version}`]
  if (notes.repositories.length === 0) {
    lines.push("No features or fixes in this version.")
  }
  for (const repository of notes.repositories) {
    lines.push("", `${repository.name} (${repository.commitCount} commits${repository.truncated ? ", list truncated" : ""})`)
    for (const [heading, entries] of [["Features", repository.features], ["Fixes", repository.fixes]] as const) {
      if (entries.length > 0) {
        lines.push(`  ${heading}`, ...entries.map((entry) => `    - ${entry.scope ? `${entry.scope}: ` : ""}${entry.description} (${entry.sha})`))
      }
    }
  }
  return `${lines.join("\n")}\n`
}

export function registerSystemCommands(program: Command, dependencies: AppDependencies): void {
  const system = program.command("system").description("Inspect HagiCode runtime environment, versions, Agent CLI metadata, and planning direction defaults.")

  addJsonOption(system.command("info").description("Read system deployment and container environment info.")).action(async function systemInfoAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitObject(context, await context.api.getSystemInfo())
  })

  addJsonOption(
    system.command("paths").description("Read this server instance's data, config, log, and listen paths. Agents use it instead of reading server environment variables."),
  ).action(async function systemPathsAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitObject(context, await context.api.getInstancePaths())
  })

  addJsonOption(system.command("container").description("Read container runtime settings reported by the server.")).action(async function systemContainerAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitObject(context, await context.api.getContainerSettings())
  })

  addJsonOption(system.command("deployment").description("Read deployment mode metadata reported by the server.")).action(async function systemDeploymentAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitObject(context, await context.api.getDeploymentInfo())
  })

  addJsonOption(system.command("release-notes").description("Read the release notes packaged with the server. A server run from source has none.")).action(
    async function systemReleaseNotesAction(this: Command) {
      const context = createCommandContext(this, dependencies)
      const notes = await context.api.getReleaseNotes()
      context.io.stdout(context.outputJson ? formatJson(notes) : formatReleaseNotesHuman(notes))
    },
  )

  addJsonOption(system.command("version").description("Read server version info, index, available channels, or channel validation."))
    .option("--latest", "Query the latest available version from release metadata.")
    .option("--channel <name>", "Release channel filter (with --latest or --list-versions).")
    .option("--list-channels", "List available update channels.")
    .option("--list-versions", "List available versions for --channel.")
    .option("--index", "Read the full version index.")
    .option("--validate-channel <channel>", "Validate version ordering for a channel.")
    .action(async function systemVersionAction(
      this: Command,
      raw: { latest?: boolean; channel?: string; listChannels?: boolean; listVersions?: boolean; index?: boolean; validateChannel?: string },
    ) {
      const channel = raw.channel?.trim() || undefined
      const context = createCommandContext(this, dependencies)

      if (raw.index) {
        emitObject(context, await context.api.getVersionIndex())
        return
      }

      if (raw.validateChannel?.trim()) {
        emitObject(context, await context.api.validateChannelOrdering(raw.validateChannel.trim()))
        return
      }

      if (raw.listChannels) {
        const channels = await context.api.getAvailableChannels()
        context.io.stdout(context.outputJson ? formatJson(channels) : `Channels (${channels.length}): ${JSON.stringify(channels)}\n`)
        return
      }

      if (raw.listVersions) {
        const versions = await context.api.getVersionsForChannel(channel)
        context.io.stdout(context.outputJson ? formatJson(versions) : `Versions (${versions.length}): ${JSON.stringify(versions)}\n`)
        return
      }

      if (raw.latest || channel !== undefined) {
        emitObject(context, await context.api.getLatestVersion(channel))
        return
      }

      emitObject(context, await context.api.getVersionInfo())
    })

  addJsonOption(system.command("promotes").description("Read server promotions and announcements.")).action(
    async function systemPromotesAction(this: Command) {
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getSystemPromotes())
    },
  )

  addJsonOption(system.command("cli-metadata").description("Read Agent CLI and developer tool metadata from the server.")).action(
    async function systemCliMetadataAction(this: Command) {
      const context = createCommandContext(this, dependencies)
      const metadata = await context.api.getAgentCliMetadata()

      if (context.outputJson) {
        context.io.stdout(formatJson(metadata))
        return
      }

      const clis = Array.isArray(metadata.clis) ? (metadata.clis as Array<Record<string, unknown>>) : []
      const tools = Array.isArray(metadata.tools) ? (metadata.tools as Array<Record<string, unknown>>) : []
      const cliTable =
        clis.length > 0
          ? renderTable(
              [
                { header: "CLI", value: (item) => String(item.id ?? item.name ?? "-") },
                { header: "Family", value: (item) => String(item.family ?? "-") },
                { header: "Provider", value: (item) => String(item.providerType ?? "-") },
              ],
              clis,
            )
          : "No CLIs recorded."
      context.io.stdout(`Agent CLI metadata (schema ${String(metadata.schemaVersion ?? "-")}, ${clis.length} CLIs, ${tools.length} tools)\n${cliTable}\n`)
    },
  )

  const planning = system.command("planning-directions").description("List planning directions, and read or update their global defaults per Agent CLI.")

  addJsonOption(planning.command("get").description("Read global default planning directions.")).action(async function planningGetAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitObject(context, await context.api.getPlanningDirectionDefaults())
  })

  addJsonOption(planning.command("list").description("List the planning direction catalog (the ids that planning-directions set accepts). Icons are left out."))
    .option("--locale <locale>", "Language of the labels, for example zh-CN. Default en-US.")
    .action(async function planningListAction(this: Command, raw: { locale?: string }) {
      const context = createCommandContext(this, dependencies)
      const found = await context.api.listPlanningDirections(normalizeOptionalString(raw.locale))
      const directions = found.map(({ icon: _icon, ...direction }) => direction)
      if (context.outputJson) {
        context.io.stdout(formatJson({ directions }))
        return
      }
      if (directions.length === 0) {
        context.io.stdout("No planning directions found.\n")
        return
      }
      context.io.stdout(
        `${renderTable(
          [
            { header: "ID", value: (item) => item.id },
            { header: "Label", value: (item) => item.label },
            { header: "Default", value: (item) => (item.defaultEnabled ? "yes" : "no") },
          ],
          directions,
        )}\n`,
      )
    })

  addJsonOption(planning.command("set").description("Update global default planning directions from structured JSON input."))
    .requiredOption("--from <json-or-file>", "JSON ProposalPlanningDirectionDefaultsDto payload.")
    .action(async function planningSetAction(this: Command, raw: { from: string }) {
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitObject(context, await context.api.updatePlanningDirectionDefaults(body))
    })

  addJsonOption(system.command("time").description("Read current server UTC/local time, time zone, and day boundaries.")).action(
    async function systemTimeAction(this: Command) {
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getServerTime())
    },
  )

  addJsonOption(
    system
      .command("announce-restart")
      .description(
        "Announce that this server will restart in the given time. Subscribers of system.restarting get a notice before it. The server does not restart itself.",
      ),
  )
    .option("--in <duration>", "When the restart happens, from now: seconds, or a number with s, m, h or d. 1 second to 24 hours. Default 5m.", "5m")
    .option("--note <text>", "Why the restart happens. Shown in the notice.")
    .action(async function systemAnnounceRestartAction(this: Command, raw: { in: string; note?: string }) {
      const delaySeconds = parseRestartDelaySeconds(raw.in)
      const context = createCommandContext(this, dependencies)
      const announced = await context.api.announceRestart({ delaySeconds, note: normalizeOptionalString(raw.note) })
      emitObject(context, announced)
    })

  const diagnostics = system.command("diagnostics").description("Inspect runtime counters, concurrency limits/overclock, and DLC debug state.")

  addJsonOption(diagnostics.command("counters").description("Read global runtime counters snapshot.")).action(async function diagCountersAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getGlobalCounters())
  })

  addJsonOption(diagnostics.command("concurrency").description("Read current concurrent session status.")).action(async function diagConcurrencyAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getConcurrencyStatus())
  })

  addJsonOption(diagnostics.command("limit").description("Read effective concurrent session limit.")).action(async function diagLimitAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    const limit = await context.api.getConcurrencyLimit()
    context.io.stdout(context.outputJson ? formatJson({ limit }) : renderKeyValueTable([["concurrencyLimit", String(limit)]]) + "\n")
  })

  addJsonOption(diagnostics.command("overclock").description("Trigger concurrency overclock on the server.")).action(async function diagOverclockAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.activateConcurrencyOverclock())
  })

  addJsonOption(diagnostics.command("dlc-get").description("Read DLC debug state."))
    .option("--dlc-id <id>", "Optional DLC id.")
    .action(async function diagDlcGetAction(this: Command, raw: { dlcId?: string }) {
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getDlcDebugState(raw.dlcId?.trim() || undefined))
    })

  addJsonOption(diagnostics.command("dlc-set").description("Update DLC debug state."))
    .option("--dlc-id <id>", "Optional DLC id.")
    .option("--disabled <true|false>", "Whether the DLC is disabled (true or false).")
    .action(async function diagDlcSetAction(this: Command, raw: { dlcId?: string; disabled?: string }) {
      let isDisabled: boolean | undefined
      if (raw.disabled !== undefined) {
        const normalized = raw.disabled.trim().toLowerCase()
        if (normalized !== "true" && normalized !== "false") {
          throw new CliUsageError("--disabled must be true or false.")
        }
        isDisabled = normalized === "true"
      }
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.updateDlcDebugState({ dlcId: raw.dlcId?.trim() || undefined, isDisabled }))
    })

  const app = system.command("app").description("Inspect server database/storage overviews, manage save slots, clean archived sessions, or reset system.")

  addJsonOption(app.command("db-info").description("Read database provider and path details.")).action(async function appDbInfoAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getDatabaseInfo())
  })

  addJsonOption(app.command("images").description("Read image storage usage overview.")).action(async function appImagesAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getImageStorageOverview())
  })

  addJsonOption(app.command("messages").description("Read message database overview.")).action(async function appMessagesAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getMessageDatabaseOverview())
  })

  addJsonOption(app.command("saves").description("List available runtime save slots.")).action(async function appSavesAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getSaveCatalog())
  })

  addJsonOption(app.command("activate-save").description("Activate a save slot by id."))
    .requiredOption("--save-id <id>", "Save slot id.")
    .action(async function appActivateSaveAction(this: Command, raw: { saveId: string }) {
      const saveId = requireOptionValue(raw.saveId, "--save-id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.activateSave(saveId))
    })

  addJsonOption(app.command("clean-archived").description("Delete archived sessions from storage.")).action(async function appCleanArchivedAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.cleanArchivedSessions())
  })

  addJsonOption(app.command("reset").description("Reset all system runtime data on the backend (requires --confirm RESET)."))
    .requiredOption("--confirm <token>", "Must equal RESET to execute.")
    .action(async function appResetAction(this: Command, raw: { confirm: string }) {
      const confirmation = requireOptionValue(raw.confirm, "--confirm")
      if (confirmation !== "RESET") {
        throw new CliUsageError("Refusing system reset without '--confirm RESET'.")
      }
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.resetSystem(confirmation), { checkSuccess: true })
    })

  addJsonOption(app.command("image-files").description("List stored image files matching an optional query."))
    .option("--from <json-or-file>", "Optional JSON ImageStorageFileQueryRequestDto payload.")
    .action(async function appImageFilesAction(this: Command, raw: { from?: string }) {
      const query = raw.from ? await loadStructuredJson<Record<string, unknown>>(raw.from) : { skipCount: 0, maxResultCount: 50 }
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getImageStorageFiles(query))
    })

  addJsonOption(app.command("image-detail").description("Read details for one stored image file."))
    .requiredOption("--owner-id <id>", "Owner id.")
    .requiredOption("--image-id <id>", "Image id.")
    .action(async function appImageDetailAction(this: Command, raw: { ownerId: string; imageId: string }) {
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getImageStorageFileDetail(requireOptionValue(raw.ownerId, "--owner-id"), requireOptionValue(raw.imageId, "--image-id")))
    })

  addJsonOption(app.command("image-delete").description("Delete one stored image file."))
    .requiredOption("--owner-id <id>", "Owner id.")
    .requiredOption("--image-id <id>", "Image id.")
    .action(async function appImageDeleteAction(this: Command, raw: { ownerId: string; imageId: string }) {
      const context = createCommandContext(this, dependencies)
      emitRecord(
        context,
        await context.api.deleteImageStorageFile(requireOptionValue(raw.ownerId, "--owner-id"), requireOptionValue(raw.imageId, "--image-id")),
        { checkSuccess: true },
      )
    })

  addJsonOption(app.command("image-delete-bulk").description("Delete stored image files matching a query."))
    .requiredOption("--from <json-or-file>", "JSON ImageStorageFileQueryRequestDto payload.")
    .action(async function appImageDeleteBulkAction(this: Command, raw: { from: string }) {
      const query = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.deleteImageStorageFiles(query))
    })

  addJsonOption(app.command("message-files").description("List message database shard files."))
    .option("--from <json-or-file>", "Optional JSON MessageDatabaseFileQueryRequestDto payload.")
    .action(async function appMessageFilesAction(this: Command, raw: { from?: string }) {
      const query = raw.from ? await loadStructuredJson<Record<string, unknown>>(raw.from) : { skipCount: 0, maxResultCount: 50 }
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getMessageDatabaseFiles(query))
    })

  addJsonOption(app.command("message-detail").description("Read details for one message database shard."))
    .requiredOption("--shard-key <key>", "Database shard key.")
    .action(async function appMessageDetailAction(this: Command, raw: { shardKey: string }) {
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getMessageDatabaseFileDetail(requireOptionValue(raw.shardKey, "--shard-key")))
    })

  addJsonOption(app.command("message-validate").description("Validate one message database shard."))
    .requiredOption("--shard-key <key>", "Database shard key.")
    .action(async function appMessageValidateAction(this: Command, raw: { shardKey: string }) {
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.validateMessageDatabaseFile(requireOptionValue(raw.shardKey, "--shard-key")))
    })

  addJsonOption(app.command("message-delete").description("Delete one message database shard."))
    .requiredOption("--shard-key <key>", "Database shard key.")
    .action(async function appMessageDeleteAction(this: Command, raw: { shardKey: string }) {
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.deleteMessageDatabaseFile(requireOptionValue(raw.shardKey, "--shard-key")), { checkSuccess: true })
    })
}
