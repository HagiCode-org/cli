import { addHeroBatchOption } from "../hero/batch"
import { refuseWithBatch, requiredMember, runSkillBatch } from "../skills/batch"
import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatVaultSummaryHuman, toVaultView } from "../../formatters/vault"
import { addJsonOption, createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"

export type VaultUpdateOptions = {
  id?: string
  batch?: string
  name?: string
  type?: string
  physicalPath?: string
  gitUrl?: string
  json?: boolean
}

export function registerVaultUpdateCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    addHeroBatchOption(
      parent.command("update").description("Change some fields of one vault, or of many with --batch. The server keeps the fields you do not pass."),
      "{id, name?, type?, physicalPath?, gitUrl?}",
    ),
  )
    .option("--id <id>", "Vault id to update.")
    .option("--name <name>", "Updated vault display name.")
    .option("--type <type>", "Updated vault type.")
    .option("--physical-path <path>", "Updated vault physical path.")
    .option("--git-url <url>", "Updated git remote URL.")
    .action(async function vaultUpdateAction(this: Command, options: VaultUpdateOptions) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { id: "--id" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { id: "text", name: "text", type: "text", physicalPath: "text", gitUrl: "text" },
          idKey: null,
          defaults: { name: options.name, type: options.type, physicalPath: options.physicalPath, gitUrl: options.gitUrl },
          build: (entry) => patch(requiredMember(entry, "id"), entry as Record<string, string | undefined>),
          send: (api, items) => api.updateVaults(items),
          done: "Updated",
        })
        return
      }

      const change = patch(requireOptionValue(options.id, "--id"), options)
      const context = createCommandContext(this, dependencies)
      const view = toVaultView(await context.api.patchVault(change))
      if (context.outputJson) {
        context.io.stdout(formatJson({ vault: view }))
        return
      }

      context.io.stdout(`Vault updated\n${formatVaultSummaryHuman(view)}`)
    })
}

/** The fields to change, as `UpdateVault` takes them; a blank one is not a change. */
function patch(id: string, fields: { name?: string; type?: string; physicalPath?: string; gitUrl?: string }) {
  const change = {
    id,
    name: normalizeOptionalString(fields.name) ?? undefined,
    type: normalizeOptionalString(fields.type) ?? undefined,
    physicalPath: normalizeOptionalString(fields.physicalPath) ?? undefined,
    gitUrl: normalizeOptionalString(fields.gitUrl) ?? undefined,
  }
  if (!change.name && !change.type && !change.physicalPath && !change.gitUrl) {
    throw new CliUsageError("Provide at least one field to update: --name, --type, --physical-path, or --git-url.")
  }
  return change
}
