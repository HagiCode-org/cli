import path from "node:path"
import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { addJsonOption, type AppDependencies } from "../../runtime/commandContext"
import { formatFindings } from "../../runtime/manifest/findings"
import { checkSkillFolder, type SkillFolderSummary } from "../../runtime/skillFolderCheck"
import { finishWithFindings, manifestContext } from "../manifest/shared"

function formatSkillCheckHuman(summary: SkillFolderSummary): string {
  const lines = [`Skill folder: ${summary.path}`, `  slug: ${summary.slug}`, `  name: ${summary.name ?? "-"}`, `  icon: ${summary.icon ?? "-"}`]
  const errors = summary.findings.filter((finding) => finding.level === "error").length
  lines.push(errors === 0 ? "  result: ready to load (the server reports the final status after a rescan)" : `  result: ${errors} error${errors > 1 ? "s" : ""}, the server would report it as invalid`)
  const findings = summary.findings.length > 0 ? `\n${formatFindings(summary.findings)}\n` : ""
  return `${lines.join("\n")}\n${findings}`
}

export function registerSkillsCheckCommand(skills: Command, dependencies: AppDependencies): void {
  addJsonOption(
    skills
      .command("check")
      .description(
        "Check one skill folder on disk before you register or rescan it: SKILL.md front matter (name, description), the slug equals the folder name, icon size and format. No backend is needed. Exits 30 on an error.",
      )
      .option("--path <folder>", "The skill folder (the one that holds SKILL.md). Default: the current directory."),
  ).action(function skillsCheckAction(this: Command, options: { path?: string }) {
    const context = manifestContext(this, dependencies)
    const summary = checkSkillFolder(path.resolve(options.path ?? process.cwd()))
    finishWithFindings(context, summary, formatSkillCheckHuman(summary), "The skill folder")
  })
}
