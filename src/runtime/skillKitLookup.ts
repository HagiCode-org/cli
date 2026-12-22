import { CliNotFoundError, CliUsageError } from "./errors"
import type { HagiApi, SkillKitDto } from "./hagiApi"

export const GLOBAL_SKILL_KIT_ID = "default"

/** Checks that a `--kit` / `--skill-kit` flag value is nonblank before any backend call. */
export function requireSkillKitReference(value: string, flag = "--kit"): string {
  const trimmed = value.trim()
  if (!trimmed) {
    throw new CliUsageError(`${flag} needs a nonblank Skill Kit name or ID.`)
  }

  return trimmed
}

/**
 * Resolves a Skill Kit reference (`name` or `id`, including `"default"` for the Global Skill Kit) against `listSkillKits()`.
 * Matches `"default"` / exact id first, then a scan kit's case-insensitive qualified name (`<namespace>:<name>` from its
 * repository's `.hagicode/kit.yaml`), then case-insensitive name. Refuses ambiguous names with every matching id.
 */
export async function resolveSkillKit(api: HagiApi, value: string, flag = "--kit"): Promise<SkillKitDto> {
  const reference = requireSkillKitReference(value, flag)
  const kits = await api.listSkillKits()

  if (reference.toLowerCase() === GLOBAL_SKILL_KIT_ID) {
    const defaultKit = kits.find((kit) => kit.id.toLowerCase() === GLOBAL_SKILL_KIT_ID)
    if (defaultKit) {
      return defaultKit
    }
  }

  const byId = kits.find((kit) => kit.id === reference)
  if (byId) {
    return byId
  }

  const wanted = reference.toLowerCase()
  const byQualifiedName = kits.find((kit) => kit.qualifiedName?.toLowerCase() === wanted)
  if (byQualifiedName) {
    return byQualifiedName
  }

  const byName = kits.filter((kit) => kit.name.trim().toLowerCase() === wanted)
  if (byName.length === 0) {
    throw new CliNotFoundError(`No Skill Kit matches "${reference}". Run \`hagi skills kit list\` to see the Skill Kits.`)
  }

  if (byName.length > 1) {
    const ids = byName.map((kit) => `  - ${kit.name}  ${kit.id}`).join("\n")
    throw new CliUsageError(`More than one Skill Kit is named "${reference}". Pass one of these ids to ${flag} instead:\n${ids}`)
  }

  return byName[0]
}

/** The most Skill Kits one Hero can be bound to. */
export const MAX_HERO_SKILL_KITS = 10

/**
 * Resolves the ordered `--skill-kit` values of a Hero (each a name or id, or `default`) into the ids to bind. `default`
 * alone means the Global Skill Kit and gives an empty list; mixing it with other kits is refused. Repeats of the same kit
 * keep their first position.
 */
export async function resolveHeroSkillKitIds(api: HagiApi, values: string[], flag = "--skill-kit"): Promise<string[]> {
  const kits: SkillKitDto[] = []
  for (const value of values) {
    kits.push(await resolveSkillKit(api, value, flag))
  }

  const ids = [...new Set(kits.map((kit) => kit.id))]
  const hasGlobal = ids.some((id) => id.toLowerCase() === GLOBAL_SKILL_KIT_ID)
  if (hasGlobal && ids.length > 1) {
    throw new CliUsageError(`${flag} default is the Global Skill Kit and cannot be combined with other Skill Kits.`)
  }
  if (hasGlobal) {
    return []
  }
  if (ids.length > MAX_HERO_SKILL_KITS) {
    throw new CliUsageError(`A Hero can be bound to at most ${MAX_HERO_SKILL_KITS} Skill Kits; ${flag} named ${ids.length}.`)
  }

  return ids
}
