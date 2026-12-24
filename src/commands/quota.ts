import { Option, type Command } from "commander"
import { formatJson } from "../formatters/json"
import { parseWholeInt } from "../formatters/object"
import { renderKeyValueTable, renderTable } from "../formatters/table"
import { addJsonOption, createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies, type CommandContext } from "../runtime/commandContext"
import { CliUsageError } from "../runtime/errors"
import type { QuotaOverrideAction, QuotaProfile } from "../runtime/quotaTypes"
import { PCode_Models_AIProviderType } from "../generated/api/models/PCode_Models_AIProviderType"

const OVERRIDE_ACTIONS: Record<string, QuotaOverrideAction> = {
  "continue-this-window": "ContinueThisWindow",
  "switch-profile": "SwitchProfile",
  "remove-profile": "RemoveProfile",
}

function percentText(value: number | undefined): string {
  return value === undefined ? "-" : `${value}%`
}

function formatProfiles(profiles: QuotaProfile[]): string {
  if (profiles.length === 0) {
    return "No quota profiles found.\n"
  }
  return `${renderTable(
    [
      { header: "ID", value: (profile) => profile.id },
      { header: "Name", value: (profile) => profile.name },
      { header: "Built-in", value: (profile) => (profile.isBuiltIn ? "yes" : "no") },
      { header: "Warn at", value: (profile) => percentText(profile.warningPercent) },
      { header: "Pause at", value: (profile) => percentText(profile.pausePercent) },
      { header: "Release order", value: (profile) => String(profile.releaseOrder) },
      { header: "Surplus parallel", value: (profile) => (profile.enablesSurplusParallel ? "yes" : "no") },
    ],
    profiles,
  )}\n`
}

/** Prints a flat answer as JSON or as a key/value table. */
function printFields(context: CommandContext, payload: Record<string, unknown>): void {
  if (context.outputJson) {
    context.io.stdout(formatJson(payload))
    return
  }
  context.io.stdout(
    renderKeyValueTable(Object.entries(payload).map(([key, value]) => [key, value === undefined ? undefined : typeof value === "object" ? JSON.stringify(value) : String(value)])),
  )
}

function parseRemainingPercent(raw: string): number {
  const value = Number(raw.trim())
  if (!raw.trim() || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new CliUsageError("--remaining-percent must be a number from 0 to 100.")
  }
  return value
}

export function registerQuotaCommands(program: Command, dependencies: AppDependencies): void {
  const quota = program
    .command("quota")
    .description("Manage session quota profiles: at which remaining provider quota a session is warned or suspended. Read the quota itself with `usage limits`.")

  const profile = quota.command("profile").description("List, save or delete quota profiles.")

  addJsonOption(profile.command("list").description("List the quota profiles.")).action(async function quotaProfileListAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const profiles = await context.api.listQuotaProfiles()
    context.io.stdout(context.outputJson ? formatJson({ profiles }) : formatProfiles(profiles))
  })

  addJsonOption(profile.command("save").description("Create a profile, or replace one with --id. A threshold left out is not set."))
    .requiredOption("--name <name>", "Profile name.")
    .option("--id <id>", "Profile to replace.")
    .option("--warning-percent <n>", "Warn when this much quota remains.")
    .option("--pause-percent <n>", "Suspend when this much quota remains.")
    .option("--release-order <n>", "Order in which suspended sessions resume.")
    .option("--surplus-parallel", "Allow extra parallel sessions when quota is left over.")
    .action(async function quotaProfileSaveAction(
      this: Command,
      options: { name: string; id?: string; warningPercent?: string; pausePercent?: string; releaseOrder?: string; surplusParallel?: boolean },
    ) {
      const input = {
        id: normalizeOptionalString(options.id),
        name: requireOptionValue(options.name, "--name"),
        warningPercent: options.warningPercent === undefined ? undefined : parseWholeInt(options.warningPercent, "--warning-percent"),
        pausePercent: options.pausePercent === undefined ? undefined : parseWholeInt(options.pausePercent, "--pause-percent"),
        releaseOrder: options.releaseOrder === undefined ? undefined : parseWholeInt(options.releaseOrder, "--release-order"),
        enablesSurplusParallel: options.surplusParallel === true,
      }
      const context = createCommandContext(this, dependencies)
      const saved = await context.api.saveQuotaProfile(input)
      context.io.stdout(context.outputJson ? formatJson({ profile: saved }) : formatProfiles([saved]))
    })

  addJsonOption(profile.command("delete").description("Delete a quota profile. The backend refuses a built-in one."))
    .requiredOption("--id <id>", "Profile id.")
    .action(async function quotaProfileDeleteAction(this: Command, options: { id: string }) {
      const id = requireOptionValue(options.id, "--id")
      const context = createCommandContext(this, dependencies)
      await context.api.deleteQuotaProfile(id)
      context.io.stdout(context.outputJson ? formatJson({ profileId: id, deleted: true }) : `Quota profile ${id} deleted\n`)
    })

  addJsonOption(quota.command("eligibility").description("Ask whether a quota profile takes effect for an executor and model."))
    .addOption(new Option("--executor-type <type>", "Executor type.").choices(Object.values(PCode_Models_AIProviderType)))
    .option("--model-id <id>", "Model id.")
    .option("--custom-endpoint", "The model is served by a custom endpoint.")
    .action(async function quotaEligibilityAction(this: Command, options: { executorType?: string; modelId?: string; customEndpoint?: boolean }) {
      const context = createCommandContext(this, dependencies)
      printFields(
        context,
        await context.api.checkQuotaProfileEligibility({
          executorType: options.executorType,
          modelId: normalizeOptionalString(options.modelId),
          usesCustomEndpoint: options.customEndpoint === true,
        }),
      )
    })

  addJsonOption(quota.command("defaults").description("List the default profile of each quota provider.")).action(async function quotaDefaultsAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const bindings = await context.api.listDefaultQuotaProfileBindings()
    if (context.outputJson) {
      context.io.stdout(formatJson({ bindings }))
      return
    }
    if (bindings.length === 0) {
      context.io.stdout("No default quota profiles found.\n")
      return
    }
    context.io.stdout(
      `${renderTable(
        [
          { header: "Provider", value: (binding) => binding.providerId },
          { header: "Profile", value: (binding) => binding.profileId },
          { header: "Clears on window reset", value: (binding) => (binding.autoClearOnWindowReset ? "yes" : "no") },
        ],
        bindings,
      )}\n`,
    )
  })

  addJsonOption(quota.command("child-check").description("Ask whether a parent session may start one more child session. It registers nothing."))
    .requiredOption("--parent-session-id <id>", "Parent session id.")
    .requiredOption("--remaining-percent <n>", "Remaining quota percent to judge by, 0 to 100.")
    .option("--seconds-to-reset <n>", "Seconds until the quota window resets.")
    .action(async function quotaChildCheckAction(this: Command, options: { parentSessionId: string; remainingPercent: string; secondsToReset?: string }) {
      const input = {
        parentSessionId: requireOptionValue(options.parentSessionId, "--parent-session-id"),
        remainingPercent: parseRemainingPercent(options.remainingPercent),
        timeToResetSeconds: options.secondsToReset === undefined ? undefined : parseWholeInt(options.secondsToReset, "--seconds-to-reset"),
      }
      const context = createCommandContext(this, dependencies)
      printFields(context, await context.api.validateQuotaChildRegistration(input))
    })

  addJsonOption(quota.command("override").description("Override the quota profile of one session."))
    .requiredOption("--session-id <id>", "Session id.")
    .addOption(new Option("--action <action>", "What to do.").choices(Object.keys(OVERRIDE_ACTIONS)).makeOptionMandatory())
    .option("--profile-id <id>", "Profile to switch to. Only with --action switch-profile.")
    .action(async function quotaOverrideAction(this: Command, options: { sessionId: string; action: string; profileId?: string }) {
      const sessionId = requireOptionValue(options.sessionId, "--session-id")
      const profileId = normalizeOptionalString(options.profileId)
      if ((options.action === "switch-profile") !== (profileId !== undefined)) {
        throw new CliUsageError("--profile-id is required with --action switch-profile and refused with the other actions.")
      }
      const context = createCommandContext(this, dependencies)
      printFields(context, await context.api.applySessionQuotaOverride(sessionId, OVERRIDE_ACTIONS[options.action], profileId))
    })
}
