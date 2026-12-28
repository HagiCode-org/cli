/**
 * Session event subscriptions (`hagicode.coordination.v1.SessionEventService`), as the CLI reads them. Field names follow the
 * protobuf JSON the facade converts to: camelCase, times as RFC 3339 text, int64 as a number of seconds.
 *
 * The event catalog is served by the server (`ListEventTypes`), so no event type name or parameter list lives here: a type
 * the server adds is rendered from its own description.
 */

export type SessionEventParamSchema = {
  name: string
  required: boolean
  /** True when the parameter takes several values, for example `session` of `session.state`. */
  multiple: boolean
  valueType: string
  descriptionZh: string
  descriptionEn: string
  /** The accepted values of an enumeration parameter. Empty when any value is accepted. */
  allowedValues: string[]
}

export type SessionEventType = {
  type: string
  /** `state`: true as soon as the condition holds. `activity`: only events after the subscription count. */
  category: string
  nameZh: string
  nameEn: string
  descriptionZh: string
  descriptionEn: string
  repeatable: boolean
  params: SessionEventParamSchema[]
}

/** One parameter with the values given for it, in the order they were typed. */
export type SessionEventParam = {
  name: string
  values: string[]
}

export type SubscribeSessionEventBody = {
  type: string
  params: SessionEventParam[]
  wake: boolean
  repeat: boolean
  ttlSeconds?: number
  note?: string
  targetSessionId?: string
}

export type SessionEventSubscribeResult = {
  subscriptionId: string
  type: string
  /** steer | next_message | wake: how the first delivery reaches the target. */
  deliveryMode: string
  deliveryNote: string
  /** True when the condition already held at subscribe time and its notice was queued (condition_met). */
  conditionMet: boolean
  expiresAt?: string
  /** Webhook subscriptions only: returned once, never listed again. */
  webhookSecret?: string
  webhookPath?: string
}

/** pending | delivered | skipped */
export type SessionEventDeliveryState = string

export type SessionEventDelivery = {
  id: string
  subscriptionId: string
  type: string
  state: SessionEventDeliveryState
  reason?: string
  objectIds: string[]
  occurredAt?: string
  deliveredAt?: string
  /** Signal data (signal.received only), up to 4 KB. */
  data?: string
  occurrences: number
}

export type SessionEventSubscription = {
  id: string
  type: string
  subscriberSessionId: string
  targetSessionId: string
  params: SessionEventParam[]
  wake: boolean
  repeat: boolean
  /** active | fired | expired | cancelled | objectGone */
  state: string
  createdAt?: string
  expiresAt?: string
  note?: string
  recentDeliveries: SessionEventDelivery[]
  /** Webhook subscriptions only: the caller's name for the endpoint. */
  webhookKey?: string
}

export type EmitSignalResult = {
  name: string
  matchedCount: number
}

export type ReportCommitResult = {
  repo: string
  matchedCount: number
}

/** `hagi system announce-restart`: the restart happens delaySeconds from now (1 to 86400). */
export type AnnounceRestartBody = {
  delaySeconds: number
  note?: string
}

export type AnnounceRestartResult = {
  announcementId: string
  scheduledAt?: string
  /** The server start time when the announcement was made; a later start time means the restart happened. */
  serverStartedAt?: string
}
