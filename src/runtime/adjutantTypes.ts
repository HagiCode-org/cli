export const ADJUTANT_PACES = ["fast", "ok", "slow", "stale"] as const

export type AdjutantPaceName = (typeof ADJUTANT_PACES)[number]

export type AdjutantQuotaPaceInput = { platform: string; remainingPercent: number; pace: AdjutantPaceName }

export type AdjutantReportInput = {
  needsUser: string[]
  quota: AdjutantQuotaPaceInput[]
  stillInEffect: string[]
  note?: string
}

export type AdjutantReportView = AdjutantReportInput & {
  id: string
  createdAt: string | null
  changed: boolean
  /** The writes the server saw since the report before. */
  actions: Array<{ dutyId: string; summary: string; suggested: boolean; at: string | null }>
}
