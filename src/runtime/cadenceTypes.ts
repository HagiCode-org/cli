/**
 * Cadence (节律) DTO shapes, in the protobuf JSON names the facade returns. Hand-maintained like `src/generated/api/models`:
 * they mirror `hagicode.cadence.v1` in `repos/hagicode-core/protos`. Optional proto fields are absent, not null, when unset.
 */

export type CadenceTimeRange = {
  from: string
  to: string
  daysOfWeek?: string[]
}

export type CadenceWake = {
  /** once, daily, weekly, interval, usageSnapshotUpdated or firingCompleted. */
  type: string
  date?: string
  time?: string
  timeZone?: string
  daysOfWeek?: string[]
  everyMinutes?: number
  anchorAt?: string
  windowStart?: string
  windowEnd?: string
  pollMinutes?: number
  source?: { triggerId: string }
}

export type CadenceGate = {
  /** quota, timeWindow, sinceLastFiring or relation. */
  type: string
  window?: string
  minRemainingPercent?: number
  maxMinutesBeforeReset?: number
  timeZone?: string
  ranges?: CadenceTimeRange[]
  minMinutes?: number
  hagiTaskId?: string
  outcome?: string
  triggerId?: string
}

export type CadenceTriggerBinding = {
  hagiTaskId: string
  enabled: boolean
}

export type CadenceTrigger = {
  id: string
  schemaVersion: string
  name: string
  description?: string
  projectId: string
  enabled: boolean
  wake?: CadenceWake
  gates: CadenceGate[]
  decider?: { mode?: string; heroId?: string; timeoutMinutes?: number }
  fire?: { maxPerFiring?: number; overlap?: string; confirmation?: unknown }
  bindings: CadenceTriggerBinding[]
}

export type CadenceBindingView = {
  hagiTaskId: string
  enabled: boolean
  /** True when the bound definition no longer exists in the project. */
  missing: boolean
}

export type CadenceFileProblem = {
  filePath: string
  message: string
}

export type CadenceTriggerList = {
  triggers: CadenceTrigger[]
  problems: CadenceFileProblem[]
}

export type CadenceFiringRecord = {
  recordId: string
  firingId: string
  triggerId: string
  projectId: string
  hagiTaskId?: string
  sessionId?: string
  /** scheduled or manual. */
  triggerKind: string
  scheduledFor?: string
  /** pending, created, failed, skipped, decided, none-chosen or rejected. */
  outcome: string
  reason?: string
  message?: string
  startedAt: string
  finishedAt?: string
  gate?: string
  gateReason?: string
  detail?: Record<string, string>
  occurrences?: number
  eventType?: string
  eventKey?: string
  /** decider, fire or rejected. */
  role?: string
  deciderSessionId?: string
  deciderDetail?: string
}

export type CadenceTriggerFireResult = {
  firingId: string
  records: CadenceFiringRecord[]
}

export type CadenceFiringPage = {
  records: CadenceFiringRecord[]
  nextToken?: string
  problems: Array<{ filePath: string; lineNumber: number; message: string }>
}

export type ListCadenceFiringsInput = {
  projectId: string
  triggerId?: string
  hagiTaskId?: string
  outcome?: string
  /** RFC 3339. */
  from?: string
  /** RFC 3339. */
  to?: string
  pageSize?: number
  continuationToken?: string
}

export type CadenceTaskDefinition = {
  id: string
  schemaVersion: string
  name: string
  description?: string
  projectId: string
  presetTaskId: string
  promptId?: string
  scriptKey?: string
  presetTaskInput?: Record<string, unknown>
  scope?: unknown
  agent?: { heroId: string }
  preflight?: { runtime: string; file: string; timeoutSeconds?: number }
}

export type CadenceTaskDefinitionList = {
  definitions: CadenceTaskDefinition[]
  problems: CadenceFileProblem[]
}

export type CadenceTaskDefinitionSaveResult = {
  definition: CadenceTaskDefinition
  warnings: Array<{ field: string; message: string }>
}

export type CadenceTaskDefinitionRunResult = {
  sessionId: string
  /** True when the first message was sent. */
  dispatched: boolean
  /** preflight or metadata when the first message was not sent. */
  skipReason?: string
}

export type CadenceDeciderFireInput = {
  triggerId: string
  hagiTaskId: string
  /** The caller's own session id, as `HAGI_SESSION_ID`. */
  sessionId: string
}

export type CadenceDeciderFireResult = {
  accepted: boolean
  sessionId?: string
  reason?: string
  message?: string
  dispatched: boolean
}
