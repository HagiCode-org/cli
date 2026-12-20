import type { Command } from "commander"
import { CliUsageError } from "../../runtime/errors"
import { loadStructuredJson } from "../../runtime/inputLoader"
import { requireOptionValue } from "../../runtime/commandContext"

export type ProjectOption = { projectId: string }

/** Adds the required `--project-id`. Every Cadence read and write is scoped to one project. */
export function addProjectIdOption(command: Command): Command {
  return command.requiredOption("--project-id <id>", "Project id.")
}

export function requireProjectId(options: ProjectOption): string {
  return requireOptionValue(options.projectId, "--project-id")
}

/** Loads the JSON document of `--input` and refuses anything but an object, before any backend call. */
export async function loadDocumentObject(source: string): Promise<Record<string, unknown>> {
  const document = await loadStructuredJson<unknown>(source)
  if (!document || typeof document !== "object" || Array.isArray(document)) {
    throw new CliUsageError("--input must contain a JSON object.")
  }
  return document as Record<string, unknown>
}
