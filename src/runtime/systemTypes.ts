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
