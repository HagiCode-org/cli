import { addHeroBatchOption } from "../hero/batch"
import { refuseWithBatch, requiredMember, runSkillBatch } from "../skills/batch"
import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatVaultDeleteHuman, formatVaultDeletePayload } from "../../formatters/vault"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"

export type VaultDeleteOptions = {
  id?: string
  batch?: string
  deleteLocalFiles?: boolean
  json?: boolean
}

export function registerVaultDeleteCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    addHeroBatchOption(
      parent.command("delete").description("Delete a vault by id and optionally request local file cleanup, or many with --batch."),
      "{id, deleteLocalFiles?} or a vault id; --delete-local-files is the default for the entries",
    ),
  )
    .option("--id <id>", "Vault id to delete.")
    .option("--delete-local-files", "Request backend deletion of local vault files.")
    .action(async function vaultDeleteAction(this: Command, options: VaultDeleteOptions) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { id: "--id" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { id: "text", deleteLocalFiles: "flag" },
          idKey: "id",
          defaults: { deleteLocalFiles: options.deleteLocalFiles },
          build: (entry) => ({ id: requiredMember(entry, "id"), deleteLocalFiles: entry.deleteLocalFiles === true }),
          send: (api, items) => api.deleteVaults(items),
          done: "Deleted",
        })
        return
      }
      const context = createCommandContext(this, dependencies)
      const payload = formatVaultDeletePayload(await context.api.deleteVault(requireOptionValue(options.id, "--id"), options.deleteLocalFiles === true))

      if (context.outputJson) {
        context.io.stdout(formatJson(payload))
        return
      }

      context.io.stdout(formatVaultDeleteHuman(payload))
    })
}
