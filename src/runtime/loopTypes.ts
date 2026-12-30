/**
 * Agent Loop DTO shapes, in the protobuf JSON names the facade returns. Hand-maintained like `cadenceTypes.ts`:
 * they mirror `hagicode.loop.v1` in `repos/hagicode-core/protos`. Optional proto fields are absent, not null, when unset.
 */

export type LoopSummary = {
  loopId: string
  projectId: string
  controllerSessionId: string
  name: string
  enabled: boolean
  archived: boolean
  /** running, waiting, stopping or paused. */
  status: string
  /** pending, error, running, waiting or paused. */
  attention: string
  roundNumber: number
  roundPhase?: string
  roundStartedAtUtc?: string
  activeWorkerCount: number
  pendingDecisionCount: number
  nextWakeAtUtc?: string
  waitReason?: string
  quotaResetAtUtc?: string
  pauseReason?: string
  errorMessage?: string
  intervalMinutes: number
  roundTimeoutMinutes: number
  maxParallelWorkers: number
  quotaFloorPercent: number
  quotaSupported: boolean
  quotaUnsupportedReason?: string
  pauseUntilUtc?: string
  showInSessionList: boolean
  allowPush: boolean
  maxRoundsPerDay?: number
  maxCostUsdPerDay?: number
  timeZone?: string
  roundsToday: number
  costTodayUsd?: number
  costSupported: boolean
  hasNextRoundNote: boolean
  writableRepositories: string[]
  updatedAtUtc?: string
}

export type LoopDoneItem = { id?: string; text: string; round?: number; atUtc?: string }

export type LoopDecision = {
  id: string
  question: string
  context?: string
  round: number
  /** open, answered or ignored. */
  status: string
  answer?: string
  resolvedAtUtc?: string
  deliveredInRound?: number
}

export type LoopLedger = {
  revision: number
  goal: string
  acceptanceCriteria: string
  nextStep: string
  done: LoopDoneItem[]
  decisions: LoopDecision[]
  goalEvidence?: string
  goalMetRound?: number
}

export type LoopTimeWindow = {
  timeZone: string
  ranges: Array<{ from: string; to: string; daysOfWeek?: string[] }>
}

export type LoopRound = {
  number: number
  /** dispatching, waitingWorkers, wrappingUp, merging, completed, failed or interrupted. */
  phase: string
  startedAtUtc?: string
  endedAtUtc?: string
  headerMessageId?: string
  workers: Array<{ sessionId: string; registeredAtUtc?: string }>
  doneItems: string[]
  error?: string
  reminderSent: boolean
  manual: boolean
  baselineHeads: Record<string, string>
  costUsd?: number
}

export type LoopDetail = {
  loop: LoopSummary
  ledger: LoopLedger
  nextRoundNote?: string
  currentRound?: LoopRound
  timeWindow?: LoopTimeWindow
}

export type LoopRoundPage = { rounds: LoopRound[]; totalCount: number; page: number; pageSize: number }

export type CreateLoopBody = {
  /** Ignored by `convert`: it comes from the session. */
  projectId?: string
  goal: string
  acceptanceCriteria: string
  /** Ignored by `convert`: it comes from the session. */
  heroId?: string
  name?: string
  writableRepositories?: string[]
  showInSessionList?: boolean
  allowPush?: boolean
  maxRoundsPerDay?: number
  maxCostUsdPerDay?: number
  timeZone?: string
}

export type UpdateLoopLedgerBody = {
  expectedRevision: number
  goal?: string
  acceptanceCriteria?: string
  nextStep?: string
  done?: LoopDoneItem[]
  replaceDone?: boolean
}

export type UpdateLoopSettingsBody = {
  name?: string
  intervalMinutes?: number
  roundTimeoutMinutes?: number
  maxParallelWorkers?: number
  quotaFloorPercent?: number
  pauseUntilUtc?: string
  removePauseUntil?: boolean
  timeWindow?: LoopTimeWindow
  removeTimeWindow?: boolean
  showInSessionList?: boolean
  allowPush?: boolean
  writableRepositories?: string[]
  replaceWritableRepositories?: boolean
  maxRoundsPerDay?: number
  removeMaxRoundsPerDay?: boolean
  maxCostUsdPerDay?: number
  removeMaxCostUsdPerDay?: boolean
  timeZone?: string
}

export type LoopTemplate = {
  /** The file name without its extension. */
  id: string
  name: string
  description?: string
  goal: string
  acceptanceCriteria: string
  [key: string]: unknown
}

export type LoopTemplateList = {
  templates: LoopTemplate[]
  problems: Array<{ filePath: string; message: string }>
}
