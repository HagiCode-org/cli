import type { PCode_Application_Contracts_Dto_HeroDto } from "../generated/api/models/PCode_Application_Contracts_Dto_HeroDto"
import type { HeroEquipmentCatalogDto, HeroRecordDto, HeroSkillRowDto } from "../runtime/hagiApi"
import { ANTIGRAVITY_EXECUTOR_TYPE } from "../runtime/heroLookup"

/** One Hero a chat can run with, as `hagi hero list --json` prints it. */
export interface HeroListItem {
  heroId: string
  name: string
  executorType: string
}

/**
 * A Hero a chat can bind to: enabled, and neither built in nor read only. This is the rule the backend applies when a chat
 * names a Hero, so a listed Hero is one that `--hero` accepts.
 */
export function isBindableHero(hero: PCode_Application_Contracts_Dto_HeroDto): boolean {
  return hero.isEnabled === true && hero.isBuiltIn !== true && hero.isReadOnly !== true
}

export function toHeroListItems(heroes: PCode_Application_Contracts_Dto_HeroDto[]): HeroListItem[] {
  return heroes.filter(isBindableHero).map((hero) => ({
    heroId: hero.id ?? "",
    name: hero.name,
    executorType: String(hero.executorType ?? ""),
  }))
}

export function formatHeroListHuman(items: HeroListItem[]): string {
  if (items.length === 0) {
    return "No Hero can run a chat right now.\n"
  }

  const lines = items.map((item) => `${item.name}  ${item.heroId}  ${item.executorType}`)
  return `${lines.join("\n")}\n`
}

/** One Hero of `hagi hero list --all`: every Hero the backend returns, with its three flags. */
export interface HeroSummaryItem {
  heroId: string
  name: string
  executorType: string
  isEnabled: boolean
  isBuiltIn: boolean
  isReadOnly: boolean
}

export function toHeroSummaryItems(heroes: PCode_Application_Contracts_Dto_HeroDto[]): HeroSummaryItem[] {
  return heroes.map((hero) => ({
    heroId: hero.id ?? "",
    name: hero.name,
    executorType: String(hero.executorType ?? ""),
    isEnabled: hero.isEnabled === true,
    isBuiltIn: hero.isBuiltIn === true,
    isReadOnly: hero.isReadOnly === true,
  }))
}

export function formatHeroSummaryHuman(items: HeroSummaryItem[]): string {
  if (items.length === 0) {
    return "No Hero exists.\n"
  }

  const lines = items.map((item) => {
    const flags = [item.isEnabled ? "enabled" : "disabled", item.isBuiltIn ? "built-in" : undefined, item.isReadOnly ? "read-only" : undefined].filter(Boolean)
    return `${item.name}  ${item.heroId}  ${item.executorType}  ${flags.join(", ")}`
  })
  return `${lines.join("\n")}\n`
}

/** One Hero in full, as `hagi hero get` and the update command show it. The skill list holds the Hero's own states only. */
export interface HeroDetailView {
  heroId: string
  name: string
  executorType: string
  /** The effort of an Antigravity Hero. Null for every other executor, and for an Antigravity Hero with none set. */
  effort: string | null
  isEnabled: boolean
  isBuiltIn: boolean
  isReadOnly: boolean
  sortOrder: number
  description: string | null
  cliEquipmentId: string
  modelEquipmentId: string
  styleEquipmentId: string | null
  soulCatalogId: string | null
  /** The first bound Skill Kit, kept for scripts that read one binding. */
  skillKitId: string | null
  /** Every bound Skill Kit in order. Empty means the Global Skill Kit. */
  skillKitIds: string[]
  skills: Array<{ slug: string; state: string }>
}

export function toHeroDetailView(hero: HeroRecordDto): HeroDetailView {
  const skills = Object.entries(hero.configuration?.builtInSkills ?? {})
    .map(([slug, state]) => ({ slug, state: String(state) }))
    .sort((left, right) => left.slug.localeCompare(right.slug))

  const listed = (hero.configuration?.skillKitIds ?? []).filter((id) => id !== "")
  const skillKitIds = listed.length > 0 ? listed : hero.configuration?.skillKitId ? [hero.configuration.skillKitId] : []

  const executorType = String(hero.executorType ?? "")
  const effortValue = (hero.configuration?.additionalSettings as Record<string, string | null> | null | undefined)?.effort
  const effort = executorType === ANTIGRAVITY_EXECUTOR_TYPE && typeof effortValue === "string" && effortValue !== "" ? effortValue : null

  return {
    heroId: hero.id ?? "",
    name: hero.name,
    executorType,
    effort,
    isEnabled: hero.isEnabled === true,
    isBuiltIn: hero.isBuiltIn === true,
    isReadOnly: hero.isReadOnly === true,
    sortOrder: hero.sortOrder ?? 0,
    description: hero.description ?? null,
    cliEquipmentId: hero.cliEquipmentId,
    modelEquipmentId: hero.modelEquipmentId,
    styleEquipmentId: hero.styleEquipmentId ?? null,
    soulCatalogId: hero.soulCatalogId ?? null,
    skillKitId: skillKitIds[0] ?? null,
    skillKitIds,
    skills,
  }
}

export function formatHeroDetailHuman(view: HeroDetailView): string {
  const yesNo = (value: boolean) => (value ? "yes" : "no")
  const lines = [
    `Hero: ${view.name}`,
    `  ID:         ${view.heroId}`,
    `  Executor:   ${view.executorType}`,
    `  Enabled:    ${yesNo(view.isEnabled)}`,
    `  Built in:   ${yesNo(view.isBuiltIn)}`,
    `  Read only:  ${yesNo(view.isReadOnly)}`,
    `  Sort order: ${view.sortOrder}`,
    `  AgentCLI:   ${view.cliEquipmentId}`,
    `  Model:      ${view.modelEquipmentId}`,
    ...(view.executorType === ANTIGRAVITY_EXECUTOR_TYPE ? [`  Effort:     ${view.effort ?? "-"}`] : []),
    `  Style:      ${view.styleEquipmentId ?? "-"}`,
    `  Soul:       ${view.soulCatalogId ?? "-"}`,
    `  ${view.skillKitIds.length > 1 ? "Skill kits: " : "Skill kit:  "}${view.skillKitIds.length > 0 ? view.skillKitIds.join(", ") : "-"}`,
    `  Description: ${view.description ?? "-"}`,
  ]

  if (view.skills.length === 0) {
    lines.push("  Skills:     none set (every skill follows its global state)")
  } else {
    lines.push("  Skills:")
    for (const skill of view.skills) {
      lines.push(`    ${skill.slug}  ${skill.state}`)
    }
  }

  return `${lines.join("\n")}\n`
}

export function formatHeroCreatedHuman(hero: { heroId: string; name: string }): string {
  return `Created Hero ${hero.name} (${hero.heroId}).\n`
}

export function formatHeroBatchCreatedHuman(heroes: Array<{ heroId: string; name: string }>): string {
  if (heroes.length === 0) {
    return "No Hero was created.\n"
  }

  return heroes.map((hero) => `Created Hero ${hero.name} (${hero.heroId}).`).join("\n") + "\n"
}

export function formatHeroClonedHuman(hero: { heroId: string; name: string }): string {
  return `Cloned Hero as ${hero.name} (${hero.heroId}).\n`
}

export function formatHeroDeletedHuman(hero: { heroId: string; name: string }): string {
  return `Deleted Hero ${hero.name} (${hero.heroId}).\n`
}

/** One AgentCLI of `hagi hero equipment list`, with the models that belong to it. */
export interface HeroEquipmentItem {
  id: string
  name: string
  providerType: string
  isEnabled: boolean
  isCliAvailable: boolean
  models: Array<{ id: string; name: string; source: string; isEditable: boolean; isReadOnly: boolean }>
}

/** Groups the flat model list under its AgentCLI, in the order the settings give. Models of an unknown AgentCLI are left out. */
export function toHeroEquipmentItems(catalog: HeroEquipmentCatalogDto): HeroEquipmentItem[] {
  return catalog.agentClis.map((cli) => ({
    id: cli.id,
    name: cli.name,
    providerType: cli.providerType,
    isEnabled: cli.isEnabled,
    isCliAvailable: cli.isCliAvailable,
    models: catalog.models
      .filter((model) => model.agentCliId === cli.id)
      .map((model) => ({
        id: model.id,
        name: model.name,
        source: model.source,
        isEditable: model.isEditable,
        isReadOnly: model.isReadOnly,
      })),
  }))
}

export function formatHeroEquipmentHuman(items: HeroEquipmentItem[]): string {
  if (items.length === 0) {
    return "No AgentCLI is offered.\n"
  }

  const lines: string[] = []
  for (const item of items) {
    const state = item.isEnabled ? "" : "  (disabled)"
    const availability = item.isCliAvailable ? "" : "  (CLI not installed)"
    lines.push(`--cli ${item.id}  ${item.name}  executor ${item.providerType}${state}${availability}`)
    for (const model of item.models) {
      lines.push(`    --model ${model.id}  ${model.name}`)
    }
  }
  return `${lines.join("\n")}\n`
}

/** One row of a Hero's skill list. `inCatalog` is false for a slug the Hero still holds a state for. */
export type HeroSkillRowView = HeroSkillRowDto

export function formatHeroSkillsHuman(hero: { heroId: string; name: string }, rows: HeroSkillRowView[]): string {
  const header = `Hero: ${hero.name}  ${hero.heroId}`
  if (rows.length === 0) {
    return `${header}\nNo skill is offered.\n`
  }

  const table = rows.map((row) => [row.slug, row.inCatalog ? row.source : `${row.source} (not in catalog)`, row.globalState, row.heroState, row.effectiveState])
  const headings = ["SKILL", "SOURCE", "GLOBAL", "HERO", "EFFECTIVE"]
  const widths = headings.map((heading, index) => Math.max(heading.length, ...table.map((cells) => cells[index].length)))
  const render = (cells: string[]) =>
    cells
      .map((cell, index) => cell.padEnd(widths[index]))
      .join("  ")
      .trimEnd()

  return [header, render(headings), ...table.map(render)].join("\n") + "\n"
}

/** One state change of a train, untrain or reset call, with the Hero's own state before and after it. */
export interface HeroSkillChangeView {
  slug: string
  from: string
  to: string
}

export function formatHeroSkillChangesHuman(hero: { name: string }, changes: HeroSkillChangeView[]): string {
  if (changes.length === 0) {
    return `No skill of ${hero.name} changed.\n`
  }

  const lines = changes.map((change) => `${change.slug} on ${hero.name}: ${change.from} -> ${change.to}`)
  lines.push("Applies to agent runs that start afterwards; a run in progress keeps the skills it started with.")
  return `${lines.join("\n")}\n`
}
