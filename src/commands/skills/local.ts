import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatBuiltInAvailabilityResultHuman, formatLocalSkillsHuman, formatSelfEvolutionAvailabilityResultHuman, localSkillOrigin } from "../../formatters/skills"
import { renderKeyValueTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliOperationFailedError } from "../../runtime/errors"
import { GLOBAL_SKILL_KIT_ID, requireSkillKitReference, resolveSkillKit } from "../../runtime/skillKitLookup"
import { addSkillBatchOption, refuseWithBatch, requiredMember, runSkillBatch } from "./batch"

type SkillsLocalAvailabilityOptions = {
  skillName?: string
  batch?: string
  skillKit?: string
  json?: boolean
}

const APPLIES_TO_NEXT_RUNS = "The change applies to agent runs that start afterwards; a run already in progress keeps its skills."

async function resolveOptionalKitId(api: AppDependencies["api"], skillKit: string | undefined): Promise<string | undefined> {
  if (skillKit === undefined) {
    return undefined
  }
  requireSkillKitReference(skillKit, "--skill-kit")
  const resolved = await resolveSkillKit(api, skillKit, "--skill-kit")
  return resolved.id === GLOBAL_SKILL_KIT_ID ? undefined : resolved.id
}

function registerAvailabilityCommand(local: Command, dependencies: AppDependencies, enabled: boolean): void {
  const action = enabled ? "enable" : "disable"

  addJsonOption(
    addSkillBatchOption(local.command(action), "{skillName, skillKit?} or a skill name; --skill-kit is the default for the entries").description(
      `${APPLIES_TO_NEXT_RUNS} ${enabled ? "Turn on" : "Turn off"} one skill by name, built-in or Self Evolution, or many with --batch.`,
    ),
  )
    .option("--skill-name <name>", `Skill name to ${action}. A built-in skill with the same name is changed first.`)
    .option("--skill-kit <name-or-id>", "Custom Skill Kit (name or id) whose Self Evolution skill is switched.")
    .action(async function skillsLocalAvailabilityAction(this: Command, options: SkillsLocalAvailabilityOptions) {
      if (options.batch !== undefined) {
        refuseWithBatch(options, { skillName: "--skill-name" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: { skillName: "text", skillKit: "text" },
          idKey: "skillName",
          defaults: { skillKit: options.skillKit },
          build: (entry) => ({ slug: requiredMember(entry, "skillName"), enabled, skillKit: entry.skillKit?.trim() ?? "" }),
          send: (api, items) => api.setSkillAvailabilities(items),
          done: enabled ? "Enabled" : "Disabled",
        })
        return
      }
      const slug = requireOptionValue(options.skillName, "--skill-name")
      if (options.skillKit !== undefined) {
        requireSkillKitReference(options.skillKit, "--skill-kit")
      }

      const context = createCommandContext(this, dependencies)
      const skillKitId = await resolveOptionalKitId(context.api, options.skillKit)
      if (skillKitId !== undefined) {
        const result = await context.api.setSelfEvolutionSkillAvailability({ slug, enabled, skillKitId })

        if (context.outputJson) {
          context.io.stdout(formatJson(result))
        } else {
          context.io.stdout(formatSelfEvolutionAvailabilityResultHuman(result))
        }

        if (!result.succeeded) {
          throw new CliOperationFailedError(result.userMessage ?? `The self-evolution skill availability was not changed for ${result.slug ?? slug}.`)
        }
        return
      }

      const inventory = await context.api.listLocalSkills()
      const sameName = (inventory.items ?? []).filter((item) => item.name === slug)
      const hasBuiltIn = sameName.some((item) => localSkillOrigin(item) === "built-in")
      const hasSelfEvolution = sameName.some((item) => localSkillOrigin(item) === "self-evolution")

      if (hasSelfEvolution && !hasBuiltIn) {
        const result = await context.api.setSelfEvolutionSkillAvailability({ slug, enabled })

        if (context.outputJson) {
          context.io.stdout(formatJson(result))
        } else {
          context.io.stdout(formatSelfEvolutionAvailabilityResultHuman(result))
        }

        if (!result.succeeded) {
          throw new CliOperationFailedError(result.userMessage ?? `The self-evolution skill availability was not changed for ${result.slug ?? slug}.`)
        }
        return
      }

      // A built-in row keeps priority on a shared name; an unknown name goes here too, so the backend refusal is shown.
      const result = await context.api.setBuiltInSkillAvailability({ slug, enabled })

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else {
        context.io.stdout(formatBuiltInAvailabilityResultHuman(result, { selfEvolutionConflict: hasBuiltIn && hasSelfEvolution }))
      }

      if (!result.succeeded) {
        throw new CliOperationFailedError(result.userMessage ?? `The built-in skill availability was not changed for ${result.slug ?? slug}.`)
      }
    })
}

export function registerSkillsLocalCommands(skills: Command, dependencies: AppDependencies): void {
  const local = skills.command("local").description("List local skills (user, built-in and Self Evolution), and enable or disable built-in or Self Evolution skills.")

  addJsonOption(
    local
      .command("list")
      .description("List installed local skills with their origin and managed install metadata.")
      .option("--skill-kit <name-or-id>", "Custom Skill Kit (name or id) whose Self Evolution skills are included."),
  ).action(async function skillsLocalListAction(this: Command, options: { skillKit?: string }) {
    if (options.skillKit !== undefined) {
      requireSkillKitReference(options.skillKit, "--skill-kit")
    }

    const context = createCommandContext(this, dependencies)
    const skillKitId = await resolveOptionalKitId(context.api, options.skillKit)
    const response = skillKitId !== undefined ? await context.api.listLocalSkills({ skillKitId }) : await context.api.listLocalSkills()

    if (context.outputJson) {
      context.io.stdout(formatJson(response))
      return
    }

    context.io.stdout(formatLocalSkillsHuman(response))
  })

  registerAvailabilityCommand(local, dependencies, true)
  registerAvailabilityCommand(local, dependencies, false)

  addJsonOption(local.command("detail").description("Read full metadata and markdown body of one built-in skill."))
    .requiredOption("--slug <slug>", "Built-in skill slug.")
    .action(async function skillsLocalDetailAction(this: Command, options: { slug: string }) {
      const slug = requireOptionValue(options.slug, "--slug")
      const context = createCommandContext(this, dependencies)
      const detail = await context.api.getBuiltInSkillDetail(slug)

      if (context.outputJson) {
        context.io.stdout(formatJson(detail))
        return
      }

      const header = renderKeyValueTable([
        ["slug", detail.slug],
        ["name", detail.name],
        ["version", detail.version ?? undefined],
        ["enabled", detail.enabled ? "yes" : "no"],
        ["files", String(detail.fileCount)],
        ["description", detail.description],
      ])
      context.io.stdout(detail.body ? `${header}\n\n${detail.body.endsWith("\n") ? detail.body : `${detail.body}\n`}` : `${header}\n`)
    })
}
