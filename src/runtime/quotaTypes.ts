/**
 * Quota dispatch DTO shapes, in the protobuf JSON names the facade returns. Hand-maintained like `loopTypes.ts`:
 * they mirror `QuotaDispatchService` of `hagicode.coordination.v1` in `repos/hagicode-core/protos`. Optional proto
 * fields are absent, not null, when unset.
 */

export const QUOTA_LOW_ACTIONS = ["decide", "slow", "suspend", "notify"] as const
export const QUOTA_SURPLUS_ACTIONS = ["suggestSprint", "notify", "ignore"] as const
export const QUOTA_RESET_ACTIONS = ["resume", "notify"] as const
export const QUOTA_COMMAND_PRESETS = ["sprint", "speedUp", "saveQuota", "deepCheck", "wrapUp", "custom"] as const
export const QUOTA_END_RULES = ["oneOff", "nextReset", "time"] as const

export type QuotaCommandPreset = (typeof QUOTA_COMMAND_PRESETS)[number]
export type QuotaEndRule = (typeof QUOTA_END_RULES)[number]

export type QuotaAgentPolicy = {
  warningPercent: number
  lowAction: string
  surplusAction: string
  resetAction: string
  surplusWithinMinutes: number
  surplusMinRemainingPercent: number
  /** The system pause line. Absent means off. */
  pausePercent?: number
}

/**
 * The consumption rate of one account window, as the backend sets it in the overview. The CLI does not compute it:
 * an absent field is not set by the backend, and `0` is a real reading.
 */
export type QuotaRate = {
  /** Points per hour over the sampling span. Absent when too little was observed. */
  actualPercentPerHour?: number
  /** Points per hour that use the window up exactly at its reset. Absent without a future reset. */
  availablePercentPerHour?: number
  /** fast, spare, onPace or unknown. */
  verdict: string
  /** Why the verdict is unknown: staleReading, noResetTime, notEnoughSamples, empty or historyUnavailable. */
  reason?: string
  /** RFC 3339 time at which the window is empty at the actual rate. Absent when it lasts until the reset. */
  exhaustsAt?: string
}

export type QuotaSourceWindow = {
  kind: string
  remainingPercent: number
  resetsAt?: string
  windowMinutes?: number
  rate?: QuotaRate
}

export type QuotaSource = {
  sourceKey: string
  dataSource: string
  providerId: string
  /** No fresh usable reading: nothing is paused, resumed or suggested from it. */
  stale: boolean
  remainingPercent?: number
  limitingWindow?: string
  resetsAt?: string
  windows: QuotaSourceWindow[]
  /** normal, notice, tight, critical, exhausted or stale. */
  level: string
  surplus: boolean
}

export type QuotaAgentView = {
  /** Executor type name, for example ClaudeCodeCli. */
  agentType: string
  policy?: QuotaAgentPolicy
  source?: QuotaSource
  sessionCount: number
}

export type QuotaSessionOverride = {
  warningPercent?: number
  lowAction?: string
  surplusAction?: string
  resetAction?: string
}

export type QuotaSessionRow = {
  sessionId: string
  title: string
  projectId?: string
  projectName?: string
  agentType: string
  status: string
  /** User, Quota or Resource. */
  pauseReason?: string
  override?: QuotaSessionOverride
  effective?: {
    /** systemLimit, userPause, quotaPause, resourcePause, unknownPause, sessionCommand, agentCommand, override or default. */
    origin: string
    action: string
    warningPercent?: number
    commandId?: string
    reason: string
  }
}

export type QuotaCommandView = {
  id: string
  batchId: string
  tier: string
  agentType?: string
  sessionIds: string[]
  text: string
  preset: string
  issuedAt?: string
  endRule: string
  endsAt?: string
  /** scheduled, live or ended. */
  state: string
}

export type QuotaOverview = {
  agents: QuotaAgentView[]
  sessions: QuotaSessionRow[]
  commands: QuotaCommandView[]
  generatedAt?: string
}

export type QuotaValueChange<T> = { mode: "keep" | "inherit" | "override"; value?: T }

export type UpdateQuotaSessionPoliciesBody = {
  sessionIds: string[]
  warningPercent?: QuotaValueChange<number>
  lowAction?: QuotaValueChange<string>
  surplusAction?: QuotaValueChange<string>
  resetAction?: QuotaValueChange<string>
}

export type SendQuotaCommandBody = {
  scope: "all" | "agent" | "sessions"
  agentType?: string
  sessionIds?: string[]
  includeNewSessions?: boolean
  text: string
  preset: QuotaCommandPreset
  endRule: QuotaEndRule
  endsAt?: string
  /** A repeated ID returns the first result and sends nothing again. */
  clientRequestId: string
}

export type QuotaCommandResult = {
  batchId: string
  commandIds: string[]
  actual?: {
    immediate: number
    waiting: number
    skipped: number
    targets: Array<{ sessionId: string; title: string; agentType: string; outcome: string; reason?: string }>
  }
}

/** A command as `PreviewCommand` takes it: no request ID, because nothing is saved. */
export type PreviewQuotaCommandBody = Omit<SendQuotaCommandBody, "clientRequestId">

export type QuotaCommandPreview = NonNullable<QuotaCommandResult["actual"]>

/** `pausePercent` absent means the pause line is off. */
export type UpdateQuotaAgentPolicyBody = { agentType: string; policy: QuotaAgentPolicy }

export type QuotaCommandTemplate = {
  /** Empty on save creates a template; a known ID replaces the whole template. */
  id: string
  name: string
  text: string
  preset: string
  endRule: string
  durationMinutes?: number
  maxParallelChildren?: number
  floorPercent?: number
}

export type QuotaDispatchRecord = {
  id: string
  sessionId: string
  sessionTitle?: string
  agentType?: string
  commandId?: string
  noticeId?: string
  /** notice, command, pause, resume, child or resource. */
  kind: string
  event: string
  /** issued, delivered, responded, executed, skipped or failed. */
  status: string
  reason?: string
  decision?: string
  decisionReason?: string
  resourceName?: string
  createdAt?: string
  updatedAt?: string
}

export type ListQuotaRecordsInput = { sessionId?: string; agentType?: string; commandId?: string; limit?: number }

export type QuotaResourceWait = {
  sessionId: string
  pauseReason?: string
  resourceNames: string[]
  queuedResourceNames: string[]
}
