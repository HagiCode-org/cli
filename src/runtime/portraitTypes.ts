/** DTO shapes for unread sessions, planning directions and Hero portraits, in the protobuf JSON names. Hand-maintained. */

export type UnreadSession = {
  sessionId: string
  /** waiting or completed. */
  reason: string
  occurredAt?: string
}

export type PlanningDirection = {
  id: string
  label: string
  description: string
  artifacts: string
  accent: string
  /** An inline `data:` image; empty when the direction has no icon. */
  icon: string
  defaultEnabled: boolean
  [key: string]: unknown
}

export type HeroPortraitState = { pictures?: unknown[] }

export type HeroPortrait = {
  avatarId: string
  width: number
  height: number
  states: Record<string, HeroPortraitState>
  adjutant?: { width: number; height: number; states: Record<string, HeroPortraitState> }
}
