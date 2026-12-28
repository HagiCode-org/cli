import type { EmitSignalResult, SessionEventDelivery, SessionEventParam, SessionEventSubscribeResult, SessionEventSubscription, SessionEventType } from "../runtime/sessionEventTypes"
import { renderKeyValueTable, renderTable } from "./table"

/** The language of the catalog descriptions: zh when the runtime language is Chinese, otherwise en. */
export type EventLanguage = "zh" | "en"

export function eventLanguage(lang: string | undefined): EventLanguage {
  return lang?.trim().toLowerCase().startsWith("zh") ? "zh" : "en"
}

function yesNo(value: boolean): string {
  return value ? "yes" : "no"
}

/** `name=v1,v2` for each parameter, in the order typed. The values are shown as given; the server validates them. */
export function formatParams(params: readonly SessionEventParam[]): string {
  return params.length === 0 ? "-" : params.map((param) => `${param.name}=${param.values.join(",")}`).join(" ")
}

function lastDelivery(subscription: SessionEventSubscription): string {
  const latest = subscription.recentDeliveries[0]
  if (!latest) {
    return "-"
  }

  return latest.reason ? `${latest.state} (${latest.reason})` : latest.state
}

/** The catalog as one block per event type: category, repeatability, description and each parameter with its schema. */
export function formatEventTypesHuman(types: readonly SessionEventType[], language: EventLanguage): string {
  if (types.length === 0) {
    return "The server lists no event types.\n"
  }

  return types
    .map((eventType) => {
      const name = language === "zh" ? eventType.nameZh : eventType.nameEn
      const description = language === "zh" ? eventType.descriptionZh : eventType.descriptionEn
      const header = `${eventType.type}  [${eventType.category}, ${eventType.repeatable ? "repeatable" : "fires once"}]`
      const params =
        eventType.params.length === 0
          ? ["  Parameters: none"]
          : [
              "  Parameters:",
              ...eventType.params.map((param) => {
                const parts = [param.required ? "required" : "optional", param.valueType]
                if (param.multiple) parts.push("repeat --param for each value")
                if (param.allowedValues.length > 0) parts.push(`one of ${param.allowedValues.join("|")}`)
                const text = language === "zh" ? param.descriptionZh : param.descriptionEn
                return `    ${param.name} (${parts.join(", ")})${text ? ` - ${text}` : ""}`
              }),
            ]
      return [header, `  ${name}${description ? ` - ${description}` : ""}`, ...params].join("\n")
    })
    .join("\n\n")
    .concat("\n")
}

export function formatSubscribeHuman(result: SessionEventSubscribeResult): string {
  return renderKeyValueTable([
    ["Subscription", result.subscriptionId],
    ["Type", result.type],
    ["Delivery", `${result.deliveryMode}: ${result.deliveryNote}`],
    ["Condition met now", yesNo(result.conditionMet)],
    ["Expires", result.expiresAt],
    ["Webhook path", result.webhookPath],
    ["Webhook secret", result.webhookSecret ? `${result.webhookSecret}  (shown once: store it now, it is never listed again)` : undefined],
  ])
}

export function formatSubscriptionsHuman(subscriptions: readonly SessionEventSubscription[]): string {
  if (subscriptions.length === 0) {
    return "No subscriptions.\n"
  }

  return `${renderTable<SessionEventSubscription>(
    [
      { header: "ID", value: (row) => row.id },
      { header: "TYPE", value: (row) => row.type },
      { header: "PARAMS", value: (row) => formatParams(row.params) },
      { header: "STATE", value: (row) => row.state },
      { header: "WAKE", value: (row) => yesNo(row.wake) },
      { header: "REPEAT", value: (row) => yesNo(row.repeat) },
      { header: "TARGET", value: (row) => row.targetSessionId },
      { header: "EXPIRES", value: (row) => row.expiresAt ?? "-" },
      { header: "NOTE", value: (row) => row.note ?? "-" },
      { header: "LAST DELIVERY", value: lastDelivery },
    ],
    [...subscriptions],
  )}\n`
}

export function formatUnsubscribeHuman(subscription: SessionEventSubscription): string {
  return `Unsubscribed ${subscription.id} (${subscription.type}). State: ${subscription.state}.\n`
}

export function formatEmitHuman(result: EmitSignalResult): string {
  return `Signal ${result.name} emitted: matched ${result.matchedCount} subscription(s).\n`
}

export function formatDeliveryHuman(delivery: SessionEventDelivery): string {
  const details = renderKeyValueTable([
    ["Delivery", delivery.id],
    ["Subscription", delivery.subscriptionId],
    ["Type", delivery.type],
    ["State", delivery.state],
    ["Reason", delivery.reason],
    ["Objects", delivery.objectIds.length > 0 ? delivery.objectIds.join(", ") : undefined],
    ["Occurred", delivery.occurredAt],
    ["Delivered", delivery.deliveredAt],
    ["Occurrences", String(delivery.occurrences)],
  ])
  // Signal data is shown as sent (up to 4 KB), so its line breaks and spacing stay as the emitter wrote them.
  return delivery.data === undefined ? details : `${details}Data:\n${delivery.data}\n`
}
