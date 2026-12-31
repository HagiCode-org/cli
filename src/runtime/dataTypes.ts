/** Request and response shapes of `DataVaultService` (`data_vault.proto`). */

export type DataScope = {
  /** Unset means the built-in data vault. */
  vaultId?: string
  /** Project id or name. Ignored when `shared` is true. */
  project?: string
  shared: boolean
}

export type DataMeta = { writer: string; machine?: string; correction: boolean; revision: number }

export type DataFilter = { field: string; value: string }

export type DataProject = { directory: string; projectId?: string; projectName?: string; shared: boolean }

export type DataSetEntry = { kind: string; name: string; directory: string; relativePath: string; updatedAt: string; sizeBytes: number }

export type DataSetList = { vaultId: string; vaultPath: string; projects: DataProject[]; datasets: DataSetEntry[] }

export type DataRecord = { ts: string; project: string; task: string; key: string; fieldsJson: string; meta?: DataMeta }

export type AppendRecordBody = {
  scope: DataScope
  name: string
  task: string
  key: string
  fieldsJson: string
  ts?: string
  correct: boolean
  writer?: string
  machine?: string
}

export type AppendRecordResult = { status: string; record: DataRecord }

export type CountRecordsBody = { scope: DataScope; name: string; since?: string; until?: string; where: DataFilter[] }

export type QueryRecordsBody = CountRecordsBody & { limit: number; offset: number; allRevisions: boolean }

export type QueryRecordsResult = { records: DataRecord[]; total: number; skippedLines: number }

export type DataState = { ts: string; project: string; task: string; revision: number; stateJson: string; meta?: DataMeta }

export type SetStateBody = { scope: DataScope; task: string; stateJson: string; expectRevision?: number; writer?: string; machine?: string }

export type ListStateHistoryBody = { scope: DataScope; task: string; limit: number; offset: number }

export type StateHistory = { items: DataState[]; total: number }

export type DataRow = { ts: string; project: string; key: string; task?: string; fieldsJson: string; meta?: DataMeta }

export type UpsertRowBody = {
  scope: DataScope
  table: string
  key: string
  task?: string
  fieldsJson: string
  merge: boolean
  expectRevision?: number
  writer?: string
  machine?: string
}

export type DeleteRowBody = { scope: DataScope; table: string; key: string; expectRevision?: number; writer?: string; machine?: string }

export type QueryRowsBody = { scope: DataScope; table: string; where: DataFilter[]; limit: number; offset: number }

export type QueryRowsResult = { rows: DataRow[]; total: number; skippedLines: number }

export type DataRowChange = { ts: string; op: string; key: string; beforeJson?: string; afterJson?: string; meta?: DataMeta }

export type ListRowHistoryBody = { scope: DataScope; table: string; key: string; limit: number; offset: number }

export type RowHistory = { items: DataRowChange[]; total: number }

export type AppendRecordItem = { task: string; key: string; fieldsJson: string; ts?: string; correct: boolean }

export type AppendRecordsBody = { scope: DataScope; name: string; items: AppendRecordItem[]; writer?: string; machine?: string }

export type UpsertRowItem = { key: string; task?: string; fieldsJson: string; merge: boolean; expectRevision?: number }

export type UpsertRowsBody = { scope: DataScope; table: string; items: UpsertRowItem[]; writer?: string; machine?: string }

export type DeleteRowsBody = { scope: DataScope; table: string; items: { key: string; expectRevision?: number }[]; writer?: string; machine?: string }
