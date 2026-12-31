import type { Command } from "commander"
import { collectRepeatable } from "../../formatters/object"
import { formatJson } from "../../formatters/json"
import { formatHeroCreatedHuman } from "../../formatters/hero"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { equipmentForCreate } from "../../runtime/heroLookup"
import { requireSkillKitReference, resolveHeroSkillKitIds } from "../../runtime/skillKitLookup"
import { addHeroBatchOption, heroBatchDefaults, readEntry, runHeroBatch, type BatchEntry, type BatchMember } from "./batch"
import { requireHeroOptions, parseWholeNumber } from "./options"

const BATCH_MEMBERS: Record<string, BatchMember> = {
  name: "text",
  cli: "text",
  model: "text",
  description: "text",
  disabled: "flag",
  sortOrder: "integer",
  soulCatalogId: "text",
  skillKit: "list",
}

export type HeroCreateOptions = {
  name?: string
  cli?: string
  model?: string
  description?: string
  disabled?: boolean
  sortOrder?: string
  soulCatalogId?: string
  skillKit?: string[]
  batch?: string
  json?: boolean
}

export function registerHeroCreateCommand(hero: Command, dependencies: AppDependencies): void {
  addJsonOption(
    addHeroBatchOption(hero.command("create"), "{name, cli, model, description?, disabled?, sortOrder?, soulCatalogId?, skillKit?: []} or a name; other options are defaults for the entries")
      .description("Create one Hero from an AgentCLI and a model. The equipment ids come from `hagi hero equipment list`.")
      .option("--name <name>", "Name of the new Hero.")
      .option("--cli <equipment-id>", "AgentCLI equipment id (see `hagi hero equipment list`).")
      .option("--model <equipment-id>", "Model equipment id (see `hagi hero equipment list`).")
      .option("--description <text>", "Description of the Hero.")
      .option("--disabled", "Create the Hero disabled. By default it is enabled.")
      .option("--sort-order <n>", "Whole number that orders the Hero in lists.")
      .option("--soul-catalog-id <id>", "Soul preset id to give the Hero.")
      .option(
        "--skill-kit <name-or-id>",
        "Custom Skill Kit (name or id) to bind to the Hero, or default for the Global Skill Kit. Repeat it to bind up to 10 kits in order.",
        collectRepeatable,
        [],
      ),
  ).action(async function heroCreateAction(this: Command, options: HeroCreateOptions) {
    if (options.batch !== undefined) {
      await createInBatch(this, dependencies, options)
      return
    }

    requireHeroOptions([
      ["--name", options.name],
      ["--cli", options.cli],
      ["--model", options.model],
    ])
    const sortOrder = parseWholeNumber(options.sortOrder, "--sort-order")
    const skillKitRefs = options.skillKit ?? []
    for (const reference of skillKitRefs) {
      requireSkillKitReference(reference, "--skill-kit")
    }

    const context = createCommandContext(this, dependencies)
    const agentCliId = options.cli!.trim()
    const modelId = options.model!.trim()
    const equipment = await equipmentForCreate(context.api, agentCliId, modelId)
    const skillKitIds = skillKitRefs.length > 0 ? await resolveHeroSkillKitIds(context.api, skillKitRefs, "--skill-kit") : []
    const created = await context.api.createHero({
      name: options.name!.trim(),
      executorType: equipment.executorType,
      cliEquipmentId: agentCliId,
      modelEquipmentId: modelId,
      description: options.description,
      isEnabled: options.disabled !== true,
      sortOrder,
      soulCatalogId: options.soulCatalogId?.trim() || undefined,
      // The backend rejects a create body without the equipment configuration, and requires a display name for each part.
      configuration: {
        cli: { equipmentId: agentCliId, name: equipment.agentCliName },
        model: { equipmentId: modelId, name: equipment.modelName },
        ...(skillKitIds.length > 0 ? { skillKitId: skillKitIds[0], skillKitIds } : {}),
      },
    })

    const summary = { heroId: created.id ?? "", name: created.name }
    context.io.stdout(context.outputJson ? formatJson({ created: summary }) : formatHeroCreatedHuman(summary))
  })
}

async function createInBatch(command: Command, dependencies: AppDependencies, options: HeroCreateOptions): Promise<void> {
  if (options.name !== undefined) {
    throw new CliUsageError("--name cannot be used with --batch: put the names in the entries.")
  }
  const defaults = heroBatchDefaults({ ...options, sortOrder: parseWholeNumber(options.sortOrder, "--sort-order") }, BATCH_MEMBERS)
  await runHeroBatch(command, dependencies, options.batch!, {
    build: (raw) => {
      const entry: BatchEntry = { ...defaults, ...readEntry(raw, BATCH_MEMBERS, "name") }
      return {
        name: entry.name ?? "",
        cliEquipmentId: entry.cli?.trim() ?? "",
        modelEquipmentId: entry.model?.trim() ?? "",
        description: entry.description,
        disabled: entry.disabled === true,
        sortOrder: entry.sortOrder,
        soulCatalogId: entry.soulCatalogId,
        skillKits: entry.skillKit ?? [],
      }
    },
    send: (api, items) => api.createHeroes(items),
    done: "Created",
  })
}
