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
 * Matches `"default"` / exact id first, then case-insensitive name. Refuses ambiguous names with every matching id.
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
