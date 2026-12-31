import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatHeroSkillChangesHuman, formatHeroSkillsHuman, type HeroSkillChangeView } from "../../formatters/hero"
import { addJsonOption, createCommandContext, type AppDependencies, type CommandContext } from "../../runtime/commandContext"
import { CliNotFoundError, CliUsageError } from "../../runtime/errors"
import type { HeroRecordDto, HeroSkillRowDto, HeroSkillState } from "../../runtime/hagiApi"
import { addHeroBatchOption, heroBatchDefaults, readEntry, runHeroBatch, type BatchEntry, type BatchMember } from "./batch"
import { loadHero } from "../../runtime/heroLookup"
import { collectValues } from "./options"

type SkillOptions = {
  hero?: string
  batch?: string
  skill: string[]
  all?: boolean
  yes?: boolean
  json?: boolean
}

/** Levenshtein distance, used to offer the closest known slugs for a mistyped one. */
function editDistance(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row]
    for (let column = 1; column <= right.length; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1
      current.push(Math.min(current[column - 1] + 1, previous[column] + 1, previous[column - 1] + cost))
    }
    previous = current
  }
  return previous[right.length]
}

/** Up to three known slugs close to the unknown one, closest first. */
export function closestSlugs(unknown: string, known: string[]): string[] {
  const threshold = Math.max(2, Math.floor(unknown.length / 3))
  return known
    .map((slug) => ({ slug, distance: editDistance(unknown.toLowerCase(), slug.toLowerCase()) }))
    .filter((entry) => entry.distance <= threshold || entry.slug.toLowerCase().includes(unknown.toLowerCase()))
    .sort((left, right) => left.distance - right.distance || left.slug.localeCompare(right.slug))
    .slice(0, 3)
    .map((entry) => entry.slug)
}

/** The requested slugs, de-duplicated, each checked against the Hero's skill rows. Any unknown slug refuses the whole call. */
export function resolveRequestedSlugs(heroName: string, rows: HeroSkillRowDto[], requested: string[]): string[] {
  const slugs = [...new Set(requested.map((slug) => slug.trim()))]
  if (slugs.some((slug) => slug === "")) {
    throw new CliUsageError("--skill needs a nonblank skill slug.")
  }

  const known = rows.map((row) => row.slug)
  const unknown = slugs.filter((slug) => !known.includes(slug))
  if (unknown.length === 0) {
    return slugs
  }

  const hints = unknown.map((slug) => {
    const close = closestSlugs(slug, known)
    return close.length > 0 ? `"${slug}" (did you mean ${close.join(", ")}?)` : `"${slug}"`
  })
  throw new CliNotFoundError(`Unknown skill ${hints.join("; ")} for Hero ${heroName}. Run \`hagi hero skills list --hero ${heroName}\` to see the slugs. Nothing was changed.`)
}

/** Reads the Hero and its skill rows, then applies one patch and prints the before and after states. */
async function applyPatch(context: CommandContext, hero: HeroRecordDto, rows: HeroSkillRowDto[], changes: Array<{ slug: string; state: HeroSkillState }>): Promise<void> {
  const heroId = hero.id ?? ""
  const before = new Map(rows.map((row) => [row.slug, row.heroState]))
  const after = await context.api.trainHeroSkills(heroId, changes)
  const afterMap = new Map(after.map((row) => [row.slug, row.heroState]))
  const views: HeroSkillChangeView[] = changes.map((change) => ({
    slug: change.slug,
    from: before.get(change.slug) ?? "inherit",
    to: afterMap.get(change.slug) ?? change.state,
  }))

  const summary = { heroId, name: hero.name }
  context.io.stdout(context.outputJson ? formatJson({ hero: summary, changes: views, skills: after }) : formatHeroSkillChangesHuman(summary, views))
}

/** `--batch` of the Hero skill writes: one server call, and the server reads and checks each Hero. */
async function changeInBatch(
  command: Command,
  dependencies: AppDependencies,
  options: SkillOptions & { batch: string },
  state: "enabled" | "disabled" | "inherit",
): Promise<void> {
  if (options.hero !== undefined) {
    throw new CliUsageError("--hero cannot be used with --batch: put the Heroes in the entries.")
  }
  const members: Record<string, BatchMember> = state === "inherit" ? { hero: "text", skill: "list", all: "flag" } : { hero: "text", skill: "list" }
  const defaults = heroBatchDefaults(options, members)
  await runHeroBatch(command, dependencies, options.batch, {
    build: (raw) => {
      const own = readEntry(raw, members, "hero")
      const entry: BatchEntry = { ...defaults, ...own }
      if (own.skill !== undefined) delete entry.all
      if (own.all !== undefined) delete entry.skill
      const slugs = [...new Set<string>((entry.skill ?? []).map((slug: string) => slug.trim()))]
      if (!entry.hero?.trim()) {
        throw new CliUsageError('"hero" is required.')
      }
      if (slugs.includes("")) {
        throw new CliUsageError("A skill slug must not be blank.")
      }
      if (entry.all === true ? slugs.length > 0 : slugs.length === 0) {
        throw new CliUsageError(state === "inherit" ? "Pass skill or all, exactly one." : "An entry needs skill.")
      }
      return { hero: entry.hero.trim(), changes: slugs.map((slug) => ({ slug, state })), resetAll: entry.all === true }
    },
    send: (api, items) => api.trainHeroesSkills(items),
    done: "Changed",
  })
}

function registerSkillChangeCommand(skills: Command, dependencies: AppDependencies, name: "train" | "untrain", state: "enabled" | "disabled", description: string): void {
  addJsonOption(
    addHeroBatchOption(skills.command(name), "{hero, skill?: []} or a Hero name or id; --skill is the default")
      .description(description)
      .option("--hero <name-or-id>", "The Hero, by name or id.")
      .option("--skill <slug>", "A skill slug. Repeat the option to change several skills in one call.", collectValues, []),
  ).action(async function heroSkillChangeAction(this: Command, options: SkillOptions) {
    if (options.batch !== undefined) {
      await changeInBatch(this, dependencies, { ...options, batch: options.batch }, state)
      return
    }
    if (options.hero === undefined) {
      throw new CliUsageError("Missing required option: --hero (or --batch).")
    }
    if ((options.skill ?? []).length === 0) {
      throw new CliUsageError(`${name} needs --skill <slug> (repeatable).`)
    }

    const context = createCommandContext(this, dependencies)
    const hero = await loadHero(context.api, options.hero)
    const rows = await context.api.listHeroSkills(hero.id ?? "")
    const slugs = resolveRequestedSlugs(hero.name, rows, options.skill)
    await applyPatch(
      context,
      hero,
      rows,
      slugs.map((slug) => ({ slug, state })),
    )
  })
}

export function registerHeroSkillsCommands(hero: Command, dependencies: AppDependencies): void {
  const skills = hero.command("skills").description("Teach or unteach skills on one Hero. Changes apply to agent runs that start afterwards.")

  addJsonOption(
    skills.command("list").description("List a Hero's skills with the global, Hero and effective state of each. Read-only.").requiredOption("--hero <name-or-id>", "The Hero, by name or id."),
  ).action(async function heroSkillsListAction(this: Command, options: { hero: string }) {
    const context = createCommandContext(this, dependencies)
    const hero = await loadHero(context.api, options.hero)
    const rows = await context.api.listHeroSkills(hero.id ?? "")
    const summary = { heroId: hero.id ?? "", name: hero.name }

    context.io.stdout(context.outputJson ? formatJson({ hero: summary, skills: rows }) : formatHeroSkillsHuman(summary, rows))
  })

  registerSkillChangeCommand(skills, dependencies, "train", "enabled", "Teach a skill to one Hero: set its state on that Hero to enabled. Repeat --skill for several.")
  registerSkillChangeCommand(skills, dependencies, "untrain", "disabled", "Unteach a skill from one Hero: set its state on that Hero to disabled. Repeat --skill for several.")

  addJsonOption(
    addHeroBatchOption(skills.command("reset"), "{hero, skill?: [], all?} or a Hero name or id; --skill and --all are defaults")
      .description("Return a skill of one Hero to inherit, so it follows the global state. --all resets every skill of the Hero. Many Heroes with --batch.")
      .option("--hero <name-or-id>", "The Hero, by name or id.")
      .option("--skill <slug>", "A skill slug. Repeat the option for several.", collectValues, [])
      .option("--all", "Reset every skill the Hero has a state for. Needs --yes.")
      .option("--yes", "Confirm a reset of every skill with --all."),
  ).action(async function heroSkillsResetAction(this: Command, options: SkillOptions) {
    const requestedSlugs = options.skill ?? []
    if (options.all === true && requestedSlugs.length > 0) {
      throw new CliUsageError("Pass --skill or --all, not both.")
    }
    if (options.batch === undefined && options.all !== true && requestedSlugs.length === 0) {
      throw new CliUsageError("reset needs --skill <slug> (repeatable), or --all --yes.")
    }
    if (options.all === true && options.yes !== true) {
      throw new CliUsageError("reset --all changes every skill of the Hero and needs --yes. Nothing was changed.")
    }

    if (options.batch !== undefined) {
      await changeInBatch(this, dependencies, { ...options, batch: options.batch }, "inherit")
      return
    }
    if (options.hero === undefined) {
      throw new CliUsageError("Missing required option: --hero (or --batch).")
    }

    const context = createCommandContext(this, dependencies)
    const hero = await loadHero(context.api, options.hero)
    const rows = await context.api.listHeroSkills(hero.id ?? "")

    const slugs = options.all === true ? rows.filter((row) => row.heroState !== "inherit").map((row) => row.slug) : resolveRequestedSlugs(hero.name, rows, requestedSlugs)
    if (slugs.length === 0) {
      const summary = { heroId: hero.id ?? "", name: hero.name }
      context.io.stdout(context.outputJson ? formatJson({ hero: summary, changes: [], skills: rows }) : formatHeroSkillChangesHuman(summary, []))
      return
    }

    await applyPatch(
      context,
      hero,
      rows,
      slugs.map((slug) => ({ slug, state: "inherit" as const })),
    )
  })
}
