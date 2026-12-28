import type { Command } from "commander"
import {
  eventLanguage,
  formatDeliveryHuman,
  formatEmitHuman,
  formatEventTypesHuman,
  formatSubscribeHuman,
  formatSubscriptionsHuman,
  formatUnsubscribeHuman,
} from "../../formatters/sessionEvent"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import type { SessionEventParam } from "../../runtime/sessionEventTypes"

/** The session the command runs in. The subscriber is that session: the server reads it from X-Hagi-Session. */
export const EVENT_SESSION_ENV = "HAGI_SESSION_ID"

const TTL_UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 }

function collectRepeatable(value: string, previous: string[] = []): string[] {
  return [...previous, value]
}

/**
 * The `--param name=value` options as the parameter list of a subscription. A name given again adds a value to it, in the
 * order typed, so `--param session=a --param session=b` is one parameter with two values. Names and values are not checked
 * here: the server owns the catalog and rejects what it does not accept.
 */
export function parseEventParams(raw: readonly string[]): SessionEventParam[] {
  const params: SessionEventParam[] = []
  for (const item of raw) {
    const index = item.indexOf("=")
    const name = index < 0 ? "" : item.slice(0, index).trim()
    if (!name) {
      throw new CliUsageError(`--param '${item}' is not name=value. Write the parameter name, then '=', then the value, for example --param name=value.`)
    }

    const value = item.slice(index + 1)
    const existing = params.find((param) => param.name === name)
    if (existing) {
      existing.values.push(value)
    } else {
      params.push({ name, values: [value] })
    }
  }
  return params
}

/** `--ttl`: a number of seconds, or a number with s, m, h or d (`90m`, `2h`, `7d`). Returns seconds; the server caps the value. */
export function parseTtlSeconds(raw: string | undefined): number | undefined {
  if (raw === undefined) {
    return undefined
  }

  const match = /^(\d+)([smhd])?$/.exec(raw.trim())
  if (!match) {
    throw new CliUsageError("--ttl takes a duration: a number of seconds, or a number with s, m, h or d, for example 90m, 2h or 7d.")
  }

  const seconds = Number(match[1]) * TTL_UNIT_SECONDS[match[2] ?? "s"]
  if (seconds <= 0) {
    throw new CliUsageError("--ttl must be longer than zero.")
  }
  return seconds
}

/** The subscriber of a command: HAGI_SESSION_ID. Without it the server cannot attribute the subscription, so the command stops first. */
export function requireEventSession(env: NodeJS.ProcessEnv): string {
  const sessionId = normalizeOptionalString(env[EVENT_SESSION_ENV])
  if (!sessionId) {
    throw new CliUsageError(`This command acts for a HagiCode session, so it needs ${EVENT_SESSION_ENV} set to your session ID. Run it inside the session.`)
  }
  return sessionId
}

/** The type or name argument: trimmed, and a usage error when blank. Its meaning is the server's to check. */
function requiredArgument(value: string, label: string): string {
  const trimmed = normalizeOptionalString(value)
  if (!trimmed) {
    throw new CliUsageError(`${label} is required.`)
  }
  return trimmed
}

type SubscribeOptions = {
  param?: string[]
  wake?: boolean
  repeat?: boolean
  ttl?: string
  note?: string
  target?: string
  json?: boolean
}

export function registerAgentEventCommands(agent: Command, dependencies: AppDependencies): void {
  const event = agent
    .command("event")
    .description("Subscribe to session events: a notice arrives in your session when a condition holds or something happens. Use `types` to see what can be subscribed to.")

  addJsonOption(
    event.command("types").description("List the event types the server supports, with their description and parameters. Read it before you subscribe."),
  ).action(async function eventTypesAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const types = await context.api.listSessionEventTypes()
    context.io.stdout(context.outputJson ? formatJson({ types }) : formatEventTypesHuman(types, eventLanguage(context.runtime.lang)))
  })

  addJsonOption(
    event
      .command("subscribe")
      .description(
        "Subscribe your session (HAGI_SESSION_ID) to an event type. Repeat --param for each parameter; a name given twice collects several values. " +
          "A state event whose condition already holds is queued at once (Condition met now: yes). Without --wake the notice waits for your next turn or message.",
      )
      .argument("<type>", "Event type name, as `hagi agent event types` lists it."),
  )
    .option("--param <name=value>", "A parameter of the event type. Repeatable.", collectRepeatable, [])
    .option("--wake", "If the target is idle, wake it with a message so the notice is read now. Without it the notice waits for the target's next turn.")
    .option("--repeat", "Deliver every new occurrence, not only the first one.")
    .option("--ttl <duration>", "How long the subscription lives: seconds, or a number with s, m, h or d (for example 2h). Default 24h; the server caps it at 7d.")
    .option("--note <text>", "Why you subscribed. Shown in the notice, so write what you will do when it arrives.")
    .option("--target <session-id>", "Deliver to this session instead of yours. It must be in the same project.")
    .action(async function eventSubscribeAction(this: Command, type: string, options: SubscribeOptions) {
      const eventType = requiredArgument(type, "Event type")
      const params = parseEventParams(options.param ?? [])
      const ttlSeconds = parseTtlSeconds(options.ttl)
      const context = createCommandContext(this, dependencies)
      requireEventSession(context.env)

      const result = await context.api.subscribeSessionEvent({
        type: eventType,
        params,
        wake: options.wake === true,
        repeat: options.repeat === true,
        ttlSeconds,
        note: normalizeOptionalString(options.note),
        targetSessionId: normalizeOptionalString(options.target),
      })
      context.io.stdout(context.outputJson ? formatJson(result) : formatSubscribeHuman(result))
    })

  addJsonOption(event.command("list").description("List your subscriptions with their parameters, state and the latest delivery.")).action(async function eventListAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    requireEventSession(context.env)
    const subscriptions = await context.api.listSessionEventSubscriptions()
    context.io.stdout(context.outputJson ? formatJson({ subscriptions }) : formatSubscriptionsHuman(subscriptions))
  })

  addJsonOption(
    event
      .command("unsubscribe")
      .description("Cancel a subscription. A cancelled subscription never delivers again.")
      .argument("<id>", "Subscription ID, as `hagi agent event subscribe` or `list` printed it."),
  ).action(async function eventUnsubscribeAction(this: Command, id: string) {
    const subscriptionId = requiredArgument(id, "Subscription ID")
    const context = createCommandContext(this, dependencies)
    const subscription = await context.api.unsubscribeSessionEvent(subscriptionId)
    context.io.stdout(context.outputJson ? formatJson(subscription) : formatUnsubscribeHuman(subscription))
  })

  addJsonOption(
    event
      .command("emit")
      .description("Emit a named signal. signal.received subscriptions that match the name get a notice. The data is kept on the delivery and read with `show`.")
      .argument("<name>", "Signal name: lowercase letters, digits, '.', '_' or '-', 1 to 64 characters."),
  )
    .option("--data <text>", "Data for the receivers, up to 4 KB. It is not put in the notice; read it with `hagi agent event show <delivery-id>`.")
    .action(async function eventEmitAction(this: Command, name: string, options: { data?: string }) {
      const signal = requiredArgument(name, "Signal name")
      const context = createCommandContext(this, dependencies)
      requireEventSession(context.env)
      const result = await context.api.emitSessionSignal({ name: signal, data: options.data })
      context.io.stdout(context.outputJson ? formatJson(result) : formatEmitHuman(result))
    })

  addJsonOption(
    event
      .command("show")
      .description("Show one delivery in full: its state, objects, timing and any signal data. The notice names the delivery ID.")
      .argument("<delivery-id>", "Delivery ID, as the notice printed it."),
  ).action(async function eventShowAction(this: Command, deliveryId: string) {
    const id = requiredArgument(deliveryId, "Delivery ID")
    const context = createCommandContext(this, dependencies)
    const delivery = await context.api.getSessionEventDelivery(id)
    context.io.stdout(context.outputJson ? formatJson(delivery) : formatDeliveryHuman(delivery))
  })
}
