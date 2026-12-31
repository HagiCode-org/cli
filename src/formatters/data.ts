import type { DataMeta, DataRecord, DataRow, DataRowChange, DataSetList, DataState } from "../runtime/dataTypes"
import { renderTable } from "./table"

function parseObject(json: string | undefined): Record<string, unknown> {
  if (!json) {
    return {}
  }

  const value: unknown = JSON.parse(json)
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function toStoredMeta(meta: DataMeta | undefined): Record<string, unknown> {
  return {
    writer: meta?.writer,
    machine: meta?.machine,
    correction: meta?.correction || undefined,
    revision: meta?.revision || undefined,
  }
}

/** A ledger record as its line in the file reads: fixed fields, business fields beside them, `_meta`. */
export function toStoredRecord(record: DataRecord): Record<string, unknown> {
  return { ts: record.ts, project: record.project, task: record.task, key: record.key, ...parseObject(record.fieldsJson), _meta: toStoredMeta(record.meta) }
}

/** A table row as its line in the file reads. */
export function toStoredRow(row: DataRow): Record<string, unknown> {
  return { ts: row.ts, project: row.project, key: row.key, task: row.task, ...parseObject(row.fieldsJson), _meta: toStoredMeta(row.meta) }
}

/** A run state as its file reads. */
export function toStoredState(state: DataState): Record<string, unknown> {
  return { ts: state.ts, project: state.project, task: state.task, revision: state.revision, state: parseObject(state.stateJson), _meta: toStoredMeta(state.meta) }
}

export function toStoredChange(change: DataRowChange): Record<string, unknown> {
  return {
    ts: change.ts,
    op: change.op,
    key: change.key,
    before: change.beforeJson ? parseObject(change.beforeJson) : null,
    after: change.afterJson ? parseObject(change.afterJson) : null,
    _meta: toStoredMeta(change.meta),
  }
}

export function formatJsonLines(values: unknown[], emptyText: string): string {
  return values.length === 0 ? `${emptyText}\n` : `${values.map((value) => JSON.stringify(value)).join("\n")}\n`
}

export function formatDataSetListHuman(list: DataSetList): string {
  const header = `Vault ${list.vaultId}: ${list.vaultPath}\n`
  if (list.datasets.length === 0) {
    return `${header}No datasets.\n`
  }

  const names = new Map(list.projects.map((project) => [project.directory, project.shared ? "shared" : (project.projectName ?? "-")]))
  return `${header}${renderTable(
    [
      { header: "Project", value: (set) => names.get(set.directory) ?? "-" },
      { header: "Kind", value: (set) => set.kind },
      { header: "Name", value: (set) => set.name },
      { header: "Updated", value: (set) => set.updatedAt },
      { header: "Bytes", value: (set) => String(set.sizeBytes) },
      { header: "Path", value: (set) => set.relativePath },
    ],
    list.datasets,
  )}\n`
}
