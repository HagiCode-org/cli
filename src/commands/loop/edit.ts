import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatLoopDetailHuman } from "../../formatters/loop"
import { collectRepeatable } from "../../formatters/object"
import { addJsonOption, createCommandContext, normalizeOptionalString, requireOptionValue, type AppDependencies, type CommandContext } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { loadStructuredJson } from "../../runtime/inputLoader"
import type { CreateLoopBody, LoopDetail, LoopDoneItem, LoopTimeWindow, UpdateLoopLedgerBody, UpdateLoopSettingsBody } from "../../runtime/loopTypes"
import { addLoopIdOption, optionalPositiveAmount, optionalWholeInt, requireLoopId, type LoopIdOptions } from "./shared"

type NewLoopOptions = {
  goal: string
  acceptance: string
  name?: string
  repository?: string[]
  showInSessionList?: boolean
  allowPush?: boolean
  maxRoundsPerDay?: string
  maxCostUsdPerDay?: string
  timeZone?: string
}

type SettingsOptions = LoopIdOptions & {
  name?: string
  intervalMinutes?: string
  roundTimeoutMinutes?: string
  maxParallelWorkers?: string
  quotaFloorPercent?: string
  pauseUntil?: string
  clearPauseUntil?: boolean
  timeWindow?: string
  clearTimeWindow?: boolean
  showInSessionList?: boolean
  allowPush?: boolean
  repository?: string[]
  clearRepositories?: boolean
  maxRoundsPerDay?: string
  clearMaxRoundsPerDay?: boolean
  maxCostUsdPerDay?: string
  clearMaxCostUsdPerDay?: boolean
  timeZone?: string
}

function print(context: CommandContext, detail: LoopDetail, heading: string): void {
  context.io.stdout(context.outputJson ? formatJson(detail) : `${heading}\n${formatLoopDetailHuman(detail)}`)
}

/** The options `create` and `convert` share. */
function addNewLoopOptions(command: Command): Command {
  return command
    .requiredOption("--goal <text>", "What the Loop works towards.")
    .requiredOption("--acceptance <text>", "Acceptance criteria that tell when the goal is met.")
    .option("--name <name>", "Loop name.")
    .option("--repository <path>", "Folder inside the project the Loop may change, for example repos/web. Repeat for more, 16 at most.", collectRepeatable)
    .option("--show-in-session-list", "Show the sessions of the Loop in session lists (default).")
    .option("--no-show-in-session-list", "Hide the sessions of the Loop from session lists.")
    .option("--allow-push", "Let the controller push. Without it the round message asks for local commits only.")
    .option("--max-rounds-per-day <n>", "Most rounds a day, 1 to 1000.")
    .option("--max-cost-usd-per-day <amount>", "Most spend a day in US dollars. Only Claude Code reports spend.")
    .option("--time-zone <zone>", "Time zone of the daily limits, for example Asia/Shanghai.")
}

function newLoopBody(options: NewLoopOptions): CreateLoopBody {
  return {
    goal: requireOptionValue(options.goal, "--goal"),
    acceptanceCriteria: requireOptionValue(options.acceptance, "--acceptance"),
    name: normalizeOptionalString(options.name),
    writableRepositories: options.repository,
    showInSessionList: options.showInSessionList,
    allowPush: options.allowPush ? true : undefined,
    maxRoundsPerDay: optionalWholeInt(options.maxRoundsPerDay, "--max-rounds-per-day", 1),
    maxCostUsdPerDay: optionalPositiveAmount(options.maxCostUsdPerDay, "--max-cost-usd-per-day"),
    timeZone: normalizeOptionalString(options.timeZone),
  }
}

function refuseBoth(value: unknown, clear: boolean | undefined, flag: string, clearFlag: string): void {
  if (value !== undefined && clear) {
    throw new CliUsageError(`${flag} and ${clearFlag} cannot be given together.`)
  }
}

async function settingsBody(options: SettingsOptions): Promise<UpdateLoopSettingsBody> {
  refuseBoth(options.pauseUntil, options.clearPauseUntil, "--pause-until", "--clear-pause-until")
  refuseBoth(options.timeWindow, options.clearTimeWindow, "--time-window", "--clear-time-window")
  refuseBoth(options.repository, options.clearRepositories, "--repository", "--clear-repositories")
  refuseBoth(options.maxRoundsPerDay, options.clearMaxRoundsPerDay, "--max-rounds-per-day", "--clear-max-rounds-per-day")
  refuseBoth(options.maxCostUsdPerDay, options.clearMaxCostUsdPerDay, "--max-cost-usd-per-day", "--clear-max-cost-usd-per-day")

  const pauseUntil = normalizeOptionalString(options.pauseUntil)
  if (pauseUntil !== undefined && Number.isNaN(Date.parse(pauseUntil))) {
    throw new CliUsageError("--pause-until must be a valid RFC 3339 timestamp.")
  }

  const body: UpdateLoopSettingsBody = {
    name: normalizeOptionalString(options.name),
    intervalMinutes: optionalWholeInt(options.intervalMinutes, "--interval-minutes"),
    roundTimeoutMinutes: optionalWholeInt(options.roundTimeoutMinutes, "--round-timeout-minutes", 1),
    maxParallelWorkers: optionalWholeInt(options.maxParallelWorkers, "--max-parallel-workers"),
    quotaFloorPercent: optionalWholeInt(options.quotaFloorPercent, "--quota-floor-percent"),
    pauseUntilUtc: pauseUntil === undefined ? undefined : new Date(pauseUntil).toISOString(),
    removePauseUntil: options.clearPauseUntil,
    timeWindow: options.timeWindow === undefined ? undefined : await loadStructuredJson<LoopTimeWindow>(options.timeWindow),
    removeTimeWindow: options.clearTimeWindow,
    showInSessionList: options.showInSessionList,
    allowPush: options.allowPush,
    writableRepositories: options.clearRepositories ? [] : options.repository,
    replaceWritableRepositories: options.clearRepositories || options.repository ? true : undefined,
    maxRoundsPerDay: optionalWholeInt(options.maxRoundsPerDay, "--max-rounds-per-day", 1),
    removeMaxRoundsPerDay: options.clearMaxRoundsPerDay,
    maxCostUsdPerDay: optionalPositiveAmount(options.maxCostUsdPerDay, "--max-cost-usd-per-day"),
    removeMaxCostUsdPerDay: options.clearMaxCostUsdPerDay,
    timeZone: normalizeOptionalString(options.timeZone),
  }

  if (Object.values(body).every((value) => value === undefined)) {
    throw new CliUsageError("Give at least one setting to change.")
  }

  return body
}

export function registerLoopEditCommands(loop: Command, dependencies: AppDependencies): void {
  addNewLoopOptions(
    addJsonOption(loop.command("create").description("Create a Loop and its controller session.")).requiredOption("--project-id <id>", "Owning project id.").requiredOption("--hero-id <id>", "Hero of the controller."),
  ).action(async function loopCreateAction(this: Command, options: NewLoopOptions & { projectId: string; heroId: string }) {
    const body = { ...newLoopBody(options), projectId: requireOptionValue(options.projectId, "--project-id"), heroId: requireOptionValue(options.heroId, "--hero-id") }
    const context = createCommandContext(this, dependencies)
    print(context, await context.api.createLoop(body), "Loop created")
  })

  addNewLoopOptions(
    addJsonOption(
      loop
        .command("convert")
        .description("Turn an idle chat session into the controller of a new Loop. It keeps its hero, history and repository scope: --repository gives it no new write access."),
    ).requiredOption("--session-id <id>", "Chat session to convert."),
  ).action(async function loopConvertAction(this: Command, options: NewLoopOptions & { sessionId: string }) {
    const sessionId = requireOptionValue(options.sessionId, "--session-id")
    const body = newLoopBody(options)
    const context = createCommandContext(this, dependencies)
    print(context, await context.api.convertSessionToLoop(sessionId, body), "Session converted to a Loop")
  })

  const ledger = loop.command("ledger").description("Edit the ledger of a Loop.")

  addLoopIdOption(addJsonOption(ledger.command("set").description("Change the goal, the acceptance criteria, the next step or the finished items. A stale --revision is refused.")))
    .requiredOption("--revision <n>", "Ledger revision the change is based on, from `loop get`.")
    .option("--goal <text>", "New goal.")
    .option("--acceptance <text>", "New acceptance criteria.")
    .option("--next-step <text>", "New next step. An empty string clears it.")
    .option("--done <file|->", "JSON array that replaces the finished items, shaped like ledger.done of `loop get --json`. [] removes them all.")
    .action(async function loopLedgerSetAction(this: Command, options: LoopIdOptions & { revision: string; goal?: string; acceptance?: string; nextStep?: string; done?: string }) {
      const loopId = requireLoopId(options)
      const expectedRevision = optionalWholeInt(options.revision, "--revision") as number
      if ([options.goal, options.acceptance, options.nextStep, options.done].every((value) => value === undefined)) {
        throw new CliUsageError("Give --goal, --acceptance, --next-step or --done.")
      }

      let done: LoopDoneItem[] | undefined
      if (options.done !== undefined) {
        const loaded = await loadStructuredJson<unknown>(options.done)
        if (!Array.isArray(loaded)) {
          throw new CliUsageError("--done must contain a JSON array.")
        }
        done = loaded as LoopDoneItem[]
      }

      const body: UpdateLoopLedgerBody = {
        expectedRevision,
        goal: options.goal,
        acceptanceCriteria: options.acceptance,
        nextStep: options.nextStep,
        done,
        replaceDone: done === undefined ? undefined : true,
      }
      const context = createCommandContext(this, dependencies)
      print(context, await context.api.updateLoopLedger(loopId, body), "Ledger updated")
    })

  addLoopIdOption(addJsonOption(loop.command("settings").description("Change the settings of a Loop. Only the given settings change.")))
    .option("--name <name>", "Loop name.")
    .option("--interval-minutes <n>", "Minutes between rounds, 0 to 10080.")
    .option("--round-timeout-minutes <n>", "Minutes a round may run, 1 to 1440.")
    .option("--max-parallel-workers <n>", "Parallel workers, 0 to 8; 0 turns workers off.")
    .option("--quota-floor-percent <n>", "Remaining quota a round needs to start, 0 to 100; 0 turns it off.")
    .option("--pause-until <time>", "Start no round before this RFC 3339 time.")
    .option("--clear-pause-until", "Remove the pause-until time.")
    .option("--time-window <file|->", 'JSON {"timeZone", "ranges": [{"from", "to", "daysOfWeek"?}]} in which rounds may start.')
    .option("--clear-time-window", "Remove the time window.")
    .option("--show-in-session-list", "Show the sessions of the Loop in session lists.")
    .option("--no-show-in-session-list", "Hide the sessions of the Loop from session lists.")
    .option("--allow-push", "Let the controller push.")
    .option("--no-allow-push", "Ask for local commits only.")
    .option("--repository <path>", "Folder the Loop may change. Repeat for more. Replaces the whole list.", collectRepeatable)
    .option("--clear-repositories", "Remove every writable repository.")
    .option("--max-rounds-per-day <n>", "Most rounds a day, 1 to 1000.")
    .option("--clear-max-rounds-per-day", "Remove the daily round limit.")
    .option("--max-cost-usd-per-day <amount>", "Most spend a day in US dollars.")
    .option("--clear-max-cost-usd-per-day", "Remove the daily spend limit.")
    .option("--time-zone <zone>", "Time zone of the daily limits.")
    .action(async function loopSettingsAction(this: Command, options: SettingsOptions) {
      const loopId = requireLoopId(options)
      const body = await settingsBody(options)
      const context = createCommandContext(this, dependencies)
      print(context, await context.api.updateLoopSettings(loopId, body), "Loop settings updated")
    })

  addLoopIdOption(addJsonOption(loop.command("resolve-decision").description("Answer or ignore one open decision. The next round is told about it.")))
    .requiredOption("--decision-id <id>", "Decision id from `loop get`.")
    .option("--answer <text>", "Your answer.")
    .option("--ignore", "Close the decision without an answer.")
    .action(async function loopResolveDecisionAction(this: Command, options: LoopIdOptions & { decisionId: string; answer?: string; ignore?: boolean }) {
      const loopId = requireLoopId(options)
      const decisionId = requireOptionValue(options.decisionId, "--decision-id")
      const answer = normalizeOptionalString(options.answer)
      if ((answer === undefined) === !options.ignore) {
        throw new CliUsageError("Give exactly one of --answer <text> or --ignore.")
      }
      const context = createCommandContext(this, dependencies)
      print(context, await context.api.resolveLoopDecision(loopId, decisionId, { answer, ignore: options.ignore === true }), "Decision resolved")
    })

  addLoopIdOption(addJsonOption(loop.command("note").description("Hold a message until the next round starts, or remove it.")))
    .option("--text <text>", "The message for the next round.")
    .option("--clear", "Remove the held message.")
    .action(async function loopNoteAction(this: Command, options: LoopIdOptions & { text?: string; clear?: boolean }) {
      const loopId = requireLoopId(options)
      const text = normalizeOptionalString(options.text)
      if ((text === undefined) === !options.clear) {
        throw new CliUsageError("Give exactly one of --text <text> or --clear.")
      }
      const context = createCommandContext(this, dependencies)
      print(context, await context.api.setLoopNextRoundNote(loopId, text ?? ""), text ? "Note held for the next round" : "Note removed")
    })
}
