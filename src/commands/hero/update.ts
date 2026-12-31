import type { Command } from "commander"
import { collectRepeatable } from "../../formatters/object"
import { formatJson } from "../../formatters/json"
import { formatHeroDetailHuman, toHeroDetailView } from "../../formatters/hero"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import { CliNotFoundError, CliUsageError, readBackendFailure } from "../../runtime/errors"
import { MAX_HERO_SKILL_KITS, requireSkillKitReference } from "../../runtime/skillKitLookup"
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


/** The most Skill Kits one Hero can be bound to. */
const MAX_KITS = MAX_HERO_SKILL_KITS

/**
 * A refusal of what the patch asks for keeps the exit code and hints the command had when it checked them itself: a usage
 * error, or a name that matches no Hero.
 */
function patchRefusal(error: unknown): unknown {
  const failure = readBackendFailure(error)
  if (failure?.code === "PCode.Hero.PatchRefused") {
    const message = failure.message.replace(/^Effort applies/, "--effort applies")
    return new CliUsageError(
      message.startsWith("Unknown AgentCLI id") ? `${message} Run \`hagi hero equipment list\` to see the ids a Hero can use.` : message,
    )
  }
  if (failure?.status === 404 && failure.message.startsWith("No Hero is named")) {
    return new CliNotFoundError(`${failure.message} Run \`hagi hero list --all\` to see the Heroes.`)
  }
  if (failure?.status === 404 && failure.message.startsWith("No Skill Kit matches")) {
    return new CliNotFoundError(`${failure.message} Run \`hagi skills kit list\` to see the Skill Kits.`)
  }
  return error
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

    if (new Set(skillKitRefs.map((reference) => reference.trim())).size > MAX_KITS) {
      throw new CliUsageError(`A Hero can be bound to at most ${MAX_KITS} Skill Kits.`)
    }

    const context = createCommandContext(this, dependencies)
    const updated = await context.api
      .patchHero({
        hero: options.hero.trim(),
        name: options.name?.trim(),
        description: options.description,
        isEnabled: enabled,
        sortOrder,
        cliEquipmentId: options.cli?.trim(),
        modelEquipmentId: options.model?.trim(),
        skillKits: skillKitRefs,
        clearSkillKits: options.clearSkillKit === true,
        effort: options.effort?.trim(),
        removeEffort: options.clearEffort === true,
      })
      .catch((error: unknown) => {
        throw patchRefusal(error)
      })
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
