import type { GitChangedFileEntryDto, GitChangedFilesResultDto } from "../runtime/hagiApi"
import { renderTable, type TableColumn } from "./table"

/** `GIT_CHANGE_REASON_MODIFIED` becomes `modified`; an unspecified or empty reason becomes `-`. */
export function gitChangeReasonLabel(reason: string | undefined): string {
  const label = (reason ?? "").replace("GIT_CHANGE_REASON_", "").toLowerCase().replaceAll("_", "-")
  return !label || label === "unspecified" || label === "none" ? "-" : label
}

export function formatGitChangedFilesHuman(result: GitChangedFilesResultDto): string {
  if (result.entries.length === 0) {
    return "No changed file.\n"
  }
  const columns: TableColumn<GitChangedFileEntryDto>[] = [
    { header: "Path", value: (item) => (item.originalPath ? `${item.originalPath} -> ${item.path}` : item.path) },
    { header: "Staged", value: (item) => gitChangeReasonLabel(item.stagedReason) },
    { header: "Unstaged", value: (item) => gitChangeReasonLabel(item.unstagedReason) },
  ]
  const lines = [`Changed files (${result.entries.length} of ${result.totalCount})`, renderTable(columns, result.entries)]
  if (result.truncated) {
    lines.push(`The list is cut at ${result.limit} files.`)
  }
  return `${lines.join("\n")}\n`
}
