import type { PCode_Application_Contracts_Dto_SetBuiltInSkillAvailabilityResultDto } from "../generated/api/models/PCode_Application_Contracts_Dto_SetBuiltInSkillAvailabilityResultDto"
import type {
  LocalSkillInventoryDto,
  LocalSkillItemDto,
  SelfEvolutionSkillAvailabilityResultDto,
  SkillKitBaseSkillDto,
  SkillKitDto,
  SkillKitEvolutionSettingsDto,
  SkillKitFileDto,
  SkillKitSkillRowDto,
  SkillKitSkillSectionDto,
  SkillKitSkippedRuleMemberDto,
} from "../runtime/hagiApi"
import { renderKeyValueTable, renderTable, type TableColumn } from "./table"

function yesNo(value: boolean | null | undefined): string {
  return value ? "yes" : "no"
}

function listOrNone(values?: Array<string> | null): string {
  return values && values.length > 0 ? values.join(", ") : "-"
}

/** Items from a backend that predates `origin` are user skills. */
export function localSkillOrigin(item: LocalSkillItemDto): string {
  return item.origin ?? "user"
}

function isBuiltInLocalSkill(item: LocalSkillItemDto): boolean {
  return localSkillOrigin(item) === "built-in"
}

function isSelfEvolutionLocalSkill(item: LocalSkillItemDto): boolean {
  return localSkillOrigin(item) === "self-evolution"
}

/** Availability only applies to built-in and Self Evolution skills, so user rows show `-`. */
function localSkillEnabled(item: LocalSkillItemDto): string {
  if (isBuiltInLocalSkill(item)) {
    return yesNo(item.builtIn?.enabled)
  }
  return isSelfEvolutionLocalSkill(item) ? yesNo(item.selfEvolution?.enabled) : "-"
}

function localSkillVersion(item: LocalSkillItemDto): string {
  if (isBuiltInLocalSkill(item)) {
    return item.builtIn?.version ?? "-"
  }
  if (isSelfEvolutionLocalSkill(item)) {
    return item.selfEvolution?.version ?? "-"
  }
  return item.managedInstallMetadata?.version ?? "-"
}

/** Only Self Evolution rows carry a status. The value is the status word; no matched content is ever shown. */
function localSkillStatus(item: LocalSkillItemDto): string {
  return isSelfEvolutionLocalSkill(item) ? (item.selfEvolution?.status ?? "-") : "-"
}

function localSkillScope(item: LocalSkillItemDto): string {
  const scope = item.scope ?? "-"
  return item.skillKitId ? `${scope} (kit: ${item.skillKitId})` : scope
}

export function formatLocalSkillsHuman(response: LocalSkillInventoryDto): string {
  const items = response.items ?? []
  if (items.length === 0) {
    return "No local skills installed.\n"
  }

  // The Status column appears only when a Self Evolution row exists, so other listings stay as they were.
  const columns: TableColumn<LocalSkillItemDto>[] = [
    { header: "Name", value: (item) => item.name ?? "-" },
    { header: "Origin", value: localSkillOrigin },
    { header: "Enabled", value: localSkillEnabled },
    { header: "Version", value: localSkillVersion },
    ...(items.some(isSelfEvolutionLocalSkill) ? [{ header: "Status", value: localSkillStatus }] : []),
    { header: "Scope", value: localSkillScope },
    { header: "Agents", value: (item) => listOrNone(item.agents) },
    { header: "Path", value: (item) => item.path ?? "-" },
  ]

  return `Local skills (${items.length})\n${renderTable(columns, items)}\n`
}

export function formatBuiltInAvailabilityResultHuman(result: PCode_Application_Contracts_Dto_SetBuiltInSkillAvailabilityResultDto, options: { selfEvolutionConflict?: boolean } = {}): string {
  return renderKeyValueTable([
    ["skillName", result.slug ?? undefined],
    ["enabled", yesNo(result.enabled)],
    ["message", result.userMessage ?? undefined],
    ["diagnostic", result.diagnosticMessage ?? undefined],
    ["note", options.selfEvolutionConflict ? "A Self Evolution Skill with this name is in conflict; the built-in skill was changed and the Self Evolution Skill was not." : undefined],
  ])
}

export function formatSelfEvolutionAvailabilityResultHuman(result: SelfEvolutionSkillAvailabilityResultDto): string {
  return renderKeyValueTable([
    ["skillName", result.slug ?? undefined],
    ["enabled", yesNo(result.enabled)],
    ["message", result.userMessage ?? undefined],
  ])
}

export function formatSkillKitsHuman(kits: SkillKitDto[]): string {
  if (kits.length === 0) {
    return "No Skill Kits found.\n"
  }

  const columns: TableColumn<SkillKitDto>[] = [
    { header: "ID", value: (kit) => kit.id },
    { header: "Name", value: (kit) => kit.name },
    { header: "Base skills", value: (kit) => (kit.id === "default" ? "global" : String((kit.baseSkills ?? []).length)) },
    { header: "Skipped", value: (kit) => String((kit.skippedRuleMembers ?? []).length) },
    { header: "Every Hero", value: (kit) => (kit.loadsForEveryHero === true ? "yes" : "no") },
  ]
  if (kits.some((kit) => kit.qualifiedName)) {
    columns.splice(2, 0, { header: "Qualified name", value: (kit) => kit.qualifiedName ?? "-" })
  }

  return `Skill Kits (${kits.length})\n${renderTable(columns, kits)}\n`
}

function formatBaseSkillAvailability(item: SkillKitBaseSkillDto): string {
  if (item.available) {
    return "yes"
  }
  return item.unavailableReason ? `no (${item.unavailableReason})` : "no"
}

function formatBaseSkillRules(item: SkillKitBaseSkillDto): string {
  const rules = item.rules ?? []
  if (rules.length === 0) {
    return "-"
  }
  return rules.map((rule) => (rule.folder ? `${rule.baseLabel}/${rule.folder}` : rule.baseLabel)).join(", ")
}

export function formatSkillKitDetailHuman(kit: SkillKitDto): string {
  const baseSkills = kit.baseSkills ?? []
  const skipped = kit.skippedRuleMembers ?? []
  const header = renderKeyValueTable([
    ["id", kit.id],
    ["name", kit.name],
    ["qualifiedName", kit.qualifiedName ?? undefined],
    ["baseSkills", kit.id === "default" ? "global" : String(baseSkills.length)],
    ["loadsForEveryHero", kit.loadsForEveryHero === true ? "yes" : "no"],
  ])

  const sections = [header.trimEnd()]
  if (kit.description) {
    sections.push(`Description: ${kit.description}`)
  }
  const kitFiles = kit.files ?? []
  if (kitFiles.length > 0) {
    const fileColumns: TableColumn<SkillKitFileDto>[] = [
      { header: "File", value: (item) => item.name },
      { header: "Bytes", value: (item) => String(item.sizeBytes) },
    ]
    sections.push(`Kit files (${kitFiles.length})\n${renderTable(fileColumns, kitFiles)}`)
  }
  if (kit.id === "default") {
    sections.push("The Global Skill Kit uses the global built-in and non-exclusive installed skills.")
  } else if (baseSkills.length === 0) {
    sections.push("No base skills configured.")
  } else {
    const baseColumns: TableColumn<SkillKitBaseSkillDto>[] = [
      { header: "Source", value: (item) => item.source },
      { header: "Key", value: (item) => item.key },
      { header: "Name", value: (item) => item.name },
      { header: "Origin", value: (item) => item.origin },
      { header: "Exclusive", value: (item) => yesNo(item.exclusive) },
      { header: "Available", value: formatBaseSkillAvailability },
      { header: "Rules", value: formatBaseSkillRules },
    ]
    sections.push(`Base skills (${baseSkills.length})\n${renderTable(baseColumns, baseSkills)}`)
  }

  if (skipped.length > 0) {
    const skippedColumns: TableColumn<SkillKitSkippedRuleMemberDto>[] = [
      { header: "Key", value: (item) => item.key },
      { header: "Name", value: (item) => item.name },
      { header: "Conflicts with", value: (item) => item.conflictingName },
    ]
    sections.push(`Skipped rule members (${skipped.length})\n${renderTable(skippedColumns, skipped)}`)
  }

  return `${sections.join("\n\n")}\n`
}

export function formatSkillKitDeletedHuman(kit: { id: string; name: string }): string {
  return `Deleted Skill Kit ${kit.name} (${kit.id}).\n`
}

/** The Self Evolution settings are one set for every kit, so the kit label is always the Global Skill Kit. */
export function formatSkillKitEvolutionSettingsHuman(settings: SkillKitEvolutionSettingsDto): string {
  return renderKeyValueTable([
    ["windowDays", String(settings.windowDays)],
    ["maxSessions", String(settings.maxSessions)],
    ["dryRun", yesNo(settings.dryRun)],
  ])
}

/** One table per kit with the skills the kit loads. `kitNames` maps a kit id to its display name. */
export function formatSkillKitSkillsHuman(sections: SkillKitSkillSectionDto[], kitNames: Map<string, string> = new Map()): string {
  if (sections.length === 0) {
    return "No Skill Kits returned.\n"
  }

  const columns: TableColumn<SkillKitSkillRowDto>[] = [
    { header: "Slug", value: (row) => row.slug },
    { header: "Name", value: (row) => row.name },
    { header: "Source", value: (row) => (row.sourceLabel ? `${row.source} (${row.sourceLabel})` : row.source) },
    { header: "Enabled", value: (row) => yesNo(row.globalEnabled) },
    { header: "Member key", value: (row) => row.memberKey },
  ]

  const blocks = sections.map((section) => {
    const name = kitNames.get(section.kitId)
    const title = `${name ? `${name} (${section.kitId})` : section.kitId}: ${section.rows.length} skill${section.rows.length === 1 ? "" : "s"}`
    return section.rows.length === 0 ? title : `${title}\n${renderTable(columns, section.rows)}`
  })

  return `${blocks.join("\n\n")}\n`
}
