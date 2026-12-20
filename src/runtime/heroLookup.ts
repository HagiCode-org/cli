import { CliNotFoundError, CliUsageError } from "./errors"
import type { HagiApi, HeroRecordDto } from "./hagiApi"
import { parseHeroReference } from "./heroReference"

/** The Hero a `--hero` value names, as an id. A name is matched case-insensitively against every Hero, built in ones included. */
export type ResolvedHero = { heroId: string; name?: string }

/**
 * Resolves a `--hero <name-or-id>` value to one Hero id. An id is used as given (the backend answers NotFound for an unknown
 * one). A name must match exactly one Hero: no match is a not-found error, and two or more matches are refused with the id of
 * each, so the caller can pass the id instead.
 */
export async function resolveHeroId(api: HagiApi, value: string, flag = "--hero"): Promise<ResolvedHero> {
  const reference = parseHeroReference(value, flag)
  if ("heroId" in reference) {
    return { heroId: reference.heroId }
  }

  const wanted = reference.heroName.toLowerCase()
  const matches = (await api.listHeroes()).filter((hero) => hero.name.trim().toLowerCase() === wanted)
  if (matches.length === 0) {
    throw new CliNotFoundError(`No Hero is named "${reference.heroName}". Run \`hagi hero list --all\` to see the Heroes.`)
  }

  if (matches.length > 1) {
    const ids = matches.map((hero) => `  - ${hero.name}  ${hero.id}`).join("\n")
    throw new CliUsageError(`More than one Hero is named "${reference.heroName}". Pass one of these ids to ${flag} instead:\n${ids}`)
  }

  const [match] = matches
  return { heroId: match.id ?? "", name: match.name }
}

/** Reads the full record of the Hero a `--hero` value names. */
export async function loadHero(api: HagiApi, value: string, flag = "--hero"): Promise<HeroRecordDto> {
  const resolved = await resolveHeroId(api, value, flag)
  return api.getHero(resolved.heroId)
}

/** What `hero create` needs from the equipment settings: the executor type, and the display names the backend requires. */
export type HeroCreateEquipment = { executorType: string; agentCliName: string; modelName: string }

/**
 * Looks up the AgentCLI and the model a new Hero is built from, in one read of the Hero system settings. The executor type cannot be
 * derived without the AgentCLI, so an unknown AgentCLI id is refused here, before any create call. An unknown model id is not refused:
 * the backend accepts model ids the settings do not list (and reports the ones it rejects), and it needs a non-empty display name, so
 * the id itself stands in as the name. The display name is taken from the settings whenever the id is listed.
 */
export async function equipmentForCreate(api: HagiApi, agentCliId: string, modelId: string): Promise<HeroCreateEquipment> {
  const catalog = await api.listHeroEquipment()
  const agentCli = catalog.agentClis.find((cli) => cli.id === agentCliId)
  if (!agentCli || !agentCli.providerType) {
    throw new CliUsageError(`Unknown AgentCLI id "${agentCliId}". Run \`hagi hero equipment list\` to see the ids a Hero can use.`)
  }

  const model = catalog.models.find((entry) => entry.id === modelId)
  return {
    executorType: agentCli.providerType,
    agentCliName: agentCli.name,
    modelName: model?.name || modelId,
  }
}

/**
 * The executor type of the AgentCLI equipment with this id, read from the Hero system settings. A Hero takes its executor type
 * from its AgentCLI, so an id the settings do not list is refused here, before any create or update call.
 */
export async function executorTypeForAgentCli(api: HagiApi, agentCliId: string): Promise<string> {
  const catalog = await api.listHeroEquipment()
  const agentCli = catalog.agentClis.find((cli) => cli.id === agentCliId)
  if (!agentCli || !agentCli.providerType) {
    throw new CliUsageError(`Unknown AgentCLI id "${agentCliId}". Run \`hagi hero equipment list\` to see the ids a Hero can use.`)
  }

  return agentCli.providerType
}

/** The executor type of an Antigravity Hero. Only these Heroes take an effort setting. */
export const ANTIGRAVITY_EXECUTOR_TYPE = "AntigravityCli"
