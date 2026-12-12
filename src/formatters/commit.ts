import type { CommitRunResult } from "../commands/commit/execute"
import type { RepositorySnapshot } from "../commands/commit/snapshot"

export type ResultLanguage = "en-US" | "zh-CN"

const LABELS = {
  "en-US": { created: "## Commits Created", incomplete: "## Commits Incomplete", commits: "**Commits:**", push: "**Push:**", uncommitted: "**Uncommitted:**", problems: "**Problems:**" },
  "zh-CN": { created: "## 已创建提交", incomplete: "## 提交未完成", commits: "**提交数：**", push: "**推送：**", uncommitted: "**未提交：**", problems: "**问题：**" },
} as const

function pushText(outcome: string, language: ResultLanguage): string {
  if (language === "en-US") {
    return outcome
  }
  return outcome.replace(/^pushed to /, "已推送到 ").replace(/^skipped \((.*)\)$/s, "已跳过（$1）")
}

/**
 * The Super Commit result block: a heading, labelled facts, then the numbered commits. Hashes are in `--json` only.
 * The headings and labels follow the prompt language so the conversation view recognises the block in either language.
 */
export function formatCommitResultHuman(result: CommitRunResult, language: ResultLanguage = "en-US"): string {
  const label = LABELS[language]
  const lines = [result.status === "created" ? label.created : label.incomplete, ""]
  lines.push(`${label.commits} ${result.commits.length === result.planned ? result.commits.length : `${result.commits.length} of ${result.planned}`}`, "")
  if (result.push) {
    lines.push(`${label.push} ${pushText(result.push.outcome, language)}`, "")
  }
  result.commits.forEach((commit, index) => {
    lines.push(`${index + 1}. ${commit.header}`, `   - ${commit.description}`)
    if (commit.trailers.length > 0) {
      lines.push(`   - ${commit.trailers.join("; ")}`)
    }
  })
  if (result.uncommitted.length > 0) {
    lines.push("", `${label.uncommitted} ${result.uncommitted.join(", ")}`)
  }
  if (result.problems.length > 0) {
    lines.push("", label.problems, ...result.problems.map((problem) => `- ${problem}`))
  }
  return `${lines.join("\n")}\n`
}

/** A short reading of a snapshot for a person. An agent reads `--json`. */
export function formatSnapshotHuman(snapshot: RepositorySnapshot): string {
  const lines = [
    `Repository: ${snapshot.root}`,
    `Branch: ${snapshot.branch ?? "(detached)"}${snapshot.upstream ? ` -> ${snapshot.upstream} (ahead ${snapshot.ahead ?? "?"}, behind ${snapshot.behind ?? "?"})` : " (no upstream)"}`,
    `Changed files: ${snapshot.files.length}`,
    "",
  ]
  if (snapshot.files.length === 0) {
    lines.push("Nothing to commit.")
    return `${lines.join("\n")}\n`
  }
  lines.push("Suggested groups:")
  for (const group of snapshot.groups) {
    lines.push(`  ${group.id}${group.suggestedType ? ` [${group.suggestedType}]` : ""}`, ...group.files.map((file) => `    ${file}`))
  }
  if (snapshot.findings.length > 0) {
    lines.push("", "Findings:")
    for (const finding of snapshot.findings) {
      lines.push(`  ${finding.severity === "block" ? "BLOCK" : "warn "} [${finding.rule}] ${finding.message}`, `        allow id: ${finding.id}`)
    }
  }
  if (snapshot.config.path) {
    lines.push("", `Repository settings: ${snapshot.config.path}`, ...snapshot.config.notes.map((note) => `  note: ${note}`))
  }
  lines.push("", `Recent commit style: ${snapshot.style.conventional ? "conventional" : "free form"}, ${snapshot.style.scoped ? "with scope" : "no scope"}, ${snapshot.style.language}`)
  return `${lines.join("\n")}\n`
}
