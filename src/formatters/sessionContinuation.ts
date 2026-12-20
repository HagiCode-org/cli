import type { SessionContinuationResponseDto, SessionContinuationScopeDto } from "../runtime/hagiApi"
import { renderKeyValueTable } from "./table"

/** One scope as lines: each repository and vault with `(missing)` when it no longer exists, or `none`. */
function scopeLines(scope: SessionContinuationScopeDto | undefined): string[] {
  const repositories = (scope?.repositories ?? []).map((repository) => `  repository ${repository.path} (${repository.name})${repository.missing ? " [missing]" : ""}`)
  const vaults = (scope?.vaults ?? []).map((vault) => `  vault ${vault.id} (${vault.name})${vault.missing ? " [missing]" : ""}`)
  const lines = [...repositories, ...vaults]
  return lines.length > 0 ? lines : ["  none"]
}

/** The continuation text as a human reads it: the outcome, the scopes it may edit or only reference, then the text itself. */
export function formatSessionContinuationHuman(response: SessionContinuationResponseDto): string {
  return [
    renderKeyValueTable([
      ["Source session", response.sourceSessionId],
      ["Project", response.projectId || undefined],
      ["Outcome", response.outcome || undefined],
    ]),
    `Edit scope\n${scopeLines(response.editScope).join("\n")}`,
    `Reference scope\n${scopeLines(response.referenceScope).join("\n")}`,
    `Continuation\n${response.text}`,
  ].join("\n\n") + "\n"
}
