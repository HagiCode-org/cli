/**
 * Session quota profile DTO shapes (`hagicode.session.v1.SessionsService`), in protobuf JSON names. Optional proto fields are
 * absent, not null, when unset.
 */

export type QuotaProfile = {
  id: string
  name: string
  isBuiltIn: boolean
  warningPercent?: number
  pausePercent?: number
  releaseOrder: number
  enablesSurplusParallel: boolean
}

export type SaveQuotaProfileInput = {
  /** Present to update that profile, absent to create one. */
  id?: string
  name: string
  warningPercent?: number
  pausePercent?: number
  releaseOrder?: number
  enablesSurplusParallel: boolean
}

export type QuotaEligibilityInput = { executorType?: string; modelId?: string; usesCustomEndpoint: boolean }

export type QuotaProfileEligibility = {
  eligible: boolean
  disabledReason?: string
  providerId?: string
  remainingPercent?: number
  resetAtUtc?: string
  isFresh: boolean
}

export type DefaultQuotaProfileBinding = {
  providerId: string
  profileId: string
  autoClearOnWindowReset: boolean
  activatedForResetAtUtc?: string
  migratedFromSuperBurn: boolean
}

export type QuotaChildInput = { parentSessionId: string; remainingPercent: number; timeToResetSeconds?: number }

export type QuotaChildCheck = { allowed: boolean; cap: number; activeCount: number; errorMessage?: string }

export type SessionQuotaState = {
  state: string
  profileId?: string
  profileName?: string
  reason?: string
  parentSessionId?: string
  resetAtUtc?: string
  graceEndsAtUtc?: string
  queueGateClosed: boolean
  profileEffective: boolean
  warningPercent?: number
  pausePercent?: number
  releaseOrder: number
  enablesSurplusParallel: boolean
  suspendedAtUtc?: string
  pendingNotification?: Record<string, unknown>
}

/** The action names the backend parses. */
export type QuotaOverrideAction = "ContinueThisWindow" | "SwitchProfile" | "RemoveProfile"

/** The release notes packaged with the server (`hagicode.releasenotes.v1`). */
export type ReleaseNoteEntry = { scope: string; description: string; sha: string; url: string }

export type ReleaseNotes = {
  schemaVersion: number
  version: string
  drafterVersion: string
  repositories: Array<{ name: string; baseTag: string; endTag: string; commitCount: number; truncated: boolean; features: ReleaseNoteEntry[]; fixes: ReleaseNoteEntry[] }>
}

export type RepositorySelectionEntry = {
  projectKey: string
  /** Absent for the project-level history. */
  taskType?: string
  path: string
  count: number
  lastSelectedAt?: string
}
