import type { Command } from "commander"
import { collectRepeatable } from "../../formatters/object"
import { formatJson } from "../../formatters/json"
import { formatHeroDetailHuman, toHeroDetailView } from "../../formatters/hero"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import type { HeroRecordDto, HeroWriteDto } from "../../runtime/hagiApi"
import { CliUsageError } from "../../runtime/errors"
import { ANTIGRAVITY_EXECUTOR_TYPE, equipmentForUpdate, loadHero } from "../../runtime/heroLookup"
import { requireSkillKitReference, resolveHeroSkillKitIds } from "../../runtime/skillKitLookup"
import { addHeroBatchOption, heroBatchDefaults, readEntry, runHeroBatch, type BatchEntry, type BatchMember } from "./batch"
import { parseWholeNumber } from "./options"

const BATCH_MEMBERS: Record<string, BatchMember> = {
  hero: "text",
  name: "text",
  description: "text",
  enable: "flag",
  disable: "flag",
  sortOrder: "integer",
  cli: "text",
  model: "text",
  skillKit: "list",
  clearSkillKit: "flag",
  effort: "text",
  clearEffort: "flag",
}

/** Members that say the opposite or the same thing: an entry that sets one of a group replaces the command line's choice. */
const EXCLUSIVE_MEMBERS = [["enable", "disable"], ["skillKit", "clearSkillKit"], ["effort", "clearEffort"]]

export type HeroUpdateOptions = {
  hero?: string
  batch?: string
  name?: string
  description?: string
  enable?: boolean
  disable?: boolean
  sortOrder?: string
  cli?: string
  model?: string
  skillKit?: string[]
  clearSkillKit?: boolean
  effort?: string
  clearEffort?: boolean
  json?: boolean
}


/**
 * Every field of a Hero, in the shape `UpdateHero` takes, including its skill map. `hero update` does not send this map as
 * is; see `heroUpdateBodyFrom`.
 */
export function heroWriteBodyFrom(hero: HeroRecordDto): HeroWriteDto {
  return {
    name: hero.name,
    executorType: String(hero.executorType ?? ""),
    icon: hero.icon ?? null,
    description: hero.description ?? null,
    customAvatar: hero.customAvatar ?? null,
    useCustomAvatar: hero.useCustomAvatar === true,
    removeCustomAvatar: false,
    soul: hero.soul ?? null,
    soulCatalogId: hero.soulCatalogId ?? null,
    model: hero.model ?? null,
    isEnabled: hero.isEnabled === true,
    sortOrder: hero.sortOrder ?? 0,
    agentCliFamily: hero.agentCliFamily ?? null,
    modelFamily: hero.modelFamily ?? null,
    agentCliModelSummary: hero.agentCliModelSummary ?? null,
    cliEquipmentId: hero.cliEquipmentId,
    modelEquipmentId: hero.modelEquipmentId,
    styleEquipmentId: hero.styleEquipmentId ?? null,
    configuration: (hero.configuration as unknown as Record<string, unknown> | null | undefined) ?? null,
  }
}

/**
 * The body `hero update` sends. It carries every field of the Hero except its skill states: the skill map is left out and
 * `builtInSkillsOmitted` is set, so the backend keeps the persisted states. Skill states change only through `hero skills`,
 * which means a rename or any other `hero update` cannot overwrite a skill change made elsewhere. A Hero without a
 * configuration sends none, which the backend also reads as "keep the states".
 */
export function heroUpdateBodyFrom(hero: HeroRecordDto): HeroWriteDto {
  const body = heroWriteBodyFrom(hero)
  if (body.configuration) {
    const configuration: Record<string, unknown> = { ...body.configuration, builtInSkillsOmitted: true }
    delete configuration.builtInSkills
    // Send the whole ordered kit list back, so a Hero bound to several kits keeps them all. A backend that fills only the
    // first id still round-trips as a one-kit list.
    const ids = Array.isArray(configuration.skillKitIds) ? (configuration.skillKitIds as string[]).filter((id) => id !== "") : []
    const first = typeof configuration.skillKitId === "string" && configuration.skillKitId !== "" ? [configuration.skillKitId] : []
    configuration.skillKitIds = ids.length > 0 ? ids : first
    configuration.skillKitIdsOmitted = false
    body.configuration = configuration
  }
  return body
}

/** The key of the runtime model override in `configuration.additionalSettings`; the backend rebuilds it from the model parameters. */
const PROVIDER_MODEL_SETTING = "provider.model"

/**
 * Points an update body at another model. A stored Hero still carries the old model's runtime value in three places: `model`,
 * `configuration.model.parameters.model` and the `provider.model` override. The backend refuses a model equipment id whose
 * runtime value differs from any of them, so all three are dropped and the backend fills the value from the new model's
 * defaults. The new display name is sent and the stored summary is dropped, so the backend rebuilds the summary from it
 * instead of keeping the old model's name. Every other model parameter (effort and the like) is kept.
 */
export function retargetHeroModel(body: HeroWriteDto, modelEquipmentId: string, modelName: string): void {
  body.modelEquipmentId = modelEquipmentId
  body.model = null
  body.agentCliModelSummary = null
  if (!body.configuration) {
    return
  }

  const configuration: Record<string, unknown> = { ...body.configuration, agentCliModelSummary: null }
  const currentModel = (configuration.model as Record<string, unknown> | null | undefined) ?? {}
  const parameters: Record<string, unknown> = { ...((currentModel.parameters as Record<string, unknown> | null | undefined) ?? {}) }
  delete parameters.model
  configuration.model = { ...currentModel, equipmentId: modelEquipmentId, name: modelName, parameters }
  if (configuration.additionalSettings && typeof configuration.additionalSettings === "object") {
    const additionalSettings: Record<string, unknown> = { ...(configuration.additionalSettings as Record<string, unknown>) }
    delete additionalSettings[PROVIDER_MODEL_SETTING]
    configuration.additionalSettings = additionalSettings
  }
  body.configuration = configuration
}

/**
 * Points an update body at another AgentCLI. The backend rewrites the AgentCLI part of the configuration itself, but keeps a
 * stored summary as it is; the new display name is sent and the summary dropped, so the summary names the new AgentCLI.
 */
export function retargetHeroAgentCli(body: HeroWriteDto, agentCliEquipmentId: string, executorType: string, agentCliName: string): void {
  body.cliEquipmentId = agentCliEquipmentId
  body.executorType = executorType
  body.agentCliModelSummary = null
  if (!body.configuration) {
    return
  }

  const currentCli = (body.configuration.cli as Record<string, unknown> | null | undefined) ?? {}
  body.configuration = {
    ...body.configuration,
    agentCliModelSummary: null,
    cli: { ...currentCli, equipmentId: agentCliEquipmentId, name: agentCliName },
  }
}

export function registerHeroUpdateCommand(hero: Command, dependencies: AppDependencies): void {
  addJsonOption(
    addHeroBatchOption(hero.command("update"), "{hero, plus the option names in camelCase} or a Hero name or id; other options are defaults for the entries")
      .description("Change some fields of one Hero, or of many with --batch. Only the fields you pass change; the rest, including its skill states, stay as they are.")
      .option("--hero <name-or-id>", "The Hero to change, by name or id.")
      .option("--name <name>", "New name.")
      .option("--description <text>", "New description. An empty value clears it.")
      .option("--enable", "Enable the Hero.")
      .option("--disable", "Disable the Hero.")
      .option("--sort-order <n>", "New sort order, a whole number.")
      .option("--cli <equipment-id>", "New AgentCLI equipment id. The executor type follows it.")
      .option("--model <equipment-id>", "New model equipment id. The runtime model value and the summary follow it; other model parameters stay.")
      .option(
        "--skill-kit <name-or-id>",
        "Bind the Hero to a custom Skill Kit (name or id), or pass default for the Global Skill Kit. Repeat it to bind up to 10 kits in order; the list replaces the current binding.",
        collectRepeatable,
        [],
      )
      .option("--clear-skill-kit", "Clear the Hero's custom Skill Kit binding so it uses the Global Skill Kit.")
      .option("--effort <level>", "Antigravity Heroes only: the effort the Antigravity provider runs with, kept apart from the model. The value is passed on as written.")
      .option("--clear-effort", "Antigravity Heroes only: drop the effort so the provider default applies."),
  ).action(async function heroUpdateAction(this: Command, options: HeroUpdateOptions) {
    if (options.batch !== undefined) {
      await updateInBatch(this, dependencies, options)
      return
    }
    if (options.hero === undefined) {
      throw new CliUsageError("Missing required option: --hero (or --batch).")
    }
    // Every check that needs no backend call runs first, so a bad invocation changes nothing and reads nothing.
    if (options.enable === true && options.disable === true) {
      throw new CliUsageError("Pass --enable or --disable, not both.")
    }
    if (options.effort !== undefined && options.clearEffort === true) {
      throw new CliUsageError("Pass --effort or --clear-effort, not both.")
    }
    if (options.effort !== undefined && options.effort.trim() === "") {
      throw new CliUsageError("--effort needs a nonblank value.")
    }
    const skillKitRefs = options.skillKit ?? []
    if (skillKitRefs.length > 0 && options.clearSkillKit === true) {
      throw new CliUsageError("Pass --skill-kit or --clear-skill-kit, not both.")
    }
    for (const reference of skillKitRefs) {
      requireSkillKitReference(reference, "--skill-kit")
    }
    if (options.name !== undefined && options.name.trim() === "") {
      throw new CliUsageError("--name needs a nonblank name.")
    }
    const sortOrder = parseWholeNumber(options.sortOrder, "--sort-order")
    const enabled = options.enable === true ? true : options.disable === true ? false : undefined
    const effortChange = options.clearEffort === true || options.effort !== undefined
    const requested = [options.name, options.description, enabled, sortOrder, options.cli, options.model, skillKitRefs.length > 0 ? skillKitRefs : undefined, options.clearSkillKit, effortChange ? true : undefined].some((value) => value !== undefined)
    if (!requested) {
      throw new CliUsageError("hero update needs at least one change: --name, --description, --enable, --disable, --sort-order, --cli, --model, --skill-kit, --clear-skill-kit, --effort or --clear-effort.")
    }

    const context = createCommandContext(this, dependencies)
    const resolvedKitIds = skillKitRefs.length > 0 ? await resolveHeroSkillKitIds(context.api, skillKitRefs, "--skill-kit") : undefined
    const current = await loadHero(context.api, options.hero)
    const body = heroUpdateBodyFrom(current)

    if (options.name !== undefined) {
      body.name = options.name.trim()
    }
    if (options.description !== undefined) {
      body.description = options.description
    }
    if (enabled !== undefined) {
      body.isEnabled = enabled
    }
    if (sortOrder !== undefined) {
      body.sortOrder = sortOrder
    }
    // Only a real change of equipment is retargeted: passing the current id again keeps the stored model value, which may be
    // a custom one the default would overwrite.
    const newCliId = options.cli?.trim()
    const newModelId = options.model?.trim()
    const cliChanges = newCliId !== undefined && newCliId !== current.cliEquipmentId
    const modelChanges = newModelId !== undefined && newModelId !== current.modelEquipmentId
    const equipment = await equipmentForUpdate(context.api, newCliId, modelChanges ? newModelId : undefined)
    if (newCliId !== undefined) {
      const executorType = equipment.executorType ?? ""
      if (cliChanges) {
        retargetHeroAgentCli(body, newCliId, executorType, equipment.agentCliName || newCliId)
      } else {
        body.executorType = executorType
      }
    }
    if (newModelId !== undefined && modelChanges) {
      retargetHeroModel(body, newModelId, equipment.modelName || newModelId)
    }
    const newKitIds = options.clearSkillKit === true ? [] : resolvedKitIds
    if (newKitIds !== undefined) {
      // `skillKitId` is the compatibility field (the first kit, or empty to clear); the list is authoritative.
      body.configuration = {
        ...(body.configuration ?? { builtInSkillsOmitted: true }),
        skillKitId: newKitIds[0] ?? "",
        skillKitIds: newKitIds,
        skillKitIdsOmitted: false,
      }
    }

    if (effortChange) {
      // Checked against the executor the Hero has after this call, so `--cli` and `--effort` can be given together.
      if (body.executorType !== ANTIGRAVITY_EXECUTOR_TYPE) {
        throw new CliUsageError(`--effort applies to Antigravity Heroes only; this Hero runs ${body.executorType || "an unknown executor"}.`)
      }
      if (!body.configuration) {
        throw new CliUsageError("This Hero has no configuration to hold an effort setting.")
      }
      const additionalSettings: Record<string, string | null> = { ...((body.configuration.additionalSettings as Record<string, string | null> | null | undefined) ?? {}) }
      if (options.clearEffort === true) {
        delete additionalSettings.effort
      } else {
        additionalSettings.effort = (options.effort ?? "").trim()
      }
      body.configuration = { ...body.configuration, additionalSettings }
    }

    const updated = await context.api.updateHero(current.id ?? "", body)
    const view = toHeroDetailView(updated)
    context.io.stdout(context.outputJson ? formatJson({ hero: view }) : formatHeroDetailHuman(view))
  })
}

/** `--batch` sends the changes as they are; the server reads each Hero and applies them. */
async function updateInBatch(command: Command, dependencies: AppDependencies, options: HeroUpdateOptions): Promise<void> {
  if (options.hero !== undefined) {
    throw new CliUsageError("--hero cannot be used with --batch: put the Heroes in the entries.")
  }
  const defaults = heroBatchDefaults({ ...options, sortOrder: parseWholeNumber(options.sortOrder, "--sort-order") }, BATCH_MEMBERS)
  await runHeroBatch(command, dependencies, options.batch!, {
    build: (raw) => {
      const own = readEntry(raw, BATCH_MEMBERS, "hero")
      const inherited: BatchEntry = { ...defaults }
      for (const group of EXCLUSIVE_MEMBERS) {
        if (group.some((name) => own[name] !== undefined)) {
          group.forEach((name) => delete inherited[name])
        }
      }
      const entry: BatchEntry = { ...inherited, ...own }
      if (entry.enable === true && entry.disable === true) {
        throw new CliUsageError("Pass enable or disable, not both.")
      }
      return {
        hero: entry.hero ?? "",
        name: entry.name,
        description: entry.description,
        isEnabled: entry.enable === true ? true : entry.disable === true ? false : undefined,
        sortOrder: entry.sortOrder,
        cliEquipmentId: entry.cli?.trim(),
        modelEquipmentId: entry.model?.trim(),
        skillKits: entry.skillKit ?? [],
        clearSkillKits: entry.clearSkillKit === true,
        effort: entry.effort,
        removeEffort: entry.clearEffort === true,
      }
    },
    send: (api, items) => api.updateHeroes(items),
    done: "Updated",
  })
}
