import { CliOperationFailedError } from "../errors"
import type { Finding } from "./monospecs"

export function formatFindings(findings: readonly Finding[]): string {
  return findings.map((finding) => `  ${finding.level === "error" ? "error" : "warning"}  ${finding.where}: ${finding.message}`).join("\n")
}

/** Refuses a change whose result would be invalid. Nothing has been written yet when this throws. */
export function assertNoFindingErrors(findings: readonly Finding[], label: string): void {
  const errors = findings.filter((finding) => finding.level === "error")
  if (errors.length > 0) {
    throw new CliOperationFailedError(`The change would make ${label} invalid; nothing was written.\n${formatFindings(errors)}`, { details: { findings: errors } })
  }
}
