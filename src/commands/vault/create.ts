import { addHeroBatchOption } from "../hero/batch"
import { refuseWithBatch, requiredMember, runSkillBatch } from "../skills/batch"
import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatVaultSummaryHuman, toVaultView } from "../../formatters/vault"
import { addJsonOption, createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"

export type VaultCreateOptions = {
  batch?: string
  name: string
  type: string
  physicalPath: string
  gitUrl?: string
  json?: boolean
}

export function registerVaultCreateCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    addHeroBatchOption(
      parent.command("create").description("Create a vault through the generated vault client, or many with --batch."),
      "{name, type, physicalPath, gitUrl?}; --type is the default for the entries",
    ),
  )
    .option("--name <name>", "Vault display name.")
    .option("--type <type>", "Vault type, such as folder, obsidian, or coderef.")
    .option("--physical-path <path>", "Vault physical path.")
    .option("--git-url <url>", "Optional git remote URL for git-backed vaults.")
    .action(async function vaultCreateAction(this: Command, options: VaultCreateOptions) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { name: "--name", physicalPath: "--physical-path", gitUrl: "--git-url" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { name: "text", type: "text", physicalPath: "text", gitUrl: "text" },
          idKey: null,
          defaults: { type: options.type },
          build: (entry) => ({
            name: requiredMember(entry, "name"),
            type: requiredMember(entry, "type"),
            physicalPath: requiredMember(entry, "physicalPath"),
            gitUrl: normalizeOptionalString(entry.gitUrl as string | undefined),
          }),
          send: (api, items) => api.createVaults(items),
          done: "Created",
        })
        return
      }
      const context = createCommandContext(this, dependencies)
      const vault = await context.api.createVault({
        name: requireOptionValue(options.name, "--name"),
        type: requireOptionValue(options.type, "--type"),
        physicalPath: requireOptionValue(options.physicalPath, "--physical-path"),
        gitUrl: normalizeOptionalString(options.gitUrl),
      })

      const view = toVaultView(vault)
      if (context.outputJson) {
        context.io.stdout(formatJson({ vault: view }))
        return
      }

      context.io.stdout(`Vault created\n${formatVaultSummaryHuman(view)}`)
    })
}
