import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { renderKeyValueTable, renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"
import type { UserSkillBaseDto, UserSkillRoutingRuleDto } from "../../runtime/hagiApi"
import { loadStructuredJson } from "../../runtime/inputLoader"
import { addSkillBatchOption, refuseWithBatch, requiredMember, runSkillBatch } from "./batch"

function collectValues(value: string, previous: string[] = []): string[] {
  return [...previous, value]
}

/** A scan Kit id with the qualified name its `.hagicode/kit.yaml` gives it, or why the requested name was not taken. */
function formatScanKitOfBase(kit: NonNullable<UserSkillBaseDto["scanKits"]>[number]): string {
  if (kit.qualifiedName) {
    return `${kit.id} (${kit.qualifiedName})`
  }
  if (kit.qualifiedNameIssue) {
    return `${kit.id} (name ${kit.requestedQualifiedName ?? ""} not taken: ${kit.qualifiedNameIssue})`
  }
  return kit.id
}

function formatBaseSummary(base: UserSkillBaseDto): string {
  const header = renderKeyValueTable([
    ["id", base.id],
    ["label", base.label],
    ["path", base.path],
    ["status", base.status],
    ["totalSkills", String(base.totalSkills)],
    ["readySkills", String(base.readySkills)],
    ["failedSkills", String(base.failedSkills)],
    ["excludedFolders", base.excludedFolders && base.excludedFolders.length > 0 ? base.excludedFolders.join(", ") : undefined],
    ["scanKits", base.scanKits && base.scanKits.length > 0 ? base.scanKits.map(formatScanKitOfBase).join(", ") : undefined],
  ])
  const skills = base.skills ?? []
  const skillsTable =
    skills.length > 0
      ? `\nSkills (${skills.length})\n${renderTable(
          [
            { header: "Slug", value: (skill) => skill.slug },
            { header: "Enabled", value: (skill) => (skill.enabled ? "yes" : "no") },
            { header: "Status", value: (skill) => skill.status },
            { header: "Folder", value: (skill) => skill.relativeFolder },
          ],
          skills,
        )}`
      : ""
  return `${header}${skillsTable}\n`
}

function parseRoutingRulesInput(raw: unknown): UserSkillRoutingRuleDto[] {
  const list =
    Array.isArray(raw)
      ? raw
      : raw && typeof raw === "object" && Array.isArray((raw as { rules?: unknown }).rules)
        ? (raw as { rules: unknown[] }).rules
        : null
  if (list === null) {
    throw new CliUsageError("Routing rules JSON must be an array of { folder?, kitIds, exclusive? } or { rules: [...] }.")
  }

  return list.map((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new CliUsageError(`Rule at index ${index} must be an object.`)
    }
    const record = entry as Record<string, unknown>
    const kitIds = Array.isArray(record.kitIds)
      ? record.kitIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0).map((id) => id.trim())
      : []
    if (kitIds.length === 0) {
      throw new CliUsageError(`Rule at index ${index} must specify at least one nonblank kitId in kitIds.`)
    }
    const folder = typeof record.folder === "string" && record.folder.trim().length > 0 ? record.folder.trim() : undefined
    const exclusive = typeof record.exclusive === "boolean" ? record.exclusive : false
    return { ...(folder ? { folder } : {}), kitIds, exclusive }
  })
}

export function registerSkillsBaseCommands(skills: Command, dependencies: AppDependencies): void {
  const base = skills.command("base").description("Manage registered User Skill Bases, excluded folders, routing rules, and user skill availability.")

  addJsonOption(base.command("list").description("List all registered User Skill Bases and their scanned skills.")).action(async function skillsBaseListAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    const result = await context.api.listUserSkillBases()

    if (context.outputJson) {
      context.io.stdout(formatJson(result))
    } else {
      const bases = result.bases ?? []
      if (bases.length === 0) {
        context.io.stdout("No user skill bases registered.\n")
      } else {
        context.io.stdout(
          `User Skill Bases (${bases.length})\n${renderTable(
            [
              { header: "ID", value: (item) => item.id },
              { header: "Label", value: (item) => item.label },
              { header: "Status", value: (item) => item.status },
              { header: "Ready/Total", value: (item) => `${item.readySkills}/${item.totalSkills}` },
              { header: "Path", value: (item) => item.path },
            ],
            bases,
          )}\n`,
        )
      }
    }

    if (!result.succeeded) {
      throw new CliOperationFailedError(result.userMessage ?? "Failed to list user skill bases.")
    }
  })

  addJsonOption(addSkillBatchOption(base.command("add"), "{path, label?} or a directory").description("Register a folder as a User Skill Base, or many with --batch."))
    .option("--path <directory>", "Directory containing user skills.")
    .option("--label <label>", "Optional display label for the base.")
    .action(async function skillsBaseAddAction(this: Command, options: { path?: string; label?: string; batch?: string }) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { path: "--path" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { path: "text", label: "text" },
          idKey: "path",
          defaults: { label: options.label },
          build: (entry) => ({ path: requiredMember(entry, "path"), label: entry.label?.trim() || undefined }),
          send: (api, items) => api.addUserSkillBases(items),
          done: "Added",
        })
        return
      }
      const folderPath = requireOptionValue(options.path, "--path")
      const label = options.label?.trim() || undefined
      const context = createCommandContext(this, dependencies)
      const result = await context.api.addUserSkillBase(folderPath, label)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else if (result.base) {
        context.io.stdout(formatBaseSummary(result.base))
      } else {
        context.io.stdout(`${result.userMessage ?? "User skill base updated."}\n`)
      }

      if (!result.succeeded) {
        throw new CliOperationFailedError(result.userMessage ?? `Failed to add user skill base '${folderPath}'.`)
      }
    })

  addJsonOption(addSkillBatchOption(base.command("remove"), "{baseId} or a base id").description("Remove a registered User Skill Base by id, or many with --batch."))
    .option("--base-id <id>", "User Skill Base id.")
    .action(async function skillsBaseRemoveAction(this: Command, options: { baseId?: string; batch?: string }) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { baseId: "--base-id" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { baseId: "text" },
          idKey: "baseId",
          defaults: {},
          build: (entry) => requiredMember(entry, "baseId"),
          send: (api, ids) => api.removeUserSkillBases(ids),
          done: "Removed",
        })
        return
      }
      const baseId = requireOptionValue(options.baseId, "--base-id")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.removeUserSkillBase(baseId)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else {
        context.io.stdout(`Removed user skill base ${result.baseId}\n`)
      }

      if (!result.succeeded) {
        throw new CliOperationFailedError(result.userMessage ?? `Failed to remove user skill base '${baseId}'.`)
      }
    })

  addJsonOption(addSkillBatchOption(base.command("rescan"), "{baseId} or a base id").description("Rescan a registered User Skill Base on disk, or many with --batch."))
    .option("--base-id <id>", "User Skill Base id.")
    .action(async function skillsBaseRescanAction(this: Command, options: { baseId?: string; batch?: string }) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { baseId: "--base-id" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { baseId: "text" },
          idKey: "baseId",
          defaults: {},
          build: (entry) => requiredMember(entry, "baseId"),
          send: (api, ids) => api.rescanUserSkillBases(ids),
          done: "Rescanned",
        })
        return
      }
      const baseId = requireOptionValue(options.baseId, "--base-id")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.rescanUserSkillBase(baseId)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else if (result.base) {
        context.io.stdout(formatBaseSummary(result.base))
      } else {
        context.io.stdout(`${result.userMessage ?? "User skill base rescanned."}\n`)
      }

      if (!result.succeeded) {
        throw new CliOperationFailedError(result.userMessage ?? `Failed to rescan user skill base '${baseId}'.`)
      }
    })

  addJsonOption(
    addSkillBatchOption(base.command("exclude"), "{baseId, folder?: []} or a base id; --folder is the default for the entries").description(
      "Replace the excluded folder list for a User Skill Base, or for many with --batch.",
    ),
  )
    .option("--base-id <id>", "User Skill Base id.")
    .option("--folder <name>", "Folder to exclude (repeatable; omit to clear).", collectValues, [])
    .action(async function skillsBaseExcludeAction(this: Command, options: { baseId?: string; folder: string[]; batch?: string }) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { baseId: "--base-id" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { baseId: "text", folder: "list" },
          idKey: "baseId",
          defaults: { folder: options.folder },
          build: (entry) => ({ baseId: requiredMember(entry, "baseId"), folders: (entry.folder ?? []).map((item: string) => item.trim()).filter(Boolean) }),
          send: (api, items) => api.setUserSkillBasesExcludedFolders(items),
          done: "Updated",
        })
        return
      }
      const baseId = requireOptionValue(options.baseId, "--base-id")
      const folders = options.folder.map((item) => item.trim()).filter((item) => item.length > 0)
      const context = createCommandContext(this, dependencies)
      const result = await context.api.setUserSkillBaseExcludedFolders(baseId, folders)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else if (result.base) {
        context.io.stdout(formatBaseSummary(result.base))
      } else {
        context.io.stdout(`${result.userMessage ?? "Excluded folders updated."}\n`)
      }

      if (!result.succeeded) {
        throw new CliOperationFailedError(result.userMessage ?? `Failed to update excluded folders for '${baseId}'.`)
      }
    })

  addJsonOption(
    addSkillBatchOption(base.command("rules"), "{baseId, rules: [{folder?, kitIds, exclusive?}]}").description(
      "Replace the Skill Kit routing rules for a User Skill Base, or for many with --batch.",
    ),
  )
    .option("--base-id <id>", "User Skill Base id.")
    .option("--input <file|->", "JSON document with routing rules (array or { rules }). '-' reads stdin.")
    .action(async function skillsBaseRulesAction(this: Command, options: { baseId?: string; input?: string; batch?: string }) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { baseId: "--base-id", input: "--input" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { baseId: "text", rules: "documents" },
          idKey: null,
          defaults: {},
          build: (entry) => ({ baseId: requiredMember(entry, "baseId"), rules: parseRoutingRulesInput(entry.rules) }),
          send: (api, items) => api.setUserSkillBasesRoutingRules(items),
          done: "Updated",
        })
        return
      }
      const baseId = requireOptionValue(options.baseId, "--base-id")
      const raw = await loadStructuredJson(requireOptionValue(options.input, "--input"))
      const rules = parseRoutingRulesInput(raw)
      const context = createCommandContext(this, dependencies)
      const result = await context.api.setUserSkillBaseRoutingRules(baseId, rules)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else if (result.base) {
        context.io.stdout(formatBaseSummary(result.base))
      } else {
        context.io.stdout(`${result.userMessage ?? "Routing rules updated."}\n`)
      }

      if (!result.succeeded) {
        throw new CliOperationFailedError(result.userMessage ?? `Failed to update routing rules for '${baseId}'.`)
      }
    })

  for (const enabled of [true, false] as const) {
    const verb = enabled ? "enable" : "disable"
    addJsonOption(
      addSkillBatchOption(base.command(verb), "{baseId, skillSlug} or a skill slug; --base-id is the default for the entries").description(
        `${enabled ? "Enable" : "Disable"} one user skill inside a User Skill Base, or many with --batch.`,
      ),
    )
      .option("--base-id <id>", "User Skill Base id.")
      .option("--skill-slug <slug>", "User skill slug.")
      .action(async function skillsBaseSkillToggleAction(this: Command, options: { baseId?: string; skillSlug?: string; batch?: string }) {
        if (options.batch !== undefined) {
          refuseWithBatch(options, { skillSlug: "--skill-slug" })
          await runSkillBatch(this, dependencies, options.batch, {
            members: { baseId: "text", skillSlug: "text" },
            idKey: "skillSlug",
            defaults: { baseId: options.baseId },
            build: (entry) => ({ baseId: requiredMember(entry, "baseId"), skillSlug: requiredMember(entry, "skillSlug"), enabled }),
            send: (api, items) => api.setUserSkillsEnabled(items),
            done: enabled ? "Enabled" : "Disabled",
          })
          return
        }
        const baseId = requireOptionValue(options.baseId, "--base-id")
        const skillSlug = requireOptionValue(options.skillSlug, "--skill-slug")
        const context = createCommandContext(this, dependencies)
        const result = await context.api.setUserSkillEnabled(baseId, skillSlug, enabled)

        if (context.outputJson) {
          context.io.stdout(formatJson(result))
        } else {
          context.io.stdout(
            renderKeyValueTable([
              ["baseId", result.baseId],
              ["skillSlug", result.skillSlug],
              ["enabled", result.enabled ? "yes" : "no"],
              ["succeeded", result.succeeded ? "yes" : "no"],
              ["message", result.userMessage ?? undefined],
            ]) + "\n",
          )
        }

        if (!result.succeeded) {
          throw new CliOperationFailedError(result.userMessage ?? `Failed to ${verb} user skill '${skillSlug}' in base '${baseId}'.`)
        }
      })
  }
}
