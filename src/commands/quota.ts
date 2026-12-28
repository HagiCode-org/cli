import { randomUUID } from "node:crypto"
import type { Command } from "commander"
import { formatJson } from "../formatters/json"
import { collectRepeatable } from "../formatters/object"
import { formatQuotaCommandResultHuman, formatQuotaOverviewHuman, formatQuotaSessionTable } from "../formatters/quota"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../runtime/commandContext"
import { CliUsageError } from "../runtime/errors"
import {
  QUOTA_COMMAND_PRESETS,
  QUOTA_END_RULES,
  QUOTA_LOW_ACTIONS,
  QUOTA_RESET_ACTIONS,
  QUOTA_SURPLUS_ACTIONS,
  type QuotaCommandPreset,
  type QuotaEndRule,
  type QuotaValueChange,
  type SendQuotaCommandBody,
} from "../runtime/quotaTypes"

const INHERIT = "inherit"

/** The en-US preset texts of the web command drawer, sent when `--text` is not given. */
export const QUOTA_PRESET_TEXTS: Record<Exclude<QuotaCommandPreset, "custom">, string> = {
  sprint:
    "Deliver the current goal first and run independent work in parallel where allowed. When quota approaches the limit, stop adding tasks, finish the necessary checks and report progress.",
  speedUp: "Work on the critical path first, avoid waiting, and finish the current task with its necessary checks as soon as possible.",
  saveQuota: "Avoid repeated exploration and put off work that is not essential. Finish what can be delivered; save progress and suspend if needed.",
  deepCheck: "Within the current task, add checks for edge cases and regression tests, and report the risks that remain.",
  wrapUp: "Finish the current safe step, record what is done and how to continue, then suspend.",
}

type SendOptions = {
  sessions?: string[]
  agent?: string
  all?: boolean
  includeNewSessions?: boolean
  preset?: string
  text?: string
  endRule?: string
  endsAt?: string
  requestId?: string
}

type PolicyOptions = {
  sessions?: string[]
  warningPercent?: string
  lowAction?: string
  surplusAction?: string
  resetAction?: string
}

export function registerQuotaCommands(program: Command, dependencies: AppDependencies): void {
  const quota = program
    .command("quota")
    .description("Quota dispatch: read the quota and rule of each session, send or end quota commands and change session quota policies.")

  addJsonOption(quota.command("overview").description("Show each agent type's quota and policy, the current sessions with their effective rule, and the live commands."))
    .option("--sessions <ids>", "Only these sessions, current or not (comma separated, repeatable).", collectRepeatable)
    .action(async function quotaOverviewAction(this: Command, options: { sessions?: string[] }) {
      const sessionIds = splitIds(options.sessions)
      const context = createCommandContext(this, dependencies)
      const overview = await context.api.getQuotaOverview(sessionIds)
      context.io.stdout(context.outputJson ? formatJson(overview) : formatQuotaOverviewHuman(overview))
    })

  const command = quota.command("command").description("Send and end quota commands. A command is a message to sessions; a session acts on it itself.")

  addJsonOption(command.command("send").description("Send a command to sessions, to one agent type or to all current sessions."))
    .option("--sessions <ids>", "Session ids (comma separated, repeatable).", collectRepeatable)
    .option("--agent <type>", "Every current session of this agent type, as `quota overview` names it.")
    .option("--all", "Every current session.")
    .option("--include-new-sessions", "With --agent or --all: also sessions created while the command is live.")
    .option("--preset <preset>", `${QUOTA_COMMAND_PRESETS.join(", ")}. Default custom.`)
    .option("--text <text>", "The message. Required without a preset; replaces the preset's text.")
    .option("--end-rule <rule>", `${QUOTA_END_RULES.join(", ")}. Default oneOff.`)
    .option("--ends-at <timestamp>", "End time (RFC 3339), with --end-rule time.")
    .option("--request-id <id>", "Repeat a send safely: the same id returns the first result and sends nothing again.")
    .action(async function quotaCommandSendAction(this: Command, options: SendOptions) {
      const body = buildCommandBody(options)
      const context = createCommandContext(this, dependencies)
      const result = await context.api.sendQuotaCommand(body)
      context.io.stdout(context.outputJson ? formatJson(result) : formatQuotaCommandResultHuman(result))
    })

  addJsonOption(command.command("end").description("End live commands by id. Session policies stay."))
    .option("--id <commandId>", "Command id (comma separated, repeatable).", collectRepeatable)
    .action(async function quotaCommandEndAction(this: Command, options: { id?: string[] }) {
      const commandIds = splitIds(options.id)
      if (commandIds.length === 0) {
        throw new CliUsageError("--id <commandId> is required.")
      }
      const context = createCommandContext(this, dependencies)
      const ended = await context.api.endQuotaCommands(commandIds)
      context.io.stdout(
        context.outputJson ? formatJson({ ended }) : ended.length === 0 ? "No live command matched.\n" : `Ended ${ended.join(", ")}.\n`,
      )
    })

  const policy = quota.command("policy").description("Change the quota policy of sessions.")

  addJsonOption(
    policy
      .command("set")
      .description(`Override the quota policy of sessions. An omitted field is kept; "${INHERIT}" drops the override and follows the agent type again.`),
  )
    .option("--sessions <ids>", "Session ids (comma separated, repeatable).", collectRepeatable)
    .option("--warning-percent <n>", `1 to 100, above the agent type's pause line, or ${INHERIT}.`)
    .option("--low-action <action>", `${QUOTA_LOW_ACTIONS.join(", ")} or ${INHERIT}. What the low quota notice advises; it does not pause by itself.`)
    .option("--surplus-action <action>", `${QUOTA_SURPLUS_ACTIONS.join(", ")} or ${INHERIT}.`)
    .option("--reset-action <action>", `${QUOTA_RESET_ACTIONS.join(", ")} or ${INHERIT}.`)
    .action(async function quotaPolicySetAction(this: Command, options: PolicyOptions) {
      const sessionIds = splitIds(options.sessions)
      if (sessionIds.length === 0) {
        throw new CliUsageError("--sessions <ids> is required.")
      }
      const changes = {
        warningPercent: percentChange(options.warningPercent),
        lowAction: actionChange(options.lowAction, "--low-action", QUOTA_LOW_ACTIONS),
        surplusAction: actionChange(options.surplusAction, "--surplus-action", QUOTA_SURPLUS_ACTIONS),
        resetAction: actionChange(options.resetAction, "--reset-action", QUOTA_RESET_ACTIONS),
      }
      if (Object.values(changes).every((change) => change === undefined)) {
        throw new CliUsageError("Give at least one of --warning-percent, --low-action, --surplus-action or --reset-action.")
      }

      const context = createCommandContext(this, dependencies)
      const sessions = await context.api.updateQuotaSessionPolicies({ sessionIds, ...changes })
      context.io.stdout(context.outputJson ? formatJson({ sessions }) : `${formatQuotaSessionTable(sessions)}\n`)
    })
}

function splitIds(values: string[] | undefined): string[] {
  return [
    ...new Set(
      (values ?? [])
        .flatMap((value) => value.split(","))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ]
}

function oneOf<T extends string>(value: string, flag: string, allowed: readonly T[]): T {
  if (!(allowed as readonly string[]).includes(value)) {
    throw new CliUsageError(`${flag} must be one of: ${allowed.join(", ")}.`)
  }
  return value as T
}

function buildCommandBody(options: SendOptions): SendQuotaCommandBody {
  const sessionIds = splitIds(options.sessions)
  const agentType = normalizeOptionalString(options.agent)
  if ([sessionIds.length > 0, agentType !== undefined, options.all === true].filter(Boolean).length !== 1) {
    throw new CliUsageError("Give exactly one target: --sessions <ids>, --agent <type> or --all.")
  }
  const scope = sessionIds.length > 0 ? "sessions" : agentType !== undefined ? "agent" : "all"
  if (options.includeNewSessions && scope === "sessions") {
    throw new CliUsageError("--include-new-sessions applies only with --agent or --all.")
  }

  const preset: QuotaCommandPreset = oneOf(options.preset?.trim() || "custom", "--preset", QUOTA_COMMAND_PRESETS)
  const text = normalizeOptionalString(options.text) ?? (preset === "custom" ? undefined : QUOTA_PRESET_TEXTS[preset])
  if (text === undefined) {
    throw new CliUsageError("--text is required without a preset.")
  }

  const endRule: QuotaEndRule = oneOf(options.endRule?.trim() || "oneOff", "--end-rule", QUOTA_END_RULES)
  const endsAtRaw = normalizeOptionalString(options.endsAt)
  if ((endRule === "time") !== (endsAtRaw !== undefined)) {
    throw new CliUsageError("--ends-at is required with --end-rule time and not allowed otherwise.")
  }
  const endsAt = endsAtRaw === undefined ? undefined : Date.parse(endsAtRaw)
  if (endsAt !== undefined && Number.isNaN(endsAt)) {
    throw new CliUsageError("--ends-at must be a valid RFC 3339 timestamp.")
  }

  return {
    scope,
    agentType,
    sessionIds: scope === "sessions" ? sessionIds : undefined,
    includeNewSessions: options.includeNewSessions ? true : undefined,
    text,
    preset,
    endRule,
    endsAt: endsAt === undefined ? undefined : new Date(endsAt).toISOString(),
    clientRequestId: normalizeOptionalString(options.requestId) ?? randomUUID(),
  }
}

function percentChange(value: string | undefined): QuotaValueChange<number> | undefined {
  if (value === undefined) {
    return undefined
  }
  if (value.trim() === INHERIT) {
    return { mode: "inherit" }
  }
  const parsed = /^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN
  if (!(parsed >= 1 && parsed <= 100)) {
    throw new CliUsageError(`--warning-percent must be a whole number from 1 to 100, or ${INHERIT}.`)
  }
  return { mode: "override", value: parsed }
}

function actionChange(value: string | undefined, flag: string, allowed: readonly string[]): QuotaValueChange<string> | undefined {
  if (value === undefined) {
    return undefined
  }
  const trimmed = oneOf(value.trim(), flag, [...allowed, INHERIT])
  return trimmed === INHERIT ? { mode: "inherit" } : { mode: "override", value: trimmed }
}
