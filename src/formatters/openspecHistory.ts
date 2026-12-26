import type {
  OpenSpecArtifactDto,
  OpenSpecChangeFilesDto,
  OpenSpecChangeHistoryDto,
  OpenSpecDocumentDto,
  OpenSpecFileEntryDto,
  OpenSpecSourceDto,
  OpenSpecSpecEntryDto,
} from "../runtime/hagiApi"
import { renderTable, type TableColumn } from "./table"

function sourceKind(source: OpenSpecSourceDto): string {
  return source.kind.replace("OPEN_SPEC_SOURCE_KIND_", "").toLowerCase().replaceAll("_", "-")
}

export function formatOpenSpecSourcesHuman(sources: OpenSpecSourceDto[]): string {
  if (sources.length === 0) {
    return "No OpenSpec source found in this project.\n"
  }
  const columns: TableColumn<OpenSpecSourceDto>[] = [
    { header: "Source id", value: (item) => item.sourceId },
    { header: "Name", value: (item) => item.displayName },
    { header: "Kind", value: sourceKind },
    { header: "Active", value: (item) => String(item.activeChangeCount) },
    { header: "Archived", value: (item) => String(item.archivedChangeCount) },
    { header: "Specs", value: (item) => String(item.specCount) },
  ]
  return `OpenSpec sources (${sources.length})\n${renderTable(columns, sources)}\n`
}

export function formatOpenSpecChangesHuman(history: OpenSpecChangeHistoryDto): string {
  if (history.entries.length === 0) {
    return "No OpenSpec change matches.\n"
  }
  const columns: TableColumn<OpenSpecChangeHistoryDto["entries"][number]>[] = [
    { header: "Folder", value: (item) => item.folderName },
    { header: "State", value: (item) => (item.isArchived ? `archived${item.archiveDate ? ` ${item.archiveDate}` : ""}` : "active") },
    { header: "Title", value: (item) => item.title || item.name },
    { header: "Tasks", value: (item) => (item.totalTaskCount > 0 ? `${item.completedTaskCount}/${item.totalTaskCount}` : "-") },
    {
      header: "Files",
      value: (item) =>
        [item.hasProposal ? "proposal" : "", item.hasDesign ? "design" : "", item.hasTasks ? "tasks" : "", item.hasDeltaSpecs ? "specs" : ""].filter(Boolean).join(",") || "-",
    },
  ]
  const lines = [`OpenSpec changes (${history.entries.length} of ${history.totalCount})`, renderTable(columns, history.entries)]
  if (history.nextPageToken) {
    lines.push(`More changes remain. Pass --page-token ${history.nextPageToken} for the next page.`)
  }
  return `${lines.join("\n")}\n`
}

export function formatOpenSpecChangeFilesHuman(change: OpenSpecChangeFilesDto): string {
  const { files, artifacts, artifactSource, taskProgress } = change
  const lines: string[] = []
  if (files.length === 0) {
    lines.push("The change folder has no files.")
  } else {
    const columns: TableColumn<OpenSpecFileEntryDto>[] = [
      { header: "File", value: (item) => item.relativePath },
      { header: "Bytes", value: (item) => String(item.sizeBytes) },
    ]
    lines.push(`Change files (${files.length})`, renderTable(columns, files))
  }
  if (artifacts.length > 0) {
    const columns: TableColumn<OpenSpecArtifactDto>[] = [
      { header: "Artifact", value: (item) => item.id },
      { header: "Status", value: (item) => item.status },
      { header: "Output", value: (item) => item.outputPath },
      { header: "Waits for", value: (item) => item.missingDeps.join(",") || "-" },
    ]
    lines.push(`Artifacts (${artifacts.length}, from ${artifactSource})`, renderTable(columns, artifacts))
  }
  if (taskProgress) {
    const warnings = taskProgress.warnings.length > 0 ? `; warnings: ${taskProgress.warnings.join(", ")}` : ""
    lines.push(`Tasks ${taskProgress.completed}/${taskProgress.total} done, ${taskProgress.remaining} remaining (from ${taskProgress.source})${warnings}`)
  }
  return `${lines.join("\n")}\n`
}

export function formatOpenSpecSpecsHuman(specs: OpenSpecSpecEntryDto[]): string {
  if (specs.length === 0) {
    return "No main spec found in this source.\n"
  }
  const columns: TableColumn<OpenSpecSpecEntryDto>[] = [
    { header: "Capability", value: (item) => item.name },
    { header: "Requirements", value: (item) => String(item.requirementCount) },
    { header: "Purpose", value: (item) => item.purpose },
  ]
  return `OpenSpec specs (${specs.length})\n${renderTable(columns, specs)}\n`
}

/** The document text exactly as stored, with a final newline added only when it has none. */
export function formatOpenSpecDocumentHuman(document: OpenSpecDocumentDto): string {
  return document.text.endsWith("\n") ? document.text : `${document.text}\n`
}
